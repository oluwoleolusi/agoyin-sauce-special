-- Gift Service at checkout (written 2026-12-19)
--
-- A retail customer can tick "Gift Service" at checkout: a flat fee per order
-- (app setting gift_service_fee_kobo, ₦8,000 to start) for gift packaging and
-- a personalised card with an optional message. Any location; never
-- wholesale; always paid online (Pay on Delivery is refused here, not only in
-- the browser). The fee is set by the server, stored on the order
-- (orders.gift_fee_kobo) and included in the total Paystack charges. Delivery
-- and gift charges stay separate. Staff can mark an offline order as a gift
-- and record its recipient and message.

-- 1. The fee on the order
alter table public.orders
  add column gift_fee_kobo bigint not null default 0 check (gift_fee_kobo >= 0);
alter table public.orders drop constraint orders_total_matches;
alter table public.orders add constraint orders_total_matches
  check (total_kobo = subtotal_kobo - discount_kobo + delivery_fee_kobo + gift_fee_kobo);

insert into public.app_settings (key, value, description, approval_status) values
  ('gift_service_fee_kobo', '800000'::jsonb,
   'Gift Service: flat charge per retail order for gift packaging and a personalised card (kobo).', 'confirmed')
on conflict (key) do nothing;

-- 2. Gift details: the card message is optional.
do $$
declare
  v_name text;
begin
  select c.conname into v_name from pg_constraint c
   where c.conrelid = 'public.order_gift_details'::regclass and c.contype = 'c'
     and pg_get_constraintdef(c.oid) like '%message IS NOT NULL%message_help%';
  if v_name is not null then
    execute format('alter table public.order_gift_details drop constraint %I', v_name);
  end if;
end;
$$;

-- 3. Quote: adds the fee and refuses Pay on Delivery and wholesale for gifts.
--    A gift is {"gift": true} (quote) or a gift details object (order).
create or replace function public.compute_quote(p jsonb, p_customer_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_quote jsonb := public.compute_quote_core(p, p_customer_id);
  v_errors jsonb;
  v_fee bigint;
begin
  if not coalesce(jsonb_typeof(p -> 'gift') = 'object' or p -> 'gift' = 'true'::jsonb, false) then
    return v_quote || jsonb_build_object('gift_fee_kobo', 0);
  end if;
  v_errors := coalesce(v_quote -> 'errors', '[]'::jsonb);
  if v_quote ->> 'pricing_context' is distinct from 'retail' then
    v_errors := v_errors || jsonb_build_object('code', 'gift_retail_only',
      'message', 'The Gift Service is available on retail orders only.');
  end if;
  if p ->> 'payment_method' = 'pay_on_delivery' then
    v_errors := v_errors || jsonb_build_object('code', 'gift_requires_online_payment', 'field', 'payment_method',
      'message', 'Gift orders are paid online. Choose Pay online with Paystack.');
  end if;
  v_fee := greatest(coalesce((public.setting('gift_service_fee_kobo') #>> '{}')::bigint, 800000), 0);
  return v_quote || jsonb_build_object(
    'gift_fee_kobo', v_fee,
    'total_kobo', case when v_quote ->> 'total_kobo' is not null
                       then (v_quote ->> 'total_kobo')::bigint + v_fee end,
    'payment_options', coalesce(v_quote -> 'payment_options', '{}'::jsonb)
                       || jsonb_build_object('pay_on_delivery', false, 'pay_on_delivery_reason', 'gift_order'),
    'errors', v_errors,
    'ok', jsonb_array_length(v_errors) = 0);
end;
$$;
revoke execute on function public.compute_quote(jsonb, uuid) from public, anon, authenticated;

-- 4. Order creation: the stored order carries the quote's gift fee.
create or replace function public.create_order_core(p jsonb, p_customer_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key text := p ->> 'idempotency_key';
  v_existing public.orders;
  v_quote jsonb;
  v_name text := trim(coalesce(p #>> '{contact,name}', ''));
  v_email text := lower(trim(coalesce(p #>> '{contact,email}', '')));
  v_phone text := public.normalise_ng_phone(p #>> '{contact,phone}');
  v_line1 text := trim(coalesce(p #>> '{delivery,address_line1}', ''));
  v_line2 text := nullif(trim(coalesce(p #>> '{delivery,address_line2}', '')), '');
  v_notes text := nullif(trim(coalesce(p #>> '{delivery,notes}', '')), '');
  v_terminal text := nullif(trim(coalesce(p #>> '{delivery,waybill_terminal}', '')), '');
  v_method public.payment_method;
  v_stock record;
  v_errors jsonb := '[]'::jsonb;
  v_order public.orders;
  v_line jsonb;
  v_location uuid;
  v_level integer;
  v_rule public.commission_rules;
  v_snapshot jsonb;
  v_visitor uuid;
  v_commission_ok boolean;
  v_minutes integer := coalesce((public.setting('checkout_reservation_minutes') #>> '{}')::integer, 60);
begin
  if v_key is null or v_key !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
    return jsonb_build_object('ok', false, 'errors', jsonb_build_array(
      jsonb_build_object('code', 'invalid_request', 'message', 'Missing checkout key.')));
  end if;
  v_key := lower(v_key);

  select * into v_existing from public.orders where idempotency_key = v_key;
  if found then
    return jsonb_build_object('ok', true, 'duplicate', true, 'order_id', v_existing.id,
      'order_number', v_existing.order_number, 'total_kobo', v_existing.total_kobo,
      'payment_method', v_existing.payment_method, 'status', v_existing.status, 'email', v_existing.email);
  end if;

  if coalesce(p ->> 'visitor_id', '') ~ '^[0-9a-fA-F-]{36}$' then
    v_visitor := (p ->> 'visitor_id')::uuid;
  end if;

  -- Contact and address validation
  if char_length(v_name) not between 2 and 120 then
    v_errors := v_errors || jsonb_build_object('code', 'invalid_name', 'field', 'contact.name', 'message', 'Enter your name.');
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 254 then
    v_errors := v_errors || jsonb_build_object('code', 'invalid_email', 'field', 'contact.email', 'message', 'Enter a valid email address.');
  end if;
  if v_phone is null then
    v_errors := v_errors || jsonb_build_object('code', 'invalid_phone', 'field', 'contact.phone', 'message', 'Enter a valid Nigerian phone number.');
  end if;
  if char_length(v_line1) not between 3 and 200 then
    v_errors := v_errors || jsonb_build_object('code', 'invalid_address', 'field', 'delivery.address_line1', 'message', 'Enter your delivery address.');
  end if;
  if char_length(coalesce(v_line2, '')) > 200 or char_length(coalesce(v_notes, '')) > 500 then
    v_errors := v_errors || jsonb_build_object('code', 'invalid_address', 'field', 'delivery', 'message', 'Address details are too long.');
  end if;

  perform public.release_expired_reservations();
  v_quote := public.compute_quote(jsonb_set(p, '{phone}', to_jsonb(coalesce(v_phone, ''))), p_customer_id);
  v_errors := v_errors || (v_quote -> 'errors');

  -- Waybill delivery goes to a terminal the customer chooses.
  if v_quote #>> '{delivery,method}' = 'waybill' then
    if v_terminal is null or char_length(v_terminal) not between 2 and 200 then
      v_errors := v_errors || jsonb_build_object('code', 'invalid_terminal', 'field', 'delivery.waybill_terminal',
        'message', 'Enter the waybill terminal or park where you will collect your order.');
    end if;
  else
    v_terminal := null;
  end if;

  if jsonb_array_length(v_errors) > 0 then
    return jsonb_build_object('ok', false, 'errors', v_errors);
  end if;

  v_method := (p ->> 'payment_method')::public.payment_method;
  v_location := (v_quote #>> '{delivery,fulfilment_location_id}')::uuid;

  -- Lock tracked products at the fulfilment location and re-check stock so
  -- concurrent checkouts cannot oversell.
  -- Bundles lock and reserve their components (order_stock_requirements);
  -- locks are taken in product-id order to avoid deadlocks.
  for v_stock in select * from public.order_stock_requirements(v_quote -> 'lines') loop
    if v_location is null then
      return jsonb_build_object('ok', false, 'errors', jsonb_build_array(jsonb_build_object(
        'code', 'insufficient_stock', 'message', 'Stock location is not configured for this destination.')));
    end if;
    perform pg_advisory_xact_lock(hashtextextended(v_stock.product_id::text || v_location::text, 0));
    if public.available_stock(v_stock.product_id, v_location) < v_stock.quantity then
      return jsonb_build_object('ok', false, 'errors', jsonb_build_array(jsonb_build_object(
        'code', 'insufficient_stock', 'product_id', v_stock.product_id,
        'message', format('%s has just sold out at the requested quantity.', v_stock.name))));
    end if;
  end loop;

  insert into public.orders (
    customer_id, idempotency_key, access_token_hash, contact_name, email, phone_e164,
    address_line1, address_line2, area, state, delivery_notes, waybill_terminal,
    delivery_zone_id, delivery_snapshot, fulfilment_location_id,
    payment_method, status, payment_status, pod_collection_status,
    subtotal_kobo, discount_kobo, delivery_fee_kobo, gift_fee_kobo, total_kobo, pricing_context, business_quote_id)
  values (
    p_customer_id, v_key, public.sha256_hex(v_key), v_name, v_email, v_phone,
    v_line1, v_line2, trim(p #>> '{delivery,area}'), trim(p #>> '{delivery,state}'), v_notes, v_terminal,
    (v_quote #>> '{delivery,zone_id}')::uuid,
    (v_quote -> 'delivery') - 'fulfilment_location_id' || jsonb_build_object('production', v_quote -> 'production'),
    v_location,
    v_method,
    case when v_method = 'paystack' then 'pending_payment'::public.order_status else 'processing'::public.order_status end,
    'unpaid',
    case when v_method = 'pay_on_delivery' then 'pending'::public.pod_collection_status
         else 'not_applicable'::public.pod_collection_status end,
    (v_quote ->> 'subtotal_kobo')::bigint, (v_quote ->> 'discount_kobo')::bigint,
    (v_quote ->> 'delivery_fee_kobo')::bigint, coalesce((v_quote ->> 'gift_fee_kobo')::bigint, 0),
    (v_quote ->> 'total_kobo')::bigint,
    v_quote ->> 'pricing_context', (v_quote ->> 'quote_id')::uuid)
  returning * into v_order;

  -- A quotation becomes exactly one order (row lock: concurrent attempts fail).
  if v_order.business_quote_id is not null then
    update public.business_quotes set status = 'ordered'
     where id = v_order.business_quote_id and status = 'accepted';
    if not found then
      raise exception 'This quotation has already been ordered';
    end if;
  end if;

  v_level := public.attribute_order(v_order.id, p_customer_id, v_visitor, p ->> 'referral_code', v_email, v_phone);

  -- Wholesale orders are attributed like any other order, but earn commission
  -- only once the owner approves it (wholesale_affiliate_commission_enabled).
  v_commission_ok := v_order.pricing_context = 'retail'
    or coalesce((public.setting('wholesale_affiliate_commission_enabled') #>> '{}')::boolean, false);

  for v_line in select * from jsonb_array_elements(v_quote -> 'lines') loop
    v_snapshot := null;
    if v_level is not null then
      select * into v_rule from public.commission_rules r
       where r.product_id = (v_line ->> 'product_id')::uuid and r.affiliate_level = v_level and r.valid_to is null;
      v_snapshot := jsonb_build_object(
        'affiliate_level', v_level,
        'commission_rule_id', v_rule.id,
        'amount_kobo_per_unit', coalesce(v_rule.amount_kobo_per_unit, 0),
        'is_enabled', coalesce(v_rule.is_enabled, false) and v_commission_ok,
        'pricing_context', v_order.pricing_context,
        'approval_status', v_rule.approval_status,
        'eligible_units', (v_line ->> 'quantity')::integer,
        'estimated_commission_kobo',
          case when coalesce(v_rule.is_enabled, false) and v_commission_ok
               then v_rule.amount_kobo_per_unit * (v_line ->> 'quantity')::integer else 0 end);
    end if;

    insert into public.order_items (
      order_id, product_id, sku, product_name, product_kind, unit_label, unit_price_kobo, quantity,
      line_subtotal_kobo, discount_kobo, line_total_kobo, price_source,
      production_lead_time_min_days, production_lead_time_max_days, selected_options, option_key,
      commission_rule_snapshot)
    values (
      v_order.id, (v_line ->> 'product_id')::uuid, v_line ->> 'sku', v_line ->> 'name',
      (v_line ->> 'kind')::public.product_kind, v_line ->> 'unit_label',
      (v_line ->> 'unit_price_kobo')::bigint, (v_line ->> 'quantity')::integer,
      (v_line ->> 'line_subtotal_kobo')::bigint, (v_line ->> 'discount_kobo')::bigint,
      (v_line ->> 'line_total_kobo')::bigint, v_line ->> 'price_source',
      (v_line ->> 'production_lead_time_min_days')::integer, (v_line ->> 'production_lead_time_max_days')::integer,
      coalesce(v_line -> 'options', '[]'::jsonb), coalesce(v_line ->> 'option_key', ''),
      v_snapshot);
  end loop;

  -- One reservation per tracked product, bundles expanded to components.
  -- Online payment: held for checkout_reservation_minutes, committed when the
  -- payment is verified. Pay on Delivery: held until dispatch (no expiry).
  insert into public.stock_reservations (order_id, product_id, location_id, quantity, expires_at)
  select v_order.id, r.product_id, v_location, r.quantity,
         case when v_method = 'paystack' then now() + make_interval(mins => v_minutes) end
    from public.order_stock_requirements(v_quote -> 'lines') r;

  insert into public.order_status_history (order_id, from_status, to_status, actor_id, actor_type, reason)
  values (v_order.id, null, v_order.status, p_customer_id,
          case when p_customer_id is null then 'system' else 'customer' end, 'Order placed');

  if coalesce((p ->> 'marketing_opt_in')::boolean, false) then
    insert into public.marketing_subscriptions (channel, address, customer_id, status, source, consented_at)
    values ('email', v_email, p_customer_id, 'subscribed', 'checkout', now())
    on conflict (channel, address) do update
      set status = 'subscribed', consented_at = now(), unsubscribed_at = null,
          customer_id = coalesce(public.marketing_subscriptions.customer_id, excluded.customer_id);
  end if;

  insert into public.notification_events (event_type, category, order_id, recipient, payload, idempotency_key)
  values ('order_placed', 'transactional', v_order.id, v_email,
          jsonb_build_object('order_number', v_order.order_number), 'order_placed:' || v_order.id);

  return jsonb_build_object('ok', true, 'duplicate', false, 'order_id', v_order.id,
    'order_number', v_order.order_number, 'total_kobo', v_order.total_kobo,
    'payment_method', v_order.payment_method, 'status', v_order.status, 'email', v_order.email);
end;
$$;
-- create_order: gift details for any retail order that asks for the Gift
-- Service (validated here; the card message is optional).
create or replace function public.create_order(p jsonb, p_customer_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
  v_has_gift boolean := coalesce(jsonb_typeof(p -> 'gift') = 'object', false);
  v_gift jsonb := case when jsonb_typeof(p -> 'gift') = 'object' then p -> 'gift' else '{}'::jsonb end;
  v_errors jsonb := '[]'::jsonb;
  v_to text := v_gift ->> 'deliver_to';
  v_recipient text := nullif(trim(coalesce(v_gift ->> 'recipient_name', '')), '');
  v_rphone text := public.normalise_ng_phone(coalesce(v_gift ->> 'recipient_phone', ''));
  v_sender text := nullif(trim(coalesce(v_gift ->> 'sender_name', '')), '');
  v_message text := nullif(trim(coalesce(v_gift ->> 'message', '')), '');
  v_help boolean := coalesce((v_gift ->> 'message_help') = 'true', false);
  v_rel text := nullif(trim(coalesce(v_gift ->> 'help_relationship', '')), '');
  v_hmsg text := nullif(trim(coalesce(v_gift ->> 'help_message', '')), '');
  v_occ text := nullif(trim(coalesce(v_gift ->> 'help_occasion', '')), '');
begin
  if v_has_gift then
    if v_to is null or v_to not in ('recipient', 'sender') then
      v_errors := v_errors || jsonb_build_object('code', 'gift_invalid', 'field', 'gift.deliver_to',
        'message', 'Choose who the gift should be delivered to.');
    end if;
    if char_length(coalesce(v_recipient, '')) not between 2 and 120 then
      v_errors := v_errors || jsonb_build_object('code', 'gift_invalid', 'field', 'gift.recipient_name',
        'message', 'Enter the recipient''s full name.');
    end if;
    if v_to = 'recipient' and v_rphone is null then
      v_errors := v_errors || jsonb_build_object('code', 'gift_invalid', 'field', 'gift.recipient_phone',
        'message', 'Enter the recipient''s Nigerian phone number.');
    end if;
    if char_length(coalesce(v_sender, '')) not between 1 and 120 then
      v_errors := v_errors || jsonb_build_object('code', 'gift_invalid', 'field', 'gift.sender_name',
        'message', 'Enter the name the gift is from.');
    end if;
    if char_length(coalesce(v_message, '')) > 600 then
      v_errors := v_errors || jsonb_build_object('code', 'gift_invalid', 'field', 'gift.message',
        'message', 'The card message can be up to 600 characters.');
    end if;
    if v_help and (char_length(coalesce(v_rel, '')) not between 2 and 200
                   or char_length(coalesce(v_hmsg, '')) not between 3 and 1000
                   or char_length(coalesce(v_occ, '')) > 300) then
      v_errors := v_errors || jsonb_build_object('code', 'gift_invalid', 'field', 'gift.help',
        'message', 'Tell us who the recipient is and what you would like the message to say.');
    end if;
    if jsonb_array_length(v_errors) > 0 then
      return jsonb_build_object('ok', false, 'errors', v_errors);
    end if;
  end if;

  v_result := public.create_order_core(p, p_customer_id);
  if coalesce((v_result ->> 'ok')::boolean, false) then
    if v_has_gift and not coalesce((v_result ->> 'duplicate')::boolean, false) then
      insert into public.order_gift_details (
        order_id, deliver_to, recipient_name, recipient_phone_e164, sender_name, message,
        message_help, help_relationship, help_message, help_occasion)
      values ((v_result ->> 'order_id')::uuid, v_to, v_recipient,
              case when v_to = 'recipient' then v_rphone end, v_sender, v_message,
              v_help, case when v_help then v_rel end, case when v_help then v_hmsg end,
              case when v_help then v_occ end);
    end if;
    if coalesce(p ->> 'cart_id', '') ~* '^[0-9a-f-]{36}$' and (v_result ->> 'order_id') is not null then
      begin
        update public.carts set converted_at = coalesce(converted_at, now()),
               converted_order_id = coalesce(converted_order_id, (v_result ->> 'order_id')::uuid),
               stage = 'submitted'
         where id = (p ->> 'cart_id')::uuid
           and (customer_id is null or customer_id is not distinct from p_customer_id);
      exception when others then
        null; -- never affects the order
      end;
    end if;
  else
    perform public.record_unfulfilled_attempt(p, p_customer_id, v_result -> 'errors', true);
  end if;
  return v_result;
end;
$$;

-- 5. Customer confirmation and emails show the fee and the gift details.
create or replace function public.get_order_summary(p_order_number text, p_token text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'order_number', o.order_number,
    'status', o.status,
    'payment_method', o.payment_method,
    'payment_status', o.payment_status,
    'contact_name', o.contact_name,
    'email', o.email,
    'phone_e164', o.phone_e164,
    'address_line1', o.address_line1,
    'address_line2', o.address_line2,
    'area', o.area,
    'state', o.state,
    'waybill_terminal', o.waybill_terminal,
    'delivery', o.delivery_snapshot - 'zone_id',
    'subtotal_kobo', o.subtotal_kobo,
    'discount_kobo', o.discount_kobo,
    'delivery_fee_kobo', o.delivery_fee_kobo,
    'gift_fee_kobo', o.gift_fee_kobo,
    'total_kobo', o.total_kobo,
    'created_at', o.created_at,
    'items', (select jsonb_agg(jsonb_build_object(
                'name', oi.product_name, 'sku', oi.sku, 'unit_label', oi.unit_label,
                'unit_price_kobo', oi.unit_price_kobo, 'quantity', oi.quantity,
                'line_total_kobo', oi.line_total_kobo,
                'options', oi.selected_options,
                'image_path', oi.image_path,
                'production_lead_time_min_days', oi.production_lead_time_min_days,
                'production_lead_time_max_days', oi.production_lead_time_max_days) order by oi.created_at)
              from public.order_items oi where oi.order_id = o.id),
    -- The customer's own words; no recipient phone (they typed it).
    'gift', (select jsonb_build_object('deliver_to', g.deliver_to, 'recipient_name', g.recipient_name,
               'sender_name', g.sender_name, 'message', g.message, 'message_help', g.message_help)
             from public.order_gift_details g where g.order_id = o.id))
  from public.orders o
  where o.order_number = p_order_number
    and p_token is not null
    and o.access_token_hash = public.sha256_hex(lower(p_token));
$$;

create or replace function public.order_details_for_notification(p_order_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'order_number', o.order_number,
    'created_at', o.created_at,
    'status', o.status,
    'payment_method', o.payment_method,
    'payment_status', o.payment_status,
    'needs_attention', o.needs_attention,
    'contact_name', o.contact_name,
    'email', o.email,
    'phone_e164', o.phone_e164,
    'address_line1', o.address_line1,
    'address_line2', o.address_line2,
    'area', o.area,
    'state', o.state,
    'waybill_terminal', o.waybill_terminal,
    'delivery_notes', o.delivery_notes,
    'delivery', o.delivery_snapshot - 'zone_id',
    'subtotal_kobo', o.subtotal_kobo,
    'discount_kobo', o.discount_kobo,
    'delivery_fee_kobo', o.delivery_fee_kobo,
    'gift_fee_kobo', o.gift_fee_kobo,
    'total_kobo', o.total_kobo,
    'items', (select jsonb_agg(jsonb_build_object(
                'name', oi.product_name, 'unit_label', oi.unit_label, 'quantity', oi.quantity,
                'line_total_kobo', oi.line_total_kobo, 'options', oi.selected_options)
                order by oi.created_at)
              from public.order_items oi where oi.order_id = o.id),
    'gift', (select jsonb_build_object(
               'deliver_to', g.deliver_to,
               'recipient_name', g.recipient_name,
               'recipient_phone_e164', g.recipient_phone_e164,
               'sender_name', g.sender_name,
               'message', g.message,
               'message_help', g.message_help,
               'help_relationship', g.help_relationship,
               'help_message', g.help_message,
               'help_occasion', g.help_occasion)
             from public.order_gift_details g where g.order_id = o.id))
  from public.orders o
  where o.id = p_order_id;
$$;

-- 6. Offline orders recorded as gifts (staff-only, like the sale itself).
create table public.offline_sale_gift_details (
  sale_id uuid primary key references public.offline_sales (id) on delete restrict,
  recipient_name text not null check (char_length(recipient_name) between 2 and 120),
  recipient_phone_e164 text check (recipient_phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  message text check (char_length(message) between 1 and 600),
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.offline_sale_gift_details enable row level security;
create policy offline_sale_gift_details_staff_read on public.offline_sale_gift_details
  for select to authenticated using (public.has_role('order_operator') or public.has_role('finance_operator'));
grant select, insert, update, delete on public.offline_sale_gift_details to anon, authenticated, service_role;

-- Marks an offline sale as a gift (or, with no recipient name, not a gift).
create function public.admin_set_offline_gift(p_sale_id uuid, p_recipient_name text, p_recipient_phone text, p_message text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := nullif(trim(coalesce(p_recipient_name, '')), '');
  v_phone text := nullif(trim(coalesce(p_recipient_phone, '')), '');
  v_e164 text;
  v_message text := nullif(trim(coalesce(p_message, '')), '');
  v_before jsonb;
begin
  if not public.has_role('order_operator') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  if not exists (select 1 from public.offline_sales where id = p_sale_id) then
    raise exception 'Unknown sale';
  end if;
  select to_jsonb(g) - 'updated_by' into v_before from public.offline_sale_gift_details g where g.sale_id = p_sale_id;
  if v_name is null then
    delete from public.offline_sale_gift_details where sale_id = p_sale_id;
  else
    if char_length(v_name) not between 2 and 120 then
      raise exception 'Enter the recipient''s name';
    end if;
    if v_phone is not null then
      v_e164 := public.normalise_ng_phone(v_phone);
      if v_e164 is null then
        raise exception 'Enter a valid Nigerian phone number for the recipient, or leave it empty';
      end if;
    end if;
    if char_length(coalesce(v_message, '')) > 600 then
      raise exception 'The card message can be up to 600 characters';
    end if;
    insert into public.offline_sale_gift_details (sale_id, recipient_name, recipient_phone_e164, message, updated_by)
    values (p_sale_id, v_name, v_e164, v_message, auth.uid())
    on conflict (sale_id) do update
      set recipient_name = excluded.recipient_name, recipient_phone_e164 = excluded.recipient_phone_e164,
          message = excluded.message, updated_by = excluded.updated_by, updated_at = now();
  end if;
  perform public.write_audit('offline_gift_changed', 'offline_sales', p_sale_id::text, v_before,
    case when v_name is null then null
         else jsonb_build_object('recipient_name', v_name, 'recipient_phone_e164', v_e164, 'message', v_message) end,
    null);
end;
$$;
revoke execute on function public.admin_set_offline_gift(uuid, text, text, text) from public, anon;
grant execute on function public.admin_set_offline_gift(uuid, text, text, text) to authenticated;
