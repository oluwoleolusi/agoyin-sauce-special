-- =============================================================================
-- Offline sales and stock thresholds.
--
-- Offline sales (WhatsApp, Instagram, walk-in, ...) move stock through the
-- same ledger and the same rules as online orders: inventory_movements rows,
-- the per product+location advisory lock, available_stock() (on hand minus
-- active reservations) and order_stock_requirements() (bundles draw on their
-- components; untracked products such as made-to-order Kitchen Power move no
-- stock). Recording a sale and deducting its stock happen in one transaction.
--
-- Nothing is deleted. Sale lines are immutable; returns are append-only rows
-- that may put stock back; a void reverses the sale's stock movements exactly.
-- Detail corrections (payment, customer, sale date, channel, note) are logged
-- in admin_audit_log with before and after values.
--
-- Thresholds are per product and location, for stock-tracked products only.
-- Stock status compares AVAILABLE stock (not on hand) with the threshold, so
-- stock held for unpaid or Pay on Delivery orders is never counted twice.
--
-- New enum values are only used inside plpgsql bodies: Postgres rejects their
-- use elsewhere in the transaction that adds them.
-- =============================================================================

alter type public.inventory_movement_reason add value if not exists 'offline_sale';
alter type public.inventory_movement_reason add value if not exists 'offline_sale_return';

create type public.offline_sale_channel as enum (
  'whatsapp', 'instagram', 'facebook', 'tiktok', 'phone', 'walk_in', 'market_event', 'direct', 'other'
);
create type public.offline_payment_method as enum ('cash', 'bank_transfer', 'pos', 'payment_link', 'other');
create type public.offline_payment_status as enum ('paid', 'part_paid', 'unpaid');
create type public.offline_sale_status as enum ('completed', 'voided');

create sequence public.offline_sale_number_seq start with 100001;

create table public.offline_sales (
  id uuid primary key default gen_random_uuid(),
  reference text not null unique default ('OFS-' || nextval('public.offline_sale_number_seq')::text),
  -- Client-generated: resubmitting the same form returns the same sale.
  idempotency_key text not null unique check (char_length(idempotency_key) between 16 and 100),
  location_id uuid not null references public.inventory_locations (id) on delete restrict,
  channel public.offline_sale_channel not null,
  payment_method public.offline_payment_method not null,
  payment_status public.offline_payment_status not null,
  amount_paid_kobo bigint not null check (amount_paid_kobo >= 0),
  -- Sum of the line totals at the time of sale. Returns are recorded separately.
  total_kobo bigint not null check (total_kobo >= 0),
  customer_name text check (char_length(customer_name) between 1 and 200),
  customer_phone text check (char_length(customer_phone) between 3 and 40),
  customer_email text check (char_length(customer_email) between 3 and 254),
  note text check (char_length(note) <= 1000),
  sold_at timestamptz not null,               -- when the sale actually happened
  created_at timestamptz not null default now(), -- when it was recorded
  recorded_by uuid not null,
  status public.offline_sale_status not null default 'completed',
  voided_at timestamptz,
  voided_by uuid,
  void_reason text,
  updated_at timestamptz not null default now(),
  constraint offline_sales_payment_consistent check (
    (payment_status = 'paid' and amount_paid_kobo = total_kobo)
    or (payment_status = 'unpaid' and amount_paid_kobo = 0)
    or (payment_status = 'part_paid' and amount_paid_kobo > 0 and amount_paid_kobo < total_kobo)
  ),
  constraint offline_sales_void_fields check (
    (status = 'voided') = (voided_at is not null and voided_by is not null
                           and char_length(coalesce(void_reason, '')) >= 3)
  )
);

create index offline_sales_sold_at_idx on public.offline_sales (sold_at desc);

create trigger offline_sales_no_delete before delete on public.offline_sales
  for each row execute function public.prevent_mutation();
create trigger offline_sales_set_updated_at before update on public.offline_sales
  for each row execute function public.set_updated_at();

create table public.offline_sale_items (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.offline_sales (id) on delete restrict,
  product_id uuid not null references public.products (id) on delete restrict,
  product_name text not null,           -- snapshot at the time of sale
  product_kind public.product_kind not null,
  quantity integer not null check (quantity > 0),
  unit_price_kobo bigint not null check (unit_price_kobo >= 0), -- actual selling price
  line_total_kobo bigint generated always as (quantity * unit_price_kobo) stored,
  unique (sale_id, product_id)
);

create trigger offline_sale_items_append_only before update or delete on public.offline_sale_items
  for each row execute function public.prevent_mutation();

create table public.offline_sale_returns (
  id bigint generated always as identity primary key,
  sale_item_id uuid not null references public.offline_sale_items (id) on delete restrict,
  quantity integer not null check (quantity > 0),
  -- true: the goods went back into stock; false: written off (damaged, eaten...).
  restocked boolean not null,
  refund_kobo bigint not null default 0 check (refund_kobo >= 0),
  reason text not null check (char_length(reason) >= 3),
  actor_id uuid not null,
  created_at timestamptz not null default now()
);

create index offline_sale_returns_item_idx on public.offline_sale_returns (sale_item_id);

create trigger offline_sale_returns_append_only before update or delete on public.offline_sale_returns
  for each row execute function public.prevent_mutation();

-- Stock movements of an offline sale point at it (null for every other movement).
alter table public.inventory_movements
  add column offline_sale_id uuid references public.offline_sales (id) on delete restrict;
create index inventory_movements_offline_sale_idx on public.inventory_movements (offline_sale_id)
  where offline_sale_id is not null;

-- Offline sale movements are created by the offline sale functions only.
create or replace function public.admin_adjust_stock(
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
  if p_reason::text in ('order_commit', 'order_cancel_return') then
    raise exception 'Order movements are created by the order workflow only';
  end if;
  if p_reason::text in ('offline_sale', 'offline_sale_return') then
    raise exception 'Offline sale movements are created by recording, returning or voiding an offline sale';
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

-- Internal: payment amount implied by a status (part payments are given).
create function public.offline_amount_paid(
  p_status public.offline_payment_status,
  p_total bigint,
  p_given bigint
)
returns bigint
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_status = 'paid' then
    return p_total;
  elsif p_status = 'unpaid' then
    return 0;
  elsif p_given is null or p_given <= 0 or p_given >= p_total then
    raise exception 'For a part payment, enter an amount paid above ₦0 and below the sale total';
  end if;
  return p_given;
end;
$$;

-- Internal: the editable details of a sale, as stored in the audit log.
create function public.offline_sale_details(s public.offline_sales)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'channel', s.channel, 'payment_method', s.payment_method, 'payment_status', s.payment_status,
    'amount_paid_kobo', s.amount_paid_kobo, 'customer_name', s.customer_name,
    'customer_phone', s.customer_phone, 'customer_email', s.customer_email,
    'note', s.note, 'sold_at', s.sold_at);
$$;

-- Internal: validates a sale date (no future sales; nothing absurdly old).
create function public.check_offline_sold_at(p_sold_at timestamptz)
returns void
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_sold_at is null then
    raise exception 'Enter the date of the sale';
  end if;
  if p_sold_at > now() + interval '5 minutes' then
    raise exception 'The sale date cannot be in the future';
  end if;
  if p_sold_at < timestamptz '2020-01-01 00:00+01' then
    raise exception 'The sale date is too far in the past';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Records an offline sale and deducts its stock, all or nothing.
-- Input:
--   { "idempotency_key": text, "location_id": uuid, "sold_at": timestamptz,
--     "channel": ..., "payment_method": ..., "payment_status": ...,
--     "amount_paid_kobo": int (part payments only),
--     "customer": {"name", "phone", "email"} (optional), "note": text (optional),
--     "items": [{"product_id": uuid, "quantity": int, "unit_price_kobo": int}] }
-- Returns { "id", "reference", "duplicate" }.
-- ---------------------------------------------------------------------------
create function public.admin_record_offline_sale(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key text := trim(p ->> 'idempotency_key');
  v_existing public.offline_sales;
  v_sale public.offline_sales;
  v_location public.inventory_locations;
  v_items jsonb := p -> 'items';
  v_item jsonb;
  v_product public.products;
  v_qty integer;
  v_price bigint;
  v_total bigint := 0;
  v_status public.offline_payment_status;
  v_sold_at timestamptz;
  v_stock record;
  v_available integer;
begin
  if not public.has_role('order_operator') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;

  select * into v_existing from public.offline_sales where idempotency_key = v_key;
  if found then
    return jsonb_build_object('id', v_existing.id, 'reference', v_existing.reference, 'duplicate', true);
  end if;

  if jsonb_typeof(v_items) is distinct from 'array' or jsonb_array_length(v_items) = 0 then
    raise exception 'Add at least one product';
  end if;
  if jsonb_array_length(v_items) > 50 then
    raise exception 'A sale can have at most 50 products';
  end if;
  if (select count(distinct x ->> 'product_id') from jsonb_array_elements(v_items) x)
     <> jsonb_array_length(v_items) then
    raise exception 'Each product can appear only once in a sale; combine the quantities';
  end if;

  select * into v_location from public.inventory_locations
   where id = (p ->> 'location_id')::uuid and is_active;
  if not found then
    raise exception 'Choose where the stock came from';
  end if;
  if not (p ->> 'channel') = any (enum_range(null::public.offline_sale_channel)::text[]) then
    raise exception 'Choose how the sale was made';
  end if;
  if not (p ->> 'payment_method') = any (enum_range(null::public.offline_payment_method)::text[]) then
    raise exception 'Choose the payment method';
  end if;
  if not (p ->> 'payment_status') = any (enum_range(null::public.offline_payment_status)::text[]) then
    raise exception 'Choose the payment status';
  end if;
  v_status := (p ->> 'payment_status')::public.offline_payment_status;
  v_sold_at := (p ->> 'sold_at')::timestamptz;
  perform public.check_offline_sold_at(v_sold_at);

  for v_item in select * from jsonb_array_elements(v_items) loop
    select * into v_product from public.products where id = (v_item ->> 'product_id')::uuid;
    if not found then
      raise exception 'Unknown product';
    end if;
    -- coalesce: a missing field makes these null, which must fail, not pass.
    if not coalesce(jsonb_typeof(v_item -> 'quantity') = 'number' and (v_item ->> 'quantity') ~ '^\d{1,6}$'
                    and (v_item ->> 'quantity')::integer between 1 and 100000, false) then
      raise exception 'Enter a whole-number quantity for %', v_product.name;
    end if;
    if not coalesce(jsonb_typeof(v_item -> 'unit_price_kobo') = 'number'
                    and (v_item ->> 'unit_price_kobo') ~ '^\d{1,12}$', false) then
      raise exception 'Enter the price % was sold at', v_product.name;
    end if;
    v_total := v_total + (v_item ->> 'quantity')::bigint * (v_item ->> 'unit_price_kobo')::bigint;
  end loop;

  -- Same locking and availability rule as checkout: per product and location,
  -- in product-id order (no deadlocks with concurrent orders or sales).
  for v_stock in select * from public.order_stock_requirements(v_items) loop
    perform pg_advisory_xact_lock(hashtextextended(v_stock.product_id::text || v_location.id::text, 0));
    v_available := public.available_stock(v_stock.product_id, v_location.id);
    if v_available < v_stock.quantity then
      raise exception 'Not enough stock: % needs %, but only % available in %',
        v_stock.name, v_stock.quantity, greatest(v_available, 0), v_location.name
        using errcode = 'P0001', hint = 'insufficient_stock';
    end if;
  end loop;

  insert into public.offline_sales (
    idempotency_key, location_id, channel, payment_method, payment_status, amount_paid_kobo,
    total_kobo, customer_name, customer_phone, customer_email, note, sold_at, recorded_by)
  values (
    v_key, v_location.id, (p ->> 'channel')::public.offline_sale_channel,
    (p ->> 'payment_method')::public.offline_payment_method, v_status,
    public.offline_amount_paid(v_status, v_total, (p ->> 'amount_paid_kobo')::bigint),
    v_total,
    nullif(trim(p #>> '{customer,name}'), ''), nullif(trim(p #>> '{customer,phone}'), ''),
    nullif(lower(trim(p #>> '{customer,email}')), ''), nullif(trim(p ->> 'note'), ''),
    v_sold_at, auth.uid())
  returning * into v_sale;

  insert into public.offline_sale_items (sale_id, product_id, product_name, product_kind, quantity, unit_price_kobo)
  select v_sale.id, pr.id, pr.name, pr.kind, (x ->> 'quantity')::integer, (x ->> 'unit_price_kobo')::bigint
    from jsonb_array_elements(v_items) x
    join public.products pr on pr.id = (x ->> 'product_id')::uuid;

  insert into public.inventory_movements (product_id, location_id, quantity_delta, reason, note, actor_id, offline_sale_id)
  select r.product_id, v_location.id, -r.quantity, 'offline_sale', 'Offline sale ' || v_sale.reference,
         auth.uid(), v_sale.id
    from public.order_stock_requirements(v_items) r;

  perform public.write_audit('offline_sale_recorded', 'offline_sales', v_sale.id::text, null,
    public.offline_sale_details(v_sale) || jsonb_build_object(
      'reference', v_sale.reference, 'location_id', v_sale.location_id, 'total_kobo', v_sale.total_kobo,
      'items', (select jsonb_agg(jsonb_build_object('product_id', i.product_id, 'quantity', i.quantity,
                                                    'unit_price_kobo', i.unit_price_kobo))
                  from public.offline_sale_items i where i.sale_id = v_sale.id)),
    null);

  return jsonb_build_object('id', v_sale.id, 'reference', v_sale.reference, 'duplicate', false);
end;
$$;

-- ---------------------------------------------------------------------------
-- Records goods coming back from an offline sale. Restocked returns put the
-- product (or a bundle's components) back into the sale's location.
-- ---------------------------------------------------------------------------
create function public.admin_return_offline_sale_item(
  p_sale_item_id uuid,
  p_quantity integer,
  p_restock boolean,
  p_refund_kobo bigint,
  p_reason text
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item public.offline_sale_items;
  v_sale public.offline_sales;
  v_returned integer;
  v_id bigint;
  v_stock record;
begin
  if not public.has_role('order_operator') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  select * into v_item from public.offline_sale_items where id = p_sale_item_id;
  if not found then
    raise exception 'Unknown sale line';
  end if;
  select * into v_sale from public.offline_sales where id = v_item.sale_id for update;
  if v_sale.status = 'voided' then
    raise exception 'This sale has been voided';
  end if;
  if char_length(coalesce(trim(p_reason), '')) < 3 then
    raise exception 'A reason is required for a return';
  end if;
  if coalesce(p_refund_kobo, 0) < 0 then
    raise exception 'The refund cannot be negative';
  end if;
  select coalesce(sum(quantity), 0) into v_returned from public.offline_sale_returns
   where sale_item_id = v_item.id;
  if p_quantity is null or p_quantity < 1 or v_returned + p_quantity > v_item.quantity then
    raise exception 'You can return between 1 and % of %', v_item.quantity - v_returned, v_item.product_name;
  end if;

  insert into public.offline_sale_returns (sale_item_id, quantity, restocked, refund_kobo, reason, actor_id)
  values (v_item.id, p_quantity, coalesce(p_restock, false), coalesce(p_refund_kobo, 0), trim(p_reason), auth.uid())
  returning id into v_id;

  if coalesce(p_restock, false) then
    for v_stock in select * from public.order_stock_requirements(
                     jsonb_build_array(jsonb_build_object('product_id', v_item.product_id, 'quantity', p_quantity))) loop
      perform pg_advisory_xact_lock(hashtextextended(v_stock.product_id::text || v_sale.location_id::text, 0));
      insert into public.inventory_movements (product_id, location_id, quantity_delta, reason, note, actor_id, offline_sale_id)
      values (v_stock.product_id, v_sale.location_id, v_stock.quantity, 'offline_sale_return',
              'Return from offline sale ' || v_sale.reference, auth.uid(), v_sale.id);
    end loop;
  end if;

  perform public.write_audit('offline_sale_return', 'offline_sales', v_sale.id::text, null,
    jsonb_build_object('reference', v_sale.reference, 'product_id', v_item.product_id,
                       'quantity', p_quantity, 'restocked', coalesce(p_restock, false),
                       'refund_kobo', coalesce(p_refund_kobo, 0)),
    trim(p_reason));
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Voids a sale recorded in error: it stays on record, marked voided, and every
-- stock movement it made is reversed. A sale with returns cannot be voided
-- (record returns for the rest instead), so stock is never restored twice.
-- ---------------------------------------------------------------------------
create function public.admin_void_offline_sale(p_sale_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sale public.offline_sales;
  v_move record;
begin
  if not public.has_role('order_operator') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  select * into v_sale from public.offline_sales where id = p_sale_id for update;
  if not found then
    raise exception 'Unknown sale';
  end if;
  if v_sale.status = 'voided' then
    raise exception 'This sale is already voided';
  end if;
  if char_length(coalesce(trim(p_reason), '')) < 3 then
    raise exception 'A reason is required to void a sale';
  end if;
  if exists (select 1 from public.offline_sale_returns r
               join public.offline_sale_items i on i.id = r.sale_item_id
              where i.sale_id = p_sale_id) then
    raise exception 'This sale has returns recorded, so it cannot be voided. Record a return for the remaining items instead.';
  end if;

  for v_move in select m.product_id, m.location_id, m.quantity_delta
                  from public.inventory_movements m
                 where m.offline_sale_id = p_sale_id and m.reason::text = 'offline_sale'
                 order by m.product_id loop
    perform pg_advisory_xact_lock(hashtextextended(v_move.product_id::text || v_move.location_id::text, 0));
    insert into public.inventory_movements (product_id, location_id, quantity_delta, reason, note, actor_id, offline_sale_id)
    values (v_move.product_id, v_move.location_id, -v_move.quantity_delta, 'offline_sale_return',
            'Void of offline sale ' || v_sale.reference, auth.uid(), p_sale_id);
  end loop;

  update public.offline_sales
     set status = 'voided', voided_at = now(), voided_by = auth.uid(), void_reason = trim(p_reason)
   where id = p_sale_id;

  perform public.write_audit('offline_sale_voided', 'offline_sales', p_sale_id::text,
    jsonb_build_object('status', 'completed'),
    jsonb_build_object('status', 'voided', 'reference', v_sale.reference),
    trim(p_reason));
end;
$$;

-- ---------------------------------------------------------------------------
-- Corrects a sale's details (not its products or prices: void and re-record
-- for those). p_changes may hold: channel, payment_method, payment_status,
-- amount_paid_kobo, customer_name, customer_phone, customer_email, note, sold_at.
-- ---------------------------------------------------------------------------
create function public.admin_correct_offline_sale(p_sale_id uuid, p_changes jsonb, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sale public.offline_sales;
  v_new public.offline_sales;
  v_unknown text;
  v_status public.offline_payment_status;
begin
  if not public.has_role('order_operator') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  select * into v_sale from public.offline_sales where id = p_sale_id for update;
  if not found then
    raise exception 'Unknown sale';
  end if;
  if v_sale.status = 'voided' then
    raise exception 'A voided sale cannot be changed';
  end if;
  if char_length(coalesce(trim(p_reason), '')) < 3 then
    raise exception 'A reason is required for a correction';
  end if;
  select k into v_unknown from jsonb_object_keys(coalesce(p_changes, '{}')) k
   where k not in ('channel', 'payment_method', 'payment_status', 'amount_paid_kobo', 'customer_name',
                   'customer_phone', 'customer_email', 'note', 'sold_at')
   limit 1;
  if v_unknown is not null then
    raise exception 'The field % cannot be corrected', v_unknown;
  end if;

  v_new := v_sale;
  if p_changes ? 'channel' then
    if not (p_changes ->> 'channel') = any (enum_range(null::public.offline_sale_channel)::text[]) then
      raise exception 'Choose how the sale was made';
    end if;
    v_new.channel := (p_changes ->> 'channel')::public.offline_sale_channel;
  end if;
  if p_changes ? 'payment_method' then
    if not (p_changes ->> 'payment_method') = any (enum_range(null::public.offline_payment_method)::text[]) then
      raise exception 'Choose the payment method';
    end if;
    v_new.payment_method := (p_changes ->> 'payment_method')::public.offline_payment_method;
  end if;
  if p_changes ? 'payment_status' then
    if not (p_changes ->> 'payment_status') = any (enum_range(null::public.offline_payment_status)::text[]) then
      raise exception 'Choose the payment status';
    end if;
  end if;
  v_status := coalesce((p_changes ->> 'payment_status')::public.offline_payment_status, v_sale.payment_status);
  if p_changes ? 'payment_status' or p_changes ? 'amount_paid_kobo' then
    v_new.payment_status := v_status;
    v_new.amount_paid_kobo := public.offline_amount_paid(v_status, v_sale.total_kobo,
      coalesce((p_changes ->> 'amount_paid_kobo')::bigint, v_sale.amount_paid_kobo));
  end if;
  if p_changes ? 'customer_name' then v_new.customer_name := nullif(trim(p_changes ->> 'customer_name'), ''); end if;
  if p_changes ? 'customer_phone' then v_new.customer_phone := nullif(trim(p_changes ->> 'customer_phone'), ''); end if;
  if p_changes ? 'customer_email' then v_new.customer_email := nullif(lower(trim(p_changes ->> 'customer_email')), ''); end if;
  if p_changes ? 'note' then v_new.note := nullif(trim(p_changes ->> 'note'), ''); end if;
  if p_changes ? 'sold_at' then
    v_new.sold_at := (p_changes ->> 'sold_at')::timestamptz;
    perform public.check_offline_sold_at(v_new.sold_at);
  end if;

  if public.offline_sale_details(v_new) = public.offline_sale_details(v_sale) then
    raise exception 'Nothing to change';
  end if;

  update public.offline_sales
     set channel = v_new.channel, payment_method = v_new.payment_method,
         payment_status = v_new.payment_status, amount_paid_kobo = v_new.amount_paid_kobo,
         customer_name = v_new.customer_name, customer_phone = v_new.customer_phone,
         customer_email = v_new.customer_email, note = v_new.note, sold_at = v_new.sold_at
   where id = p_sale_id;

  perform public.write_audit('offline_sale_corrected', 'offline_sales', p_sale_id::text,
    public.offline_sale_details(v_sale), public.offline_sale_details(v_new), trim(p_reason));
end;
$$;

-- Staff list of offline sales, newest sale date first, with an optional search
-- on reference, customer name or phone.
create function public.admin_offline_sales(p_search text default null, p_limit integer default 50)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (public.has_role('order_operator') or public.has_role('finance_operator')) then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(x.r order by x.sold_at desc, x.reference desc)
      from (
        select s.sold_at, s.reference, jsonb_build_object(
          'id', s.id, 'reference', s.reference, 'sold_at', s.sold_at, 'created_at', s.created_at,
          'channel', s.channel, 'payment_status', s.payment_status, 'total_kobo', s.total_kobo,
          'status', s.status, 'customer_name', s.customer_name, 'location_name', l.name,
          'items', (select string_agg(i.quantity || ' × ' || i.product_name, ', ' order by i.product_name)
                      from public.offline_sale_items i where i.sale_id = s.id)) as r
          from public.offline_sales s
          join public.inventory_locations l on l.id = s.location_id
         where p_search is null or trim(p_search) = ''
            or s.reference ilike '%' || trim(p_search) || '%'
            or s.customer_name ilike '%' || trim(p_search) || '%'
            or s.customer_phone ilike '%' || trim(p_search) || '%'
         order by s.sold_at desc, s.reference desc
         limit least(greatest(coalesce(p_limit, 50), 1), 200)
      ) x
  ), '[]'::jsonb);
end;
$$;

-- Staff view of one sale: details, lines with returned quantities, returns,
-- stock movements and its audit history.
create function public.admin_offline_sale(p_sale_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if not (public.has_role('order_operator') or public.has_role('finance_operator')) then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  select to_jsonb(s) || jsonb_build_object(
      'location_name', l.name,
      'recorded_by_email', (select u.email from auth.users u where u.id = s.recorded_by),
      'items', coalesce((
        select jsonb_agg(to_jsonb(i) || jsonb_build_object(
                 'returned_quantity', coalesce((select sum(r.quantity) from public.offline_sale_returns r
                                                 where r.sale_item_id = i.id), 0))
               order by i.product_name)
          from public.offline_sale_items i where i.sale_id = s.id), '[]'::jsonb),
      'returns', coalesce((
        select jsonb_agg(to_jsonb(r) || jsonb_build_object('product_name', i.product_name,
                         'actor_email', u.email) order by r.id)
          from public.offline_sale_returns r
          join public.offline_sale_items i on i.id = r.sale_item_id
          left join auth.users u on u.id = r.actor_id
         where i.sale_id = s.id), '[]'::jsonb),
      'movements', coalesce((
        select jsonb_agg(jsonb_build_object('id', m.id, 'product_name', p.name,
                         'quantity_delta', m.quantity_delta, 'reason', m.reason,
                         'created_at', m.created_at) order by m.id)
          from public.inventory_movements m
          join public.products p on p.id = m.product_id
         where m.offline_sale_id = s.id), '[]'::jsonb),
      'history', coalesce((
        select jsonb_agg(jsonb_build_object('action', a.action, 'before', a.before_data,
                         'after', a.after_data, 'reason', a.reason, 'created_at', a.created_at,
                         'actor_email', u.email) order by a.id)
          from public.admin_audit_log a
          left join auth.users u on u.id = a.actor_id
         where a.entity_type = 'offline_sales' and a.entity_id = s.id::text), '[]'::jsonb))
    into v_result
    from public.offline_sales s
    join public.inventory_locations l on l.id = s.location_id
   where s.id = p_sale_id;
  if v_result is null then
    raise exception 'Unknown sale';
  end if;
  return v_result;
end;
$$;

-- =============================================================================
-- Stock thresholds
-- =============================================================================

create table public.inventory_thresholds (
  product_id uuid not null references public.products (id) on delete cascade,
  location_id uuid not null references public.inventory_locations (id) on delete cascade,
  -- Low when available stock is at or below this.
  low_stock_level integer not null check (low_stock_level >= 0),
  -- Restock up to this: the recommended reorder is restock_to_level - available.
  restock_to_level integer not null check (restock_to_level > low_stock_level),
  updated_by uuid,
  updated_at timestamptz not null default now(),
  primary key (product_id, location_id)
);

create trigger inventory_thresholds_set_updated_at before update on public.inventory_thresholds
  for each row execute function public.set_updated_at();

-- Sets (or, with p_low_stock_level null, clears) a product's threshold at a
-- location. Stock-tracked products only: made-to-order products such as
-- Kitchen Power and bundles (which hold no stock) have no finished-stock level.
create function public.admin_set_stock_threshold(
  p_product_id uuid,
  p_location_id uuid,
  p_low_stock_level integer,
  p_restock_to_level integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product public.products;
  v_before public.inventory_thresholds;
begin
  if not public.has_role('catalogue_manager') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  select * into v_product from public.products where id = p_product_id;
  if not found then
    raise exception 'Unknown product';
  end if;
  if not v_product.track_inventory then
    raise exception '% does not track stock (made to order, a bundle, or not tracked), so it has no stock threshold',
      v_product.name;
  end if;
  if not exists (select 1 from public.inventory_locations where id = p_location_id) then
    raise exception 'Unknown location';
  end if;
  select * into v_before from public.inventory_thresholds
   where product_id = p_product_id and location_id = p_location_id;

  if p_low_stock_level is null then
    delete from public.inventory_thresholds where product_id = p_product_id and location_id = p_location_id;
  else
    if p_low_stock_level < 0 or p_restock_to_level is null or p_restock_to_level <= p_low_stock_level then
      raise exception 'The restock level must be higher than the low-stock level';
    end if;
    insert into public.inventory_thresholds (product_id, location_id, low_stock_level, restock_to_level, updated_by)
    values (p_product_id, p_location_id, p_low_stock_level, p_restock_to_level, auth.uid())
    on conflict (product_id, location_id) do update
      set low_stock_level = excluded.low_stock_level, restock_to_level = excluded.restock_to_level,
          updated_by = excluded.updated_by;
  end if;

  perform public.write_audit('stock_threshold_set', 'inventory_thresholds', p_product_id::text || ':' || p_location_id::text,
    case when v_before.product_id is null then null
         else jsonb_build_object('low_stock_level', v_before.low_stock_level, 'restock_to_level', v_before.restock_to_level) end,
    case when p_low_stock_level is null then null
         else jsonb_build_object('product_id', p_product_id, 'location_id', p_location_id,
                                 'low_stock_level', p_low_stock_level, 'restock_to_level', p_restock_to_level) end,
    null);
end;
$$;

-- ---------------------------------------------------------------------------
-- Stock status of every active, stock-tracked product at every active
-- location. on_hand = physical; reserved = held for orders not yet sent;
-- available = on_hand - reserved, which is what thresholds are compared with.
-- stock_state:
--   out_of_stock  nothing available where the product is stocked (has a
--                 threshold or any stock history there)
--   low           available at or below the threshold
--   healthy       above the threshold
--   no_threshold  some available, no threshold set
--   not_stocked   never stocked at this location and no threshold (no alert)
-- recommended_restock = restock_to_level - available, when low or out.
-- ---------------------------------------------------------------------------
create function public.admin_stock_status()
returns table (
  product_id uuid,
  sku text,
  product_name text,
  location_id uuid,
  location_name text,
  on_hand integer,
  reserved integer,
  available integer,
  low_stock_level integer,
  restock_to_level integer,
  stock_state text,
  recommended_restock integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (public.has_role('catalogue_manager') or public.has_role('order_operator')) then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  return query
  with base as (
    select p.id as pid, p.sku as psku, p.name as pname, l.id as lid, l.name as lname,
           coalesce((select sum(m.quantity_delta) from public.inventory_movements m
                      where m.product_id = p.id and m.location_id = l.id), 0)::integer as oh,
           coalesce((select sum(r.quantity) from public.stock_reservations r
                      where r.product_id = p.id and r.location_id = l.id and r.status = 'active'
                        and (r.expires_at is null or r.expires_at > now())), 0)::integer as res,
           exists (select 1 from public.inventory_movements m
                    where m.product_id = p.id and m.location_id = l.id) as stocked,
           t.low_stock_level as low, t.restock_to_level as target
      from public.products p
      cross join public.inventory_locations l
      left join public.inventory_thresholds t on t.product_id = p.id and t.location_id = l.id
     where p.track_inventory and p.is_active and l.is_active
  ), state as (
    select b.*, b.oh - b.res as avail,
           case
             when b.oh - b.res <= 0 and (b.low is not null or b.stocked) then 'out_of_stock'
             when b.oh - b.res <= 0 then 'not_stocked'
             when b.low is null then 'no_threshold'
             when b.oh - b.res <= b.low then 'low'
             else 'healthy'
           end as st
      from base b
  )
  select s.pid, s.psku, s.pname, s.lid, s.lname, s.oh, s.res, s.avail, s.low, s.target, s.st,
         case when s.st in ('low', 'out_of_stock') and s.target is not null
              then greatest(s.target - s.avail, 0) end
    from state s
   order by case s.st when 'out_of_stock' then 0 when 'low' then 1 else 2 end, s.pname, s.lname;
end;
$$;

-- =============================================================================
-- Access
-- =============================================================================

alter table public.offline_sales enable row level security;
alter table public.offline_sale_items enable row level security;
alter table public.offline_sale_returns enable row level security;
alter table public.inventory_thresholds enable row level security;

-- Read-only to staff who handle sales or money; every change goes through the
-- functions above (no insert/update/delete policies).
create policy offline_sales_read on public.offline_sales
  for select to authenticated
  using (public.has_role('order_operator') or public.has_role('finance_operator'));
create policy offline_sale_items_read on public.offline_sale_items
  for select to authenticated
  using (public.has_role('order_operator') or public.has_role('finance_operator'));
create policy offline_sale_returns_read on public.offline_sale_returns
  for select to authenticated
  using (public.has_role('order_operator') or public.has_role('finance_operator'));
create policy inventory_thresholds_read on public.inventory_thresholds
  for select to authenticated
  using (public.has_role('catalogue_manager') or public.has_role('order_operator'));

-- Same convention as 20261129120000_api_table_grants: table privileges for the
-- API roles, with RLS (above) deciding which rows anyone can see or change.
grant select, insert, update, delete on public.offline_sales, public.offline_sale_items,
  public.offline_sale_returns, public.inventory_thresholds to anon, authenticated, service_role;
grant usage, select on sequence public.offline_sale_number_seq to anon, authenticated, service_role;

revoke execute on function public.offline_amount_paid(public.offline_payment_status, bigint, bigint) from public, anon, authenticated;
revoke execute on function public.offline_sale_details(public.offline_sales) from public, anon, authenticated;
revoke execute on function public.check_offline_sold_at(timestamptz) from public, anon, authenticated;

revoke execute on function public.admin_record_offline_sale(jsonb) from public, anon;
revoke execute on function public.admin_return_offline_sale_item(uuid, integer, boolean, bigint, text) from public, anon;
revoke execute on function public.admin_void_offline_sale(uuid, text) from public, anon;
revoke execute on function public.admin_correct_offline_sale(uuid, jsonb, text) from public, anon;
revoke execute on function public.admin_offline_sales(text, integer) from public, anon;
revoke execute on function public.admin_offline_sale(uuid) from public, anon;
revoke execute on function public.admin_set_stock_threshold(uuid, uuid, integer, integer) from public, anon;
revoke execute on function public.admin_stock_status() from public, anon;
grant execute on function public.admin_record_offline_sale(jsonb) to authenticated;
grant execute on function public.admin_return_offline_sale_item(uuid, integer, boolean, bigint, text) to authenticated;
grant execute on function public.admin_void_offline_sale(uuid, text) to authenticated;
grant execute on function public.admin_correct_offline_sale(uuid, jsonb, text) to authenticated;
grant execute on function public.admin_offline_sales(text, integer) to authenticated;
grant execute on function public.admin_offline_sale(uuid) to authenticated;
grant execute on function public.admin_set_stock_threshold(uuid, uuid, integer, integer) to authenticated;
grant execute on function public.admin_stock_status() to authenticated;
