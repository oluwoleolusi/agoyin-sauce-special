-- =============================================================================
-- Trusted business logic: quoting, order creation, referral capture and
-- attribution, payment application, order status workflow.
--
-- Public (anon/authenticated) entry points:
--   quote_order, capture_referral, get_order_summary, list_delivery_options,
--   record_consent
-- Service-role only (called from Edge Functions):
--   create_order, create_payment_attempt, set_payment_authorization,
--   record_payment_event, mark_payment_event_processed, apply_paystack_verification
-- Staff (role-checked inside):
--   admin_update_order_status, admin_record_pod_collection, admin_adjust_stock,
--   admin_set_rate_band, admin_remove_rate_band, admin_set_pod_restriction, admin_create_affiliate
-- =============================================================================

create function public.sha256_hex(input text)
returns text
language sql
immutable
set search_path = ''
as $$
  select encode(sha256(convert_to(input, 'UTF8')), 'hex');
$$;

-- ---------------------------------------------------------------------------
-- Pricing of a single line. The only place retail unit prices are applied.
-- Wholesale (Phase 3) adds a branch here keyed on p_context.
-- ---------------------------------------------------------------------------
create function public.price_line(p_product public.products, p_quantity integer, p_context text)
returns table (unit_price_kobo bigint, discount_kobo bigint, price_source text)
language plpgsql
stable
set search_path = ''
as $$
begin
  if p_context <> 'retail' then
    raise exception 'Pricing context % is not available', p_context;
  end if;
  return query select p_product.unit_price_kobo, 0::bigint, 'retail'::text;
end;
$$;

-- ---------------------------------------------------------------------------
-- Stock needed by a set of quote lines, per stock-tracked product. A bundle
-- holds no stock of its own: it needs its components (component quantity x
-- bundle quantity), so selling a bundle draws down the individual products
-- and selling an individual product reduces what bundles can be sold.
-- ---------------------------------------------------------------------------
create function public.order_stock_requirements(p_lines jsonb)
returns table (product_id uuid, name text, quantity integer)
language sql
stable
security definer
set search_path = ''
as $$
  with req as (
    select (l ->> 'product_id')::uuid as pid, (l ->> 'quantity')::integer as qty
      from jsonb_array_elements(p_lines) l
    union all
    select c.component_product_id, c.quantity * (l ->> 'quantity')::integer
      from jsonb_array_elements(p_lines) l
      join public.bundle_components c on c.bundle_product_id = (l ->> 'product_id')::uuid
  )
  select p.id, p.name, sum(r.qty)::integer
    from req r
    join public.products p on p.id = r.pid
   where p.track_inventory
   group by p.id, p.name
   order by p.id;
$$;

-- Estimated shipping weight (grams) of p_quantity units of a product, from
-- stated product weights (packaging ignored). Bundles are the sum of their
-- components. null = some weight is not recorded.
create function public.estimated_weight_grams(p_product_id uuid, p_quantity integer)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p.kind = 'bundle' then (
      select case when count(*) = 0 or bool_or(cp.shipping_weight_grams is null) then null
                  else sum(cp.shipping_weight_grams::bigint * c.quantity) end
        from public.bundle_components c
        join public.products cp on cp.id = c.component_product_id
       where c.bundle_product_id = p.id) * p_quantity
    else p.shipping_weight_grams::bigint * p_quantity
  end
  from public.products p
  where p.id = p_product_id;
$$;

-- ---------------------------------------------------------------------------
-- compute_quote: validates a cart + destination + payment method and returns
-- authoritative prices. Never trusts client prices (none are accepted).
-- Input:
--   { "items": [{"product_id": uuid, "quantity": int, "options": {"bean_type": "drum"}}],
--     "delivery": {"state": text, "area": text, "method": "doorstep" | "waybill" (optional
--                  when only one method is available)},
--     "payment_method": "paystack" | "pay_on_delivery",
--     "phone": text }
-- ---------------------------------------------------------------------------
create function public.compute_quote(p jsonb, p_customer_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_errors jsonb := '[]'::jsonb;
  v_lines jsonb := '[]'::jsonb;
  v_item jsonb;
  v_product public.products;
  v_qty_num numeric;
  v_qty integer;
  v_price record;
  v_subtotal bigint := 0;
  v_discount bigint := 0;
  v_seen text[] := '{}';
  v_pid uuid;
  v_given jsonb;
  v_opt record;
  v_val record;
  v_selected jsonb;
  v_option_key text;
  v_option_error boolean;
  v_stock record;
  v_delivery record;
  v_state text := nullif(trim(p #>> '{delivery,state}'), '');
  v_area text := nullif(trim(p #>> '{delivery,area}'), '');
  v_method text := coalesce(p ->> 'payment_method', 'paystack');
  v_phone text := public.normalise_ng_phone(coalesce(p ->> 'phone', p #>> '{contact,phone}'));
  v_pod record;
  v_fee bigint;
  v_has_custom boolean := false;
  v_lead_min integer;
  v_lead_max integer;
  v_available integer;
  v_pod_blocked_by text;
  v_weight bigint := 0;
  v_weight_unknown boolean := false;
  v_line_weight bigint;
  v_requested text := nullif(trim(p #>> '{delivery,method}'), '');
  v_svc record;
  v_methods jsonb := '[]'::jsonb;
  v_serviceable integer := 0;
  v_quote_reason text;
begin
  -- Give the delivery records their shape (all fields null) before any use.
  select * into v_delivery from public.delivery_methods_for(null, null, null) where false;
  select * into v_svc from public.delivery_methods_for(null, null, null) where false;

  if jsonb_typeof(p -> 'items') is distinct from 'array' or jsonb_array_length(p -> 'items') = 0 then
    v_errors := v_errors || jsonb_build_object('code', 'cart_empty', 'message', 'Your cart is empty.');
  elsif jsonb_array_length(p -> 'items') > 50 then
    v_errors := v_errors || jsonb_build_object('code', 'cart_too_large', 'message', 'Too many cart lines.');
  else
    for v_item in select * from jsonb_array_elements(p -> 'items') loop
      if coalesce(v_item ->> 'product_id', '') !~ '^[0-9a-fA-F-]{36}$' then
        v_errors := v_errors || jsonb_build_object('code', 'invalid_product', 'message', 'Unknown product.');
        continue;
      end if;
      v_pid := (v_item ->> 'product_id')::uuid;

      select * into v_product from public.products where id = v_pid;
      if not found or not v_product.is_active then
        v_errors := v_errors || jsonb_build_object('code', 'invalid_product', 'product_id', v_pid,
          'message', 'This product is not available.');
        continue;
      end if;
      if not v_product.is_available then
        v_errors := v_errors || jsonb_build_object('code', 'unavailable', 'product_id', v_pid,
          'message', v_product.name || ' is currently unavailable.');
        continue;
      end if;

      -- Quantity must be a JSON integer (no fractions, no strings).
      if jsonb_typeof(v_item -> 'quantity') is distinct from 'number' then
        v_errors := v_errors || jsonb_build_object('code', 'invalid_quantity', 'product_id', v_pid,
          'message', 'Quantity must be a whole number.');
        continue;
      end if;
      v_qty_num := (v_item ->> 'quantity')::numeric;
      if v_qty_num <> trunc(v_qty_num) or v_qty_num < 1 or v_qty_num > 100000 then
        v_errors := v_errors || jsonb_build_object('code', 'invalid_quantity', 'product_id', v_pid,
          'message', 'Quantity must be a whole number.');
        continue;
      end if;
      v_qty := v_qty_num::integer;

      if v_qty < v_product.min_quantity then
        v_errors := v_errors || jsonb_build_object('code', 'below_minimum', 'product_id', v_pid,
          'minimum', v_product.min_quantity,
          'message', format('Minimum order for %s is %s %s.', v_product.name, v_product.min_quantity,
                            case when v_product.unit_label = 'litre' then 'litres' else 'items' end));
        continue;
      end if;
      if (v_qty - v_product.min_quantity) % v_product.quantity_step <> 0 then
        v_errors := v_errors || jsonb_build_object('code', 'invalid_step', 'product_id', v_pid,
          'message', format('%s must be ordered in steps of %s.', v_product.name, v_product.quantity_step));
        continue;
      end if;
      if v_product.max_quantity is not null and v_qty > v_product.max_quantity then
        v_errors := v_errors || jsonb_build_object('code', 'above_maximum', 'product_id', v_pid,
          'maximum', v_product.max_quantity,
          'message', format('Maximum order for %s is %s.', v_product.name, v_product.max_quantity));
        continue;
      end if;

      -- Options: every required option needs an active value; unknown options
      -- or values are rejected. The canonical key keeps lines distinct.
      v_given := coalesce(v_item -> 'options', '{}'::jsonb);
      if jsonb_typeof(v_given) is distinct from 'object' then
        v_errors := v_errors || jsonb_build_object('code', 'invalid_option', 'product_id', v_pid,
          'message', 'Invalid product options.');
        continue;
      end if;
      v_selected := '[]'::jsonb;
      v_option_key := '';
      v_option_error := false;
      for v_opt in select o.* from public.product_options o where o.product_id = v_pid order by o.code loop
        if coalesce(v_given ->> v_opt.code, '') = '' then
          if v_opt.is_required then
            v_errors := v_errors || jsonb_build_object('code', 'option_required', 'product_id', v_pid,
              'option', v_opt.code,
              'message', format('Choose a %s for %s.', lower(v_opt.label), v_product.name));
            v_option_error := true;
          end if;
          continue;
        end if;
        select v.* into v_val from public.product_option_values v
         where v.option_id = v_opt.id and v.code = v_given ->> v_opt.code and v.is_active;
        if not found then
          v_errors := v_errors || jsonb_build_object('code', 'invalid_option', 'product_id', v_pid,
            'option', v_opt.code,
            'message', format('That %s is not available for %s.', lower(v_opt.label), v_product.name));
          v_option_error := true;
          continue;
        end if;
        v_selected := v_selected || jsonb_build_object('code', v_opt.code, 'label', v_opt.label,
          'value', v_val.code, 'value_label', v_val.label);
        v_option_key := v_option_key || case when v_option_key = '' then '' else ';' end
          || v_opt.code || '=' || v_val.code;
      end loop;
      if exists (select 1 from jsonb_object_keys(v_given) k
                  where not exists (select 1 from public.product_options o
                                     where o.product_id = v_pid and o.code = k)) then
        v_errors := v_errors || jsonb_build_object('code', 'invalid_option', 'product_id', v_pid,
          'message', format('%s has no such option.', v_product.name));
        v_option_error := true;
      end if;
      if v_option_error then
        continue;
      end if;

      if (v_pid::text || '|' || v_option_key) = any (v_seen) then
        v_errors := v_errors || jsonb_build_object('code', 'duplicate_line', 'product_id', v_pid,
          'message', 'A product appears more than once.');
        continue;
      end if;
      v_seen := v_seen || (v_pid::text || '|' || v_option_key);

      select * into v_price from public.price_line(v_product, v_qty, 'retail');
      v_line_weight := public.estimated_weight_grams(v_product.id, v_qty);
      if v_line_weight is null then
        v_weight_unknown := true;
      else
        v_weight := v_weight + v_line_weight;
      end if;

      v_lines := v_lines || jsonb_build_object(
        'product_id', v_product.id,
        'sku', v_product.sku,
        'name', v_product.name,
        'kind', v_product.kind,
        'unit_label', v_product.unit_label,
        'unit_price_kobo', v_price.unit_price_kobo,
        'quantity', v_qty,
        'line_subtotal_kobo', v_price.unit_price_kobo * v_qty,
        'discount_kobo', v_price.discount_kobo,
        'line_total_kobo', v_price.unit_price_kobo * v_qty - v_price.discount_kobo,
        'price_source', v_price.price_source,
        'track_inventory', v_product.track_inventory,
        'production_lead_time_min_days', v_product.production_lead_time_min_days,
        'production_lead_time_max_days', v_product.production_lead_time_max_days,
        'options', v_selected,
        'option_key', v_option_key,
        'estimated_weight_grams', v_line_weight
      );
      if not v_product.pod_allowed and v_pod_blocked_by is null then
        v_pod_blocked_by := v_product.name;
      end if;
      v_subtotal := v_subtotal + v_price.unit_price_kobo * v_qty;
      v_discount := v_discount + v_price.discount_kobo;

      if v_product.production_lead_time_max_days is not null then
        v_has_custom := true;
        v_lead_min := greatest(coalesce(v_lead_min, 0), v_product.production_lead_time_min_days);
        v_lead_max := greatest(coalesce(v_lead_max, 0), v_product.production_lead_time_max_days);
      end if;
    end loop;
  end if;

  -- Delivery
  if v_state is null or v_area is null then
    v_errors := v_errors || jsonb_build_object('code', 'delivery_required',
      'message', 'Choose a delivery state and area.');
  else
    -- The rate table prices each enabled method for the estimated weight.
    for v_svc in
      select * from public.delivery_methods_for(v_state, v_area,
        case when v_weight_unknown then null else least(v_weight, 2147483647)::integer end)
    loop
      v_methods := v_methods || jsonb_build_object(
        'method', v_svc.method, 'status', v_svc.status, 'reason', v_svc.reason,
        'fee_kobo', v_svc.fee_kobo, 'transit_min', v_svc.transit_min, 'transit_max', v_svc.transit_max,
        'transit_unit', v_svc.transit_unit, 'max_weight_grams', v_svc.max_weight_grams);
      if v_svc.status = 'serviceable' then
        v_serviceable := v_serviceable + 1;
        if v_svc.method = v_requested or (v_requested is null and v_serviceable = 1) then
          v_delivery := v_svc;
        end if;
      elsif v_quote_reason is null or v_svc.reason = 'over_max_weight' then
        v_quote_reason := v_svc.reason;
      end if;
    end loop;

    if jsonb_array_length(v_methods) = 0 then
      v_errors := v_errors || jsonb_build_object('code', 'delivery_not_available_online',
        'status', 'quote_required', 'reason', 'not_priced_online',
        'message', 'We cannot price delivery to this location online yet. Please contact us for a delivery quote.');
    elsif v_requested is not null and not (v_methods @> jsonb_build_array(jsonb_build_object('method', v_requested))) then
      v_errors := v_errors || jsonb_build_object('code', 'invalid_delivery_method',
        'field', 'delivery.method', 'message', 'That delivery method is not available for this address.');
    elsif v_requested is null and v_serviceable > 1 then
      select * into v_delivery from public.delivery_methods_for(null, null, null) where false;
      v_errors := v_errors || jsonb_build_object('code', 'delivery_method_required',
        'field', 'delivery.method', 'message', 'Choose a delivery method.');
    elsif v_delivery.method is null then
      v_errors := v_errors || jsonb_build_object('code', 'delivery_not_available_online',
        'status', 'quote_required', 'reason', coalesce(v_quote_reason, 'no_rate'),
        'message', case when v_quote_reason = 'over_max_weight'
          then 'This order is heavier than we can price online for this destination. Please contact us for a delivery quote.'
          else 'We cannot price delivery to this location online yet. Please contact us for a delivery quote.' end);
    else
      v_fee := v_delivery.fee_kobo;
    end if;
  end if;

  -- Stock, per stock-tracked product: bundles count against their components,
  -- and a product on several lines (different options) is summed.
  if v_delivery.fulfilment_location_id is not null then
    for v_stock in select * from public.order_stock_requirements(v_lines) loop
      v_available := public.available_stock(v_stock.product_id, v_delivery.fulfilment_location_id);
      if v_available < v_stock.quantity then
        v_errors := v_errors || jsonb_build_object('code', 'insufficient_stock',
          'product_id', v_stock.product_id, 'available', greatest(v_available, 0),
          'message', case when v_available <= 0
            then format('%s is out of stock.', v_stock.name)
            else format('Only %s of %s available for this order (bundles include it).',
                        v_available, v_stock.name) end);
      end if;
    end loop;
  end if;

  -- Payment method + POD eligibility
  select * into v_pod from public.pod_eligibility(
    case when v_delivery.status = 'serviceable' then v_delivery.pod_enabled else false end,
    p_customer_id, v_phone);
  if v_pod.eligible and v_pod_blocked_by is not null then
    select false as eligible, 'product_not_eligible'::text as reason into v_pod;
  end if;

  if v_method not in ('paystack', 'pay_on_delivery') then
    v_errors := v_errors || jsonb_build_object('code', 'invalid_payment_method', 'message', 'Choose a payment method.');
  elsif v_method = 'pay_on_delivery' and not v_pod.eligible then
    v_errors := v_errors || jsonb_build_object('code', 'pod_not_available', 'reason', v_pod.reason,
      'message', 'Pay on Delivery is not available for this order. Please pay online.');
  end if;

  return jsonb_build_object(
    'ok', jsonb_array_length(v_errors) = 0,
    'errors', v_errors,
    'lines', v_lines,
    'subtotal_kobo', v_subtotal,
    'discount_kobo', v_discount,
    'delivery', case when v_delivery.status is null then null else jsonb_build_object(
      'status', v_delivery.status,
      'zone_id', v_delivery.zone_id,
      'zone_code', v_delivery.zone_code,
      'zone_name', v_delivery.zone_name,
      'fee_kobo', v_fee,
      'requires_confirmation', v_delivery.requires_confirmation,
      'fulfilment_location_id', v_delivery.fulfilment_location_id,
      'method', v_delivery.method,
      'transit_min', v_delivery.transit_min,
      'transit_max', v_delivery.transit_max,
      'transit_unit', v_delivery.transit_unit,
      'estimated_weight_grams', case when v_weight_unknown then null else v_weight end) end,
    'delivery_methods', v_methods,
    -- Estimated from stated product weights; not a courier-measured weight.
    'estimated_weight_grams', case when v_weight_unknown then null else v_weight end,
    'delivery_fee_kobo', v_fee,
    'total_kobo', case when v_fee is null then null else v_subtotal - v_discount + v_fee end,
    'production', case when v_has_custom then jsonb_build_object(
      'min_working_days', v_lead_min, 'max_working_days', v_lead_max) end,
    'payment_options', jsonb_build_object(
      'paystack', true,
      'pay_on_delivery', v_pod.eligible,
      'pay_on_delivery_reason', v_pod.reason)
  );
end;
$$;

-- Public quote: identical validation, without internal identifiers.
create function public.quote_order(p jsonb)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_quote jsonb := public.compute_quote(p, auth.uid());
begin
  if v_quote -> 'delivery' is not null and v_quote -> 'delivery' <> 'null'::jsonb then
    v_quote := jsonb_set(v_quote, '{delivery}',
      (v_quote -> 'delivery') - 'zone_id' - 'fulfilment_location_id');
  end if;
  return v_quote;
end;
$$;

-- ---------------------------------------------------------------------------
-- Referral capture (public). First valid touch wins within the window.
-- ---------------------------------------------------------------------------
create function public.attribution_window()
returns interval
language sql
stable
security definer
set search_path = ''
as $$
  select make_interval(days => coalesce((public.setting('attribution_window_days') #>> '{}')::integer, 30));
$$;

create function public.capture_referral(p_code text, p_visitor_id uuid, p_landing_path text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text := upper(trim(coalesce(p_code, '')));
  v_affiliate public.affiliate_profiles;
  v_existing public.customer_attributions;
  v_customer uuid := auth.uid();
  v_expires timestamptz := now() + public.attribution_window();
  v_event public.attribution_event_type;
  v_result_expires timestamptz;
begin
  if p_visitor_id is null or v_code !~ '^[A-Z0-9][A-Z0-9_-]{2,31}$' then
    return jsonb_build_object('status', 'invalid');
  end if;

  select a.* into v_affiliate
    from public.referral_codes rc
    join public.affiliate_profiles a on a.id = rc.affiliate_id
   where rc.code = v_code and rc.is_active and a.status = 'active';
  if not found then
    return jsonb_build_object('status', 'invalid');
  end if;

  if v_customer is not null and v_customer = v_affiliate.user_id then
    return jsonb_build_object('status', 'ignored_self_referral');
  end if;

  select * into v_existing from public.customer_attributions where visitor_id = p_visitor_id for update;

  if found and v_existing.expires_at > now() then
    v_event := 'click_kept_existing';
    v_result_expires := v_existing.expires_at;
  elsif found then
    update public.customer_attributions
       set affiliate_id = v_affiliate.id, referral_code = v_code,
           first_touch_at = now(), expires_at = v_expires
     where id = v_existing.id;
    v_event := 'click_replaced_expired';
    v_result_expires := v_expires;
  else
    insert into public.customer_attributions (visitor_id, affiliate_id, referral_code, first_touch_at, expires_at)
    values (p_visitor_id, v_affiliate.id, v_code, now(), v_expires);
    v_event := 'click_attributed';
    v_result_expires := v_expires;
  end if;

  -- Signed-in visitors also get a customer-level first touch.
  if v_customer is not null then
    insert into public.customer_attributions (customer_id, affiliate_id, referral_code, first_touch_at, expires_at)
    values (v_customer, v_affiliate.id, v_code, now(), v_expires)
    on conflict (customer_id) do update
      set affiliate_id = excluded.affiliate_id, referral_code = excluded.referral_code,
          first_touch_at = excluded.first_touch_at, expires_at = excluded.expires_at
      where public.customer_attributions.expires_at <= now();
  end if;

  -- Throttle duplicate audit events for repeated clicks of the same link.
  if not exists (
    select 1 from public.attribution_events e
     where e.visitor_id = p_visitor_id and e.referral_code = v_code
       and e.created_at > now() - interval '1 hour'
  ) then
    insert into public.attribution_events (event_type, affiliate_id, referral_code, visitor_id, customer_id, landing_path)
    values (v_event, v_affiliate.id, v_code, p_visitor_id, v_customer, left(p_landing_path, 500));
  end if;

  return jsonb_build_object(
    'status', case when v_event = 'click_kept_existing' then 'kept_existing' else 'attributed' end,
    'expires_at', v_result_expires);
end;
$$;

-- ---------------------------------------------------------------------------
-- Order attribution (internal). Writes the immutable snapshot.
-- Returns the affiliate level when eligible for commission, else null.
-- ---------------------------------------------------------------------------
create function public.attribute_order(
  p_order_id uuid,
  p_customer_id uuid,
  p_visitor_id uuid,
  p_checkout_code text,
  p_email text,
  p_phone_e164 text
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_candidate record;
  v_affiliate public.affiliate_profiles;
  v_affiliate_email text;
  v_affiliate_phone text;
  v_outcome public.order_attribution_outcome;
  v_code text := upper(trim(coalesce(p_checkout_code, '')));
  v_window interval := public.attribution_window();
  v_policy jsonb;
begin
  v_policy := jsonb_build_object(
    'model', coalesce(public.setting('attribution_model') #>> '{}', 'first_touch'),
    'window_days', extract(day from v_window)::integer,
    'approval_status', (select s.approval_status from public.app_settings s where s.key = 'attribution_window_days'));

  -- 1. Earliest unexpired stored first touch (customer or visitor record).
  select ca.affiliate_id, ca.referral_code, ca.first_touch_at, ca.expires_at,
         case when ca.customer_id is not null and ca.customer_id = p_customer_id
              then 'customer_record' else 'visitor_record' end as source
    into v_candidate
    from public.customer_attributions ca
   where ((p_customer_id is not null and ca.customer_id = p_customer_id)
       or (p_visitor_id is not null and ca.visitor_id = p_visitor_id))
     and ca.expires_at > now()
   order by ca.first_touch_at asc
   limit 1;

  -- 2. Otherwise a valid referral code supplied at checkout counts as a touch now.
  if v_candidate.affiliate_id is null and v_code ~ '^[A-Z0-9][A-Z0-9_-]{2,31}$' then
    select rc.affiliate_id, rc.code as referral_code, now() as first_touch_at,
           now() + v_window as expires_at, 'checkout_code'::text as source
      into v_candidate
      from public.referral_codes rc
     where rc.code = v_code and rc.is_active;
  end if;

  -- 3. Otherwise record an expired attribution (not eligible) if one exists.
  if v_candidate.affiliate_id is null then
    select ca.affiliate_id, ca.referral_code, ca.first_touch_at, ca.expires_at,
           case when ca.customer_id is not null and ca.customer_id = p_customer_id
                then 'customer_record' else 'visitor_record' end as source
      into v_candidate
      from public.customer_attributions ca
     where (p_customer_id is not null and ca.customer_id = p_customer_id)
        or (p_visitor_id is not null and ca.visitor_id = p_visitor_id)
     order by ca.first_touch_at asc
     limit 1;
    if v_candidate.affiliate_id is null then
      return null; -- no attribution at all
    end if;
  end if;

  select * into v_affiliate from public.affiliate_profiles where id = v_candidate.affiliate_id;
  select lower(u.email) into v_affiliate_email from auth.users u where u.id = v_affiliate.user_id;
  select pr.phone_e164 into v_affiliate_phone from public.profiles pr where pr.id = v_affiliate.user_id;

  if v_candidate.expires_at <= now() then
    v_outcome := 'rejected_expired';
  elsif v_affiliate.status <> 'active' then
    v_outcome := 'rejected_affiliate_inactive';
  elsif (p_customer_id is not null and p_customer_id = v_affiliate.user_id)
     or (v_affiliate_email is not null and v_affiliate_email = lower(p_email))
     or (v_affiliate_phone is not null and v_affiliate_phone = p_phone_e164) then
    v_outcome := 'rejected_self_referral';
  else
    v_outcome := 'attributed';
  end if;

  insert into public.order_attributions (
    order_id, affiliate_id, referral_code, outcome, eligible_for_commission, affiliate_level_at_order,
    source, visitor_id, first_touch_at, expires_at, policy_snapshot)
  values (
    p_order_id, v_affiliate.id, v_candidate.referral_code, v_outcome, v_outcome = 'attributed',
    v_affiliate.current_level, v_candidate.source, p_visitor_id, v_candidate.first_touch_at,
    v_candidate.expires_at, v_policy);

  insert into public.attribution_events (event_type, affiliate_id, referral_code, visitor_id, customer_id, order_id, detail)
  values (
    case when v_outcome = 'attributed' then 'order_attributed'::public.attribution_event_type
         else 'order_rejected'::public.attribution_event_type end,
    v_affiliate.id, v_candidate.referral_code, p_visitor_id, p_customer_id, p_order_id,
    jsonb_build_object('outcome', v_outcome, 'source', v_candidate.source));

  -- Persist first touch for codes entered at checkout and carry visitor
  -- attribution over to the identified customer (first touch is preserved).
  if v_outcome = 'attributed' then
    if v_candidate.source = 'checkout_code' and p_visitor_id is not null then
      insert into public.customer_attributions (visitor_id, affiliate_id, referral_code, first_touch_at, expires_at)
      values (p_visitor_id, v_affiliate.id, v_candidate.referral_code, v_candidate.first_touch_at, v_candidate.expires_at)
      on conflict (visitor_id) do nothing;
    end if;
    if p_customer_id is not null then
      insert into public.customer_attributions (customer_id, affiliate_id, referral_code, first_touch_at, expires_at)
      values (p_customer_id, v_affiliate.id, v_candidate.referral_code, v_candidate.first_touch_at, v_candidate.expires_at)
      on conflict (customer_id) do nothing;
    end if;
    return v_affiliate.current_level;
  end if;
  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- create_order (service role). One transaction: validate, price, attribute,
-- snapshot, reserve stock. Idempotent on idempotency_key.
-- The idempotency key is a client-generated UUID that also serves as the guest
-- access token (only its SHA-256 hash is stored).
-- ---------------------------------------------------------------------------
create function public.create_order(p jsonb, p_customer_id uuid default null)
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
    subtotal_kobo, discount_kobo, delivery_fee_kobo, total_kobo)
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
    (v_quote ->> 'delivery_fee_kobo')::bigint, (v_quote ->> 'total_kobo')::bigint)
  returning * into v_order;

  v_level := public.attribute_order(v_order.id, p_customer_id, v_visitor, p ->> 'referral_code', v_email, v_phone);

  for v_line in select * from jsonb_array_elements(v_quote -> 'lines') loop
    v_snapshot := null;
    if v_level is not null then
      select * into v_rule from public.commission_rules r
       where r.product_id = (v_line ->> 'product_id')::uuid and r.affiliate_level = v_level and r.valid_to is null;
      v_snapshot := jsonb_build_object(
        'affiliate_level', v_level,
        'commission_rule_id', v_rule.id,
        'amount_kobo_per_unit', coalesce(v_rule.amount_kobo_per_unit, 0),
        'is_enabled', coalesce(v_rule.is_enabled, false),
        'approval_status', v_rule.approval_status,
        'eligible_units', (v_line ->> 'quantity')::integer,
        'estimated_commission_kobo',
          case when coalesce(v_rule.is_enabled, false)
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

-- ---------------------------------------------------------------------------
-- Payments (service role)
-- ---------------------------------------------------------------------------

-- Ensures a pending Paystack order still holds its stock (re-reserving after
-- expiry when possible) and opens a new payment attempt for the order total.
create function public.create_payment_attempt(p_order_id uuid, p_reference text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  v_res public.stock_reservations;
  v_minutes integer := coalesce((public.setting('checkout_reservation_minutes') #>> '{}')::integer, 60);
begin
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    return jsonb_build_object('ok', false, 'code', 'order_not_found');
  end if;
  if v_order.payment_method <> 'paystack' or v_order.status <> 'pending_payment' or v_order.payment_status <> 'unpaid' then
    return jsonb_build_object('ok', false, 'code', 'order_not_payable');
  end if;

  perform public.release_expired_reservations();
  for v_res in select * from public.stock_reservations where order_id = p_order_id and status = 'released' loop
    perform pg_advisory_xact_lock(hashtextextended(v_res.product_id::text || v_res.location_id::text, 0));
    if public.available_stock(v_res.product_id, v_res.location_id) < v_res.quantity then
      return jsonb_build_object('ok', false, 'code', 'insufficient_stock');
    end if;
    update public.stock_reservations
       set status = 'active', expires_at = now() + make_interval(mins => v_minutes)
     where id = v_res.id;
  end loop;
  update public.stock_reservations
     set expires_at = now() + make_interval(mins => v_minutes)
   where order_id = p_order_id and status = 'active';

  insert into public.payments (order_id, reference, amount_kobo)
  values (p_order_id, p_reference, v_order.total_kobo);

  return jsonb_build_object('ok', true, 'amount_kobo', v_order.total_kobo, 'email', v_order.email,
                            'order_number', v_order.order_number, 'reference', p_reference);
end;
$$;

create function public.set_payment_authorization(p_reference text, p_authorization_url text, p_access_code text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.payments
     set authorization_url = p_authorization_url, access_code = p_access_code
   where reference = p_reference and status = 'initialized';
$$;

-- Records a provider event once. Returns:
--   'new'        first time seen: process it
--   'reprocess'  seen before but processing never completed: process again
--   'duplicate'  already processed: acknowledge and do nothing
create function public.record_payment_event(
  p_idempotency_key text,
  p_event_type text,
  p_reference text,
  p_signature_valid boolean,
  p_payload jsonb
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_processed timestamptz;
begin
  insert into public.payment_events (idempotency_key, event_type, reference, signature_valid, payload)
  values (p_idempotency_key, p_event_type, p_reference, p_signature_valid, p_payload)
  on conflict (idempotency_key) do nothing;
  if found then
    return 'new';
  end if;
  select e.processed_at into v_processed from public.payment_events e where e.idempotency_key = p_idempotency_key;
  return case when v_processed is null then 'reprocess' else 'duplicate' end;
end;
$$;

create function public.mark_payment_event_processed(p_idempotency_key text, p_outcome text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.payment_events
     set processed_at = now(), outcome = p_outcome
   where idempotency_key = p_idempotency_key and processed_at is null;
$$;

-- Commits stock for an order: active reservations become order_commit
-- movements; lines whose reservation lapsed are committed if stock allows,
-- otherwise the order is flagged for staff. Idempotent.
create function public.commit_order_stock(p_order_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_res public.stock_reservations;
  v_short boolean := false;
begin
  for v_res in select * from public.stock_reservations
                where order_id = p_order_id and status in ('active', 'released')
                order by product_id for update loop
    perform pg_advisory_xact_lock(hashtextextended(v_res.product_id::text || v_res.location_id::text, 0));
    if v_res.status = 'released'
       and public.available_stock(v_res.product_id, v_res.location_id) < v_res.quantity then
      v_short := true;
      continue;
    end if;
    insert into public.inventory_movements (product_id, location_id, quantity_delta, reason, order_id)
    values (v_res.product_id, v_res.location_id, -v_res.quantity, 'order_commit', p_order_id)
    on conflict do nothing;
    update public.stock_reservations set status = 'committed' where id = v_res.id;
  end loop;
  if v_short then
    update public.orders
       set needs_attention = concat_ws('; ', needs_attention, 'stock_shortfall')
     where id = p_order_id;
  end if;
  return not v_short;
end;
$$;

-- Applies a server-verified Paystack transaction result. Idempotent.
create function public.apply_paystack_verification(
  p_reference text,
  p_status text,
  p_amount_kobo bigint,
  p_currency text,
  p_paid_at timestamptz,
  p_channel text,
  p_gateway_response text,
  p_transaction_id text
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_payment public.payments;
  v_order public.orders;
begin
  select * into v_payment from public.payments where reference = p_reference for update;
  if not found then
    return 'unknown_reference';
  end if;
  select * into v_order from public.orders where id = v_payment.order_id for update;

  if v_payment.status = 'success' then
    return 'already_applied';
  end if;

  if p_status = 'success' then
    if p_amount_kobo is distinct from v_payment.amount_kobo
       or upper(coalesce(p_currency, '')) <> 'NGN'
       or v_payment.amount_kobo <> v_order.total_kobo then
      update public.payments
         set gateway_response = left(concat('Amount/currency mismatch: ', p_amount_kobo, ' ', p_currency), 500),
             verified_at = now()
       where id = v_payment.id;
      update public.orders set needs_attention = concat_ws('; ', needs_attention, 'payment_amount_mismatch')
       where id = v_order.id;
      return 'amount_mismatch';
    end if;

    if v_order.payment_status <> 'unpaid' then
      update public.orders set needs_attention = concat_ws('; ', needs_attention, 'duplicate_payment:' || p_reference)
       where id = v_order.id;
      update public.payments set gateway_response = 'Order already paid by another payment', verified_at = now()
       where id = v_payment.id;
      return 'order_already_paid';
    end if;

    update public.payments
       set status = 'success', paid_at = coalesce(p_paid_at, now()), verified_at = now(),
           channel = p_channel, gateway_response = left(p_gateway_response, 500),
           provider_transaction_id = p_transaction_id
     where id = v_payment.id;

    if v_order.status = 'pending_payment' then
      update public.orders set payment_status = 'paid', status = 'payment_confirmed' where id = v_order.id;
      insert into public.order_status_history (order_id, from_status, to_status, actor_type, reason)
      values (v_order.id, 'pending_payment', 'payment_confirmed', 'payment_provider',
              'Paystack payment verified: ' || p_reference);
      perform public.commit_order_stock(v_order.id);
    else
      -- e.g. order was cancelled before the payment arrived
      update public.orders
         set payment_status = 'paid',
             needs_attention = concat_ws('; ', needs_attention, 'paid_while_' || v_order.status::text)
       where id = v_order.id;
    end if;

    insert into public.notification_events (event_type, category, order_id, recipient, payload, idempotency_key)
    values ('payment_confirmed', 'transactional', v_order.id, v_order.email,
            jsonb_build_object('order_number', v_order.order_number), 'payment_confirmed:' || v_order.id)
    on conflict (idempotency_key) do nothing;
    return 'applied_success';
  end if;

  if p_status in ('failed', 'abandoned') then
    if v_payment.status = 'initialized' then
      update public.payments
         set status = p_status::public.payment_attempt_status, verified_at = now(),
             gateway_response = left(p_gateway_response, 500)
       where id = v_payment.id;
    end if;
    return 'recorded_' || p_status;
  end if;

  -- pending / ongoing / unknown: nothing to change yet
  return 'no_change';
end;
$$;

-- ---------------------------------------------------------------------------
-- Guest order lookup (public) with the token returned at checkout.
-- ---------------------------------------------------------------------------
create function public.get_order_summary(p_order_number text, p_token text)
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
    'total_kobo', o.total_kobo,
    'created_at', o.created_at,
    'items', (select jsonb_agg(jsonb_build_object(
                'name', oi.product_name, 'sku', oi.sku, 'unit_label', oi.unit_label,
                'unit_price_kobo', oi.unit_price_kobo, 'quantity', oi.quantity,
                'line_total_kobo', oi.line_total_kobo,
                'options', oi.selected_options,
                'production_lead_time_min_days', oi.production_lead_time_min_days,
                'production_lead_time_max_days', oi.production_lead_time_max_days) order by oi.created_at)
              from public.order_items oi where oi.order_id = o.id))
  from public.orders o
  where o.order_number = p_order_number
    and p_token is not null
    and o.access_token_hash = public.sha256_hex(lower(p_token));
$$;

-- Service role: resolves an order from the guest token (used to retry payment).
create function public.order_id_for_token(p_order_number text, p_token text)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select o.id from public.orders o
   where o.order_number = p_order_number
     and p_token is not null
     and o.access_token_hash = public.sha256_hex(lower(p_token));
$$;

-- ---------------------------------------------------------------------------
-- Staff order workflow
-- ---------------------------------------------------------------------------
create function public.admin_update_order_status(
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
    perform public.commit_order_stock(p_order_id); -- POD orders commit at dispatch; no-op if already committed
  elsif p_to in ('cancelled', 'refunded') and v_order.status in ('pending_payment', 'payment_confirmed', 'processing', 'ready_for_dispatch') then
    update public.stock_reservations set status = 'released' where order_id = p_order_id and status = 'active';
    insert into public.inventory_movements (product_id, location_id, quantity_delta, reason, order_id)
    select r.product_id, r.location_id, r.quantity, 'order_cancel_return', p_order_id
      from public.stock_reservations r
     where r.order_id = p_order_id and r.status = 'committed'
    on conflict do nothing;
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

create function public.admin_record_pod_collection(
  p_order_id uuid,
  p_status public.pod_collection_status,
  p_note text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
begin
  if not (public.has_role('order_operator') or public.has_role('finance_operator')) then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  if p_status not in ('collected', 'failed') then
    raise exception 'Collection status must be collected or failed';
  end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if not found or v_order.payment_method <> 'pay_on_delivery' then
    raise exception 'Not a Pay on Delivery order';
  end if;
  if v_order.status not in ('dispatched', 'delivered') then
    raise exception 'Collection can only be recorded once the order is dispatched';
  end if;
  if v_order.pod_collection_status = 'collected' then
    raise exception 'Payment already recorded as collected';
  end if;

  update public.orders
     set pod_collection_status = p_status,
         payment_status = case when p_status = 'collected' then 'paid'::public.order_payment_status else payment_status end
   where id = p_order_id;

  perform public.write_audit('pod_collection', 'orders', p_order_id::text,
    jsonb_build_object('pod_collection_status', v_order.pod_collection_status),
    jsonb_build_object('pod_collection_status', p_status), nullif(trim(p_note), ''));
end;
$$;

-- ---------------------------------------------------------------------------
-- Function privileges. Supabase grants EXECUTE to anon/authenticated by
-- default; internal and service-only functions are locked down explicitly.
-- ---------------------------------------------------------------------------
revoke execute on function public.sha256_hex(text) from public, anon, authenticated;
revoke execute on function public.price_line(public.products, integer, text) from public, anon, authenticated;
revoke execute on function public.order_stock_requirements(jsonb) from public, anon, authenticated;
revoke execute on function public.estimated_weight_grams(uuid, integer) from public, anon, authenticated;
revoke execute on function public.compute_quote(jsonb, uuid) from public, anon, authenticated;
revoke execute on function public.attribution_window() from public, anon, authenticated;
revoke execute on function public.attribute_order(uuid, uuid, uuid, text, text, text) from public, anon, authenticated;
revoke execute on function public.create_order(jsonb, uuid) from public, anon, authenticated;
revoke execute on function public.create_payment_attempt(uuid, text) from public, anon, authenticated;
revoke execute on function public.set_payment_authorization(text, text, text) from public, anon, authenticated;
revoke execute on function public.record_payment_event(text, text, text, boolean, jsonb) from public, anon, authenticated;
revoke execute on function public.mark_payment_event_processed(text, text) from public, anon, authenticated;
revoke execute on function public.commit_order_stock(uuid) from public, anon, authenticated;
revoke execute on function public.order_id_for_token(text, text) from public, anon, authenticated;
revoke execute on function public.apply_paystack_verification(text, text, bigint, text, timestamptz, text, text, text) from public, anon, authenticated;

grant execute on function public.create_order(jsonb, uuid) to service_role;
grant execute on function public.create_payment_attempt(uuid, text) to service_role;
grant execute on function public.set_payment_authorization(text, text, text) to service_role;
grant execute on function public.record_payment_event(text, text, text, boolean, jsonb) to service_role;
grant execute on function public.mark_payment_event_processed(text, text) to service_role;
grant execute on function public.apply_paystack_verification(text, text, bigint, text, timestamptz, text, text, text) to service_role;
grant execute on function public.release_expired_reservations() to service_role;
grant execute on function public.order_id_for_token(text, text) to service_role;
