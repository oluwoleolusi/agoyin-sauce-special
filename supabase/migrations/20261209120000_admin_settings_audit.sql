-- =============================================================================
-- Admin refinement: settings guard and a filtered, paged audit-log feed.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Settings guard. Through the API (the admin screen), a super admin may edit
-- values, but:
--   * approval status is changed only by a recorded owner decision (migration);
--   * settings that would switch on an unapproved business rule cannot be
--     changed while they await owner approval;
--   * values must have the expected shape (no free-form JSON).
-- Migrations and maintenance as the database owner are unaffected.
-- ---------------------------------------------------------------------------
create function public.guard_app_setting_change()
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
  if old.key in ('affiliate_withdrawals_enabled', 'pod_restriction_matching', 'attribution_model')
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

create trigger app_settings_guard
  before update on public.app_settings
  for each row execute function public.guard_app_setting_change();

-- ---------------------------------------------------------------------------
-- Audit feed for finance and super admins: newest first, keyset paging,
-- filters by entity types, actor, date range (Lagos days) and text search.
-- Adds the actor's email so the screen never shows raw ids.
-- ---------------------------------------------------------------------------
create function public.admin_audit_feed(
  p_entity_types text[] default null,
  p_actor uuid default null,
  p_from date default null,
  p_to date default null,
  p_search text default null,
  p_before_id bigint default null,
  p_limit integer default 50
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
    select jsonb_agg(r order by (r ->> 'id')::bigint desc)
      from (
        select jsonb_build_object(
                 'id', a.id, 'created_at', a.created_at, 'action', a.action,
                 'entity_type', a.entity_type, 'entity_id', a.entity_id,
                 'reason', a.reason, 'before', a.before_data, 'after', a.after_data,
                 'actor_id', a.actor_id, 'actor_email', u.email) as r
          from public.admin_audit_log a
          left join auth.users u on u.id = a.actor_id
         where (p_entity_types is null or a.entity_type = any (p_entity_types))
           and (p_actor is null or a.actor_id = p_actor)
           and (p_from is null or a.created_at >= (p_from::timestamp at time zone 'Africa/Lagos'))
           and (p_to is null or a.created_at < ((p_to + 1)::timestamp at time zone 'Africa/Lagos'))
           and (p_before_id is null or a.id < p_before_id)
           and (v_search is null
                or lower(a.action) like '%' || v_search || '%'
                or lower(a.entity_type) like '%' || v_search || '%'
                or lower(coalesce(a.entity_id, '')) like '%' || v_search || '%'
                or lower(coalesce(a.reason, '')) like '%' || v_search || '%'
                or lower(coalesce(a.after_data::text, '')) like '%' || v_search || '%'
                or lower(coalesce(u.email, '')) like '%' || v_search || '%')
         order by a.id desc
         limit greatest(1, least(coalesce(p_limit, 50), 200))
      ) rows
  ), '[]'::jsonb);
end;
$$;

-- People who appear as actors in the audit log (for the actor filter).
create function public.admin_audit_actors()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.has_role('finance_operator') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('id', u.id, 'email', u.email) order by u.email)
      from auth.users u
     where exists (select 1 from public.admin_audit_log a where a.actor_id = u.id)
  ), '[]'::jsonb);
end;
$$;

revoke execute on function public.guard_app_setting_change() from public, anon, authenticated;
revoke execute on function public.admin_audit_feed(text[], uuid, date, date, text, bigint, integer) from public, anon;
revoke execute on function public.admin_audit_actors() from public, anon;
grant execute on function public.admin_audit_feed(text[], uuid, date, date, text, bigint, integer) to authenticated;
grant execute on function public.admin_audit_actors() to authenticated;
