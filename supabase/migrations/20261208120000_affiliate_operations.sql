-- =============================================================================
-- Phase 2, increment 3: affiliate dashboard data, admin commission
-- operations (ledger view, order detail, auditable adjustments), privacy
-- tightening, rate limiting of public endpoints, and the Kitchen Power
-- description without repeated purchasing conditions.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Privacy: affiliates no longer read order_attributions directly (it holds
-- the customer's pseudonymous visitor id). Their dashboard RPC returns only
-- what they need.
-- ---------------------------------------------------------------------------
drop policy order_attributions_read on public.order_attributions;
create policy order_attributions_read on public.order_attributions
  for select to authenticated using (public.is_staff());

-- ---------------------------------------------------------------------------
-- Rate limiting (fixed windows, hashed subjects, no raw IPs stored).
-- ---------------------------------------------------------------------------
create table public.rate_limit_counters (
  bucket text not null,
  subject_hash text not null,
  window_start timestamptz not null,
  hits integer not null default 0,
  primary key (bucket, subject_hash, window_start)
);
alter table public.rate_limit_counters enable row level security;
-- No policies and no API grants: only the functions below use it.

-- Caller IP as seen by the API gateway (null outside an API request).
create function public.request_ip()
returns text
language plpgsql
stable
set search_path = ''
as $$
declare
  v_headers jsonb := nullif(current_setting('request.headers', true), '')::jsonb;
begin
  return nullif(trim(coalesce(v_headers ->> 'cf-connecting-ip',
                              split_part(coalesce(v_headers ->> 'x-forwarded-for', ''), ',', 1))), '');
end;
$$;

-- Counts one hit; true when the subject is over p_max in the current window.
-- A null subject (no IP known) is never limited.
create function public.rate_limit_exceeded(p_bucket text, p_subject text, p_max integer, p_window interval)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_hits integer;
begin
  if p_subject is null then
    return false;
  end if;
  insert into public.rate_limit_counters (bucket, subject_hash, window_start, hits)
  values (p_bucket, public.sha256_hex(p_subject), date_bin(p_window, now(), timestamptz '2000-01-01'), 1)
  on conflict (bucket, subject_hash, window_start) do update set hits = public.rate_limit_counters.hits + 1
  returning hits into v_hits;
  if random() < 0.02 then
    delete from public.rate_limit_counters where window_start < now() - interval '2 days';
  end if;
  return v_hits > p_max;
end;
$$;

-- Newsletter sign-up: 10 per hour per IP, 5 per hour per address.
create or replace function public.subscribe_marketing_email(p_email text, p_source text, p_consent_version text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_source not in ('homepage', 'footer', 'account') then
    raise exception 'Unknown subscription source' using errcode = '22023';
  end if;
  if char_length(coalesce(trim(p_consent_version), '')) not between 1 and 60 then
    raise exception 'Missing consent version' using errcode = '22023';
  end if;
  if public.rate_limit_exceeded('newsletter_ip', public.request_ip(), 10, interval '1 hour')
     or public.rate_limit_exceeded('newsletter_email', lower(trim(coalesce(p_email, ''))), 5, interval '1 hour') then
    raise exception 'Too many sign-up attempts. Please try again later.' using errcode = '54000';
  end if;
  return public.set_marketing_email(p_email, true, p_source, trim(p_consent_version), null);
end;
$$;

-- Referral landing: 120 per hour per IP (body otherwise unchanged).
create or replace function public.capture_referral(p_code text, p_visitor_id uuid, p_landing_path text default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text := upper(trim(coalesce(p_code, '')));
  v_affiliate public.affiliate_profiles;
  v_existing public.customer_attributions;
  v_customer uuid := auth.uid();
  v_expires timestamptz := now() + public.attribution_window();
  v_event public.attribution_event_type;
  v_result_expires timestamptz;
begin
  if public.rate_limit_exceeded('referral_ip', public.request_ip(), 120, interval '1 hour') then
    return jsonb_build_object('status', 'rate_limited');
  end if;
  if p_visitor_id is null or v_code !~ '^[A-Z0-9][A-Z0-9_-]{2,31}$' then
    return jsonb_build_object('status', 'invalid');
  end if;

  select a.* into v_affiliate
    from public.referral_codes rc
    join public.affiliate_profiles a on a.id = rc.affiliate_id
   where rc.code = v_code and rc.is_active and a.status = 'active';
  if not found then
    return jsonb_build_object('status', 'invalid');
  end if;

  if v_customer is not null and v_customer = v_affiliate.user_id then
    return jsonb_build_object('status', 'ignored_self_referral');
  end if;

  select * into v_existing from public.customer_attributions where visitor_id = p_visitor_id for update;

  if found and v_existing.expires_at > now() then
    v_event := 'click_kept_existing';
    v_result_expires := v_existing.expires_at;
  elsif found then
    update public.customer_attributions
       set affiliate_id = v_affiliate.id, referral_code = v_code,
           first_touch_at = now(), expires_at = v_expires
     where id = v_existing.id;
    v_event := 'click_replaced_expired';
    v_result_expires := v_expires;
  else
    insert into public.customer_attributions (visitor_id, affiliate_id, referral_code, first_touch_at, expires_at)
    values (p_visitor_id, v_affiliate.id, v_code, now(), v_expires);
    v_event := 'click_attributed';
    v_result_expires := v_expires;
  end if;

  if v_customer is not null then
    insert into public.customer_attributions (customer_id, affiliate_id, referral_code, first_touch_at, expires_at)
    values (v_customer, v_affiliate.id, v_code, now(), v_expires)
    on conflict (customer_id) do update
      set affiliate_id = excluded.affiliate_id, referral_code = excluded.referral_code,
          first_touch_at = excluded.first_touch_at, expires_at = excluded.expires_at
      where public.customer_attributions.expires_at <= now();
  end if;

  if not exists (
    select 1 from public.attribution_events e
     where e.visitor_id = p_visitor_id and e.referral_code = v_code
       and e.created_at > now() - interval '1 hour'
  ) then
    insert into public.attribution_events (event_type, affiliate_id, referral_code, visitor_id, customer_id, landing_path)
    values (v_event, v_affiliate.id, v_code, p_visitor_id, v_customer, left(p_landing_path, 500));
  end if;

  return jsonb_build_object(
    'status', case when v_event = 'click_kept_existing' then 'kept_existing' else 'attributed' end,
    'expires_at', v_result_expires);
end;
$$;

-- Public quote: 300 per 10 minutes per IP. Now volatile (it records a hit);
-- the storefront already calls it with POST.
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
  if v_quote -> 'delivery' is not null and v_quote -> 'delivery' <> 'null'::jsonb then
    v_quote := jsonb_set(v_quote, '{delivery}',
      (v_quote -> 'delivery') - 'zone_id' - 'fulfilment_location_id');
  end if;
  return v_quote;
end;
$$;

-- ---------------------------------------------------------------------------
-- Commission line state (internal): bucket currently holding each line.
-- ---------------------------------------------------------------------------
create function public.commission_line_bucket(p_order_item_id uuid)
returns public.commission_bucket
language sql
stable
security definer
set search_path = ''
as $$
  select l.bucket from public.commission_ledger l
   where l.order_item_id = p_order_item_id
   group by l.bucket
  having sum(l.amount_kobo) > 0
   limit 1;
$$;

-- Order stage shown to affiliates (no addresses, payment or customer data).
create function public.affiliate_order_stage(o public.orders)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when o.status in ('cancelled') then 'cancelled'
    when o.status in ('refunded') then 'refunded'
    when o.status = 'completed' then 'completed'
    when o.payment_status = 'paid' then 'paid'
    else 'awaiting_payment'
  end;
$$;

-- ---------------------------------------------------------------------------
-- Affiliate dashboard: the caller's own programme data only.
-- Referral visits are recorded landings (one per visitor and code per hour),
-- not raw clicks; they exist only while the visitor's browser runs the site.
-- ---------------------------------------------------------------------------
create function public.my_affiliate_dashboard()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_aff public.affiliate_profiles;
begin
  select * into v_aff from public.affiliate_profiles where user_id = auth.uid();
  if not found then
    return null;
  end if;
  return jsonb_build_object(
    'status', v_aff.status,
    'current_level', v_aff.current_level,
    'approved_at', v_aff.approved_at,
    'codes', coalesce((select jsonb_agg(jsonb_build_object('code', rc.code, 'is_active', rc.is_active,
                                                           'created_at', rc.created_at) order by rc.created_at)
                         from public.referral_codes rc where rc.affiliate_id = v_aff.id), '[]'::jsonb),
    'visits', (select jsonb_build_object(
                 'recorded', count(*),
                 'new_referrals', count(*) filter (where e.event_type in ('click_attributed', 'click_replaced_expired')),
                 'first_recorded_at', min(e.created_at))
                 from public.attribution_events e
                where e.affiliate_id = v_aff.id
                  and e.event_type in ('click_attributed', 'click_kept_existing', 'click_replaced_expired')),
    'orders', coalesce((
      select jsonb_agg(jsonb_build_object(
               'order_number', o.order_number,
               'placed_at', o.created_at,
               'stage', public.affiliate_order_stage(o),
               'referral_code', oa.referral_code,
               'lines', coalesce((
                  select jsonb_agg(jsonb_build_object(
                           'product', oi.product_name,
                           'units', oi.quantity,
                           'unit_label', oi.unit_label,
                           'amount_kobo', (oi.commission_rule_snapshot ->> 'estimated_commission_kobo')::bigint,
                           'bucket', public.commission_line_bucket(oi.id)) order by oi.product_name)
                    from public.order_items oi
                   where oi.order_id = o.id
                     and coalesce((oi.commission_rule_snapshot ->> 'estimated_commission_kobo')::bigint, 0) > 0
                     and coalesce((oi.commission_rule_snapshot ->> 'is_enabled')::boolean, false)), '[]'::jsonb))
             order by o.created_at desc)
        from public.order_attributions oa
        join public.orders o on o.id = oa.order_id
       where oa.affiliate_id = v_aff.id and oa.eligible_for_commission), '[]'::jsonb),
    'adjustments', coalesce((
      select jsonb_agg(jsonb_build_object('created_at', l.created_at, 'amount_kobo', l.amount_kobo,
                                          'bucket', l.bucket, 'note', l.note) order by l.created_at desc)
        from public.commission_ledger l
       where l.affiliate_id = v_aff.id and l.idempotency_key like 'adjustment:%'), '[]'::jsonb),
    'balances', public.commission_balances(v_aff.id),
    'withdrawals_enabled', coalesce((public.setting('affiliate_withdrawals_enabled') #>> '{}')::boolean, false)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Admin (finance or super admin): ledger with filters and search.
-- ---------------------------------------------------------------------------
create function public.admin_commission_ledger(
  p_search text default null,
  p_bucket public.commission_bucket default null,
  p_affiliate_id uuid default null,
  p_limit integer default 200
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_search text := nullif(lower(trim(coalesce(p_search, ''))), '');
begin
  if not public.has_role('finance_operator') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(row_data order by (row_data ->> 'id')::bigint desc)
      from (
        select jsonb_build_object(
                 'id', l.id,
                 'created_at', l.created_at,
                 'affiliate_id', l.affiliate_id,
                 'affiliate_email', u.email,
                 'order_number', o.order_number,
                 'product', oi.product_name,
                 'units', oi.quantity,
                 'bucket', l.bucket,
                 'amount_kobo', l.amount_kobo,
                 'kind', split_part(l.idempotency_key, ':', 1),
                 'note', l.note,
                 'actor_email', au.email) as row_data
          from public.commission_ledger l
          join public.affiliate_profiles a on a.id = l.affiliate_id
          join auth.users u on u.id = a.user_id
          left join public.orders o on o.id = l.order_id
          left join public.order_items oi on oi.id = l.order_item_id
          left join auth.users au on au.id = l.actor_id
         where (p_bucket is null or l.bucket = p_bucket)
           and (p_affiliate_id is null or l.affiliate_id = p_affiliate_id)
           and (v_search is null
                or lower(coalesce(o.order_number, '')) like '%' || v_search || '%'
                or lower(u.email) like '%' || v_search || '%'
                or exists (select 1 from public.referral_codes rc
                            where rc.affiliate_id = l.affiliate_id and lower(rc.code) like '%' || v_search || '%')
                or lower(coalesce(l.note, '')) like '%' || v_search || '%')
         order by l.id desc
         limit greatest(1, least(coalesce(p_limit, 200), 1000))
      ) rows
  ), '[]'::jsonb);
end;
$$;

-- Admin (finance or super admin): one order's attribution, lines and ledger.
create function public.admin_commission_order(p_order_number text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
begin
  if not public.has_role('finance_operator') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  select * into v_order from public.orders where order_number = upper(trim(coalesce(p_order_number, '')));
  if not found then
    return null;
  end if;
  return jsonb_build_object(
    'order_number', v_order.order_number,
    'placed_at', v_order.created_at,
    'status', v_order.status,
    'payment_method', v_order.payment_method,
    'payment_status', v_order.payment_status,
    'pod_collection_status', v_order.pod_collection_status,
    'attribution', (select jsonb_build_object(
                      'affiliate_email', u.email, 'referral_code', oa.referral_code, 'outcome', oa.outcome,
                      'eligible', oa.eligible_for_commission, 'level', oa.affiliate_level_at_order,
                      'source', oa.source, 'first_touch_at', oa.first_touch_at)
                      from public.order_attributions oa
                      join public.affiliate_profiles a on a.id = oa.affiliate_id
                      join auth.users u on u.id = a.user_id
                     where oa.order_id = v_order.id),
    'lines', coalesce((select jsonb_agg(jsonb_build_object(
                         'product', oi.product_name, 'sku', oi.sku, 'units', oi.quantity,
                         'snapshot', oi.commission_rule_snapshot,
                         'bucket', public.commission_line_bucket(oi.id)) order by oi.product_name)
                         from public.order_items oi where oi.order_id = v_order.id), '[]'::jsonb),
    'ledger', coalesce((select jsonb_agg(jsonb_build_object(
                          'id', l.id, 'created_at', l.created_at, 'bucket', l.bucket,
                          'amount_kobo', l.amount_kobo, 'note', l.note, 'key', l.idempotency_key) order by l.id)
                          from public.commission_ledger l where l.order_id = v_order.id), '[]'::jsonb));
end;
$$;

-- ---------------------------------------------------------------------------
-- Super admin: auditable correction. One append-only row in "available"
-- (positive credit or negative debit) with a reason the affiliate can see.
-- p_request_key makes a double-submitted form write once.
-- ---------------------------------------------------------------------------
create function public.admin_adjust_commission(
  p_affiliate_id uuid,
  p_amount_kobo bigint,
  p_reason text,
  p_request_key uuid,
  p_order_number text default null
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
  v_order uuid;
  v_id bigint;
begin
  if not public.has_role('super_admin') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  if p_request_key is null then
    raise exception 'Missing request key';
  end if;
  select l.id into v_id from public.commission_ledger l where l.idempotency_key = 'adjustment:' || p_request_key;
  if found then
    return v_id;
  end if;
  if p_amount_kobo is null or p_amount_kobo = 0 then
    raise exception 'Enter a non-zero amount';
  end if;
  if char_length(coalesce(v_reason, '')) < 10 then
    raise exception 'Give a reason of at least 10 characters (the affiliate can see it)';
  end if;
  if not exists (select 1 from public.affiliate_profiles where id = p_affiliate_id) then
    raise exception 'Affiliate not found';
  end if;
  if nullif(trim(coalesce(p_order_number, '')), '') is not null then
    select o.id into v_order from public.orders o where o.order_number = upper(trim(p_order_number));
    if v_order is null then
      raise exception 'Order % not found', p_order_number;
    end if;
  end if;

  insert into public.commission_ledger (affiliate_id, order_id, bucket, amount_kobo, idempotency_key, note, actor_id)
  values (p_affiliate_id, v_order, 'available', p_amount_kobo, 'adjustment:' || p_request_key,
          'Adjustment: ' || v_reason, auth.uid())
  returning id into v_id;

  perform public.write_audit('commission_adjustment', 'commission_ledger', v_id::text, null,
    jsonb_build_object('affiliate_id', p_affiliate_id, 'amount_kobo', p_amount_kobo, 'order_id', v_order), v_reason);
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Kitchen Power: purchasing conditions now live in the product page's
-- "More information" section, so the description no longer repeats them.
-- replace() leaves any admin edit of the first paragraph untouched.
-- ---------------------------------------------------------------------------
update public.products
   set description = replace(description,
         E'\n\nOrder 4 litres or more, in whole litres. This sauce is made to order, not pre-stocked: production takes 3–5 working days after payment is confirmed, and delivery starts once production is complete. Delivery time and the delivery fee are separate.',
         ''),
       short_description = replace(short_description, ' From 4 litres, in whole litres.', '')
 where sku = 'SAUCE-LITRE';

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------
revoke execute on function public.request_ip() from public, anon, authenticated;
revoke execute on function public.rate_limit_exceeded(text, text, integer, interval) from public, anon, authenticated;
revoke execute on function public.commission_line_bucket(uuid) from public, anon, authenticated;
revoke execute on function public.affiliate_order_stage(public.orders) from public, anon, authenticated;
revoke execute on function public.my_affiliate_dashboard() from public, anon;
revoke execute on function public.admin_commission_ledger(text, public.commission_bucket, uuid, integer) from public, anon;
revoke execute on function public.admin_commission_order(text) from public, anon;
revoke execute on function public.admin_adjust_commission(uuid, bigint, text, uuid, text) from public, anon;
grant execute on function public.my_affiliate_dashboard() to authenticated;
grant execute on function public.admin_commission_ledger(text, public.commission_bucket, uuid, integer) to authenticated;
grant execute on function public.admin_commission_order(text) to authenticated;
grant execute on function public.admin_adjust_commission(uuid, bigint, text, uuid, text) to authenticated;
