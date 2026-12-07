-- =============================================================================
-- Phase 2: affiliate level progression (master plan 6.1).
--
-- Qualifying sales = product line totals (after any line discount, never the
-- delivery fee) of orders credited to the affiliate (eligible attribution:
-- not self-referrals, not expired, not inactive affiliates), counted at the
-- completion and full payment. Cancelled and refunded
-- orders never count: the sum is recalculated from current order states, so
-- a refund removes the order from the total.
--
-- Automatic promotion is OFF (`affiliate_level_progression_enabled`) until the
-- owner approves the definition (OWNER_DECISIONS A4). Levels only rise
-- automatically; a reversal never demotes (also A4). Super admins may set a
-- level by hand, with a reason; every change is in affiliate_level_history
-- (append-only) and the audit log.
-- =============================================================================

insert into public.app_settings (key, value, description, approval_status) values
  ('affiliate_level_progression_enabled', 'false',
   'Affiliates move up a level automatically when their qualifying sales reach its threshold (off until the qualifying-sales definition is approved).',
   'pending_owner_approval'),
  ('affiliate_qualifying_sales_rule',
   '{"include_bundles": true, "include_wholesale": false}',
   'Qualifying sales are completed, fully paid product sales credited to the affiliate (never delivery, self-purchases, cancelled or refunded orders). These flags say whether bundle lines and wholesale orders also count.',
   'proposed')
on conflict (key) do nothing;

-- Internal: confirmed qualifying sales of one affiliate, in kobo.
create function public.affiliate_qualifying_sales(p_affiliate_id uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  with rule as (
    select coalesce(public.setting('affiliate_qualifying_sales_rule'), '{}'::jsonb) as r
  )
  select coalesce(sum(oi.line_total_kobo), 0)::bigint
    from public.order_attributions oa
    join public.orders o on o.id = oa.order_id
    join public.order_items oi on oi.order_id = o.id
    cross join rule
   where oa.affiliate_id = p_affiliate_id
     and oa.eligible_for_commission
     and o.status not in ('cancelled', 'refunded')
     -- Completed and fully paid (Pay on Delivery: cash collected), exactly
     -- when commission becomes available. Placed or merely paid never counts.
     and public.commission_target_bucket(o) = 'available'
     and (coalesce((rule.r ->> 'include_wholesale')::boolean, false) or o.pricing_context = 'retail')
     and (coalesce((rule.r ->> 'include_bundles')::boolean, true) or oi.product_kind <> 'bundle');
$$;

-- Internal: promotes an affiliate whose qualifying sales reach a higher
-- confirmed level. Does nothing while progression is switched off.
create function public.evaluate_affiliate_level(p_affiliate_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_affiliate public.affiliate_profiles;
  v_sales bigint;
  v_target integer;
begin
  select * into v_affiliate from public.affiliate_profiles where id = p_affiliate_id for update;
  if not found then
    return null;
  end if;
  if not coalesce((public.setting('affiliate_level_progression_enabled') #>> '{}')::boolean, false)
     or v_affiliate.status <> 'active' then
    return v_affiliate.current_level;
  end if;
  v_sales := public.affiliate_qualifying_sales(p_affiliate_id);
  select max(l.level) into v_target
    from public.affiliate_levels l
   where l.approval_status = 'confirmed' and l.min_qualifying_sales_kobo <= v_sales;
  if v_target is null or v_target <= v_affiliate.current_level then
    return v_affiliate.current_level;
  end if;
  update public.affiliate_profiles set current_level = v_target where id = p_affiliate_id;
  insert into public.affiliate_level_history (affiliate_id, from_level, to_level, reason, actor_id)
  values (p_affiliate_id, v_affiliate.current_level, v_target,
          'Automatic: qualifying sales reached ' || (v_sales / 100) || ' naira', null);
  return v_target;
end;
$$;

create function public.affiliate_level_on_order_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.evaluate_affiliate_level(oa.affiliate_id)
     from public.order_attributions oa
    where oa.order_id = new.id and oa.eligible_for_commission;
  return null;
end;
$$;

create trigger orders_affiliate_level after update of status, payment_status, pod_collection_status
  on public.orders
  for each row
  when (old.status is distinct from new.status
        or old.payment_status is distinct from new.payment_status
        or old.pod_collection_status is distinct from new.pod_collection_status)
  execute function public.affiliate_level_on_order_change();

-- Internal: level, qualifying sales and the next threshold.
create function public.affiliate_level_progress(p_affiliate_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'current_level', a.current_level,
    'qualifying_sales_kobo', public.affiliate_qualifying_sales(a.id),
    'progression_enabled',
      coalesce((public.setting('affiliate_level_progression_enabled') #>> '{}')::boolean, false),
    'levels', (select jsonb_agg(jsonb_build_object(
                 'level', l.level, 'name', l.name, 'min_qualifying_sales_kobo', l.min_qualifying_sales_kobo)
                 order by l.level)
                 from public.affiliate_levels l where l.approval_status = 'confirmed'),
    'history', coalesce((select jsonb_agg(jsonb_build_object(
                 'from_level', h.from_level, 'to_level', h.to_level, 'reason', h.reason,
                 'by_staff', h.actor_id is not null, 'created_at', h.created_at)
                 order by h.created_at desc, h.id desc)
                 from public.affiliate_level_history h where h.affiliate_id = a.id), '[]'::jsonb))
    from public.affiliate_profiles a
   where a.id = p_affiliate_id;
$$;

-- Affiliate: own progress.
create function public.my_affiliate_level_progress()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select public.affiliate_level_progress(public.my_affiliate_id());
$$;

-- Staff: one affiliate's progress.
create function public.admin_affiliate_level_progress(p_affiliate_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (public.has_role('super_admin') or public.has_role('finance_operator')) then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  return public.affiliate_level_progress(p_affiliate_id);
end;
$$;

-- Super admin: set a level by hand (correction, or before automatic
-- progression is approved). Reason required; recorded in the level history.
create function public.admin_set_affiliate_level(p_affiliate_id uuid, p_level integer, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_affiliate public.affiliate_profiles;
  v_reason text := trim(coalesce(p_reason, ''));
begin
  if not public.has_role('super_admin') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  if char_length(v_reason) < 3 then
    raise exception 'A reason is required to change a level';
  end if;
  select * into v_affiliate from public.affiliate_profiles where id = p_affiliate_id for update;
  if not found then
    raise exception 'Affiliate not found';
  end if;
  if not exists (select 1 from public.affiliate_levels l
                  where l.level = p_level and l.approval_status = 'confirmed') then
    raise exception 'Unknown level';
  end if;
  if p_level = v_affiliate.current_level then
    raise exception 'The affiliate is already at this level';
  end if;
  update public.affiliate_profiles set current_level = p_level where id = p_affiliate_id;
  insert into public.affiliate_level_history (affiliate_id, from_level, to_level, reason, actor_id)
  values (p_affiliate_id, v_affiliate.current_level, p_level, v_reason, auth.uid());
end;
$$;

-- Super admin: apply automatic progression to every active affiliate (e.g.
-- right after progression is switched on). Returns how many moved up.
create function public.admin_evaluate_affiliate_levels()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_row record;
  v_moved integer := 0;
begin
  if not public.has_role('super_admin') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  for v_row in select id, current_level from public.affiliate_profiles where status = 'active' loop
    if public.evaluate_affiliate_level(v_row.id) > v_row.current_level then
      v_moved := v_moved + 1;
    end if;
  end loop;
  return v_moved;
end;
$$;

-- Settings guard: the two new settings stay locked while awaiting the owner.
create or replace function public.guard_app_setting_change()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user not in ('authenticated', 'anon') then
    return new;
  end if;
  if new.key is distinct from old.key or new.description is distinct from old.description then
    raise exception 'Only the value of a setting can be changed here' using errcode = '42501';
  end if;
  if new.approval_status is distinct from old.approval_status then
    raise exception 'Approval status changes only with a recorded owner decision' using errcode = '42501';
  end if;
  if new.value is not distinct from old.value then
    return new;
  end if;
  if old.key in ('affiliate_withdrawals_enabled', 'pod_restriction_matching', 'attribution_model',
                 'affiliate_level_progression_enabled', 'affiliate_qualifying_sales_rule')
     and old.approval_status <> 'confirmed' then
    raise exception 'This setting is waiting for an owner decision and cannot be changed here'
      using errcode = '42501';
  end if;

  case old.key
    when 'affiliate_withdrawal_minimum_kobo' then
      if not (new.value = 'null'::jsonb
              or (jsonb_typeof(new.value) = 'number' and (new.value #>> '{}')::numeric = trunc((new.value #>> '{}')::numeric)
                  and (new.value #>> '{}')::numeric between 100 and 100000000000)) then
        raise exception 'Enter a whole naira amount of at least ₦1, or leave it unset' using errcode = '22023';
      end if;
    when 'attribution_window_days' then
      if not (jsonb_typeof(new.value) = 'number' and (new.value #>> '{}')::numeric = trunc((new.value #>> '{}')::numeric)
              and (new.value #>> '{}')::numeric between 1 and 365) then
        raise exception 'Enter a whole number of days between 1 and 365' using errcode = '22023';
      end if;
    when 'checkout_reservation_minutes' then
      if not (jsonb_typeof(new.value) = 'number' and (new.value #>> '{}')::numeric = trunc((new.value #>> '{}')::numeric)
              and (new.value #>> '{}')::numeric between 5 and 1440) then
        raise exception 'Enter a whole number of minutes between 5 and 1440' using errcode = '22023';
      end if;
    when 'business_notification_email' then
      if not (jsonb_typeof(new.value) = 'string'
              and ((new.value #>> '{}') = '' or (new.value #>> '{}') ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')) then
        raise exception 'Enter a valid email address, or leave it empty for none' using errcode = '22023';
      end if;
    else
      if jsonb_typeof(new.value) is distinct from jsonb_typeof(old.value) then
        raise exception 'The new value has the wrong type' using errcode = '22023';
      end if;
  end case;
  return new;
end;
$$;

revoke execute on function public.affiliate_qualifying_sales(uuid) from public, anon, authenticated;
revoke execute on function public.evaluate_affiliate_level(uuid) from public, anon, authenticated;
revoke execute on function public.affiliate_level_on_order_change() from public, anon, authenticated;
revoke execute on function public.affiliate_level_progress(uuid) from public, anon, authenticated;
revoke execute on function public.my_affiliate_level_progress() from public, anon;
revoke execute on function public.admin_affiliate_level_progress(uuid) from public, anon;
revoke execute on function public.admin_set_affiliate_level(uuid, integer, text) from public, anon;
revoke execute on function public.admin_evaluate_affiliate_levels() from public, anon;
grant execute on function public.my_affiliate_level_progress() to authenticated;
grant execute on function public.admin_affiliate_level_progress(uuid) to authenticated;
grant execute on function public.admin_set_affiliate_level(uuid, integer, text) to authenticated;
grant execute on function public.admin_evaluate_affiliate_levels() to authenticated;
