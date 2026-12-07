-- Staff preview of what checkout offers for a destination: the same
-- delivery_methods_for() the quote uses, so the admin screen never re-implements
-- the precedence rules (area exception > state > category). Read-only.
create function public.admin_delivery_preview(p_state text, p_area text, p_weight_grams integer)
returns table (
  method text,
  status text,
  reason text,
  zone_name text,
  fee_kobo bigint,
  pod_enabled boolean,
  requires_confirmation boolean,
  transit_min integer,
  transit_max integer,
  transit_unit text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.has_role('order_operator') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  return query
    select m.method, m.status, m.reason, m.zone_name, m.fee_kobo, m.pod_enabled,
           m.requires_confirmation, m.transit_min, m.transit_max, m.transit_unit
      from public.delivery_methods_for(p_state, coalesce(p_area, ''), p_weight_grams) m;
end;
$$;

revoke execute on function public.admin_delivery_preview(text, text, integer) from public, anon;
grant execute on function public.admin_delivery_preview(text, text, integer) to authenticated;
