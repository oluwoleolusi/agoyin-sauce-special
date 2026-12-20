-- End of the Christmas 2026 campaign (written 2026-12-19)
--
-- 1. The three Christmas Gift Set products are removed. Production had no
--    order, offline sale, stock or review rows for them (checked 2026-12-19);
--    should one exist anywhere, that product is only hidden and made
--    unpurchasable instead, so history is never lost. Their images, options
--    and bundle components go with them (on delete cascade).
-- 2. Every remaining campaign offer is switched off. The table, its audit
--    history and the 'campaign' price source on past order lines are kept.
-- 3. price_line goes back to retail or wholesale prices only.
-- 4. delivery_methods_for: the campaign wrapper (waybill above 8 kg for offer
--    orders) is dropped and the original function takes its name back.
-- 5. compute_quote: the campaign rules (free delivery, gift-set checks) are
--    removed; it is a plain pass-through until the Gift Service migration.
-- Delivery zones, rates, weight bands and settings are not touched (they were
-- never changed by the campaign).

-- 1. Gift Set products
do $$
declare
  v_product record;
begin
  delete from public.campaign_offers o
   using public.products p
   where p.id = o.product_id and p.sku like 'GIFT-%';
  for v_product in select id, sku from public.products where sku like 'GIFT-%' loop
    begin
      delete from public.products where id = v_product.id;
    exception when foreign_key_violation then
      update public.products set is_active = false, is_available = false where id = v_product.id;
      raise notice 'Product % is referenced by history: hidden instead of deleted', v_product.sku;
    end;
  end loop;
end;
$$;

-- 2. Offers
update public.campaign_offers set is_active = false where is_active;

-- 3. Pricing: retail or wholesale only.
create or replace function public.price_line(
  p_product public.products,
  p_quantity integer,
  p_context text,
  p_tier_quantity integer default null
)
returns table (unit_price_kobo bigint, discount_kobo bigint, price_source text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_code text;
  v_discount bigint;
begin
  if p_context = 'retail' then
    return query select p_product.unit_price_kobo, 0::bigint, 'retail'::text;
    return;
  end if;
  if p_context <> 'wholesale' then
    raise exception 'Pricing context % is not available', p_context;
  end if;
  select c.code into v_code from public.wholesale_categories c
   where c.product_id = p_product.id and c.is_enabled;
  if v_code is null then
    raise exception '% is not sold wholesale', p_product.name;
  end if;
  v_discount := public.wholesale_discount_per_unit(v_code, coalesce(p_tier_quantity, p_quantity));
  if v_discount >= p_product.unit_price_kobo then
    raise exception 'The wholesale discount for % is not below its retail price', p_product.name;
  end if;
  return query select p_product.unit_price_kobo, v_discount * p_quantity, 'wholesale'::text;
end;
$$;

-- 4. Delivery methods: the original function again (privileges travel with it).
drop function public.delivery_methods_for(text, text, integer);
alter function public.delivery_methods_for_core(text, text, integer) rename to delivery_methods_for;

-- 5. Quote: no campaign rules.
create or replace function public.compute_quote(p jsonb, p_customer_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  return public.compute_quote_core(p, p_customer_id);
end;
$$;
revoke execute on function public.compute_quote(jsonb, uuid) from public, anon, authenticated;
