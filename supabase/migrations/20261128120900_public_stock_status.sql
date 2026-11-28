-- =============================================================================
-- Public stock indicator. Exposes only whether a stock-tracked product has
-- any stock available, never quantities or locations.
-- =============================================================================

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
  group by p.id;
$$;
