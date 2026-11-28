-- =============================================================================
-- Delivery zones, versioned rates, area-level overrides; Pay on Delivery
-- restrictions with full history.
-- Serviceability is NOT assumed per state: a destination is only orderable
-- online if a zone/override explicitly covers it; otherwise a quote is needed.
-- =============================================================================

create table public.delivery_zones (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z][a-z0-9_]*$'),
  name text not null,
  description text,
  -- States covered by default (Nigerian state names, 'FCT' for Abuja).
  states text[] not null default '{}',
  is_active boolean not null default true,
  pod_enabled boolean not null default false,
  -- true = fee/coverage still awaiting operational confirmation.
  requires_confirmation boolean not null default false,
  fulfilment_location_id uuid references public.inventory_locations (id),
  -- How the order reaches the customer: 'doorstep' (rider to the address) or
  -- 'waybill' (interstate logistics to a terminal chosen by the customer).
  delivery_method text not null default 'waybill' check (delivery_method in ('doorstep', 'waybill')),
  -- Typical transit time after dispatch, shown to customers (not a guarantee).
  transit_min integer check (transit_min >= 0),
  transit_max integer,
  transit_unit text check (transit_unit in ('hours', 'working_days')),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint delivery_zones_transit check (
    (transit_min is null and transit_max is null and transit_unit is null)
    or (transit_min is not null and transit_max >= transit_min and transit_unit is not null)
  )
);

create table public.delivery_rates (
  id uuid primary key default gen_random_uuid(),
  zone_id uuid not null references public.delivery_zones (id) on delete cascade,
  fee_kobo bigint not null check (fee_kobo >= 0),
  valid_from timestamptz not null default now(),
  valid_to timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  check (valid_to is null or valid_to > valid_from)
);

-- At most one current rate per zone.
create unique index delivery_rates_one_current_idx on public.delivery_rates (zone_id) where valid_to is null;

create type public.delivery_area_status as enum ('serviceable', 'quote_required', 'unavailable');

create table public.delivery_area_overrides (
  id uuid primary key default gen_random_uuid(),
  state text not null,
  area_key text not null check (area_key ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  area_label text not null,
  status public.delivery_area_status not null,
  zone_id uuid references public.delivery_zones (id),
  fee_kobo_override bigint check (fee_kobo_override >= 0),
  pod_enabled boolean, -- null = inherit from zone
  requires_confirmation boolean not null default false,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (state, area_key),
  check (status <> 'serviceable' or zone_id is not null)
);

create trigger delivery_zones_set_updated_at before update on public.delivery_zones
  for each row execute function public.set_updated_at();
create trigger delivery_area_overrides_set_updated_at before update on public.delivery_area_overrides
  for each row execute function public.set_updated_at();

create trigger delivery_zones_audit after insert or update or delete on public.delivery_zones
  for each row execute function public.audit_row_change();
create trigger delivery_rates_audit after insert or update or delete on public.delivery_rates
  for each row execute function public.audit_row_change();
create trigger delivery_area_overrides_audit after insert or update or delete on public.delivery_area_overrides
  for each row execute function public.audit_row_change();

create function public.area_key(raw text)
returns text
language sql
immutable
set search_path = ''
as $$
  select trim(both '-' from regexp_replace(lower(coalesce(raw, '')), '[^a-z0-9]+', '-', 'g'));
$$;

-- Resolves a destination to a zone and fee. Never raises; status explains.
create function public.resolve_delivery(p_state text, p_area text)
returns table (
  status public.delivery_area_status,
  zone_id uuid,
  zone_code text,
  zone_name text,
  fee_kobo bigint,
  pod_enabled boolean,
  requires_confirmation boolean,
  fulfilment_location_id uuid,
  delivery_method text,
  transit_min integer,
  transit_max integer,
  transit_unit text
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_override public.delivery_area_overrides;
  v_zone public.delivery_zones;
  v_fee bigint;
begin
  select * into v_override from public.delivery_area_overrides o
   where o.state = p_state and o.area_key = public.area_key(p_area);

  if found then
    if v_override.status <> 'serviceable' then
      return query select v_override.status, null::uuid, null::text, null::text, null::bigint,
        false, v_override.requires_confirmation, null::uuid, null::text, null::integer, null::integer, null::text;
      return;
    end if;
    select * into v_zone from public.delivery_zones z where z.id = v_override.zone_id and z.is_active;
  else
    select * into v_zone from public.delivery_zones z
     where z.is_active and p_state = any (z.states)
     order by z.sort_order limit 1;
  end if;

  if v_zone.id is null then
    return query select 'quote_required'::public.delivery_area_status, null::uuid, null::text, null::text,
      null::bigint, false, false, null::uuid, null::text, null::integer, null::integer, null::text;
    return;
  end if;

  select r.fee_kobo into v_fee from public.delivery_rates r
   where r.zone_id = v_zone.id and r.valid_to is null and r.valid_from <= now();

  if v_fee is null then
    return query select 'quote_required'::public.delivery_area_status, v_zone.id, v_zone.code, v_zone.name,
      null::bigint, false, false, v_zone.fulfilment_location_id, null::text, null::integer, null::integer, null::text;
    return;
  end if;

  return query select
    'serviceable'::public.delivery_area_status,
    v_zone.id, v_zone.code, v_zone.name,
    coalesce(v_override.fee_kobo_override, v_fee),
    coalesce(v_override.pod_enabled, v_zone.pod_enabled),
    v_zone.requires_confirmation or coalesce(v_override.requires_confirmation, false),
    v_zone.fulfilment_location_id,
    v_zone.delivery_method, v_zone.transit_min, v_zone.transit_max, v_zone.transit_unit;
end;
$$;

-- Public list used by checkout to build state/area pickers and show fees.
create function public.list_delivery_options()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'zones', coalesce((
      select jsonb_agg(jsonb_build_object(
        'code', z.code, 'name', z.name, 'description', z.description, 'states', z.states,
        'fee_kobo', r.fee_kobo, 'requires_confirmation', z.requires_confirmation,
        'delivery_method', z.delivery_method, 'transit_min', z.transit_min,
        'transit_max', z.transit_max, 'transit_unit', z.transit_unit)
        order by z.sort_order)
      from public.delivery_zones z
      left join public.delivery_rates r on r.zone_id = z.id and r.valid_to is null
      where z.is_active), '[]'::jsonb),
    'areas', coalesce((
      select jsonb_agg(jsonb_build_object(
        'state', o.state, 'area_key', o.area_key, 'area_label', o.area_label, 'status', o.status)
        order by o.state, o.area_label)
      from public.delivery_area_overrides o), '[]'::jsonb)
  );
$$;

-- Versioned rate change: closes the current rate and opens a new one.
create function public.admin_set_delivery_rate(p_zone_id uuid, p_fee_kobo bigint, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_old bigint;
  v_id uuid;
begin
  if not public.has_role('order_operator') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  if p_fee_kobo is null or p_fee_kobo < 0 then
    raise exception 'Fee must be zero or more';
  end if;
  if char_length(coalesce(trim(p_reason), '')) < 3 then
    raise exception 'A reason is required';
  end if;
  perform set_config('app.audit_reason', trim(p_reason), true);

  update public.delivery_rates set valid_to = now()
   where zone_id = p_zone_id and valid_to is null
   returning fee_kobo into v_old;

  insert into public.delivery_rates (zone_id, fee_kobo, created_by)
  values (p_zone_id, p_fee_kobo, auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Pay on Delivery restrictions. Subject = customer account and/or normalised
-- phone. Current state + append-only event history.
-- ---------------------------------------------------------------------------
create table public.pod_restrictions (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid unique references auth.users (id) on delete set null,
  phone_e164 text unique check (phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  is_restricted boolean not null,
  updated_at timestamptz not null default now(),
  check (customer_id is not null or phone_e164 is not null)
);

create table public.pod_restriction_events (
  id bigint generated always as identity primary key,
  restriction_id uuid not null references public.pod_restrictions (id),
  previous_state boolean,
  new_state boolean not null,
  reason text not null check (char_length(reason) >= 3),
  actor_id uuid,
  created_at timestamptz not null default now()
);

create trigger pod_restriction_events_append_only
  before update or delete on public.pod_restriction_events
  for each row execute function public.prevent_mutation();

create function public.admin_set_pod_restriction(
  p_phone text,
  p_customer_id uuid,
  p_restricted boolean,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_phone text := public.normalise_ng_phone(p_phone);
  v_row public.pod_restrictions;
  v_previous boolean;
begin
  if not public.has_role('order_operator') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  if p_phone is not null and v_phone is null then
    raise exception 'Invalid Nigerian phone number';
  end if;
  if v_phone is null and p_customer_id is null then
    raise exception 'A phone number or customer is required';
  end if;
  if char_length(coalesce(trim(p_reason), '')) < 3 then
    raise exception 'A reason is required';
  end if;

  -- Every existing record for this phone and/or customer is updated, so a
  -- restriction cannot be bypassed by switching between account and phone.
  for v_row in
    select * from public.pod_restrictions r
     where (v_phone is not null and r.phone_e164 = v_phone)
        or (p_customer_id is not null and r.customer_id = p_customer_id)
     for update
  loop
    v_previous := v_row.is_restricted;
    update public.pod_restrictions
       set is_restricted = p_restricted, updated_at = now()
     where id = v_row.id;
    insert into public.pod_restriction_events (restriction_id, previous_state, new_state, reason, actor_id)
    values (v_row.id, v_previous, p_restricted, trim(p_reason), auth.uid());
    perform public.write_audit(
      case when p_restricted then 'pod_restrict' else 'pod_reinstate' end,
      'pod_restrictions', v_row.id::text,
      jsonb_build_object('is_restricted', v_previous),
      jsonb_build_object('is_restricted', p_restricted, 'phone_e164', v_row.phone_e164,
                         'customer_id', v_row.customer_id),
      trim(p_reason));
  end loop;

  if v_previous is null then
    insert into public.pod_restrictions (customer_id, phone_e164, is_restricted)
    values (p_customer_id, v_phone, p_restricted)
    returning * into v_row;
    insert into public.pod_restriction_events (restriction_id, previous_state, new_state, reason, actor_id)
    values (v_row.id, null, p_restricted, trim(p_reason), auth.uid());
    perform public.write_audit(
      case when p_restricted then 'pod_restrict' else 'pod_reinstate' end,
      'pod_restrictions', v_row.id::text, null,
      jsonb_build_object('is_restricted', p_restricted, 'phone_e164', v_phone, 'customer_id', p_customer_id),
      trim(p_reason));
  end if;
  return v_row.id;
end;
$$;

create function public.is_pod_restricted(p_customer_id uuid, p_phone_e164 text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.pod_restrictions r
    where r.is_restricted
      and ((p_customer_id is not null and r.customer_id = p_customer_id)
        or (p_phone_e164 is not null and r.phone_e164 = p_phone_e164))
  );
$$;

-- POD eligibility. Server-side source of truth used by quote and order creation.
-- Owner-confirmed rule: POD depends on the delivery location. Guests and
-- signed-in customers are treated the same; no account is needed.
-- Whether staff-recorded restrictions block POD, and how a customer is matched
-- to a restriction, is an owner decision held in 'pod_restriction_matching':
--   'not_enforced'      (default) restrictions are recorded but do not block POD
--   'account'           a restriction on the signed-in account blocks POD
--   'account_or_phone'  ...or a restriction on the order's normalised phone
create function public.pod_eligibility(
  p_zone_pod_enabled boolean,
  p_customer_id uuid,
  p_phone_e164 text
)
returns table (eligible boolean, reason text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_matching text := coalesce(public.setting('pod_restriction_matching') #>> '{}', 'not_enforced');
begin
  if not coalesce(p_zone_pod_enabled, false) then
    return query select false, 'zone_not_enabled';
    return;
  end if;
  if v_matching = 'account' and p_customer_id is not null
     and public.is_pod_restricted(p_customer_id, null) then
    return query select false, 'restricted';
    return;
  end if;
  if v_matching = 'account_or_phone' and public.is_pod_restricted(p_customer_id, p_phone_e164) then
    return query select false, 'restricted';
    return;
  end if;
  return query select true, 'eligible';
end;
$$;

alter table public.delivery_zones enable row level security;
alter table public.delivery_rates enable row level security;
alter table public.delivery_area_overrides enable row level security;
alter table public.pod_restrictions enable row level security;
alter table public.pod_restriction_events enable row level security;

create policy delivery_zones_read on public.delivery_zones
  for select to anon, authenticated using (is_active or public.is_staff());
create policy delivery_zones_manage on public.delivery_zones
  for update to authenticated
  using (public.has_role('order_operator')) with check (public.has_role('order_operator'));
create policy delivery_zones_insert on public.delivery_zones
  for insert to authenticated with check (public.has_role('super_admin'));

create policy delivery_rates_read on public.delivery_rates
  for select to authenticated using (public.is_staff());

create policy delivery_area_overrides_read on public.delivery_area_overrides
  for select to anon, authenticated using (true);
create policy delivery_area_overrides_manage on public.delivery_area_overrides
  for all to authenticated
  using (public.has_role('order_operator')) with check (public.has_role('order_operator'));

create policy pod_restrictions_read on public.pod_restrictions
  for select to authenticated using (public.has_role('order_operator'));
create policy pod_restriction_events_read on public.pod_restriction_events
  for select to authenticated using (public.has_role('order_operator'));

revoke execute on function public.resolve_delivery(text, text) from public, anon, authenticated;
revoke execute on function public.is_pod_restricted(uuid, text) from public, anon, authenticated;
revoke execute on function public.pod_eligibility(boolean, uuid, text) from public, anon, authenticated;
