-- Christmas gift-set photographs, and an image in each order item's snapshot.
--
-- 1. The three GIFT-* products had no product_images row, so the cart showed
--    the branded placeholder. Each gets its campaign photograph, a site-relative
--    path shipped with the frontend (as the original product photos are).
-- 2. order_items.image_path: the product's primary image at order time, set by
--    a trigger on insert, so order confirmation, order history and admin keep
--    showing the item that was bought even if the catalogue changes later.
--    Existing order items are not changed (they stay null; the order_items
--    append-only trigger forbids updates anyway).
-- 3. get_order_summary: items also return image_path.
-- No prices, stock, components, delivery rules or campaign dates change.

insert into public.product_images (product_id, storage_path, alt_text, sort_order)
select p.id, g.path, g.alt, 0
  from (values
    ('GIFT-TASTE-OF-HOME', '/images/christmas-gifts/gift-set-taste-of-home-800.webp',
     'Taste of Home gift basket: a jar of Agoyin Sauce and a bottle of Agoyin Oil with a red bow and a Merry Christmas card'),
    ('GIFT-10-MINUTE', '/images/christmas-gifts/gift-set-10-minute-survival-800.webp',
     '10-Minute Survival gift basket: a jar of Agoyin Sauce and a 3kg bag of clean-picked beans with a red bow and a Merry Christmas card'),
    ('GIFT-COMPLETE', '/images/christmas-gifts/gift-set-complete-ewa-agoyin-800.webp',
     'Complete Ewa Agoyin gift basket: Agoyin Sauce, a 3kg bag of clean-picked beans and Agoyin Oil with a red bow and a Merry Christmas card')
  ) g(sku, path, alt)
  join public.products p on p.sku = g.sku
 where not exists (select 1 from public.product_images i where i.product_id = p.id);

alter table public.order_items
  add column image_path text check (char_length(image_path) between 1 and 500);

comment on column public.order_items.image_path is
  'Snapshot of the product''s primary image (product_images.storage_path) at order time.';

create function public.order_items_snapshot_image()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.image_path is null then
    select i.storage_path into new.image_path
      from public.product_images i
     where i.product_id = new.product_id
     order by i.sort_order, i.created_at
     limit 1;
  end if;
  return new;
end;
$$;

revoke execute on function public.order_items_snapshot_image() from public, anon, authenticated;

create trigger order_items_snapshot_image
  before insert on public.order_items
  for each row execute function public.order_items_snapshot_image();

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
              from public.order_items oi where oi.order_id = o.id))
  from public.orders o
  where o.order_number = p_order_number
    and p_token is not null
    and o.access_token_hash = public.sha256_hex(lower(p_token));
$$;
