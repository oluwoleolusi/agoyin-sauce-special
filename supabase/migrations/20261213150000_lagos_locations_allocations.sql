-- =============================================================================
-- Two Lagos stock locations, allocations and controlled stock shortfalls.
--
-- Locations
--   Lagos Mainland and Lagos Island are new physical locations (region
--   'lagos'). The existing "lagos" location keeps its id, code, movements and
--   balance and becomes "Lagos (unassigned)": stock whose physical place has
--   not been recorded yet. Nothing is split or guessed; a catalogue manager
--   moves it to the right place with a transfer. Abuja is unchanged.
--   Delivery zones still point at "lagos", which now means "somewhere in
--   Lagos": checkout checks the whole Lagos region and holds stock there
--   until staff choose the supplying place (owner decision: manual choice).
--
-- Quantities (per product and location)
--   on hand    physical stock: the sum of inventory_movements. Never negative.
--   allocated  stock promised to orders and offline orders not yet taken off
--              the shelf (active stock_reservations rows).
--   available  on hand - allocated. May now be negative: that is a SHORTFALL,
--              the quantity still to be restocked or produced.
--   For the region's unassigned holder, available_stock() reports the whole
--   region (all Lagos places minus all Lagos allocations), which is what
--   checkout checks.
--
-- Deduction
--   Stock is taken off the shelf (an order_commit movement) only at a physical
--   location and only when it is there. A paid order whose place is not chosen
--   yet, or whose place is short, stays allocated and is flagged
--   (location_needed / stock_shortfall); dispatch is refused until it can be
--   taken. So a paid order can take the last jar ahead of an unpaid one, and
--   the unpaid order stays visible as a shortfall instead of disappearing.
--
-- Locking: every stock change in a region takes one advisory lock per product
-- and region (the key the existing checkout already uses for Lagos), so two
-- transactions cannot both spend the same stock.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Locations
-- ---------------------------------------------------------------------------
alter table public.inventory_locations
  add column region text,
  add column holds_unassigned boolean not null default false;
update public.inventory_locations set region = code where region is null;
alter table public.inventory_locations
  alter column region set not null,
  add constraint inventory_locations_region_format check (region ~ '^[a-z][a-z0-9_]*$');
create unique index inventory_locations_one_unassigned
  on public.inventory_locations (region) where holds_unassigned;

update public.inventory_locations
   set name = 'Lagos (unassigned)', holds_unassigned = true
 where code = 'lagos';
insert into public.inventory_locations (code, name, region) values
  ('lagos_mainland', 'Lagos Mainland', 'lagos'),
  ('lagos_island', 'Lagos Island', 'lagos')
on conflict (code) do nothing;

-- ---------------------------------------------------------------------------
-- Allocations: stock_reservations also hold stock owed to offline orders.
-- ---------------------------------------------------------------------------
alter table public.stock_reservations
  alter column order_id drop not null,
  add column offline_sale_id uuid references public.offline_sales (id) on delete restrict,
  add constraint stock_reservations_one_owner check (num_nonnulls(order_id, offline_sale_id) = 1);
create unique index stock_reservations_offline_once
  on public.stock_reservations (offline_sale_id, product_id, location_id)
  where offline_sale_id is not null;

-- ---------------------------------------------------------------------------
-- Stock arithmetic
-- ---------------------------------------------------------------------------
create function public.location_on_hand(p_product_id uuid, p_location_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(m.quantity_delta), 0)::integer from public.inventory_movements m
   where m.product_id = p_product_id and m.location_id = p_location_id;
$$;

create function public.location_allocated(p_product_id uuid, p_location_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(sum(r.quantity), 0)::integer from public.stock_reservations r
   where r.product_id = p_product_id and r.location_id = p_location_id and r.status = 'active'
     and (r.expires_at is null or r.expires_at > now());
$$;

-- Per location; for a region's unassigned holder, the whole region.
create or replace function public.available_stock(p_product_id uuid, p_location_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select case when l.holds_unassigned then
             (select coalesce(sum(public.location_on_hand(p_product_id, x.id)
                                  - public.location_allocated(p_product_id, x.id)), 0)
                from public.inventory_locations x where x.region = l.region)
           else public.location_on_hand(p_product_id, l.id) - public.location_allocated(p_product_id, l.id)
           end
      from public.inventory_locations l where l.id = p_location_id), 0)::integer;
$$;

-- What a sale at a physical place may take without creating a shortfall:
-- the place's own available stock, but never more than the whole region has
-- free (so orders still waiting for a Lagos place are not silently undercut).
create function public.sale_available_stock(p_product_id uuid, p_location_id uuid)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select least(public.available_stock(p_product_id, p_location_id),
               coalesce((select public.available_stock(p_product_id, h.id)
                           from public.inventory_locations l
                           join public.inventory_locations h on h.region = l.region and h.holds_unassigned
                          where l.id = p_location_id and h.id <> l.id), 2147483647));
$$;

-- One lock per product and region (the region's unassigned holder id, or the
-- location itself where a region has no holder, e.g. Abuja): the same key the
-- existing checkout functions use.
create function public.stock_lock(p_product_id uuid, p_location_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform pg_advisory_xact_lock(hashtextextended(p_product_id::text || coalesce(
    (select h.id from public.inventory_locations l
       join public.inventory_locations h on h.region = l.region and h.holds_unassigned
      where l.id = p_location_id), p_location_id)::text, 0));
end;
$$;

-- Replaces the stock flags in an order's needs_attention text.
create function public.with_stock_flags(p_current text, p_location_needed boolean, p_short boolean)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(concat_ws('; ',
    nullif((select string_agg(t, '; ') from unnest(string_to_array(coalesce(p_current, ''), '; ')) t
             where t <> '' and t not in ('location_needed', 'stock_shortfall')), ''),
    case when p_location_needed then 'location_needed' end,
    case when p_short then 'stock_shortfall' end), '');
$$;

-- ---------------------------------------------------------------------------
-- Takes an order's stock off the shelf. Idempotent. Lines whose place is not
-- chosen yet, or whose place does not physically have them, stay allocated
-- to the order (no expiry) and the order is flagged. Returns true when every
-- line has been taken.
-- ---------------------------------------------------------------------------
create or replace function public.commit_order_stock(p_order_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_res record;
  v_unassigned boolean := false;
  v_short boolean := false;
begin
  for v_res in select r.id, r.product_id, r.location_id, r.quantity, l.holds_unassigned
                 from public.stock_reservations r
                 join public.inventory_locations l on l.id = r.location_id
                where r.order_id = p_order_id and r.status in ('active', 'released')
                order by r.product_id
                for update of r loop
    perform public.stock_lock(v_res.product_id, v_res.location_id);
    if v_res.holds_unassigned then
      v_unassigned := true;
    elsif public.location_on_hand(v_res.product_id, v_res.location_id) < v_res.quantity then
      v_short := true;
    else
      insert into public.inventory_movements (product_id, location_id, quantity_delta, reason, order_id)
      values (v_res.product_id, v_res.location_id, -v_res.quantity, 'order_commit', p_order_id)
      on conflict do nothing;
      update public.stock_reservations set status = 'committed' where id = v_res.id;
      continue;
    end if;
    update public.stock_reservations set status = 'active', expires_at = null where id = v_res.id;
  end loop;
  update public.orders
     set needs_attention = public.with_stock_flags(needs_attention, v_unassigned, v_short)
   where id = p_order_id
     and needs_attention is distinct from public.with_stock_flags(needs_attention, v_unassigned, v_short);
  return not (v_unassigned or v_short);
end;
$$;

-- Plain-language reason an order's stock cannot be taken yet (null if it can).
create function public.order_stock_problem(p_order_id uuid)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(
    (select 'Choose where this order is supplied from (Lagos Mainland or Lagos Island) first.'
       from public.stock_reservations r
       join public.inventory_locations l on l.id = r.location_id
      where r.order_id = p_order_id and r.status = 'active' and l.holds_unassigned
      limit 1),
    (select 'Not enough stock at ' || l.name || ': '
            || string_agg(p.name || ' needs ' || r.quantity || ', ' || public.location_on_hand(r.product_id, r.location_id)
                          || ' on hand', '; ' order by p.name)
            || '. Restock it, or supply the order from another location.'
       from public.stock_reservations r
       join public.inventory_locations l on l.id = r.location_id
       join public.products p on p.id = r.product_id
      where r.order_id = p_order_id and r.status = 'active'
        and public.location_on_hand(r.product_id, r.location_id) < r.quantity
      group by l.name
      limit 1));
$$;

-- ---------------------------------------------------------------------------
-- Staff order workflow: unchanged, except that dispatch now needs the stock
-- to be physically taken (see commit_order_stock).
-- ---------------------------------------------------------------------------
create or replace function public.admin_update_order_status(
  p_order_id uuid,
  p_to public.order_status,
  p_reason text
)
returns public.order_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  v_allowed public.order_status[];
  v_paid boolean;
begin
  if not public.has_role('order_operator') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Order not found';
  end if;

  v_paid := v_order.payment_status = 'paid';
  v_allowed := case v_order.status
    when 'pending_payment'    then array['cancelled']::public.order_status[]
    when 'payment_confirmed'  then array['processing', 'refunded']::public.order_status[]
    when 'processing'         then array['ready_for_dispatch', 'cancelled', 'refunded']::public.order_status[]
    when 'ready_for_dispatch' then array['dispatched', 'processing', 'cancelled', 'refunded']::public.order_status[]
    when 'dispatched'         then array['delivered', 'ready_for_dispatch']::public.order_status[]
    when 'delivered'          then array['completed', 'refunded']::public.order_status[]
    when 'completed'          then array['refunded']::public.order_status[]
    else array[]::public.order_status[]
  end;

  if not (p_to = any (v_allowed)) then
    raise exception 'Cannot move order from % to %', v_order.status, p_to;
  end if;
  if p_to = 'cancelled' and v_paid then
    raise exception 'Paid orders cannot be cancelled; record a refund instead';
  end if;
  if p_to = 'refunded' and not v_paid then
    raise exception 'Only paid orders can be refunded';
  end if;
  if p_to = 'completed' and not v_paid then
    raise exception 'Order cannot be completed until payment is confirmed or collected';
  end if;
  if char_length(coalesce(trim(p_reason), '')) < 3 and p_to in ('cancelled', 'refunded', 'processing', 'ready_for_dispatch') then
    raise exception 'A reason is required for this change';
  end if;

  -- Stock effects
  if p_to = 'dispatched' then
    if not public.commit_order_stock(p_order_id) then
      raise exception '%', public.order_stock_problem(p_order_id) using hint = 'stock_not_ready';
    end if;
  elsif p_to in ('cancelled', 'refunded') and v_order.status in ('pending_payment', 'payment_confirmed', 'processing', 'ready_for_dispatch') then
    update public.stock_reservations set status = 'released' where order_id = p_order_id and status = 'active';
    insert into public.inventory_movements (product_id, location_id, quantity_delta, reason, order_id)
    select r.product_id, r.location_id, r.quantity, 'order_cancel_return', p_order_id
      from public.stock_reservations r
     where r.order_id = p_order_id and r.status = 'committed'
    on conflict do nothing;
    update public.orders set needs_attention = public.with_stock_flags(needs_attention, false, false)
     where id = p_order_id;
  end if;

  update public.orders
     set status = p_to,
         payment_status = case when p_to = 'refunded' then 'refunded'::public.order_payment_status else payment_status end
   where id = p_order_id;

  insert into public.order_status_history (order_id, from_status, to_status, actor_id, actor_type, reason)
  values (p_order_id, v_order.status, p_to, auth.uid(), 'staff', nullif(trim(p_reason), ''));

  -- Transactional emails (sent by the send-notifications Edge Function).
  if p_to in ('dispatched', 'delivered', 'cancelled', 'refunded') then
    insert into public.notification_events (event_type, category, order_id, recipient, payload, idempotency_key)
    values ('order_' || p_to::text, 'transactional', p_order_id, v_order.email,
            jsonb_build_object('order_number', v_order.order_number),
            'order_' || p_to::text || ':' || p_order_id)
    on conflict (idempotency_key) do nothing;
  end if;

  perform public.write_audit('order_status_change', 'orders', p_order_id::text,
    jsonb_build_object('status', v_order.status), jsonb_build_object('status', p_to), nullif(trim(p_reason), ''));
  return p_to;
end;
$$;

-- ---------------------------------------------------------------------------
-- Chooses (or corrects) the physical place that supplies a website order.
-- Allocated stock moves with it; stock already taken off the shelf is put
-- back at the old place and taken from the new one (location_correction
-- movements), so nothing is deducted twice. A reason is required to change
-- an earlier choice. Paid orders are deducted as soon as the place is known.
-- ---------------------------------------------------------------------------
create function public.admin_set_order_location(p_order_id uuid, p_location_id uuid, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  v_to public.inventory_locations;
  v_from public.inventory_locations;
  v_res public.stock_reservations;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
  v_name text;
begin
  if not public.has_role('order_operator') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Order not found';
  end if;
  if v_order.status in ('cancelled', 'refunded') then
    raise exception 'This order is %, so its stock has already been returned', v_order.status;
  end if;
  select * into v_to from public.inventory_locations where id = p_location_id and is_active;
  if not found or v_to.holds_unassigned then
    raise exception 'Choose the place the stock comes from';
  end if;
  select * into v_from from public.inventory_locations where id = v_order.fulfilment_location_id;
  if v_from.id = v_to.id then
    raise exception 'This order is already supplied from %', v_to.name;
  end if;
  if v_from.id is not null and not v_from.holds_unassigned and v_reason is null then
    raise exception 'A reason is required to change where an order is supplied from';
  end if;

  for v_res in select * from public.stock_reservations
                where order_id = p_order_id and status in ('active', 'released', 'committed')
                order by product_id for update loop
    perform public.stock_lock(v_res.product_id, v_res.location_id);
    perform public.stock_lock(v_res.product_id, v_to.id);
    if v_res.status = 'committed' then
      if public.location_on_hand(v_res.product_id, v_to.id) < v_res.quantity then
        select name into v_name from public.products where id = v_res.product_id;
        raise exception '% has only % of % on hand, so this order''s stock cannot be moved there',
          v_to.name, public.location_on_hand(v_res.product_id, v_to.id), v_name;
      end if;
      insert into public.inventory_movements (product_id, location_id, quantity_delta, reason, order_id, note, actor_id)
      values (v_res.product_id, v_res.location_id, v_res.quantity, 'location_correction', p_order_id,
              'Order ' || v_order.order_number || ' supplied from ' || v_to.name || ' instead', auth.uid()),
             (v_res.product_id, v_to.id, -v_res.quantity, 'location_correction', p_order_id,
              'Order ' || v_order.order_number || ' supplied from here', auth.uid());
    end if;
    update public.stock_reservations set location_id = v_to.id where id = v_res.id;
  end loop;

  update public.orders set fulfilment_location_id = v_to.id where id = p_order_id;

  -- Paid online orders (and anything already sent) take their stock now.
  if (v_order.payment_method = 'paystack' and v_order.payment_status = 'paid')
     or v_order.status in ('dispatched', 'delivered', 'completed') then
    perform public.commit_order_stock(p_order_id);
  else
    update public.orders set needs_attention = public.with_stock_flags(needs_attention, false, false)
     where id = p_order_id and needs_attention is not null;
  end if;

  perform public.write_audit('order_location_set', 'orders', p_order_id::text,
    jsonb_build_object('order_number', v_order.order_number, 'location_id', v_from.id, 'location_name', v_from.name),
    jsonb_build_object('order_number', v_order.order_number, 'location_id', v_to.id, 'location_name', v_to.name),
    v_reason);
end;
$$;

-- ---------------------------------------------------------------------------
-- Manual adjustments: physical stock may not go below zero; taking stock that
-- is allocated creates a visible shortfall. New stock goes to a real place.
-- ---------------------------------------------------------------------------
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
  v_on_hand integer;
  v_location public.inventory_locations;
  v_note text := nullif(trim(coalesce(p_note, '')), '');
begin
  if not public.has_role('catalogue_manager') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  if p_reason is null then
    raise exception 'Choose a reason for the adjustment';
  end if;
  if p_reason::text in ('order_commit', 'order_cancel_return') then
    raise exception 'Order movements are created by the order workflow only';
  end if;
  if p_reason::text in ('offline_sale', 'offline_sale_return') then
    raise exception 'Offline sale movements are created by recording, returning or voiding an offline sale';
  end if;
  if p_reason::text in ('transfer', 'location_correction') then
    raise exception 'Use Move stock to move stock between places';
  end if;
  if coalesce(p_quantity_delta, 0) = 0 then
    raise exception 'Enter a quantity to add or remove';
  end if;
  if char_length(v_note) > 500 then
    raise exception 'Keep the note under 500 characters';
  end if;
  select * into v_location from public.inventory_locations where id = p_location_id;
  if not found then
    raise exception 'Unknown location';
  end if;
  if v_location.holds_unassigned and p_quantity_delta > 0 then
    raise exception 'Add new stock to the place it is kept (e.g. Lagos Mainland or Lagos Island)';
  end if;

  perform public.stock_lock(p_product_id, p_location_id);
  v_on_hand := public.location_on_hand(p_product_id, p_location_id);
  if v_on_hand + p_quantity_delta < 0 then
    raise exception 'Adjustment would make the stock at % negative (on hand: %)', v_location.name, v_on_hand;
  end if;

  insert into public.inventory_movements (product_id, location_id, quantity_delta, reason, note, actor_id)
  values (p_product_id, p_location_id, p_quantity_delta, p_reason, v_note, auth.uid())
  returning id into v_id;

  perform public.write_audit('stock_adjustment', 'inventory_movements', v_id::text, null,
    jsonb_build_object('product_id', p_product_id, 'location_id', p_location_id,
                       'quantity_delta', p_quantity_delta, 'reason', p_reason, 'note', v_note),
    v_note);
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Moves physical stock between places, e.g. allocating the old unassigned
-- Lagos balance to Lagos Mainland or Lagos Island. Two transfer movements,
-- one audit entry. Never into the unassigned holder.
-- ---------------------------------------------------------------------------
create function public.admin_transfer_stock(
  p_product_id uuid,
  p_from_location_id uuid,
  p_to_location_id uuid,
  p_quantity integer,
  p_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_product public.products;
  v_from public.inventory_locations;
  v_to public.inventory_locations;
  v_on_hand integer;
  v_note text := nullif(trim(coalesce(p_note, '')), '');
begin
  if not public.has_role('catalogue_manager') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  select * into v_product from public.products where id = p_product_id;
  if not found or not v_product.track_inventory then
    raise exception 'Choose a stock-tracked product';
  end if;
  select * into v_from from public.inventory_locations where id = p_from_location_id;
  select * into v_to from public.inventory_locations where id = p_to_location_id and is_active;
  if v_from.id is null or v_to.id is null then
    raise exception 'Choose where the stock is now and where it is going';
  end if;
  if v_from.id = v_to.id then
    raise exception 'Choose two different places';
  end if;
  if v_to.holds_unassigned then
    raise exception 'Stock can only be moved to a real place';
  end if;
  if coalesce(p_quantity, 0) < 1 then
    raise exception 'Enter how many to move';
  end if;
  if char_length(v_note) > 500 then
    raise exception 'Keep the note under 500 characters';
  end if;

  perform public.stock_lock(p_product_id, v_from.id);
  perform public.stock_lock(p_product_id, v_to.id);
  v_on_hand := public.location_on_hand(p_product_id, v_from.id);
  if v_on_hand < p_quantity then
    raise exception '% has only % of % on hand', v_from.name, v_on_hand, v_product.name;
  end if;

  insert into public.inventory_movements (product_id, location_id, quantity_delta, reason, note, actor_id)
  values (p_product_id, v_from.id, -p_quantity, 'transfer', coalesce(v_note, 'Moved to ' || v_to.name), auth.uid()),
         (p_product_id, v_to.id, p_quantity, 'transfer', coalesce(v_note, 'Moved from ' || v_from.name), auth.uid());

  perform public.write_audit('stock_transfer', 'inventory_movements', p_product_id::text, null,
    jsonb_build_object('product_id', p_product_id, 'product_name', v_product.name, 'quantity', p_quantity,
                       'from_location_id', v_from.id, 'from_location', v_from.name,
                       'to_location_id', v_to.id, 'to_location', v_to.name, 'note', v_note),
    v_note);
end;
$$;

-- ---------------------------------------------------------------------------
-- Stock status, now with allocations and shortfalls.
--   reserved  = allocated (orders and offline orders not yet taken)
--   available = on_hand - reserved (negative = shortfall)
--   shortfall = how many must still be restocked or produced here
-- Unassigned holders are listed only while they hold stock or allocations;
-- their "available" and "shortfall" are for the whole region.
-- ---------------------------------------------------------------------------
drop function public.admin_stock_status();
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
  recommended_restock integer,
  region text,
  holds_unassigned boolean,
  shortfall integer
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
           l.region as lregion, l.holds_unassigned as lholder,
           public.location_on_hand(p.id, l.id) as oh,
           public.location_allocated(p.id, l.id) as res,
           exists (select 1 from public.inventory_movements m
                    where m.product_id = p.id and m.location_id = l.id) as stocked,
           t.low_stock_level as low, t.restock_to_level as target
      from public.products p
      cross join public.inventory_locations l
      left join public.inventory_thresholds t on t.product_id = p.id and t.location_id = l.id
     where p.track_inventory and p.is_active and l.is_active
  ), state as (
    -- For an unassigned holder, "available" is the whole region's.
    select b.*, case when b.lholder then public.available_stock(b.pid, b.lid) else b.oh - b.res end as avail,
           case
             when b.lholder then 'unassigned'
             when b.oh - b.res < 0 then 'short'
             when b.oh - b.res = 0 and (b.low is not null or b.stocked) then 'out_of_stock'
             when b.oh - b.res = 0 then 'not_stocked'
             when b.low is null then 'no_threshold'
             when b.oh - b.res <= b.low then 'low'
             else 'healthy'
           end as st
      from base b
     where not b.lholder or b.oh <> 0 or b.res <> 0
  )
  select s.pid, s.psku, s.pname, s.lid, s.lname, s.oh, s.res, s.avail, s.low, s.target, s.st,
         case when s.st in ('low', 'out_of_stock', 'short') and s.target is not null
              then greatest(s.target - s.avail, 0) end,
         s.lregion, s.lholder,
         greatest(-s.avail, 0)
    from state s
   order by case s.st when 'short' then 0 when 'unassigned' then 1 when 'out_of_stock' then 2
                      when 'low' then 3 else 4 end, s.pname, s.lname;
end;
$$;

-- Who is waiting for stock: allocations at places that are short, and
-- allocations still waiting for a place to be chosen.
create function public.admin_stock_shortfalls()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (public.has_role('catalogue_manager') or public.has_role('order_operator')) then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'product_id', r.product_id, 'product_name', p.name, 'location_id', l.id,
             'location_name', l.name, 'holds_unassigned', l.holds_unassigned,
             'quantity', r.quantity,
             'kind', case when r.order_id is not null then 'order' else 'offline' end,
             'id', coalesce(r.order_id, r.offline_sale_id),
             'reference', coalesce(o.order_number, s.reference),
             'customer_name', coalesce(o.contact_name, s.customer_name),
             'paid', coalesce(o.payment_status = 'paid', s.payment_status = 'paid'),
             'since', r.created_at)
           order by l.name, p.name, r.created_at)
      from public.stock_reservations r
      join public.inventory_locations l on l.id = r.location_id
      join public.products p on p.id = r.product_id
      left join public.orders o on o.id = r.order_id
      left join public.offline_sales s on s.id = r.offline_sale_id
     where r.status = 'active' and (r.expires_at is null or r.expires_at > now())
       and (l.holds_unassigned
            or public.location_on_hand(r.product_id, r.location_id) < public.location_allocated(r.product_id, r.location_id))
  ), '[]'::jsonb);
end;
$$;

-- Public "in stock" uses the places orders are checked against: a region's
-- unassigned holder (= the whole region) or a region's only location.
create or replace function public.public_stock_status()
returns table (product_id uuid, in_stock boolean)
language sql
stable
security definer
set search_path = ''
as $$
  with sellable as (
    select l.id from public.inventory_locations l
     where l.is_active
       and (l.holds_unassigned
            or not exists (select 1 from public.inventory_locations h
                            where h.region = l.region and h.holds_unassigned))
  )
  select p.id,
         coalesce(bool_or(public.available_stock(p.id, l.id) > 0), false)
  from public.products p
  cross join sellable l
  where p.is_active and p.track_inventory
  group by p.id
  union all
  select b.id,
         coalesce(bool_or(not exists (
           select 1 from public.bundle_components c
             join public.products cp on cp.id = c.component_product_id
            where c.bundle_product_id = b.id and cp.track_inventory
              and public.available_stock(cp.id, l.id) < c.quantity)), false)
  from public.products b
  cross join sellable l
  where b.is_active and b.kind = 'bundle'
    and exists (select 1 from public.bundle_components c
                  join public.products cp on cp.id = c.component_product_id
                 where c.bundle_product_id = b.id and cp.track_inventory)
  group by b.id;
$$;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------
revoke execute on function public.location_on_hand(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.location_allocated(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.available_stock(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.stock_lock(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.sale_available_stock(uuid, uuid) from public, anon, authenticated;
revoke execute on function public.with_stock_flags(text, boolean, boolean) from public, anon, authenticated;
revoke execute on function public.order_stock_problem(uuid) from public, anon, authenticated;
revoke execute on function public.commit_order_stock(uuid) from public, anon, authenticated;
revoke execute on function public.admin_set_order_location(uuid, uuid, text) from public, anon;
revoke execute on function public.admin_transfer_stock(uuid, uuid, uuid, integer, text) from public, anon;
revoke execute on function public.admin_stock_status() from public, anon;
revoke execute on function public.admin_stock_shortfalls() from public, anon;
grant execute on function public.admin_set_order_location(uuid, uuid, text) to authenticated;
grant execute on function public.admin_transfer_stock(uuid, uuid, uuid, integer, text) to authenticated;
grant execute on function public.admin_stock_status() to authenticated;
grant execute on function public.admin_stock_shortfalls() to authenticated;
