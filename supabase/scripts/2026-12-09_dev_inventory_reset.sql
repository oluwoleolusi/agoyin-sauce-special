-- ⚠️ RETIRED 2026-12-09: wvuhqfafhytcdixvjzwy is now the PRODUCTION project (D75).
-- DO NOT RUN. Kept only as a record of what was run during development.
-- One-off, DEVELOPMENT ONLY (wvuhqfafhytcdixvjzwy), 2026-12-09.
-- Pre-launch: no real stock is tracked yet, so every non-zero balance is
-- brought to zero with a correcting movement and an audit entry. History is
-- kept: nothing is deleted or rewritten. Safe to re-run (zero balances are
-- left alone). Never run against production.
with balances as (
  select m.product_id, m.location_id, sum(m.quantity_delta)::integer as on_hand
    from public.inventory_movements m
   group by m.product_id, m.location_id
  having sum(m.quantity_delta) <> 0
),
moved as (
  insert into public.inventory_movements (product_id, location_id, quantity_delta, reason, note)
  select b.product_id, b.location_id, -b.on_hand, 'correction', 'Pre-launch testing: inventory reset'
    from balances b
  returning id, product_id, location_id, quantity_delta
)
insert into public.admin_audit_log (actor_id, action, entity_type, entity_id, before_data, after_data, reason)
select null, 'stock_adjustment', 'inventory_movements', mv.id::text,
       jsonb_build_object('on_hand', -mv.quantity_delta),
       jsonb_build_object('product_id', mv.product_id, 'product_name', p.name, 'location_id', mv.location_id,
                          'location_name', l.name, 'quantity_delta', mv.quantity_delta, 'on_hand', 0,
                          'reason', 'correction'),
       'Pre-launch testing: inventory reset'
  from moved mv
  join public.products p on p.id = mv.product_id
  join public.inventory_locations l on l.id = mv.location_id;

select l.code, p.sku, sum(m.quantity_delta)::integer as on_hand
  from public.inventory_movements m
  join public.inventory_locations l on l.id = m.location_id
  join public.products p on p.id = m.product_id
 group by 1, 2 order by 1, 2;
