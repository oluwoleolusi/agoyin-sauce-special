-- =============================================================================
-- Delivery rate tables: per-state category assignment, delivery methods per
-- category, versioned weight bands, area and method overrides; Pay on
-- Delivery restrictions with full history.
-- Serviceability is NOT assumed per state: a destination is only orderable
-- online if an enabled method with a current rate covers it; otherwise the
-- customer is asked to request a quote.
-- =============================================================================

-- Delivery categories ("zones"): a pricing category such as Lagos, Abuja or a
-- distance band. Geopolitical zones are NOT the pricing authority; each state
-- is assigned to a category individually in delivery_destinations.
create table public.delivery_zones (
  id uuid primary key default gen_random_uuid(),
  code text not null unique check (code ~ '^[a-z][a-z0-9_]*$'),
  name text not null,
  description text,
  is_active boolean not null default true,
  -- Pay on Delivery for destinations in this category (location-based rule).
  pod_enabled boolean not null default false,
  -- true = fees/coverage still awaiting owner confirmation (shown in admin).
  requires_confirmation boolean not null default false,
  fulfilment_location_id uuid references public.inventory_locations (id),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- One row per Nigerian state (and the FCT): which category prices it.
-- zone_id null = not priced online (customers are asked to request a quote).
-- The approximate road distance from Lagos is reference data used to propose
-- a category; it never computes a fee.
create table public.delivery_destinations (
  state text primary key check (char_length(state) between 2 and 60),
  zone_id uuid references public.delivery_zones (id),
  approx_road_distance_km integer check (approx_road_distance_km >= 0),
  classification_status text not null default 'proposed'
    check (classification_status in ('proposed', 'approved')),
  is_active boolean not null default true,
  -- Pay on Delivery for this state only, independent of its pricing category
  -- (e.g. Abuja: on only when enough stock is held in Abuja). null = inherit
  -- the category's setting. Never affects fees.
  pod_enabled boolean,
  notes text,
  updated_at timestamptz not null default now()
);

-- How a category's orders reach the customer. A category can offer several
-- methods; each has its own transit time, maximum weight and weight bands.
--   doorstep: rider/courier to the customer's address
--   waybill:  interstate logistics to a terminal chosen by the customer
create table public.delivery_services (
  id uuid primary key default gen_random_uuid(),
  zone_id uuid not null references public.delivery_zones (id) on delete cascade,
  method text not null check (method in ('doorstep', 'waybill')),
  is_enabled boolean not null default false,
  -- Typical transit time after dispatch, shown to customers (not a guarantee).
  transit_min integer check (transit_min >= 0),
  transit_max integer,
  transit_unit text check (transit_unit in ('hours', 'working_days')),
  -- Heaviest estimated shipment priced online; heavier orders need a manual
  -- delivery quote. null = no maximum.
  max_weight_grams integer check (max_weight_grams > 0),
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (zone_id, method),
  constraint delivery_services_transit check (
    (transit_min is null and transit_max is null and transit_unit is null)
    or (transit_min is not null and transit_max >= transit_min and transit_unit is not null)
  )
);

-- Weight bands: the fee for shipments up to max_weight_grams (inclusive).
-- A band with max_weight_grams null covers any weight above the other bands
-- (up to the service maximum). Versioned: a change closes the current row and
-- opens a new one, so past fees remain on record.
create table public.delivery_rate_bands (
  id uuid primary key default gen_random_uuid(),
  service_id uuid not null references public.delivery_services (id) on delete cascade,
  max_weight_grams integer check (max_weight_grams > 0),
  fee_kobo bigint not null check (fee_kobo >= 0),
  valid_from timestamptz not null default now(),
  valid_to timestamptz,
  created_by uuid,
  created_at timestamptz not null default now(),
  check (valid_to is null or valid_to > valid_from)
);

-- At most one current band per service and upper limit.
create unique index delivery_rate_bands_one_current_idx
  on public.delivery_rate_bands (service_id, coalesce(max_weight_grams, 2147483647))
  where valid_to is null;

create type public.delivery_area_status as enum ('serviceable', 'quote_required', 'unavailable');

-- Area-level exceptions, e.g. Mowe (Ogun State) priced as Lagos.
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

-- Turns a delivery method on or off for one state (area_key = '') or one
-- area, overriding the category's service setting. Lets the business switch
-- on interstate doorstep delivery in, say, Abuja only, without code changes.
create table public.delivery_method_overrides (
  id uuid primary key default gen_random_uuid(),
  state text not null,
  area_key text not null default '' check (area_key = '' or area_key ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  method text not null check (method in ('doorstep', 'waybill')),
  is_enabled boolean not null,
  notes text,
  updated_at timestamptz not null default now(),
  unique (state, area_key, method)
);

create trigger delivery_zones_set_updated_at before update on public.delivery_zones
  for each row execute function public.set_updated_at();
create trigger delivery_destinations_set_updated_at before update on public.delivery_destinations
  for each row execute function public.set_updated_at();
create trigger delivery_services_set_updated_at before update on public.delivery_services
  for each row execute function public.set_updated_at();
create trigger delivery_area_overrides_set_updated_at before update on public.delivery_area_overrides
  for each row execute function public.set_updated_at();
create trigger delivery_method_overrides_set_updated_at before update on public.delivery_method_overrides
  for each row execute function public.set_updated_at();

create trigger delivery_zones_audit after insert or update or delete on public.delivery_zones
  for each row execute function public.audit_row_change();
create trigger delivery_destinations_audit after insert or update or delete on public.delivery_destinations
  for each row execute function public.audit_row_change();
create trigger delivery_services_audit after insert or update or delete on public.delivery_services
  for each row execute function public.audit_row_change();
create trigger delivery_rate_bands_audit after insert or update or delete on public.delivery_rate_bands
  for each row execute function public.audit_row_change();
create trigger delivery_area_overrides_audit after insert or update or delete on public.delivery_area_overrides
  for each row execute function public.audit_row_change();
create trigger delivery_method_overrides_audit after insert or update or delete on public.delivery_method_overrides
  for each row execute function public.audit_row_change();

create function public.area_key(raw text)
returns text
language sql
immutable
set search_path = ''
as $$
  select trim(both '-' from regexp_replace(lower(coalesce(raw, '')), '[^a-z0-9]+', '-', 'g'));
$$;

-- Every delivery method enabled for a destination, each priced for the given
-- estimated shipment weight (grams; null = weight not known). Never raises.
-- No rows = the destination is not priced online.
--   status 'serviceable'    fee_kobo is the fee for this shipment
--   status 'quote_required' reason: 'no_rate' | 'over_max_weight' | 'weight_unknown'
-- The rate table decides the fee; distance is never used here.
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
  v_key text := public.area_key(p_area);
  v_override public.delivery_area_overrides;
  v_destination public.delivery_destinations;
  v_zone public.delivery_zones;
  v_service public.delivery_services;
  v_enabled boolean;
  v_band_count integer;
  v_fee bigint;
  v_open_fee bigint;
begin
  select * into v_override from public.delivery_area_overrides o
   where o.state = p_state and o.area_key = v_key;
  select * into v_destination from public.delivery_destinations d
   where d.state = p_state and d.is_active;

  if v_override.id is not null then
    if v_override.status <> 'serviceable' then
      return;
    end if;
    select * into v_zone from public.delivery_zones z where z.id = v_override.zone_id and z.is_active;
  else
    select z.* into v_zone from public.delivery_destinations d
      join public.delivery_zones z on z.id = d.zone_id
     where d.state = p_state and d.is_active and z.is_active;
  end if;

  if v_zone.id is null then
    return;
  end if;

  for v_service in
    select * from public.delivery_services s where s.zone_id = v_zone.id order by s.sort_order, s.method
  loop
    v_enabled := coalesce(
      (select m.is_enabled from public.delivery_method_overrides m
        where m.state = p_state and m.area_key = v_key and v_key <> '' and m.method = v_service.method),
      (select m.is_enabled from public.delivery_method_overrides m
        where m.state = p_state and m.area_key = '' and m.method = v_service.method),
      v_service.is_enabled);
    if not v_enabled then
      continue;
    end if;

    method := v_service.method;
    zone_id := v_zone.id;
    zone_code := v_zone.code;
    zone_name := v_zone.name;
    -- An area exception (e.g. Mowe, priced as Lagos) uses its own setting or
    -- its category's; otherwise the state's own switch, then the category.
    pod_enabled := case when v_override.id is not null
                        then coalesce(v_override.pod_enabled, v_zone.pod_enabled)
                        else coalesce(v_destination.pod_enabled, v_zone.pod_enabled) end;
    requires_confirmation := v_zone.requires_confirmation or coalesce(v_override.requires_confirmation, false);
    fulfilment_location_id := v_zone.fulfilment_location_id;
    transit_min := v_service.transit_min;
    transit_max := v_service.transit_max;
    transit_unit := v_service.transit_unit;
    max_weight_grams := v_service.max_weight_grams;
    fee_kobo := null;

    select count(*) into v_band_count from public.delivery_rate_bands b
     where b.service_id = v_service.id and b.valid_to is null and b.valid_from <= now();
    select b.fee_kobo into v_open_fee from public.delivery_rate_bands b
     where b.service_id = v_service.id and b.valid_to is null and b.valid_from <= now()
       and b.max_weight_grams is null;

    if p_weight_grams is not null and v_service.max_weight_grams is not null
       and p_weight_grams > v_service.max_weight_grams then
      status := 'quote_required';
      reason := 'over_max_weight';
    elsif v_band_count = 0 then
      status := 'quote_required';
      reason := 'no_rate';
    elsif p_weight_grams is null then
      -- Unknown weight can only be priced by a single all-weights band with
      -- no maximum (e.g. a flat fee).
      if v_band_count = 1 and v_open_fee is not null and v_service.max_weight_grams is null then
        status := 'serviceable';
        reason := 'ok';
        fee_kobo := v_open_fee;
      else
        status := 'quote_required';
        reason := 'weight_unknown';
      end if;
    else
      select b.fee_kobo into v_fee from public.delivery_rate_bands b
       where b.service_id = v_service.id and b.valid_to is null and b.valid_from <= now()
         and b.max_weight_grams >= p_weight_grams
       order by b.max_weight_grams limit 1;
      v_fee := coalesce(v_fee, v_open_fee);
      if v_fee is null then
        status := 'quote_required';
        reason := 'over_max_weight';
      else
        status := 'serviceable';
        reason := 'ok';
        fee_kobo := v_fee;
      end if;
    end if;

    if status = 'serviceable' and v_override.fee_kobo_override is not null then
      fee_kobo := v_override.fee_kobo_override;
    end if;
    return next;
  end loop;
end;
$$;

-- Public data for the checkout and the delivery information page: categories
-- with their enabled methods and current bands, the state assignments and
-- area exceptions. Internal ids and distances are not exposed.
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
        'code', z.code, 'name', z.name, 'description', z.description,
        'requires_confirmation', z.requires_confirmation,
        'states', coalesce((select jsonb_agg(d.state order by d.state) from public.delivery_destinations d
                             where d.zone_id = z.id and d.is_active), '[]'::jsonb),
        'services', coalesce((
          select jsonb_agg(jsonb_build_object(
            'method', s.method, 'transit_min', s.transit_min, 'transit_max', s.transit_max,
            'transit_unit', s.transit_unit, 'max_weight_grams', s.max_weight_grams,
            'bands', coalesce((
              select jsonb_agg(jsonb_build_object('max_weight_grams', b.max_weight_grams, 'fee_kobo', b.fee_kobo)
                               order by b.max_weight_grams nulls last)
                from public.delivery_rate_bands b
               where b.service_id = s.id and b.valid_to is null and b.valid_from <= now()), '[]'::jsonb))
            order by s.sort_order, s.method)
          from public.delivery_services s where s.zone_id = z.id and s.is_enabled), '[]'::jsonb))
        order by z.sort_order)
      from public.delivery_zones z
      where z.is_active), '[]'::jsonb),
    'areas', coalesce((
      select jsonb_agg(jsonb_build_object(
        'state', o.state, 'area_key', o.area_key, 'area_label', o.area_label, 'status', o.status,
        'zone_code', (select z.code from public.delivery_zones z where z.id = o.zone_id))
        order by o.state, o.area_label)
      from public.delivery_area_overrides o), '[]'::jsonb)
  );
$$;

-- Sets the fee for one weight band of a delivery service (versioned).
-- p_max_weight_grams null = the open-ended band.
create function public.admin_set_rate_band(
  p_service_id uuid,
  p_max_weight_grams integer,
  p_fee_kobo bigint,
  p_reason text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not public.has_role('order_operator') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  if p_fee_kobo is null or p_fee_kobo < 0 then
    raise exception 'Fee must be zero or more';
  end if;
  if p_max_weight_grams is not null and p_max_weight_grams <= 0 then
    raise exception 'Band weight must be more than zero';
  end if;
  if char_length(coalesce(trim(p_reason), '')) < 3 then
    raise exception 'A reason is required';
  end if;
  if not exists (select 1 from public.delivery_services s where s.id = p_service_id) then
    raise exception 'Delivery service not found';
  end if;
  perform set_config('app.audit_reason', trim(p_reason), true);

  update public.delivery_rate_bands set valid_to = now()
   where service_id = p_service_id and valid_to is null
     and max_weight_grams is not distinct from p_max_weight_grams;

  insert into public.delivery_rate_bands (service_id, max_weight_grams, fee_kobo, created_by)
  values (p_service_id, p_max_weight_grams, p_fee_kobo, auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

-- Retires a weight band (kept on record with valid_to set).
create function public.admin_remove_rate_band(p_band_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.has_role('order_operator') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  if char_length(coalesce(trim(p_reason), '')) < 3 then
    raise exception 'A reason is required';
  end if;
  perform set_config('app.audit_reason', trim(p_reason), true);
  update public.delivery_rate_bands set valid_to = now()
   where id = p_band_id and valid_to is null;
  if not found then
    raise exception 'Band not found or already retired';
  end if;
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
alter table public.delivery_destinations enable row level security;
alter table public.delivery_services enable row level security;
alter table public.delivery_rate_bands enable row level security;
alter table public.delivery_area_overrides enable row level security;
alter table public.delivery_method_overrides enable row level security;
alter table public.pod_restrictions enable row level security;
alter table public.pod_restriction_events enable row level security;

create policy delivery_zones_read on public.delivery_zones
  for select to anon, authenticated using (is_active or public.is_staff());
create policy delivery_zones_manage on public.delivery_zones
  for update to authenticated
  using (public.has_role('order_operator')) with check (public.has_role('order_operator'));
create policy delivery_zones_insert on public.delivery_zones
  for insert to authenticated with check (public.has_role('super_admin'));

-- Destinations, services and bands: staff read; order operators edit.
-- Fees change only through admin_set_rate_band / admin_remove_rate_band.
create policy delivery_destinations_read on public.delivery_destinations
  for select to authenticated using (public.is_staff());
create policy delivery_destinations_manage on public.delivery_destinations
  for all to authenticated
  using (public.has_role('order_operator')) with check (public.has_role('order_operator'));

create policy delivery_services_read on public.delivery_services
  for select to authenticated using (public.is_staff());
create policy delivery_services_manage on public.delivery_services
  for update to authenticated
  using (public.has_role('order_operator')) with check (public.has_role('order_operator'));
create policy delivery_services_insert on public.delivery_services
  for insert to authenticated with check (public.has_role('order_operator'));

create policy delivery_rate_bands_read on public.delivery_rate_bands
  for select to authenticated using (public.is_staff());

create policy delivery_method_overrides_read on public.delivery_method_overrides
  for select to authenticated using (public.is_staff());
create policy delivery_method_overrides_manage on public.delivery_method_overrides
  for all to authenticated
  using (public.has_role('order_operator')) with check (public.has_role('order_operator'));

create policy delivery_area_overrides_read on public.delivery_area_overrides
  for select to anon, authenticated using (true);
create policy delivery_area_overrides_manage on public.delivery_area_overrides
  for all to authenticated
  using (public.has_role('order_operator')) with check (public.has_role('order_operator'));

create policy pod_restrictions_read on public.pod_restrictions
  for select to authenticated using (public.has_role('order_operator'));
create policy pod_restriction_events_read on public.pod_restriction_events
  for select to authenticated using (public.has_role('order_operator'));

revoke execute on function public.delivery_methods_for(text, text, integer) from public, anon, authenticated;
revoke execute on function public.is_pod_restricted(uuid, text) from public, anon, authenticated;
revoke execute on function public.pod_eligibility(boolean, uuid, text) from public, anon, authenticated;
