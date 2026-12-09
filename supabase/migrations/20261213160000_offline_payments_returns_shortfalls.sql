-- =============================================================================
-- Offline orders: payment records, consistent statuses, shortfalls, location
-- corrections, returns and refunds.
--
-- Payments: each amount received is a row in offline_sale_payments with the
-- method actually used (several instalments, different methods). An unpaid
-- order has no payment and no payment method. offline_sales.amount_paid_kobo
-- and payment_status stay as the running totals. Existing sales get payment
-- rows from what was recorded: each audited "payment received" entry, plus the
-- amount entered with the sale itself (method as entered with the sale).
--
-- Statuses: payment (unpaid / part paid / paid) and fulfilment stay separate.
-- 'recorded' means fulfilment has not started; staff screens show it as
-- "Awaiting payment", "Part-paid" or "Awaiting processing". An order can be
-- prepared, sent and delivered before it is paid (pay on delivery), but it
-- can only be COMPLETED when fully paid: enforced by a table constraint. Any
-- existing unpaid "completed" sale is moved to "delivered" (audited).
--
-- Shortfalls: staff may record a sale when stock is short, with a reason. What
-- is physically there is taken; the rest is allocated to the sale (visible as
-- a shortfall) and taken when the order moves to "ready for dispatch" or later.
--
-- Returns and refunds: a return records goods coming back and the refund owed
-- for them (default: what the customer actually paid for that quantity).
-- Refunds paid out are separate rows; a refund can be paid later. Refunds
-- owed never exceed what was paid; refunds paid never exceed refunds owed.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Formatting helper for messages
-- ---------------------------------------------------------------------------
create function public.naira(p_kobo bigint)
returns text
language sql
immutable
set search_path = ''
as $$
  select '₦' || case when p_kobo % 100 = 0 then to_char(p_kobo / 100, 'FM999,999,999,999,990')
                     else to_char(p_kobo / 100.0, 'FM999,999,999,999,990.00') end;
$$;

-- ---------------------------------------------------------------------------
-- Payments
-- ---------------------------------------------------------------------------
alter table public.offline_sales alter column payment_method drop not null;

create table public.offline_sale_payments (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.offline_sales (id) on delete restrict,
  amount_kobo bigint not null check (amount_kobo > 0),
  payment_method public.offline_payment_method not null,
  reference text check (char_length(reference) between 1 and 100),
  note text check (char_length(note) <= 500),
  received_at timestamptz not null default now(),
  recorded_by uuid not null,
  created_at timestamptz not null default now(),
  voided_at timestamptz,
  voided_by uuid,
  void_reason text,
  constraint offline_sale_payments_void_fields check (
    (voided_at is null) = (voided_by is null) and (voided_at is null) = (void_reason is null))
);
create index offline_sale_payments_sale_idx on public.offline_sale_payments (sale_id);

-- Only the void fields may change; nothing is deleted.
create function public.offline_payment_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'DELETE' or (to_jsonb(new) - array['voided_at', 'voided_by', 'void_reason'])
                         is distinct from (to_jsonb(old) - array['voided_at', 'voided_by', 'void_reason'])
     or old.voided_at is not null then
    raise exception 'Payment records are append-only' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger offline_sale_payments_guard before update or delete on public.offline_sale_payments
  for each row execute function public.offline_payment_guard();

-- Existing payments, from what was recorded (see the header).
insert into public.offline_sale_payments (sale_id, amount_kobo, payment_method, note, received_at, recorded_by, created_at)
select s.id, (a.after_data ->> 'received_kobo')::bigint,
       (a.after_data ->> 'payment_method')::public.offline_payment_method,
       left(a.reason, 500), a.created_at, coalesce(a.actor_id, s.recorded_by), a.created_at
  from public.admin_audit_log a
  join public.offline_sales s on s.id::text = a.entity_id
 where a.entity_type = 'offline_sales' and a.action = 'offline_payment_recorded'
   and (a.after_data ->> 'received_kobo')::bigint > 0;

insert into public.offline_sale_payments (sale_id, amount_kobo, payment_method, note, received_at, recorded_by, created_at)
select s.id, s.amount_paid_kobo - x.later,
       coalesce((select (a.after_data ->> 'payment_method')::public.offline_payment_method
                   from public.admin_audit_log a
                  where a.entity_type = 'offline_sales' and a.entity_id = s.id::text
                    and a.action = 'offline_sale_recorded' limit 1), s.payment_method),
       'Recorded with the sale', s.sold_at, s.recorded_by, s.created_at
  from public.offline_sales s
  cross join lateral (select coalesce(sum(p.amount_kobo), 0) as later
                        from public.offline_sale_payments p where p.sale_id = s.id) x
 where s.amount_paid_kobo - x.later > 0;

-- ---------------------------------------------------------------------------
-- Completed means fully paid.
-- ---------------------------------------------------------------------------
insert into public.admin_audit_log (actor_id, action, entity_type, entity_id, before_data, after_data, reason)
select null, 'offline_fulfilment_changed', 'offline_sales', s.id::text,
       jsonb_build_object('fulfilment_status', 'completed', 'reference', s.reference),
       jsonb_build_object('fulfilment_status', 'delivered', 'reference', s.reference),
       'Automatic correction: an order cannot be completed while payment is outstanding'
  from public.offline_sales s
 where s.status = 'completed' and s.fulfilment_status = 'completed' and s.payment_status <> 'paid';
update public.offline_sales
   set fulfilment_status = 'delivered'
 where status = 'completed' and fulfilment_status = 'completed' and payment_status <> 'paid';

alter table public.offline_sales add constraint offline_sales_completed_is_paid
  check (status = 'voided' or fulfilment_status <> 'completed' or payment_status = 'paid');

-- ---------------------------------------------------------------------------
-- Refunds paid out (separate from the goods coming back).
-- offline_sale_returns.refund_kobo is the refund OWED for that return.
-- ---------------------------------------------------------------------------
create table public.offline_sale_refunds (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.offline_sales (id) on delete restrict,
  return_id bigint references public.offline_sale_returns (id) on delete restrict,
  amount_kobo bigint not null check (amount_kobo > 0),
  payment_method public.offline_payment_method, -- null only for refunds recorded before methods were kept
  reference text check (char_length(reference) between 1 and 100),
  note text check (char_length(note) <= 500),
  refunded_at timestamptz not null default now(),
  recorded_by uuid not null,
  created_at timestamptz not null default now()
);
create index offline_sale_refunds_sale_idx on public.offline_sale_refunds (sale_id);
create trigger offline_sale_refunds_append_only before update or delete on public.offline_sale_refunds
  for each row execute function public.prevent_mutation();

-- Refunds recorded with earlier returns were paid at the time.
insert into public.offline_sale_refunds (sale_id, return_id, amount_kobo, note, refunded_at, recorded_by, created_at)
select i.sale_id, r.id, r.refund_kobo, 'Recorded with the return (method not recorded)', r.created_at,
       r.actor_id, r.created_at
  from public.offline_sale_returns r
  join public.offline_sale_items i on i.id = r.sale_item_id
 where r.refund_kobo > 0;

-- ---------------------------------------------------------------------------
-- Internal: takes a sale's outstanding allocated stock off the shelf where it
-- is now physically there. Returns null when nothing is outstanding, else a
-- description of what is still missing.
-- ---------------------------------------------------------------------------
create function public.offline_issue_stock(p_sale_id uuid)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_res record;
  v_problem text;
  v_on_hand integer;
begin
  for v_res in select r.id, r.product_id, r.location_id, r.quantity, p.name, l.name as location_name, s.reference
                 from public.stock_reservations r
                 join public.products p on p.id = r.product_id
                 join public.inventory_locations l on l.id = r.location_id
                 join public.offline_sales s on s.id = r.offline_sale_id
                where r.offline_sale_id = p_sale_id and r.status = 'active'
                order by r.product_id
                for update of r loop
    perform public.stock_lock(v_res.product_id, v_res.location_id);
    v_on_hand := public.location_on_hand(v_res.product_id, v_res.location_id);
    if v_on_hand >= v_res.quantity then
      insert into public.inventory_movements (product_id, location_id, quantity_delta, reason, note, actor_id, offline_sale_id)
      values (v_res.product_id, v_res.location_id, -v_res.quantity, 'offline_sale',
              'Offline sale ' || v_res.reference || ': stock that was short', auth.uid(), p_sale_id);
      update public.stock_reservations set status = 'committed' where id = v_res.id;
    else
      v_problem := concat_ws('; ', v_problem,
        v_res.name || ' needs ' || v_res.quantity || ', ' || greatest(v_on_hand, 0) || ' on hand at ' || v_res.location_name);
    end if;
  end loop;
  return v_problem;
end;
$$;

-- ---------------------------------------------------------------------------
-- Records an offline sale or staff-created order. Input as before, except:
--   payment_status 'unpaid' needs no payment_method; 'paid' / 'part_paid'
--   record a payment row (payment_method required, payment_reference optional);
--   location_id must be a real place (not a region's unassigned holder);
--   allow_shortfall + shortfall_reason: record it even if stock is short.
-- ---------------------------------------------------------------------------
create or replace function public.admin_record_offline_sale(p jsonb)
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
  v_lines jsonb := '[]'::jsonb;
  v_product public.products;
  v_opts record;
  v_total bigint := 0;
  v_status public.offline_payment_status;
  v_method public.offline_payment_method;
  v_paid bigint;
  v_fulfilment public.offline_fulfilment_status;
  v_sold_at timestamptz;
  v_stock record;
  v_available integer;
  v_on_hand integer;
  v_take integer;
  v_short jsonb := '[]'::jsonb;
  v_allow boolean := coalesce((p ->> 'allow_shortfall')::boolean, false);
  v_short_reason text := nullif(trim(coalesce(p ->> 'shortfall_reason', '')), '');
  v_name text := trim(coalesce(p #>> '{customer,name}', ''));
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
  if char_length(v_name) not between 1 and 200 then
    raise exception 'Enter the customer''s name';
  end if;

  select * into v_location from public.inventory_locations
   where id = case when (p ->> 'location_id') ~ '^[0-9a-fA-F-]{36}$' then (p ->> 'location_id')::uuid end
     and is_active;
  if not found then
    raise exception 'Choose where the stock comes from';
  end if;
  if v_location.holds_unassigned then
    raise exception 'Choose the place the stock comes from (for example Lagos Mainland or Lagos Island)';
  end if;
  if not coalesce((p ->> 'channel') = any (enum_range(null::public.offline_sale_channel)::text[]), false) then
    raise exception 'Choose how the sale was made';
  end if;
  if not coalesce((p ->> 'payment_status') = any (enum_range(null::public.offline_payment_status)::text[]), false) then
    raise exception 'Choose the payment status';
  end if;
  v_status := (p ->> 'payment_status')::public.offline_payment_status;
  if v_status <> 'unpaid' then
    if not coalesce((p ->> 'payment_method') = any (enum_range(null::public.offline_payment_method)::text[]), false) then
      raise exception 'Choose how the customer paid';
    end if;
    v_method := (p ->> 'payment_method')::public.offline_payment_method;
  end if;
  if not coalesce(coalesce(p ->> 'fulfilment_status', 'recorded')
                  = any (enum_range(null::public.offline_fulfilment_status)::text[]), false) then
    raise exception 'Choose the order status';
  end if;
  v_fulfilment := coalesce(p ->> 'fulfilment_status', 'recorded')::public.offline_fulfilment_status;
  v_sold_at := (p ->> 'sold_at')::timestamptz;
  perform public.check_offline_sold_at(v_sold_at);

  for v_item in select * from jsonb_array_elements(v_items) loop
    select * into v_product from public.products
     where id = case when (v_item ->> 'product_id') ~ '^[0-9a-fA-F-]{36}$'
                     then (v_item ->> 'product_id')::uuid end;
    if not found then
      raise exception 'Unknown product';
    end if;
    if not coalesce(jsonb_typeof(v_item -> 'quantity') = 'number' and (v_item ->> 'quantity') ~ '^\d{1,6}$'
                    and (v_item ->> 'quantity')::integer between 1 and 100000, false) then
      raise exception 'Enter a whole-number quantity for %', v_product.name;
    end if;
    if not coalesce(jsonb_typeof(v_item -> 'unit_price_kobo') = 'number'
                    and (v_item ->> 'unit_price_kobo') ~ '^\d{1,12}$', false) then
      raise exception 'Enter the price % was sold at', v_product.name;
    end if;
    select * into v_opts from public.resolve_line_options(v_product, v_item -> 'options');
    if exists (select 1 from jsonb_array_elements(v_lines) l
                where l ->> 'product_id' = v_product.id::text and l ->> 'option_key' = v_opts.option_key) then
      raise exception '% appears twice; combine the quantities', v_product.name;
    end if;
    v_lines := v_lines || jsonb_build_object(
      'product_id', v_product.id, 'quantity', (v_item ->> 'quantity')::integer,
      'unit_price_kobo', (v_item ->> 'unit_price_kobo')::bigint,
      'selected_options', v_opts.selected_options, 'option_key', v_opts.option_key);
    v_total := v_total + (v_item ->> 'quantity')::bigint * (v_item ->> 'unit_price_kobo')::bigint;
  end loop;

  -- Payment taken with the sale.
  v_paid := case v_status when 'paid' then v_total when 'unpaid' then 0
                 else (case when (p ->> 'amount_paid_kobo') ~ '^\d{1,15}$' then (p ->> 'amount_paid_kobo')::bigint end) end;
  if v_status = 'part_paid' then
    if v_paid is null or v_paid <= 0 then
      raise exception 'Enter the amount the customer has paid so far';
    elsif v_paid > v_total then
      raise exception 'The customer has paid % more than the order total of %. Please check the amount entered.',
        public.naira(v_paid - v_total), public.naira(v_total);
    elsif v_paid = v_total then
      raise exception 'That is the full total of %; choose Paid instead', public.naira(v_total);
    end if;
  end if;
  if v_fulfilment = 'completed' and v_status <> 'paid' then
    raise exception 'An order can only be recorded as completed once it is fully paid';
  end if;

  -- Stock: same lock and arithmetic as checkout. Short stock is refused unless
  -- staff confirm it (with a reason); then what is there is taken and the rest
  -- stays allocated to this sale.
  for v_stock in select * from public.order_stock_requirements(v_lines) loop
    perform public.stock_lock(v_stock.product_id, v_location.id);
    v_available := public.sale_available_stock(v_stock.product_id, v_location.id);
    if v_available < v_stock.quantity then
      if not v_allow then
        raise exception 'Not enough stock: % needs %, but only % available in %',
          v_stock.name, v_stock.quantity, greatest(v_available, 0), v_location.name
          using errcode = 'P0001', hint = 'insufficient_stock';
      end if;
      v_on_hand := public.location_on_hand(v_stock.product_id, v_location.id);
      v_short := v_short || jsonb_build_object(
        'product_id', v_stock.product_id, 'product_name', v_stock.name, 'needed', v_stock.quantity,
        'available', v_available, 'on_hand', v_on_hand,
        'outstanding', v_stock.quantity - least(v_stock.quantity, greatest(v_on_hand, 0)));
    end if;
  end loop;
  if jsonb_array_length(v_short) > 0 then
    if char_length(coalesce(v_short_reason, '')) < 3 then
      raise exception 'Give a reason for recording this sale while stock is short';
    end if;
    if v_fulfilment >= 'ready_for_dispatch'
       and exists (select 1 from jsonb_array_elements(v_short) x where (x ->> 'outstanding')::integer > 0) then
      raise exception 'Some of this order''s stock is still to come, so it cannot be recorded as % yet',
        replace(v_fulfilment::text, '_', ' ');
    end if;
  end if;

  insert into public.offline_sales (
    idempotency_key, location_id, channel, payment_method, payment_status, amount_paid_kobo,
    total_kobo, customer_name, customer_phone, customer_email, note, sold_at, recorded_by,
    fulfilment_status)
  values (
    v_key, v_location.id, (p ->> 'channel')::public.offline_sale_channel, v_method, v_status,
    v_paid, v_total, v_name, nullif(trim(p #>> '{customer,phone}'), ''),
    nullif(lower(trim(p #>> '{customer,email}')), ''), nullif(trim(p ->> 'note'), ''),
    v_sold_at, auth.uid(), v_fulfilment)
  returning * into v_sale;

  insert into public.offline_sale_items (sale_id, product_id, product_name, product_kind, quantity,
                                         unit_price_kobo, selected_options, option_key)
  select v_sale.id, pr.id, pr.name, pr.kind, (x ->> 'quantity')::integer, (x ->> 'unit_price_kobo')::bigint,
         x -> 'selected_options', x ->> 'option_key'
    from jsonb_array_elements(v_lines) x
    join public.products pr on pr.id = (x ->> 'product_id')::uuid;

  if v_paid > 0 then
    insert into public.offline_sale_payments (sale_id, amount_kobo, payment_method, reference, received_at, recorded_by)
    values (v_sale.id, v_paid, v_method, nullif(trim(coalesce(p ->> 'payment_reference', '')), ''),
            v_sold_at, auth.uid());
  end if;

  for v_stock in select * from public.order_stock_requirements(v_lines) loop
    v_on_hand := public.location_on_hand(v_stock.product_id, v_location.id);
    v_take := least(v_stock.quantity, greatest(v_on_hand, 0));
    if v_take > 0 then
      insert into public.inventory_movements (product_id, location_id, quantity_delta, reason, note, actor_id, offline_sale_id)
      values (v_stock.product_id, v_location.id, -v_take, 'offline_sale', 'Offline sale ' || v_sale.reference,
              auth.uid(), v_sale.id);
    end if;
    if v_take < v_stock.quantity then
      insert into public.stock_reservations (offline_sale_id, product_id, location_id, quantity, expires_at)
      values (v_sale.id, v_stock.product_id, v_location.id, v_stock.quantity - v_take, null);
    end if;
  end loop;

  perform public.write_audit('offline_sale_recorded', 'offline_sales', v_sale.id::text, null,
    public.offline_sale_details(v_sale) || jsonb_build_object(
      'reference', v_sale.reference, 'location_id', v_sale.location_id, 'location_name', v_location.name,
      'total_kobo', v_sale.total_kobo,
      'items', (select jsonb_agg(jsonb_build_object('product_id', i.product_id, 'quantity', i.quantity,
                                                    'unit_price_kobo', i.unit_price_kobo,
                                                    'options', i.selected_options))
                  from public.offline_sale_items i where i.sale_id = v_sale.id))
      || case when jsonb_array_length(v_short) > 0
              then jsonb_build_object('shortfall', v_short, 'shortfall_reason', v_short_reason) else '{}'::jsonb end,
    case when jsonb_array_length(v_short) > 0 then v_short_reason end);

  return jsonb_build_object('id', v_sale.id, 'reference', v_sale.reference, 'duplicate', false)
         || case when jsonb_array_length(v_short) > 0 then jsonb_build_object('shortfall', v_short)
                 else '{}'::jsonb end;
end;
$$;

-- ---------------------------------------------------------------------------
-- Fulfilment: forward only. From "ready for dispatch" on, the goods must be
-- physically taken (any shortfall is taken now or the move is refused).
-- Completed needs the order fully paid.
-- ---------------------------------------------------------------------------
create or replace function public.admin_set_offline_fulfilment(p_sale_id uuid, p_status text, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sale public.offline_sales;
  v_to public.offline_fulfilment_status;
  v_problem text;
begin
  if not public.has_role('order_operator') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  if not coalesce(p_status = any (enum_range(null::public.offline_fulfilment_status)::text[]), false) then
    raise exception 'Unknown order status';
  end if;
  v_to := p_status::public.offline_fulfilment_status;
  select * into v_sale from public.offline_sales where id = p_sale_id for update;
  if not found then
    raise exception 'Unknown sale';
  end if;
  if v_sale.status = 'voided' then
    raise exception 'A voided sale cannot be changed';
  end if;
  if v_to <= v_sale.fulfilment_status then
    raise exception 'This order is already %; it can only move forward',
      replace(v_sale.fulfilment_status::text, '_', ' ');
  end if;
  if v_to = 'completed' and v_sale.payment_status <> 'paid' then
    raise exception 'This order still has % to pay. Record the payment before completing it.',
      public.naira(v_sale.total_kobo - v_sale.amount_paid_kobo);
  end if;
  if v_to >= 'ready_for_dispatch' then
    v_problem := public.offline_issue_stock(p_sale_id);
    if v_problem is not null then
      raise exception 'Stock is still short: %. Restock it first.', v_problem using hint = 'stock_not_ready';
    end if;
  end if;
  update public.offline_sales set fulfilment_status = v_to where id = p_sale_id;
  perform public.write_audit('offline_fulfilment_changed', 'offline_sales', p_sale_id::text,
    jsonb_build_object('fulfilment_status', v_sale.fulfilment_status, 'reference', v_sale.reference),
    jsonb_build_object('fulfilment_status', v_to, 'reference', v_sale.reference),
    nullif(trim(coalesce(p_note, '')), ''));
end;
$$;

-- ---------------------------------------------------------------------------
-- Money received towards an offline order: one payment row per instalment.
-- ---------------------------------------------------------------------------
drop function public.admin_record_offline_payment(uuid, bigint, text, text);
create function public.admin_record_offline_payment(
  p_sale_id uuid,
  p_amount_kobo bigint,
  p_payment_method text,
  p_note text default null,
  p_reference text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sale public.offline_sales;
  v_balance bigint;
  v_paid bigint;
  v_status public.offline_payment_status;
  v_id uuid;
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
  if not coalesce(p_payment_method = any (enum_range(null::public.offline_payment_method)::text[]), false) then
    raise exception 'Choose how the customer paid';
  end if;
  if p_amount_kobo is null or p_amount_kobo <= 0 then
    raise exception 'Enter the amount received';
  end if;
  v_balance := v_sale.total_kobo - v_sale.amount_paid_kobo;
  if v_balance <= 0 then
    raise exception 'This order is already fully paid';
  end if;
  if p_amount_kobo > v_balance then
    raise exception 'The customer has paid % more than the outstanding balance of %. Please check the amount entered.',
      public.naira(p_amount_kobo - v_balance), public.naira(v_balance);
  end if;

  insert into public.offline_sale_payments (sale_id, amount_kobo, payment_method, reference, note, recorded_by)
  values (p_sale_id, p_amount_kobo, p_payment_method::public.offline_payment_method,
          nullif(trim(coalesce(p_reference, '')), ''), nullif(trim(coalesce(p_note, '')), ''), auth.uid())
  returning id into v_id;

  v_paid := v_sale.amount_paid_kobo + p_amount_kobo;
  v_status := case when v_paid = v_sale.total_kobo then 'paid' else 'part_paid' end;
  update public.offline_sales set amount_paid_kobo = v_paid, payment_status = v_status where id = p_sale_id;

  perform public.write_audit('offline_payment_recorded', 'offline_sales', p_sale_id::text,
    jsonb_build_object('reference', v_sale.reference, 'payment_status', v_sale.payment_status,
                       'amount_paid_kobo', v_sale.amount_paid_kobo),
    jsonb_build_object('reference', v_sale.reference, 'payment_status', v_status, 'amount_paid_kobo', v_paid,
                       'received_kobo', p_amount_kobo, 'payment_method', p_payment_method,
                       'payment_reference', nullif(trim(coalesce(p_reference, '')), ''), 'payment_id', v_id),
    nullif(trim(coalesce(p_note, '')), ''));
  return v_id;
end;
$$;

-- Cancels a payment entered by mistake (kept on record, marked void).
create function public.admin_void_offline_payment(p_payment_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payment public.offline_sale_payments;
  v_sale public.offline_sales;
  v_paid bigint;
begin
  if not public.has_role('order_operator') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  select * into v_payment from public.offline_sale_payments where id = p_payment_id;
  if not found then
    raise exception 'Unknown payment';
  end if;
  select * into v_sale from public.offline_sales where id = v_payment.sale_id for update;
  if v_payment.voided_at is not null then
    raise exception 'This payment is already cancelled';
  end if;
  if v_sale.status = 'voided' then
    raise exception 'A voided sale cannot be changed';
  end if;
  if v_sale.fulfilment_status = 'completed' then
    raise exception 'This order is completed, so its payments cannot be cancelled';
  end if;
  if char_length(coalesce(trim(p_reason), '')) < 3 then
    raise exception 'A reason is required to cancel a payment';
  end if;
  v_paid := v_sale.amount_paid_kobo - v_payment.amount_kobo;
  if v_paid < coalesce((select sum(f.amount_kobo) from public.offline_sale_refunds f where f.sale_id = v_sale.id), 0) then
    raise exception 'Refunds already paid on this order are more than would remain paid';
  end if;
  update public.offline_sale_payments
     set voided_at = now(), voided_by = auth.uid(), void_reason = trim(p_reason)
   where id = p_payment_id;
  update public.offline_sales
     set amount_paid_kobo = v_paid,
         payment_status = case when v_paid = 0 then 'unpaid' when v_paid = total_kobo then 'paid'
                               else 'part_paid' end::public.offline_payment_status
   where id = v_sale.id;
  perform public.write_audit('offline_payment_voided', 'offline_sales', v_sale.id::text,
    jsonb_build_object('reference', v_sale.reference, 'amount_paid_kobo', v_sale.amount_paid_kobo,
                       'payment_id', p_payment_id, 'amount_kobo', v_payment.amount_kobo),
    jsonb_build_object('reference', v_sale.reference, 'amount_paid_kobo', v_paid),
    trim(p_reason));
end;
$$;

-- ---------------------------------------------------------------------------
-- Corrections: details only. Payments have their own records now.
-- ---------------------------------------------------------------------------
create or replace function public.admin_correct_offline_sale(p_sale_id uuid, p_changes jsonb, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sale public.offline_sales;
  v_new public.offline_sales;
  v_unknown text;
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
  if coalesce(p_changes, '{}') ?| array['payment_method', 'payment_status', 'amount_paid_kobo'] then
    raise exception 'Payments are recorded with "Record payment" (and cancelled there if entered by mistake)';
  end if;
  select k into v_unknown from jsonb_object_keys(coalesce(p_changes, '{}')) k
   where k not in ('channel', 'customer_name', 'customer_phone', 'customer_email', 'note', 'sold_at')
   limit 1;
  if v_unknown is not null then
    raise exception 'The field % cannot be corrected', v_unknown;
  end if;

  v_new := v_sale;
  if p_changes ? 'channel' then
    if not coalesce((p_changes ->> 'channel') = any (enum_range(null::public.offline_sale_channel)::text[]), false) then
      raise exception 'Choose how the sale was made';
    end if;
    v_new.channel := (p_changes ->> 'channel')::public.offline_sale_channel;
  end if;
  if p_changes ? 'customer_name' then
    v_new.customer_name := nullif(trim(p_changes ->> 'customer_name'), '');
    if v_new.customer_name is null then
      raise exception 'Enter the customer''s name';
    end if;
  end if;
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
     set channel = v_new.channel, customer_name = v_new.customer_name, customer_phone = v_new.customer_phone,
         customer_email = v_new.customer_email, note = v_new.note, sold_at = v_new.sold_at
   where id = p_sale_id;

  perform public.write_audit('offline_sale_corrected', 'offline_sales', p_sale_id::text,
    public.offline_sale_details(v_sale), public.offline_sale_details(v_new), trim(p_reason));
end;
$$;

-- ---------------------------------------------------------------------------
-- Corrects where an offline sale's stock came from: stock already taken is
-- put back at the old place and taken from the new one; allocations move.
-- ---------------------------------------------------------------------------
create function public.admin_set_offline_location(p_sale_id uuid, p_location_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sale public.offline_sales;
  v_from public.inventory_locations;
  v_to public.inventory_locations;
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
    raise exception 'A voided sale cannot be changed';
  end if;
  if exists (select 1 from public.offline_sale_returns r join public.offline_sale_items i on i.id = r.sale_item_id
              where i.sale_id = p_sale_id) then
    raise exception 'This sale has returns recorded, so its location cannot be changed';
  end if;
  select * into v_to from public.inventory_locations where id = p_location_id and is_active;
  if not found or v_to.holds_unassigned then
    raise exception 'Choose the place the stock comes from';
  end if;
  select * into v_from from public.inventory_locations where id = v_sale.location_id;
  if v_from.id = v_to.id then
    raise exception 'This sale is already supplied from %', v_to.name;
  end if;
  if char_length(coalesce(trim(p_reason), '')) < 3 then
    raise exception 'A reason is required to change where a sale was supplied from';
  end if;

  for v_move in select m.product_id, m.location_id, -sum(m.quantity_delta)::integer as taken, p.name
                  from public.inventory_movements m
                  join public.products p on p.id = m.product_id
                 where m.offline_sale_id = p_sale_id and m.location_id <> v_to.id
                 group by m.product_id, m.location_id, p.name
                having sum(m.quantity_delta) < 0
                 order by m.product_id loop
    perform public.stock_lock(v_move.product_id, v_move.location_id);
    perform public.stock_lock(v_move.product_id, v_to.id);
    if public.location_on_hand(v_move.product_id, v_to.id) < v_move.taken then
      raise exception '% has only % of % on hand', v_to.name,
        public.location_on_hand(v_move.product_id, v_to.id), v_move.name;
    end if;
    insert into public.inventory_movements (product_id, location_id, quantity_delta, reason, note, actor_id, offline_sale_id)
    values (v_move.product_id, v_move.location_id, v_move.taken, 'location_correction',
            'Offline sale ' || v_sale.reference || ' supplied from ' || v_to.name || ' instead', auth.uid(), p_sale_id),
           (v_move.product_id, v_to.id, -v_move.taken, 'location_correction',
            'Offline sale ' || v_sale.reference || ' supplied from here', auth.uid(), p_sale_id);
  end loop;
  update public.stock_reservations set location_id = v_to.id
   where offline_sale_id = p_sale_id and status = 'active';
  update public.offline_sales set location_id = v_to.id where id = p_sale_id;

  perform public.write_audit('offline_location_changed', 'offline_sales', p_sale_id::text,
    jsonb_build_object('reference', v_sale.reference, 'location_id', v_from.id, 'location_name', v_from.name),
    jsonb_build_object('reference', v_sale.reference, 'location_id', v_to.id, 'location_name', v_to.name),
    trim(p_reason));
end;
$$;

-- ---------------------------------------------------------------------------
-- Voids: reverse the sale's net stock exactly and release what was still
-- allocated. Still refused once returns exist.
-- ---------------------------------------------------------------------------
create or replace function public.admin_void_offline_sale(p_sale_id uuid, p_reason text)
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

  for v_move in select m.product_id, m.location_id, sum(m.quantity_delta)::integer as net
                  from public.inventory_movements m
                 where m.offline_sale_id = p_sale_id
                 group by m.product_id, m.location_id
                having sum(m.quantity_delta) <> 0
                 order by m.product_id loop
    perform public.stock_lock(v_move.product_id, v_move.location_id);
    insert into public.inventory_movements (product_id, location_id, quantity_delta, reason, note, actor_id, offline_sale_id)
    values (v_move.product_id, v_move.location_id, -v_move.net, 'offline_sale_return',
            'Void of offline sale ' || v_sale.reference, auth.uid(), p_sale_id);
  end loop;
  update public.stock_reservations set status = 'released'
   where offline_sale_id = p_sale_id and status = 'active';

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
-- Refund owed for returning p_quantity of a line: what the customer actually
-- paid for that quantity (the line's share of the money received), capped by
-- what has not already been promised back on earlier returns.
-- ---------------------------------------------------------------------------
create function public.offline_refund_owed(p_item public.offline_sale_items, p_quantity integer)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with s as (
    select o.amount_paid_kobo as paid, o.total_kobo as total,
           coalesce((select sum(r.refund_kobo) from public.offline_sale_returns r
                       join public.offline_sale_items i on i.id = r.sale_item_id
                      where i.sale_id = o.id), 0) as owed
      from public.offline_sales o where o.id = p_item.sale_id
  )
  select jsonb_build_object(
    'suggested_kobo', least(
       case when s.total = 0 then 0
            else round(p_quantity::numeric * p_item.unit_price_kobo * s.paid / s.total)::bigint end,
       greatest(s.paid - s.owed, 0)),
    'max_kobo', greatest(s.paid - s.owed, 0))
  from s;
$$;

create function public.admin_offline_refund_suggestion(p_sale_item_id uuid, p_quantity integer)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_item public.offline_sale_items;
begin
  if not public.has_role('order_operator') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  select * into v_item from public.offline_sale_items where id = p_sale_item_id;
  if not found then
    raise exception 'Unknown sale line';
  end if;
  return public.offline_refund_owed(v_item, greatest(coalesce(p_quantity, 0), 0));
end;
$$;

-- ---------------------------------------------------------------------------
-- Returns. Goods back (restocked or written off) and the refund owed for
-- them (default: what was paid for that quantity). With p_refund_paid the
-- refund is also recorded as paid now; otherwise it stays owed.
-- ---------------------------------------------------------------------------
drop function public.admin_return_offline_sale_item(uuid, integer, boolean, bigint, text);
create function public.admin_return_offline_sale_item(
  p_sale_item_id uuid,
  p_quantity integer,
  p_restock boolean,
  p_refund_kobo bigint,
  p_reason text,
  p_refund_paid boolean default false,
  p_refund_method text default null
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
  v_owed jsonb;
  v_refund bigint;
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
  if exists (select 1 from public.stock_reservations r where r.offline_sale_id = v_sale.id and r.status = 'active') then
    raise exception 'Some of this order''s stock has not been handed over yet, so nothing can be returned';
  end if;
  if char_length(coalesce(trim(p_reason), '')) < 3 then
    raise exception 'A reason is required for a return';
  end if;
  select coalesce(sum(quantity), 0) into v_returned from public.offline_sale_returns
   where sale_item_id = v_item.id;
  if p_quantity is null or p_quantity < 1 or v_returned + p_quantity > v_item.quantity then
    raise exception 'You can return between 1 and % of %', v_item.quantity - v_returned, v_item.product_name;
  end if;
  v_owed := public.offline_refund_owed(v_item, p_quantity);
  v_refund := coalesce(p_refund_kobo, (v_owed ->> 'suggested_kobo')::bigint);
  if v_refund < 0 then
    raise exception 'The refund cannot be negative';
  end if;
  if v_refund > (v_owed ->> 'max_kobo')::bigint then
    raise exception 'The refund is % more than the customer paid and has not already been refunded (%). Please check the amount entered.',
      public.naira(v_refund - (v_owed ->> 'max_kobo')::bigint), public.naira((v_owed ->> 'max_kobo')::bigint);
  end if;
  if coalesce(p_refund_paid, false) and v_refund > 0
     and not coalesce(p_refund_method = any (enum_range(null::public.offline_payment_method)::text[]), false) then
    raise exception 'Choose how the refund was paid';
  end if;

  insert into public.offline_sale_returns (sale_item_id, quantity, restocked, refund_kobo, reason, actor_id)
  values (v_item.id, p_quantity, coalesce(p_restock, false), v_refund, trim(p_reason), auth.uid())
  returning id into v_id;

  if coalesce(p_refund_paid, false) and v_refund > 0 then
    insert into public.offline_sale_refunds (sale_id, return_id, amount_kobo, payment_method, recorded_by)
    values (v_sale.id, v_id, v_refund, p_refund_method::public.offline_payment_method, auth.uid());
  end if;

  if coalesce(p_restock, false) then
    for v_stock in select * from public.order_stock_requirements(
                     jsonb_build_array(jsonb_build_object('product_id', v_item.product_id, 'quantity', p_quantity))) loop
      perform public.stock_lock(v_stock.product_id, v_sale.location_id);
      insert into public.inventory_movements (product_id, location_id, quantity_delta, reason, note, actor_id, offline_sale_id)
      values (v_stock.product_id, v_sale.location_id, v_stock.quantity, 'offline_sale_return',
              'Return from offline sale ' || v_sale.reference, auth.uid(), v_sale.id);
    end loop;
  end if;

  perform public.write_audit('offline_sale_return', 'offline_sales', v_sale.id::text, null,
    jsonb_build_object('reference', v_sale.reference, 'product_id', v_item.product_id,
                       'product_name', v_item.product_name, 'quantity', p_quantity,
                       'restocked', coalesce(p_restock, false), 'refund_kobo', v_refund,
                       'refund_paid', coalesce(p_refund_paid, false) and v_refund > 0),
    trim(p_reason));
  return v_id;
end;
$$;

-- Pays out (part of) a refund that is owed.
create function public.admin_record_offline_refund(
  p_sale_id uuid,
  p_amount_kobo bigint,
  p_payment_method text,
  p_reference text default null,
  p_note text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sale public.offline_sales;
  v_outstanding bigint;
  v_id uuid;
begin
  if not public.has_role('order_operator') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  select * into v_sale from public.offline_sales where id = p_sale_id for update;
  if not found then
    raise exception 'Unknown sale';
  end if;
  if not coalesce(p_payment_method = any (enum_range(null::public.offline_payment_method)::text[]), false) then
    raise exception 'Choose how the refund was paid';
  end if;
  if p_amount_kobo is null or p_amount_kobo <= 0 then
    raise exception 'Enter the amount refunded';
  end if;
  v_outstanding := coalesce((select sum(r.refund_kobo) from public.offline_sale_returns r
                               join public.offline_sale_items i on i.id = r.sale_item_id
                              where i.sale_id = p_sale_id), 0)
                 - coalesce((select sum(f.amount_kobo) from public.offline_sale_refunds f where f.sale_id = p_sale_id), 0);
  if v_outstanding <= 0 then
    raise exception 'No refund is owed on this order. Record a return first.';
  end if;
  if p_amount_kobo > v_outstanding then
    raise exception 'That is % more than the refund still owed (%). Please check the amount entered.',
      public.naira(p_amount_kobo - v_outstanding), public.naira(v_outstanding);
  end if;
  insert into public.offline_sale_refunds (sale_id, amount_kobo, payment_method, reference, note, recorded_by)
  values (p_sale_id, p_amount_kobo, p_payment_method::public.offline_payment_method,
          nullif(trim(coalesce(p_reference, '')), ''), nullif(trim(coalesce(p_note, '')), ''), auth.uid())
  returning id into v_id;
  perform public.write_audit('offline_refund_recorded', 'offline_sales', p_sale_id::text, null,
    jsonb_build_object('reference', v_sale.reference, 'amount_kobo', p_amount_kobo,
                       'payment_method', p_payment_method, 'refund_id', v_id),
    nullif(trim(coalesce(p_note, '')), ''));
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Lists and detail
-- ---------------------------------------------------------------------------
-- Internal: the money and goods figures behind an offline order's status.
create function public.offline_sale_figures(p_sale_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'sold_quantity', (select coalesce(sum(i.quantity), 0) from public.offline_sale_items i where i.sale_id = p_sale_id),
    'returned_quantity', (select coalesce(sum(r.quantity), 0) from public.offline_sale_returns r
                            join public.offline_sale_items i on i.id = r.sale_item_id where i.sale_id = p_sale_id),
    'refund_owed_kobo', (select coalesce(sum(r.refund_kobo), 0) from public.offline_sale_returns r
                           join public.offline_sale_items i on i.id = r.sale_item_id where i.sale_id = p_sale_id),
    'refunded_kobo', (select coalesce(sum(f.amount_kobo), 0) from public.offline_sale_refunds f where f.sale_id = p_sale_id),
    'waiting_stock', (select coalesce(sum(r.quantity), 0) from public.stock_reservations r
                        where r.offline_sale_id = p_sale_id and r.status = 'active'));
$$;

drop function public.admin_offline_sales(text, integer);
create function public.admin_offline_sales(
  p_search text default null,
  p_limit integer default 50,
  p_open_only boolean default false
)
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
          'amount_paid_kobo', s.amount_paid_kobo, 'fulfilment_status', s.fulfilment_status,
          'status', s.status, 'customer_name', s.customer_name, 'location_name', l.name,
          'items', (select string_agg(i.quantity || ' × ' || i.product_name
                                      || coalesce(' (' || (select string_agg(o ->> 'value_label', ', ')
                                                             from jsonb_array_elements(i.selected_options) o) || ')', ''),
                                      ', ' order by i.product_name)
                      from public.offline_sale_items i where i.sale_id = s.id))
          || public.offline_sale_figures(s.id) as r
          from public.offline_sales s
          join public.inventory_locations l on l.id = s.location_id
         where (p_search is null or trim(p_search) = ''
                or s.reference ilike '%' || trim(p_search) || '%'
                or s.customer_name ilike '%' || trim(p_search) || '%'
                or s.customer_phone ilike '%' || trim(p_search) || '%')
           and (not coalesce(p_open_only, false)
                or (s.status = 'completed'
                    and (s.fulfilment_status <> 'completed' or s.payment_status <> 'paid'
                         or exists (select 1 from public.stock_reservations r
                                     where r.offline_sale_id = s.id and r.status = 'active')
                         or (public.offline_sale_figures(s.id) ->> 'refund_owed_kobo')::bigint
                            > (public.offline_sale_figures(s.id) ->> 'refunded_kobo')::bigint)))
         order by s.sold_at desc, s.reference desc
         limit least(greatest(coalesce(p_limit, 50), 1), 200)
      ) x
  ), '[]'::jsonb);
end;
$$;

create or replace function public.admin_offline_sale(p_sale_id uuid)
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
  select to_jsonb(s) || public.offline_sale_figures(s.id) || jsonb_build_object(
      'location_name', l.name,
      'location_holds_unassigned', l.holds_unassigned,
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
      'payments', coalesce((
        select jsonb_agg(to_jsonb(p) || jsonb_build_object('recorded_by_email', u.email) order by p.received_at, p.created_at)
          from public.offline_sale_payments p
          left join auth.users u on u.id = p.recorded_by
         where p.sale_id = s.id), '[]'::jsonb),
      'refunds', coalesce((
        select jsonb_agg(to_jsonb(f) || jsonb_build_object('recorded_by_email', u.email) order by f.refunded_at)
          from public.offline_sale_refunds f
          left join auth.users u on u.id = f.recorded_by
         where f.sale_id = s.id), '[]'::jsonb),
      'waiting', coalesce((
        select jsonb_agg(jsonb_build_object('product_name', p.name, 'quantity', r.quantity,
                         'location_name', rl.name,
                         'on_hand', public.location_on_hand(r.product_id, r.location_id)) order by p.name)
          from public.stock_reservations r
          join public.products p on p.id = r.product_id
          join public.inventory_locations rl on rl.id = r.location_id
         where r.offline_sale_id = s.id and r.status = 'active'), '[]'::jsonb),
      'movements', coalesce((
        select jsonb_agg(jsonb_build_object('id', m.id, 'product_name', p.name,
                         'quantity_delta', m.quantity_delta, 'reason', m.reason,
                         'location_name', ml.name, 'created_at', m.created_at) order by m.id)
          from public.inventory_movements m
          join public.products p on p.id = m.product_id
          join public.inventory_locations ml on ml.id = m.location_id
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

-- ---------------------------------------------------------------------------
-- Access
-- ---------------------------------------------------------------------------
alter table public.offline_sale_payments enable row level security;
alter table public.offline_sale_refunds enable row level security;
create policy offline_sale_payments_read on public.offline_sale_payments
  for select to authenticated
  using (public.has_role('order_operator') or public.has_role('finance_operator'));
create policy offline_sale_refunds_read on public.offline_sale_refunds
  for select to authenticated
  using (public.has_role('order_operator') or public.has_role('finance_operator'));
grant select, insert, update, delete on public.offline_sale_payments, public.offline_sale_refunds
  to anon, authenticated, service_role;

revoke execute on function public.naira(bigint) from public, anon, authenticated;
revoke execute on function public.offline_payment_guard() from public, anon, authenticated;
revoke execute on function public.offline_issue_stock(uuid) from public, anon, authenticated;
revoke execute on function public.offline_refund_owed(public.offline_sale_items, integer) from public, anon, authenticated;
revoke execute on function public.offline_sale_figures(uuid) from public, anon, authenticated;

revoke execute on function public.admin_record_offline_payment(uuid, bigint, text, text, text) from public, anon;
revoke execute on function public.admin_void_offline_payment(uuid, text) from public, anon;
revoke execute on function public.admin_set_offline_location(uuid, uuid, text) from public, anon;
revoke execute on function public.admin_offline_refund_suggestion(uuid, integer) from public, anon;
revoke execute on function public.admin_return_offline_sale_item(uuid, integer, boolean, bigint, text, boolean, text) from public, anon;
revoke execute on function public.admin_record_offline_refund(uuid, bigint, text, text, text) from public, anon;
revoke execute on function public.admin_offline_sales(text, integer, boolean) from public, anon;
grant execute on function public.admin_record_offline_payment(uuid, bigint, text, text, text) to authenticated;
grant execute on function public.admin_void_offline_payment(uuid, text) to authenticated;
grant execute on function public.admin_set_offline_location(uuid, uuid, text) to authenticated;
grant execute on function public.admin_offline_refund_suggestion(uuid, integer) to authenticated;
grant execute on function public.admin_return_offline_sale_item(uuid, integer, boolean, bigint, text, boolean, text) to authenticated;
grant execute on function public.admin_record_offline_refund(uuid, bigint, text, text, text) to authenticated;
grant execute on function public.admin_offline_sales(text, integer, boolean) to authenticated;
