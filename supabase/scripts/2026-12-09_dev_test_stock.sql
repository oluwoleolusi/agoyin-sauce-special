-- ⚠️ RETIRED 2026-12-09: wvuhqfafhytcdixvjzwy is now the PRODUCTION project (D75).
-- DO NOT RUN. Kept only as a record of what was run during development.
-- DEVELOPMENT ONLY (wvuhqfafhytcdixvjzwy): labelled test stock for launch
-- testing. Never run against production; production stock is entered by the
-- owner from a real count. Adds stock only where the balance is zero.
insert into public.inventory_movements (product_id, location_id, quantity_delta, reason, note)
select p.id, l.id, q.qty, 'restock', 'DEV TEST STOCK (development only, not for production)'
  from (values ('SAUCE-800G', 20), ('OIL-1L', 10)) q(sku, qty)
  join public.products p on p.sku = q.sku
  join public.inventory_locations l on l.code = 'lagos_mainland'
 where public.location_on_hand(p.id, l.id) = 0;
select p.sku, l.code, public.location_on_hand(p.id, l.id) as on_hand
  from public.products p cross join public.inventory_locations l
 where p.track_inventory and l.code = 'lagos_mainland' order by 1;
