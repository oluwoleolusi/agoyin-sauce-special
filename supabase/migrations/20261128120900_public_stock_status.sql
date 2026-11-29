-- =============================================================================
-- Stock indicators. Bundles hold no stock of their own: a bundle is available
-- when every stock-tracked component is available, in the quantity the bundle
-- needs, at the same location (owner decision: component-based inventory).
-- =============================================================================

-- Public: only whether a product can be bought now, never quantities or
-- locations. Products that are not stock-tracked (and bundles with no tracked
-- components) are not listed and are treated as available.
create function public.public_stock_status()
returns table (product_id uuid, in_stock boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select p.id,
         coalesce(bool_or(public.available_stock(p.id, l.id) > 0), false)
  from public.products p
  cross join public.inventory_locations l
  where p.is_active and p.track_inventory and l.is_active
  group by p.id
  union all
  select b.id,
         coalesce(bool_or(not exists (
           select 1 from public.bundle_components c
             join public.products cp on cp.id = c.component_product_id
            where c.bundle_product_id = b.id and cp.track_inventory
              and public.available_stock(cp.id, l.id) < c.quantity)), false)
  from public.products b
  cross join public.inventory_locations l
  where b.is_active and b.kind = 'bundle' and l.is_active
    and exists (select 1 from public.bundle_components c
                  join public.products cp on cp.id = c.component_product_id
                 where c.bundle_product_id = b.id and cp.track_inventory)
  group by b.id;
$$;

-- Staff: how many of each bundle could be sold from each location right now,
-- and which component limits it. Calculated, never stored.
create function public.admin_bundle_availability()
returns table (
  bundle_id uuid,
  bundle_name text,
  location_id uuid,
  location_code text,
  sellable integer,
  limited_by text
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
  select b.id, b.name, l.id, l.code,
         min(greatest(public.available_stock(cp.id, l.id), 0) / c.quantity)::integer,
         (array_agg(cp.name order by greatest(public.available_stock(cp.id, l.id), 0) / c.quantity, cp.name))[1]
    from public.products b
    join public.bundle_components c on c.bundle_product_id = b.id
    join public.products cp on cp.id = c.component_product_id and cp.track_inventory
   cross join public.inventory_locations l
   where b.kind = 'bundle' and l.is_active
   group by b.id, b.name, l.id, l.code
   order by b.name, l.code;
end;
$$;

revoke execute on function public.admin_bundle_availability() from public, anon;
