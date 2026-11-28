-- =============================================================================
-- Inventory: locations, append-only stock ledger, checkout reservations.
-- On-hand stock is always derived from inventory_movements; never edited.
-- =============================================================================

create table public.inventory_locations (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z][a-z0-9_]*$'),
  name text not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create type public.inventory_movement_reason as enum (
  'opening_balance',
  'restock',
  'manual_adjustment',
  'damage',
  'correction',
  'order_commit',        -- stock leaves for a confirmed order
  'order_cancel_return'  -- committed stock returned after cancellation before dispatch
);

create table public.inventory_movements (
  id bigint generated always as identity primary key,
  product_id uuid not null references public.products (id) on delete restrict,
  location_id uuid not null references public.inventory_locations (id) on delete restrict,
  quantity_delta integer not null check (quantity_delta <> 0),
  reason public.inventory_movement_reason not null,
  order_id uuid, -- FK added in the orders migration
  note text,
  actor_id uuid,
  created_at timestamptz not null default now(),
  constraint inventory_manual_reason_note check (
    reason in ('order_commit', 'order_cancel_return') or char_length(coalesce(note, '')) >= 3
  )
);

create index inventory_movements_stock_idx on public.inventory_movements (product_id, location_id);
-- One commit / return movement per order, product and location (idempotency).
create unique index inventory_movements_order_once_idx
  on public.inventory_movements (order_id, product_id, location_id, reason)
  where reason in ('order_commit', 'order_cancel_return');

create trigger inventory_movements_append_only
  before update or delete on public.inventory_movements
  for each row execute function public.prevent_mutation();

create type public.reservation_status as enum ('active', 'committed', 'released');

create table public.stock_reservations (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null, -- FK added in the orders migration
  product_id uuid not null references public.products (id) on delete restrict,
  location_id uuid not null references public.inventory_locations (id) on delete restrict,
  quantity integer not null check (quantity > 0),
  status public.reservation_status not null default 'active',
  -- null = held until explicitly committed/released (used for Pay on Delivery).
  expires_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (order_id, product_id, location_id)
);

create index stock_reservations_active_idx
  on public.stock_reservations (product_id, location_id)
  where status = 'active';

create trigger stock_reservations_set_updated_at before update on public.stock_reservations
  for each row execute function public.set_updated_at();

-- Available = on hand - active (unexpired) reservations.
create function public.available_stock(p_product_id uuid, p_location_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select (
    coalesce((select sum(m.quantity_delta) from public.inventory_movements m
              where m.product_id = p_product_id and m.location_id = p_location_id), 0)
    - coalesce((select sum(r.quantity) from public.stock_reservations r
                where r.product_id = p_product_id and r.location_id = p_location_id
                  and r.status = 'active' and (r.expires_at is null or r.expires_at > now())), 0)
  )::integer;
$$;

create view public.inventory_levels
with (security_invoker = true)
as
select
  p.id as product_id,
  p.sku,
  p.name as product_name,
  l.id as location_id,
  l.code as location_code,
  coalesce((select sum(m.quantity_delta) from public.inventory_movements m
            where m.product_id = p.id and m.location_id = l.id), 0)::integer as on_hand,
  coalesce((select sum(r.quantity) from public.stock_reservations r
            where r.product_id = p.id and r.location_id = l.id and r.status = 'active'
              and (r.expires_at is null or r.expires_at > now())), 0)::integer as reserved
from public.products p
cross join public.inventory_locations l
where p.track_inventory;

-- Marks expired reservations released. Safe to run repeatedly; schedule with
-- pg_cron in production (see docs/OPERATIONS.md). Also called during checkout.
create function public.release_expired_reservations()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  update public.stock_reservations
     set status = 'released'
   where status = 'active' and expires_at is not null and expires_at <= now();
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Manual stock adjustment by a catalogue manager. Reason note is mandatory.
create function public.admin_adjust_stock(
  p_product_id uuid,
  p_location_id uuid,
  p_quantity_delta integer,
  p_reason public.inventory_movement_reason,
  p_note text
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id bigint;
  v_available integer;
begin
  if not public.has_role('catalogue_manager') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  if p_reason in ('order_commit', 'order_cancel_return') then
    raise exception 'Order movements are created by the order workflow only';
  end if;
  if char_length(coalesce(trim(p_note), '')) < 3 then
    raise exception 'A reason note is required for stock adjustments';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_product_id::text || p_location_id::text, 0));
  v_available := public.available_stock(p_product_id, p_location_id);
  if v_available + p_quantity_delta < 0 then
    raise exception 'Adjustment would make available stock negative (available: %)', v_available;
  end if;

  insert into public.inventory_movements (product_id, location_id, quantity_delta, reason, note, actor_id)
  values (p_product_id, p_location_id, p_quantity_delta, p_reason, trim(p_note), auth.uid())
  returning id into v_id;

  perform public.write_audit('stock_adjustment', 'inventory_movements', v_id::text, null,
    jsonb_build_object('product_id', p_product_id, 'location_id', p_location_id,
                       'quantity_delta', p_quantity_delta, 'reason', p_reason),
    trim(p_note));
  return v_id;
end;
$$;

alter table public.inventory_locations enable row level security;
alter table public.inventory_movements enable row level security;
alter table public.stock_reservations enable row level security;

create policy inventory_locations_read on public.inventory_locations
  for select to authenticated using (public.is_staff());
create policy inventory_locations_manage on public.inventory_locations
  for all to authenticated
  using (public.has_role('super_admin')) with check (public.has_role('super_admin'));

create policy inventory_movements_read on public.inventory_movements
  for select to authenticated
  using (public.has_role('catalogue_manager') or public.has_role('order_operator'));

create policy stock_reservations_read on public.stock_reservations
  for select to authenticated
  using (public.has_role('catalogue_manager') or public.has_role('order_operator'));

revoke execute on function public.available_stock(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.release_expired_reservations() from public, anon, authenticated;
