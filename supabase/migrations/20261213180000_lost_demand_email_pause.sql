-- Lost demand and email pause (2026-12-09)
--
-- Version note: numbered after 20261213170000 although written on 2026-12-09
-- (D70: versions are ordering keys; applied ones are never renamed).
--
-- 1. Unfulfilled purchase attempts: online checkout refused for stock is
--    recorded (grouped) without creating an order, holding stock or starting
--    a payment. quote_order and create_order still refuse exactly as before;
--    recording runs after the refusal is decided and its own failure is
--    swallowed, so it can never let a purchase through.
-- 2. Abandoned carts: the browser reports its cart (token-scoped, write-only)
--    and checkout progress; carts idle longer than a configurable threshold
--    (default 60 minutes) are classified once; conversion is linked by the
--    order's own access token. No email is ever sent from here.
-- 3. Email delivery pause: claim_events returns nothing while paused; pausing
--    also deactivates the sender's cron job. Resuming skips the backlog by
--    default so accumulated emails are not sent in bulk.

-- ---------------------------------------------------------------------------
-- Settings
-- ---------------------------------------------------------------------------
insert into public.app_settings (key, value, description, approval_status)
values
  ('abandoned_cart_minutes', '60'::jsonb,
   'Minutes without cart activity before a cart counts as abandoned (5 to 10080).', 'proposed'),
  ('email_delivery', '{"paused": false}'::jsonb,
   'External email delivery switch. Change only with pause_email_delivery / resume_email_delivery.', 'confirmed')
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- Unfulfilled purchase attempts
-- ---------------------------------------------------------------------------
create table public.unfulfilled_purchase_attempts (
  id uuid primary key default gen_random_uuid(),
  -- identity | wanted items | Lagos day: retries of the same purchase on the
  -- same day by the same person update one row instead of adding more.
  group_key text not null unique,
  submitted boolean not null default false,
  customer_id uuid references auth.users (id) on delete set null,
  visitor_id uuid,
  contact_name text check (char_length(contact_name) <= 200),
  email text check (char_length(email) <= 320),
  phone_e164 text check (phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  delivery_state text check (char_length(delivery_state) <= 60),
  items jsonb not null check (jsonb_typeof(items) = 'array'),
  short_products jsonb not null check (jsonb_typeof(short_products) = 'array'),
  product_ids uuid[] not null,
  reason text not null check (char_length(reason) <= 2000),
  occurrences integer not null default 1 check (occurrences >= 1),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users (id)
);
create index unfulfilled_attempts_last_seen_idx on public.unfulfilled_purchase_attempts (last_seen_at desc);
create index unfulfilled_attempts_products_idx on public.unfulfilled_purchase_attempts using gin (product_ids);

create function public.clean_email(p text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when lower(trim(coalesce(p, ''))) ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'
                   and char_length(trim(p)) <= 320
              then lower(trim(p)) end;
$$;

-- Wanted lines from a checkout payload: valid products only, at most 50
-- lines, quantities 1..100000, options kept as given codes with labels.
create function public.wanted_items(p_items jsonb)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'product_id', pr.id, 'name', pr.name, 'quantity', l.qty,
           'unit_price_kobo', pr.unit_price_kobo,
           'line_total_kobo', pr.unit_price_kobo * l.qty,
           'options', coalesce((
             select jsonb_agg(jsonb_build_object('code', o.code, 'label', o.label,
                              'value', v.code, 'value_label', v.label) order by o.code)
               from jsonb_each_text(case when jsonb_typeof(l.raw -> 'options') = 'object'
                                         then l.raw -> 'options' else '{}'::jsonb end) g
               join public.product_options o on o.product_id = pr.id and o.code = g.key
               join public.product_option_values v on v.option_id = o.id and v.code = g.value),
             '[]'::jsonb))
         order by l.n), '[]'::jsonb)
    from (
      select x.raw, x.n,
             case when (x.raw ->> 'quantity') ~ '^[0-9]{1,6}$' then (x.raw ->> 'quantity')::integer end as qty,
             case when (x.raw ->> 'product_id') ~* '^[0-9a-f-]{36}$' then (x.raw ->> 'product_id')::uuid end as pid
        from jsonb_array_elements(case when jsonb_typeof(p_items) = 'array' then p_items else '[]'::jsonb end)
             with ordinality as x(raw, n)
       where jsonb_typeof(x.raw) = 'object'
       limit 50
    ) l
    join public.products pr on pr.id = l.pid
   where l.qty between 1 and 100000;
$$;

-- Records a stock refusal. Never raises: a recording problem must not change
-- the checkout answer, which the caller has already decided.
create function public.record_unfulfilled_attempt(
  p jsonb,
  p_customer_id uuid,
  p_errors jsonb,
  p_submitted boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_short jsonb;
  v_items jsonb;
  v_visitor uuid;
  v_email text;
  v_phone text;
  v_name text;
  v_identity text;
  v_signature text;
  v_reason text;
begin
  select coalesce(jsonb_agg(jsonb_build_object(
           'product_id', e ->> 'product_id', 'name', pr.name,
           'available', case when (e ->> 'available') ~ '^-?[0-9]+$' then (e ->> 'available')::integer end)), '[]'::jsonb),
         string_agg(distinct left(coalesce(e ->> 'message', 'Not enough stock'), 300), ' ')
    into v_short, v_reason
    from jsonb_array_elements(case when jsonb_typeof(p_errors) = 'array' then p_errors else '[]'::jsonb end) e
    left join public.products pr on (e ->> 'product_id') ~* '^[0-9a-f-]{36}$' and pr.id = (e ->> 'product_id')::uuid
   where e ->> 'code' = 'insufficient_stock';
  if v_reason is null then
    return; -- refused for another reason (delivery, validation): not lost stock demand
  end if;

  v_items := public.wanted_items(p -> 'items');
  if jsonb_array_length(v_items) = 0 then
    return;
  end if;
  if coalesce(p ->> 'visitor_id', '') ~* '^[0-9a-f-]{36}$' then
    v_visitor := (p ->> 'visitor_id')::uuid;
  end if;
  v_email := public.clean_email(p #>> '{contact,email}');
  v_phone := public.normalise_ng_phone(coalesce(p #>> '{contact,phone}', p ->> 'phone'));
  v_name := nullif(left(trim(coalesce(p #>> '{contact,name}', '')), 200), '');
  v_identity := coalesce('u:' || p_customer_id::text, 'v:' || v_visitor::text, 'e:' || v_email,
                         'p:' || v_phone, 'anonymous');
  select string_agg((i ->> 'product_id') || 'x' || (i ->> 'quantity') || coalesce((i -> 'options')::text, ''),
                    ',' order by i ->> 'product_id', i ->> 'quantity')
    into v_signature from jsonb_array_elements(v_items) i;

  insert into public.unfulfilled_purchase_attempts as a (
    group_key, submitted, customer_id, visitor_id, contact_name, email, phone_e164, delivery_state,
    items, short_products, product_ids, reason)
  values (
    v_identity || '|' || md5(v_signature) || '|' || ((now() at time zone 'Africa/Lagos')::date)::text,
    coalesce(p_submitted, false), p_customer_id, v_visitor, v_name, v_email, v_phone,
    nullif(left(trim(coalesce(p #>> '{delivery,state}', '')), 60), ''),
    v_items, v_short,
    (select array_agg(distinct (i ->> 'product_id')::uuid) from jsonb_array_elements(v_items) i),
    left(v_reason, 2000))
  on conflict (group_key) do update set
    -- A new occasion only after ten quiet minutes: live re-quotes while the
    -- customer types are the same attempt.
    occurrences = a.occurrences + case when a.last_seen_at < now() - interval '10 minutes' then 1 else 0 end,
    last_seen_at = now(),
    submitted = a.submitted or excluded.submitted,
    contact_name = coalesce(excluded.contact_name, a.contact_name),
    email = coalesce(excluded.email, a.email),
    phone_e164 = coalesce(excluded.phone_e164, a.phone_e164),
    delivery_state = coalesce(excluded.delivery_state, a.delivery_state),
    short_products = excluded.short_products,
    reason = excluded.reason,
    -- Seen again after review: show it again.
    reviewed_at = case when a.last_seen_at < now() - interval '10 minutes' then null else a.reviewed_at end;
exception when others then
  return;
end;
$$;

-- quote_order: unchanged answer; a stock refusal is also recorded.
create or replace function public.quote_order(p jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_quote jsonb;
begin
  if public.rate_limit_exceeded('quote_ip', public.request_ip(), 300, interval '10 minutes') then
    raise exception 'Too many requests. Please wait a moment and try again.' using errcode = '54000';
  end if;
  v_quote := public.compute_quote(p, auth.uid());
  if jsonb_typeof(v_quote -> 'errors') = 'array' and jsonb_array_length(v_quote -> 'errors') > 0 then
    perform public.record_unfulfilled_attempt(p, auth.uid(), v_quote -> 'errors', false);
  end if;
  if v_quote -> 'delivery' is not null and v_quote -> 'delivery' <> 'null'::jsonb then
    v_quote := jsonb_set(v_quote, '{delivery}',
      (v_quote -> 'delivery') - 'zone_id' - 'fulfilment_location_id');
  end if;
  return v_quote;
end;
$$;

-- create_order: the existing function is kept untouched under a new name and
-- wrapped. The wrapper returns its answer unchanged.
alter function public.create_order(jsonb, uuid) rename to create_order_core;
revoke execute on function public.create_order_core(jsonb, uuid) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Carts and abandonment
-- ---------------------------------------------------------------------------
create table public.carts (
  -- Generated by the browser and never shown: knowing it is what lets a
  -- browser update its own cart. Nobody outside staff can read carts.
  id uuid primary key,
  customer_id uuid references auth.users (id) on delete set null,
  visitor_id uuid,
  contact_name text check (char_length(contact_name) <= 200),
  email text check (char_length(email) <= 320),
  phone_e164 text check (phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  -- The customer's own choice on the checkout form; registration alone is not consent.
  marketing_opt_in boolean not null default false,
  items jsonb not null default '[]'::jsonb check (jsonb_typeof(items) = 'array'),
  item_count integer not null default 0,
  subtotal_kobo bigint not null default 0,
  stage text not null default 'cart' check (stage in ('cart', 'checkout', 'contact', 'submitted')),
  created_at timestamptz not null default now(),
  last_activity_at timestamptz not null default now(),
  emptied_at timestamptz,
  abandoned_at timestamptz,
  abandoned_last_activity_at timestamptz,
  abandoned_items jsonb,
  abandoned_subtotal_kobo bigint,
  abandoned_stage text,
  returned_at timestamptz,
  converted_at timestamptz,
  converted_order_id uuid references public.orders (id) on delete set null
);
create index carts_abandon_scan_idx on public.carts (last_activity_at)
  where abandoned_at is null and converted_at is null and item_count > 0;
create index carts_abandoned_idx on public.carts (abandoned_at desc) where abandoned_at is not null;

create function public.cart_stage_rank(p text)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case p when 'cart' then 0 when 'checkout' then 1 when 'contact' then 2 when 'submitted' then 3 end;
$$;

-- Called by the browser (signed in or not) when the cart or checkout progress
-- changes. Returns 'ok', or 'rotate' when this id can no longer be used
-- (converted, or belonging to another signed-in account): the browser then
-- starts a new id. Write-only: it never returns cart contents.
create function public.track_cart(p_cart_id uuid, p jsonb)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cart public.carts;
  v_items jsonb;
  v_count integer;
  v_subtotal bigint;
  v_stage text := case when coalesce(p ->> 'stage', '') in ('cart', 'checkout', 'contact', 'submitted')
                       then p ->> 'stage' else 'cart' end;
  v_visitor uuid;
  v_email text := public.clean_email(p #>> '{contact,email}');
  v_phone text := public.normalise_ng_phone(p #>> '{contact,phone}');
  v_name text := nullif(left(trim(coalesce(p #>> '{contact,name}', '')), 200), '');
begin
  if p_cart_id is null or jsonb_typeof(coalesce(p, 'null'::jsonb)) <> 'object' then
    return 'ok';
  end if;
  if public.rate_limit_exceeded('cart_ip', public.request_ip(), 600, interval '10 minutes') then
    return 'ok';
  end if;
  if coalesce(p ->> 'visitor_id', '') ~* '^[0-9a-f-]{36}$' then
    v_visitor := (p ->> 'visitor_id')::uuid;
  end if;
  v_items := public.wanted_items(p -> 'items');
  select count(*)::integer, coalesce(sum((i ->> 'line_total_kobo')::bigint), 0)
    into v_count, v_subtotal from jsonb_array_elements(v_items) i;

  select * into v_cart from public.carts where id = p_cart_id for update;
  if not found then
    if v_count = 0 then
      return 'ok'; -- empty carts are never stored
    end if;
    insert into public.carts (id, customer_id, visitor_id, contact_name, email, phone_e164, marketing_opt_in,
                              items, item_count, subtotal_kobo, stage)
    values (p_cart_id, auth.uid(), v_visitor, v_name, v_email, v_phone, coalesce(p -> 'marketing_opt_in' = 'true'::jsonb, false),
            v_items, v_count, v_subtotal, v_stage)
    on conflict (id) do nothing;
    return 'ok';
  end if;

  if v_cart.converted_at is not null
     or (v_cart.customer_id is not null and v_cart.customer_id is distinct from auth.uid()) then
    return 'rotate';
  end if;

  update public.carts set
    customer_id = coalesce(customer_id, auth.uid()),
    visitor_id = coalesce(v_visitor, visitor_id),
    contact_name = coalesce(v_name, contact_name),
    email = coalesce(v_email, email),
    phone_e164 = coalesce(v_phone, phone_e164),
    marketing_opt_in = case when p ? 'marketing_opt_in'
                            then coalesce(p -> 'marketing_opt_in' = 'true'::jsonb, false) else marketing_opt_in end,
    items = v_items,
    item_count = v_count,
    subtotal_kobo = v_subtotal,
    stage = case when public.cart_stage_rank(v_stage) > public.cart_stage_rank(stage) then v_stage else stage end,
    last_activity_at = now(),
    emptied_at = case when v_count = 0 then coalesce(emptied_at, now()) end,
    returned_at = case when abandoned_at is not null then now() else returned_at end
  where id = p_cart_id;
  return 'ok';
end;
$$;

-- Links a cart to the order it became. Proof is the order's access token,
-- which only the browser that placed the order has.
create function public.link_cart_order(p_cart_id uuid, p_order_number text, p_token text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order uuid;
begin
  select o.id into v_order from public.orders o
   where o.order_number = p_order_number
     and o.access_token_hash = public.sha256_hex(lower(coalesce(p_token, '')));
  if v_order is null then
    return false;
  end if;
  update public.carts set converted_at = coalesce(converted_at, now()),
         converted_order_id = coalesce(converted_order_id, v_order), stage = 'submitted'
   where id = p_cart_id;
  return found;
end;
$$;

create function public.abandoned_cart_threshold()
returns interval
language sql
stable
security definer
set search_path = ''
as $$
  select make_interval(mins => least(greatest(coalesce(
    (select case when jsonb_typeof(value) = 'number' then (value #>> '{}')::numeric end
       from public.app_settings where key = 'abandoned_cart_minutes'), 60), 5), 10080)::integer);
$$;

-- Classifies idle carts once each. Safe to run as often as wanted.
create function public.classify_abandoned_carts()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  update public.carts set
    abandoned_at = now(),
    abandoned_last_activity_at = last_activity_at,
    abandoned_items = items,
    abandoned_subtotal_kobo = subtotal_kobo,
    abandoned_stage = stage
  where abandoned_at is null and converted_at is null and item_count > 0
    and last_activity_at < now() - public.abandoned_cart_threshold();
  get diagnostics v_count = row_count;
  -- Emptied carts that were never abandoned or ordered carry no history.
  delete from public.carts
   where emptied_at < now() - interval '1 day' and abandoned_at is null and converted_at is null;
  return v_count;
end;
$$;

-- create_order wrapper (defined here because it links carts).
create function public.create_order(p jsonb, p_customer_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_result jsonb := public.create_order_core(p, p_customer_id);
begin
  if coalesce((v_result ->> 'ok')::boolean, false) then
    if coalesce(p ->> 'cart_id', '') ~* '^[0-9a-f-]{36}$' and (v_result ->> 'order_id') is not null then
      begin
        update public.carts set converted_at = coalesce(converted_at, now()),
               converted_order_id = coalesce(converted_order_id, (v_result ->> 'order_id')::uuid),
               stage = 'submitted'
         where id = (p ->> 'cart_id')::uuid
           and (customer_id is null or customer_id is not distinct from p_customer_id);
      exception when others then
        null; -- never affects the order
      end;
    end if;
  else
    perform public.record_unfulfilled_attempt(p, p_customer_id, v_result -> 'errors', true);
  end if;
  return v_result;
end;
$$;

-- ---------------------------------------------------------------------------
-- Staff views (order operators; super admins through has_role)
-- ---------------------------------------------------------------------------
create function public.require_order_operator()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.has_role('order_operator') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
end;
$$;

-- The customer behind a cart: account details for signed-in customers,
-- otherwise only what they typed at checkout.
create function public.cart_customer(p_cart public.carts)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'kind', case when p_cart.customer_id is not null then 'registered'
                 when p_cart.email is not null or p_cart.phone_e164 is not null then 'guest_contact'
                 else 'anonymous' end,
    'name', coalesce(p_cart.contact_name, (select pf.full_name from public.profiles pf where pf.id = p_cart.customer_id)),
    'email', coalesce(p_cart.email, (select u.email from auth.users u where u.id = p_cart.customer_id)),
    'phone', coalesce(p_cart.phone_e164, (select pf.phone_e164 from public.profiles pf where pf.id = p_cart.customer_id)),
    'marketing_opt_in', p_cart.marketing_opt_in);
$$;

create function public.cart_row(c public.carts)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'id', c.id,
    'status', case when c.converted_at is not null then 'converted'
                   when c.returned_at is not null then 'returned' else 'abandoned' end,
    'customer', public.cart_customer(c),
    'items', coalesce(c.abandoned_items, c.items),
    'value_kobo', coalesce(c.abandoned_subtotal_kobo, c.subtotal_kobo),
    'stage', coalesce(c.abandoned_stage, c.stage),
    'last_activity_at', coalesce(c.abandoned_last_activity_at, c.last_activity_at),
    'abandoned_at', c.abandoned_at,
    'returned_at', c.returned_at,
    'converted_at', c.converted_at,
    'order_number', (select o.order_number from public.orders o where o.id = c.converted_order_id),
    'order_id', c.converted_order_id);
$$;

create function public.admin_abandoned_carts(p_status text default null, p_limit integer default 100)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.require_order_operator();
  perform public.classify_abandoned_carts();
  return coalesce((
    select jsonb_agg(public.cart_row(c) order by c.abandoned_at desc)
      from (select * from public.carts c
             where c.abandoned_at is not null
               and (p_status is null
                    or (p_status = 'open' and c.converted_at is null)
                    or (p_status = 'converted' and c.converted_at is not null))
             order by c.abandoned_at desc
             limit least(greatest(coalesce(p_limit, 100), 1), 500)) c), '[]'::jsonb);
end;
$$;

create function public.admin_abandoned_cart(p_cart_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cart public.carts;
begin
  perform public.require_order_operator();
  select * into v_cart from public.carts where id = p_cart_id and abandoned_at is not null;
  if not found then
    raise exception 'Unknown abandoned cart';
  end if;
  return public.cart_row(v_cart) || jsonb_build_object(
    'created_at', v_cart.created_at,
    'current_items', v_cart.items,
    'current_value_kobo', v_cart.subtotal_kobo,
    'threshold_minutes', extract(epoch from public.abandoned_cart_threshold())::integer / 60);
end;
$$;

create function public.admin_unfulfilled_attempts(p_limit integer default 100)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_order_operator();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', a.id, 'submitted', a.submitted, 'occurrences', a.occurrences,
             'first_seen_at', a.first_seen_at, 'last_seen_at', a.last_seen_at,
             'reviewed_at', a.reviewed_at, 'items', a.items, 'short_products', a.short_products,
             'reason', a.reason, 'delivery_state', a.delivery_state,
             'customer', jsonb_build_object(
               'kind', case when a.customer_id is not null then 'registered'
                            when a.email is not null or a.phone_e164 is not null then 'guest_contact'
                            else 'anonymous' end,
               'name', coalesce(a.contact_name, (select pf.full_name from public.profiles pf where pf.id = a.customer_id)),
               'email', coalesce(a.email, (select u.email from auth.users u where u.id = a.customer_id)),
               'phone', a.phone_e164))
           order by a.last_seen_at desc)
      from (select * from public.unfulfilled_purchase_attempts
             order by last_seen_at desc
             limit least(greatest(coalesce(p_limit, 100), 1), 500)) a), '[]'::jsonb);
end;
$$;

create function public.admin_review_unfulfilled_attempts(p_ids uuid[])
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  perform public.require_order_operator();
  update public.unfulfilled_purchase_attempts set reviewed_at = now(), reviewed_by = auth.uid()
   where id = any (coalesce(p_ids, '{}')) and reviewed_at is null;
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Two separate summaries over the last p_days days. Values are cart values,
-- not lost revenue.
create function public.admin_lost_demand_summary(p_days integer default 30)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_since timestamptz := now() - make_interval(days => least(greatest(coalesce(p_days, 30), 1), 365));
  v_carts jsonb;
  v_attempts jsonb;
begin
  perform public.require_order_operator();
  perform public.classify_abandoned_carts();

  select jsonb_build_object(
           'abandoned', count(*) filter (where converted_at is null),
           'converted', count(*) filter (where converted_at is not null),
           'total', count(*),
           'value_kobo', coalesce(sum(abandoned_subtotal_kobo) filter (where converted_at is null), 0),
           'registered', count(*) filter (where converted_at is null and customer_id is not null),
           'guest_contact', count(*) filter (where converted_at is null and customer_id is null
                                             and (email is not null or phone_e164 is not null)),
           'anonymous', count(*) filter (where converted_at is null and customer_id is null
                                         and email is null and phone_e164 is null),
           'top_products', coalesce((
             select jsonb_agg(t order by t.carts desc, t.quantity desc)
               from (select i ->> 'product_id' as product_id, max(i ->> 'name') as name,
                            count(distinct c2.id) as carts, sum((i ->> 'quantity')::integer) as quantity
                       from public.carts c2, jsonb_array_elements(c2.abandoned_items) i
                      where c2.abandoned_at >= v_since and c2.converted_at is null
                      group by 1 order by 3 desc, 4 desc limit 5) t), '[]'::jsonb))
    into v_carts
    from public.carts where abandoned_at >= v_since;

  select jsonb_build_object(
           'attempts', count(*),
           'occurrences', coalesce(sum(occurrences), 0),
           'unreviewed', count(*) filter (where reviewed_at is null),
           'submitted', count(*) filter (where submitted),
           'top_products', coalesce((
             select jsonb_agg(t order by t.attempts desc, t.quantity desc)
               from (select i ->> 'product_id' as product_id, max(i ->> 'name') as name,
                            count(distinct a2.id) as attempts, sum((i ->> 'quantity')::integer) as quantity
                       from public.unfulfilled_purchase_attempts a2, jsonb_array_elements(a2.items) i
                      where a2.last_seen_at >= v_since
                      group by 1 order by 3 desc, 4 desc limit 5) t), '[]'::jsonb))
    into v_attempts
    from public.unfulfilled_purchase_attempts where last_seen_at >= v_since;

  return jsonb_build_object('days', least(greatest(coalesce(p_days, 30), 1), 365),
                            'threshold_minutes', extract(epoch from public.abandoned_cart_threshold())::integer / 60,
                            'carts', v_carts, 'attempts', v_attempts);
end;
$$;

-- ---------------------------------------------------------------------------
-- Email delivery pause
-- ---------------------------------------------------------------------------
create function public.email_delivery_paused()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select (value ->> 'paused')::boolean from public.app_settings where key = 'email_delivery'), false);
$$;

-- Direct database sessions (no signed-in user) may call these; signed-in
-- callers must be super admins. anon and service_role have no execute right.
create function public.require_email_switch_access()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null then
    perform public.require_super_admin();
  end if;
end;
$$;

create function public.set_email_cron_active(p_active boolean)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job bigint;
begin
  if to_regclass('cron.job') is null then
    return false;
  end if;
  execute 'select jobid from cron.job where jobname = $1' into v_job using 'send-notifications';
  if v_job is null then
    return false;
  end if;
  execute 'select cron.alter_job(job_id := $1, active := $2)' using v_job, p_active;
  return true;
end;
$$;

create function public.pause_email_delivery(p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cron boolean;
begin
  perform public.require_email_switch_access();
  if char_length(coalesce(trim(p_reason), '')) < 3 then
    raise exception 'A reason is required';
  end if;
  update public.app_settings
     set value = jsonb_build_object('paused', true, 'since', now(), 'reason', trim(p_reason)),
         updated_by = auth.uid()
   where key = 'email_delivery';
  v_cron := public.set_email_cron_active(false);
  perform public.write_audit('email_delivery_paused', 'app_settings', 'email_delivery', null,
    jsonb_build_object('cron_job_paused', v_cron), trim(p_reason));
  return jsonb_build_object('paused', true, 'cron_job_paused', v_cron);
end;
$$;

-- Resumes delivery. By default every email still queued is marked skipped
-- first, so nothing accumulated during the pause goes out in bulk.
create function public.resume_email_delivery(p_reason text, p_send_backlog boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_skipped integer := 0;
  v_cron boolean;
begin
  perform public.require_email_switch_access();
  if char_length(coalesce(trim(p_reason), '')) < 3 then
    raise exception 'A reason is required';
  end if;
  if not coalesce(p_send_backlog, false) then
    update public.notification_events
       set status = 'skipped', last_error = 'suppressed_email_paused'
     where status in ('queued', 'sending');
    get diagnostics v_skipped = row_count;
  end if;
  update public.app_settings set value = jsonb_build_object('paused', false, 'resumed_at', now()),
         updated_by = auth.uid()
   where key = 'email_delivery';
  v_cron := public.set_email_cron_active(true);
  perform public.write_audit('email_delivery_resumed', 'app_settings', 'email_delivery', null,
    jsonb_build_object('skipped_backlog', v_skipped, 'cron_job_resumed', v_cron), trim(p_reason));
  return jsonb_build_object('paused', false, 'skipped', v_skipped, 'cron_job_resumed', v_cron);
end;
$$;

create function public.email_delivery_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_super_admin();
  return (select value from public.app_settings where key = 'email_delivery')
    || jsonb_build_object('queued', (select count(*) from public.notification_events where status = 'queued'));
end;
$$;

-- claim_events: same as before, but claims nothing while delivery is paused.
create or replace function public.claim_events(p_limit integer, p_with_applications boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_claimed jsonb;
begin
  if public.email_delivery_paused() then
    return '[]'::jsonb;
  end if;

  update public.notification_events e
     set status = 'skipped', last_error = 'not_subscribed'
   where e.category = 'marketing' and e.status = 'queued'
     and not public.marketing_email_allowed(e.recipient);

  with claimed as (
    update public.notification_events e
       set status = 'sending', claimed_at = now(), attempts = e.attempts + 1
     where e.id in (
       select q.id from public.notification_events q
        where (q.status = 'queued'
               or (q.status = 'sending' and q.claimed_at < now() - interval '10 minutes'))
          and (p_with_applications
               or (q.event_type not like '%\_application\_%' and q.event_type <> 'staff_invitation'))
        order by q.created_at
        limit greatest(1, least(coalesce(p_limit, 20), 100))
        for update skip locked)
    returning e.id, e.event_type, e.category, e.order_id, e.recipient, e.idempotency_key, e.attempts,
              e.payload
  )
  select coalesce(jsonb_agg(to_jsonb(c) order by c.id), '[]'::jsonb) into v_claimed from claimed c;
  return v_claimed;
end;
$$;

-- ---------------------------------------------------------------------------
-- Scheduling (only where pg_cron exists, i.e. the hosted projects)
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    execute $q$select cron.schedule('classify-abandoned-carts', '*/10 * * * *',
                                    'select public.classify_abandoned_carts()')$q$;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Access
-- ---------------------------------------------------------------------------
alter table public.unfulfilled_purchase_attempts enable row level security;
alter table public.carts enable row level security;
-- No policies: RLS hides every row from API callers; reads and writes go
-- only through the functions below (staff functions check roles). Table
-- grants follow the project convention (rows are left to RLS).
grant select, insert, update, delete on public.unfulfilled_purchase_attempts, public.carts
  to anon, authenticated, service_role;

revoke execute on function public.clean_email(text) from public, anon, authenticated;
revoke execute on function public.wanted_items(jsonb) from public, anon, authenticated;
revoke execute on function public.record_unfulfilled_attempt(jsonb, uuid, jsonb, boolean) from public, anon, authenticated;
revoke execute on function public.cart_stage_rank(text) from public, anon, authenticated;
revoke execute on function public.abandoned_cart_threshold() from public, anon, authenticated;
revoke execute on function public.classify_abandoned_carts() from public, anon, authenticated;
revoke execute on function public.require_order_operator() from public, anon, authenticated;
revoke execute on function public.cart_customer(public.carts) from public, anon, authenticated;
revoke execute on function public.cart_row(public.carts) from public, anon, authenticated;
revoke execute on function public.email_delivery_paused() from public, anon, authenticated;
revoke execute on function public.require_email_switch_access() from public, anon, authenticated;
revoke execute on function public.set_email_cron_active(boolean) from public, anon, authenticated;
revoke execute on function public.create_order(jsonb, uuid) from public, anon, authenticated;
grant execute on function public.create_order(jsonb, uuid) to service_role;
grant execute on function public.classify_abandoned_carts() to service_role;

grant execute on function public.track_cart(uuid, jsonb) to anon, authenticated;
grant execute on function public.link_cart_order(uuid, text, text) to anon, authenticated;

revoke execute on function public.admin_abandoned_carts(text, integer) from public, anon;
revoke execute on function public.admin_abandoned_cart(uuid) from public, anon;
revoke execute on function public.admin_unfulfilled_attempts(integer) from public, anon;
revoke execute on function public.admin_review_unfulfilled_attempts(uuid[]) from public, anon;
revoke execute on function public.admin_lost_demand_summary(integer) from public, anon;
revoke execute on function public.pause_email_delivery(text) from public, anon;
revoke execute on function public.resume_email_delivery(text, boolean) from public, anon;
revoke execute on function public.email_delivery_status() from public, anon;
grant execute on function public.admin_abandoned_carts(text, integer) to authenticated;
grant execute on function public.admin_abandoned_cart(uuid) to authenticated;
grant execute on function public.admin_unfulfilled_attempts(integer) to authenticated;
grant execute on function public.admin_review_unfulfilled_attempts(uuid[]) to authenticated;
grant execute on function public.admin_lost_demand_summary(integer) to authenticated;
grant execute on function public.pause_email_delivery(text) to authenticated;
grant execute on function public.resume_email_delivery(text, boolean) to authenticated;
grant execute on function public.email_delivery_status() to authenticated;
