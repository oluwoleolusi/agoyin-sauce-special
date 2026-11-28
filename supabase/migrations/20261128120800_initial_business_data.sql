-- =============================================================================
-- Initial business configuration from docs/MASTER_PLAN.md, as superseded by the
-- owner's confirmations of 2026-11-28 (docs/DECISIONS.md D27–D32). This is a
-- data migration (not seed.sql) so hosted projects receive it via `db push`.
-- Everything here is editable afterwards by authorised staff.
-- Values whose owner confirmation is outstanding are flagged as such.
-- Product IDs are fixed so carts and fixtures remain stable across environments.
-- =============================================================================

insert into public.app_settings (key, value, description, approval_status) values
  ('attribution_window_days', '30',
   'Days a referral first touch remains valid (master plan 6.3: proposed default).', 'proposed'),
  ('attribution_model', '"first_touch"',
   'First valid affiliate touch wins; later links do not overwrite it (master plan 6.3: proposed).', 'proposed'),
  ('pod_restriction_matching', '"not_enforced"',
   'Whether staff-recorded POD restrictions block Pay on Delivery, and how customers are matched: '
   || '"not_enforced" (restrictions recorded only), "account", or "account_or_phone". Owner decision.',
   'pending_owner_approval'),
  ('checkout_reservation_minutes', '60',
   'Minutes stock is held for an unpaid online-payment order (engineering default).', 'proposed');

-- Inventory locations ---------------------------------------------------------
insert into public.inventory_locations (code, name) values
  ('lagos', 'Lagos'),
  ('abuja', 'Abuja');

-- Categories ------------------------------------------------------------------
insert into public.product_categories (slug, name, sort_order) values
  ('sauce', 'Sauce', 1),
  ('bundles', 'Bundles', 2),
  ('beans-and-oil', 'Beans & Oil', 3);

-- Products (prices in kobo) ---------------------------------------------------
-- Copy is limited to owner-supplied details and the owner's own Selar listings
-- (docs/SELAR_PRODUCT_RESEARCH.md). Storage, shelf-life and allergen wording is
-- left empty until confirmed (docs/OWNER_DECISIONS_REQUIRED.md).
-- The Kitchen Power offering and custom sauce by the litre are ONE product
-- (owner confirmation, superseding master plan 3.1). ID ...0007 is unused.
insert into public.products (
  id, sku, slug, name, category_id, kind, unit_price_kobo, unit_label,
  min_quantity, quantity_step, is_active, price_confirmed, bundle_contents_confirmed,
  wholesale_category, production_lead_time_min_days, production_lead_time_max_days,
  short_description, description, ingredients, preparation, sort_order)
values
  ('00000000-0000-4000-8000-000000000001', 'SAUCE-800G', 'ewa-agoyin-sauce-800g', 'Ewa Agoyin Sauce — 800g',
   (select id from public.product_categories where slug = 'sauce'), 'standard', 1253000, 'item',
   1, 1, true, true, false, 'sauce_800g', null, null,
   'Our signature Agoyin Sauce Special in an 800g jar, for beans, bread, yam, rice, plantain and more.',
   E'Enjoy the rich taste of Ewa Agoyin with our signature Agoyin Sauce Special. It is the companion for beans, bread, yam, rice, plantain and more.\n\nNet weight: 800g. Serves approximately 20–25 standard portions, depending on appetite and portion size.',
   'Chilli peppers, palm oil, onions, salt and seasoning.',
   'Heat a pan and add palm oil or Spicy Ewa Agoyin Oil. Reduce the heat to low, add the sauce, stir and heat for about one minute.',
   1),
  ('00000000-0000-4000-8000-000000000002', 'SAUCE-LITRE', 'kitchen-power-sauce-by-the-litre',
   'Kitchen Power — Ewa Agoyin Sauce by the Litre',
   (select id from public.product_categories where slug = 'sauce'), 'custom_litre', 1565000, 'litre',
   4, 1, true, false, false, 'sauce_litre', 3, 5,
   'Made-to-order Ewa Agoyin Sauce for food businesses, caterers and bulk buyers. From 4 litres, in whole litres.',
   E'A made-to-order bulk service for food businesses that need consistent, ready-to-use Agoyin Sauce: food business owners, caterers and event planners, restaurants and bukas, food vendors and bulk resellers.\n\nOrder 4 litres or more, in whole litres. This sauce is made to order, not pre-stocked: production takes 3–5 working days after payment is confirmed, and delivery starts once production is complete. Delivery time and the delivery fee are separate.',
   null, null, 2),
  ('00000000-0000-4000-8000-000000000003', 'BNDL-TASTE-OF-HOME', 'taste-of-home-bundle', 'Taste of Home Bundle',
   (select id from public.product_categories where slug = 'bundles'), 'bundle', 2038000, 'item',
   1, 1, true, true, true, null, null, null,
   'For nostalgia and comfort-food lovers: the Lagos Ewa Agoyin taste, anywhere.', null, null, null, 10),
  ('00000000-0000-4000-8000-000000000004', 'BNDL-10-MINUTE', '10-minute-survival-bundle', '10-Minute Survival Bundle',
   (select id from public.product_categories where slug = 'bundles'), 'bundle', 2194000, 'item',
   1, 1, true, true, true, null, null, null,
   'For busy professionals on the go: sauce and beans, with your choice of bean type.', null, null, null, 11),
  ('00000000-0000-4000-8000-000000000005', 'BNDL-COMPLETE', 'complete-ewa-agoyin-bundle', 'Complete Ewa Agoyin Bundle',
   (select id from public.product_categories where slug = 'bundles'), 'bundle', 2979000, 'item',
   1, 1, true, true, true, null, null, null,
   'For stress-free family breakfasts: a complete Ewa Agoyin setup for home use.', null, null, null, 12),
  ('00000000-0000-4000-8000-000000000006', 'BNDL-SAUCE-3JAR', 'ewa-agoyin-sauce-3-jar-bundle', 'Ewa Agoyin Sauce Bundle (3 Jars)',
   (select id from public.product_categories where slug = 'bundles'), 'bundle', 3561800, 'item',
   1, 1, true, true, true, null, null, null,
   'Three 800g jars for families, weekly meal planning and regular Ewa Agoyin lovers.', null, null, null, 13),
  ('00000000-0000-4000-8000-000000000008', 'BEANS-3KG', 'clean-handpicked-beans-3kg', 'Beans (Clean & Handpicked) — 3kg',
   (select id from public.product_categories where slug = 'beans-and-oil'), 'standard', 941000, 'item',
   1, 1, true, true, false, 'beans_3kg', null, null,
   'Clean, handpicked beans in a 3kg pack. Pairs with Ewa Agoyin Sauce and Spicy Ewa Agoyin Oil.', null, null, null, 20),
  ('00000000-0000-4000-8000-000000000009', 'OIL-1L', 'spicy-ewa-agoyin-oil-1-litre', 'Spicy Ewa Agoyin Oil — 1 Litre',
   (select id from public.product_categories where slug = 'beans-and-oil'), 'standard', 785000, 'item',
   1, 1, true, true, false, 'oil_1l', null, null,
   'The flavour base that gives Ewa Agoyin its signature deep, rich and spicy aroma.', null, null, null, 21);

-- Bundle contents (owner-confirmed 2026-11-28) --------------------------------
insert into public.bundle_components (bundle_product_id, component_product_id, quantity) values
  ('00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000001', 1),
  ('00000000-0000-4000-8000-000000000003', '00000000-0000-4000-8000-000000000009', 1),
  ('00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000001', 1),
  ('00000000-0000-4000-8000-000000000004', '00000000-0000-4000-8000-000000000008', 1),
  ('00000000-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000001', 1),
  ('00000000-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000008', 1),
  ('00000000-0000-4000-8000-000000000005', '00000000-0000-4000-8000-000000000009', 1),
  ('00000000-0000-4000-8000-000000000006', '00000000-0000-4000-8000-000000000001', 3);

-- Bean type: required on the two bundles that contain beans (owner-confirmed).
insert into public.product_options (product_id, code, label, is_required) values
  ('00000000-0000-4000-8000-000000000004', 'bean_type', 'Bean type', true),
  ('00000000-0000-4000-8000-000000000005', 'bean_type', 'Bean type', true);

insert into public.product_option_values (option_id, code, label, sort_order)
select o.id, v.code, v.label, v.sort_order
from public.product_options o
cross join (values ('oloyin', 'Oloyin (Honey) Beans', 1), ('drum', 'Drum Beans', 2)) v(code, label, sort_order)
where o.code = 'bean_type';

-- Product images: one owner-supplied photo per product, shipped with the site
-- under public/products/ (site-relative paths). More can be uploaded in admin.
insert into public.product_images (product_id, storage_path, alt_text, sort_order) values
  ('00000000-0000-4000-8000-000000000001', '/products/sauce-800g/sauce-800g.jpeg',
   'A hand holding a jar of Agoyin Sauce Special with a red lid', 0),
  ('00000000-0000-4000-8000-000000000002', '/products/kitchen-power/kitchen-power.jpeg',
   'A large tub of Agoyin sauce beside onions, ginger and dried chillies', 0),
  ('00000000-0000-4000-8000-000000000003', '/products/taste-of-home/taste-of-home.png',
   'A jar of Agoyin Sauce Special next to a bottle of Agoyin oil', 0),
  ('00000000-0000-4000-8000-000000000004', '/products/survival-bundle/survival-bundle.png',
   'A jar of Agoyin Sauce Special next to a 3kg pack of beans', 0),
  ('00000000-0000-4000-8000-000000000005', '/products/complete-ewa-agoyin/complete-ewa-agoyin.png',
   'A jar of Agoyin Sauce Special, a 3kg pack of beans and a bottle of Agoyin oil', 0),
  ('00000000-0000-4000-8000-000000000006', '/products/sauce-3-jar-bundle/sauce-3-jar-bundle.jpeg',
   'Three stacked jars of Agoyin Sauce Special', 0),
  ('00000000-0000-4000-8000-000000000008', '/products/beans-3kg/beans-3kg.jpeg',
   'A 3kg pack of clean, handpicked beans on a kitchen counter', 0),
  ('00000000-0000-4000-8000-000000000009', '/products/spicy-oil-1l/spicy-oil-1l.jpeg',
   'A hand holding a 1-litre bottle of spicy Agoyin oil', 0);

-- Delivery (owner-confirmed policy) --------------------------------------------
-- Lagos: doorstep, 24–48 hours, ₦5,000, Pay on Delivery for everyone.
-- Other states: waybill to the customer's chosen terminal, 3–5 working days.
insert into public.delivery_zones (code, name, description, states, is_active, pod_enabled, requires_confirmation,
  fulfilment_location_id, delivery_method, transit_min, transit_max, transit_unit, sort_order)
values
  ('lagos', 'Lagos', 'Doorstep delivery throughout Lagos.', array['Lagos'], true, true, false,
   (select id from public.inventory_locations where code = 'lagos'), 'doorstep', 24, 48, 'hours', 1),
  ('abuja', 'Abuja', 'Waybill to your chosen terminal in Abuja (FCT).', array['FCT'], true, false, false,
   (select id from public.inventory_locations where code = 'lagos'), 'waybill', 3, 5, 'working_days', 2),
  -- States are deliberately empty: which states qualify as "near Lagos" is not yet confirmed.
  ('near_lagos', 'States near Lagos', 'Waybill to your chosen terminal. Generally ₦4,000.', array[]::text[],
   false, false, true, (select id from public.inventory_locations where code = 'lagos'), 'waybill', 3, 5, 'working_days', 3),
  ('far_north', 'Far northern destinations', 'Waybill to your chosen terminal, for far northern destinations such as Kano.',
   array['Kano'], true, false, false,
   (select id from public.inventory_locations where code = 'lagos'), 'waybill', 3, 5, 'working_days', 4);

insert into public.delivery_rates (zone_id, fee_kobo)
select id, fee from (values ('lagos', 500000), ('abuja', 400000), ('near_lagos', 400000), ('far_north', 800000)) v(code, fee)
join public.delivery_zones z on z.code = v.code;

-- Mowe and Redemption Camp (Ogun State) are priced as Lagos where direct rider
-- delivery can be arranged. POD there is not assumed (owner to confirm).
insert into public.delivery_area_overrides (state, area_key, area_label, status, zone_id, pod_enabled, requires_confirmation, notes)
values
  ('Ogun', 'mowe', 'Mowe', 'serviceable', (select id from public.delivery_zones where code = 'lagos'), false, true,
   'Lagos rate where direct dispatch-rider delivery can be arranged.'),
  ('Ogun', 'redemption-camp', 'Redemption Camp', 'serviceable', (select id from public.delivery_zones where code = 'lagos'), false, true,
   'Lagos rate where direct dispatch-rider delivery can be arranged.');

-- Affiliate levels (master plan 6.1) ------------------------------------------
insert into public.affiliate_levels (level, name, min_qualifying_sales_kobo, approval_status) values
  (1, 'Level 1', 0, 'confirmed'),
  (2, 'Level 2', 12000000, 'confirmed'),
  (3, 'Level 3', 36000000, 'confirmed');

-- Commission rules (master plan 6.2), kobo per eligible unit ------------------
insert into public.commission_rules (product_id, affiliate_level, amount_kobo_per_unit, is_enabled, approval_status)
select p.id, v.level, v.amount, true, 'confirmed'
from (values
  ('SAUCE-800G', 1, 100000), ('SAUCE-800G', 2, 130000), ('SAUCE-800G', 3, 150000),
  ('SAUCE-LITRE', 1, 75000), ('SAUCE-LITRE', 2, 125000), ('SAUCE-LITRE', 3, 175000),
  ('OIL-1L', 1, 80000), ('OIL-1L', 2, 100000), ('OIL-1L', 3, 120000),
  ('BEANS-3KG', 1, 0), ('BEANS-3KG', 2, 0), ('BEANS-3KG', 3, 0)
) v(sku, level, amount)
join public.products p on p.sku = v.sku;

-- Bundle commission is outstanding: zero and disabled until approved.
insert into public.commission_rules (product_id, affiliate_level, amount_kobo_per_unit, is_enabled, approval_status)
select p.id, l.level, 0, false, 'pending_owner_approval'
from public.products p cross join public.affiliate_levels l
where p.kind = 'bundle';
