-- Kitchen Power Christmas offer correction (written 2026-12-10)
--
-- 1. The Kitchen Power offer is ₦15,000 per litre for every order of 4 litres
--    or more (the product's own 4-litre minimum still applies), not only for
--    exactly 4 litres.
-- 2. Free delivery on a Christmas offer order is nationwide, whatever the
--    weight: outside Lagos the waybill rate table stops at 8 kg, which left
--    larger Kitchen Power orders (e.g. 12 or 20 litres) needing a manual quote.
--    For a retail order containing a live offer only, the waybill is treated as
--    available above its maximum weight (its fee is waived anyway). Every other
--    order keeps the normal weight limit and fees; no delivery setting changes.

update public.campaign_offers o
   set exact_quantity = null
  from public.products p
 where p.id = o.product_id and p.sku = 'SAUCE-LITRE' and o.campaign = 'christmas_2026';

-- delivery_methods_for: kept unchanged under a new name and wrapped. Callers
-- (compute_quote_core, the admin delivery preview) call it by name.
alter function public.delivery_methods_for(text, text, integer) rename to delivery_methods_for_core;
revoke execute on function public.delivery_methods_for_core(text, text, integer) from public, anon, authenticated;

create function public.delivery_methods_for(p_state text, p_area text, p_weight_grams integer)
returns table (
  method text,
  status text,
  reason text,
  zone_id uuid,
  zone_code text,
  zone_name text,
  fee_kobo bigint,
  pod_enabled boolean,
  requires_confirmation boolean,
  fulfilment_location_id uuid,
  transit_min integer,
  transit_max integer,
  transit_unit text,
  max_weight_grams integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  r record;
  v_cap integer;
begin
  for r in select * from public.delivery_methods_for_core(p_state, p_area, p_weight_grams) loop
    -- Set only by compute_quote, for the current transaction, when the order
    -- has a live campaign offer (its delivery is free).
    if r.reason = 'over_max_weight'
       and coalesce(current_setting('agoyin.campaign_free_delivery', true), '') = 'on' then
      v_cap := coalesce(r.max_weight_grams,
        (select max(b.max_weight_grams) from public.delivery_rate_bands b
           join public.delivery_services s on s.id = b.service_id
          where s.zone_id = r.zone_id and s.method = r.method
            and b.valid_to is null and b.valid_from <= now()));
      if v_cap is not null then
        return query select * from public.delivery_methods_for_core(p_state, p_area, v_cap) c
          where c.method = r.method;
        continue;
      end if;
    end if;
    return query select r.method, r.status, r.reason, r.zone_id, r.zone_code, r.zone_name,
      r.fee_kobo, r.pod_enabled, r.requires_confirmation, r.fulfilment_location_id,
      r.transit_min, r.transit_max, r.transit_unit, r.max_weight_grams;
  end loop;
end;
$$;
revoke execute on function public.delivery_methods_for(text, text, integer) from public, anon, authenticated;

-- compute_quote: as in 20261213200000, plus the transaction-local flag above.
create or replace function public.compute_quote(p jsonb, p_customer_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_quote jsonb;
  v_errors jsonb;
  v_free boolean;
  v_gift_ended boolean;
  v_gift boolean;
  v_state text := nullif(trim(p #>> '{delivery,state}'), '');
  v_offer boolean;
begin
  -- Mirrors price_line: a retail line with a live offer gets the campaign price.
  select coalesce(nullif(p ->> 'pricing_context', ''), 'retail') = 'retail' and exists (
    select 1
      from jsonb_array_elements(case when jsonb_typeof(p -> 'items') = 'array'
                                     then p -> 'items' else '[]'::jsonb end) i
      join public.campaign_offers o on o.product_id::text = i ->> 'product_id'
     where public.campaign_offer_live(o)
       and (o.exact_quantity is null or o.exact_quantity::text = i ->> 'quantity'))
    into v_offer;
  perform set_config('agoyin.campaign_free_delivery', case when v_offer then 'on' else 'off' end, true);
  v_quote := public.compute_quote_core(p, p_customer_id);
  perform set_config('agoyin.campaign_free_delivery', 'off', true);
  v_errors := coalesce(v_quote -> 'errors', '[]'::jsonb);

  if v_quote ->> 'pricing_context' is distinct from 'retail' then
    return v_quote;
  end if;

  select coalesce(bool_or(l ->> 'price_source' = 'campaign'), false),
         coalesce(bool_or(o.offer_type = 'gift_set'), false),
         coalesce(bool_or(o.offer_type = 'gift_set' and l ->> 'price_source' <> 'campaign'), false)
    into v_free, v_gift, v_gift_ended
    from jsonb_array_elements(coalesce(v_quote -> 'lines', '[]'::jsonb)) l
    left join public.campaign_offers o on o.product_id = (l ->> 'product_id')::uuid;

  if v_gift_ended then
    v_errors := v_errors || jsonb_build_object('code', 'gift_set_unavailable',
      'message', 'The Christmas Gift Sets are not available to order at the moment.');
  end if;
  if v_gift and v_state is not null and v_state <> 'Lagos' then
    v_errors := v_errors || jsonb_build_object('code', 'gift_set_lagos_only', 'field', 'delivery.state',
      'message', 'Christmas Gift Sets are delivered within Lagos State only. Choose a Lagos address, or remove the gift set to order for delivery elsewhere.');
  end if;

  if v_free then
    v_quote := v_quote || jsonb_build_object(
      'free_delivery', true,
      'delivery_methods', (select coalesce(jsonb_agg(case when m ->> 'status' = 'serviceable'
                                then jsonb_set(m, '{fee_kobo}', '0'::jsonb) else m end), '[]'::jsonb)
                             from jsonb_array_elements(coalesce(v_quote -> 'delivery_methods', '[]'::jsonb)) m));
    if v_quote ->> 'delivery_fee_kobo' is not null then
      v_quote := v_quote || jsonb_build_object(
        'delivery_fee_kobo', 0,
        'total_kobo', (v_quote ->> 'subtotal_kobo')::bigint - (v_quote ->> 'discount_kobo')::bigint);
      v_quote := jsonb_set(v_quote, '{delivery,fee_kobo}', '0'::jsonb);
    end if;
  else
    v_quote := v_quote || jsonb_build_object('free_delivery', false);
  end if;

  return v_quote || jsonb_build_object('errors', v_errors, 'ok', jsonb_array_length(v_errors) = 0);
end;
$$;
revoke execute on function public.compute_quote(jsonb, uuid) from public, anon, authenticated;
