-- =============================================================================
-- Team & Permissions.
--
-- Builds on the existing model: user_roles (super_admin, catalogue_manager,
-- order_operator, finance_operator; super_admin implies every role) checked
-- by has_role() in every RLS policy and admin function. There are no
-- per-user permission overrides: a role is the permission.
--
--   Suspension  staff_suspensions rows (history kept). A suspended account
--               keeps its roles on record but has_role(), is_staff() and
--               my_roles() treat it as having none, so the database refuses
--               it everywhere, not only the screens.
--   Invitation  a super admin invites an email address with roles. The
--               invitation email (notification queue) asks them to sign in
--               with that address through the normal email sign-in link; on
--               sign-in accept_staff_invitations() grants the roles if the
--               signed-in, confirmed email matches an open invitation. No
--               passwords, no service keys, no accounts created for anyone.
--   Safeguards  only super admins manage the team; nobody can suspend
--               themselves; the last active super admin cannot be removed,
--               demoted or suspended (enforced by triggers, so direct table
--               writes are covered too). Every change is in the audit log.
-- =============================================================================

create table public.staff_suspensions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete restrict,
  suspended_at timestamptz not null default now(),
  suspended_by uuid not null,
  reason text not null check (char_length(reason) between 3 and 500),
  reinstated_at timestamptz,
  reinstated_by uuid,
  reinstate_reason text check (char_length(reinstate_reason) <= 500),
  constraint staff_suspensions_reinstated check ((reinstated_at is null) = (reinstated_by is null))
);
create unique index staff_suspensions_active on public.staff_suspensions (user_id) where reinstated_at is null;

create table public.staff_invitations (
  id uuid primary key default gen_random_uuid(),
  email text not null check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and email = lower(email)),
  roles public.app_role[] not null check (cardinality(roles) between 1 and 4),
  invited_by uuid not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '7 days',
  accepted_at timestamptz,
  accepted_by uuid,
  revoked_at timestamptz,
  revoked_by uuid
);
create unique index staff_invitations_open on public.staff_invitations (email)
  where accepted_at is null and revoked_at is null;

-- ---------------------------------------------------------------------------
-- Role checks ignore suspended accounts.
-- ---------------------------------------------------------------------------
create function public.is_suspended(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.staff_suspensions s where s.user_id = p_user_id and s.reinstated_at is null);
$$;

create or replace function public.has_role(required public.app_role)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles ur
    where ur.user_id = auth.uid()
      and (ur.role = required or ur.role = 'super_admin')
  ) and not public.is_suspended(auth.uid());
$$;

create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.user_roles ur where ur.user_id = auth.uid())
     and not public.is_suspended(auth.uid());
$$;

create or replace function public.my_roles()
returns setof public.app_role
language sql
stable
security definer
set search_path = ''
as $$
  select ur.role from public.user_roles ur
   where ur.user_id = auth.uid() and not public.is_suspended(auth.uid());
$$;

-- ---------------------------------------------------------------------------
-- Never leave the business without an active super admin.
-- ---------------------------------------------------------------------------
create function public.active_super_admin_count()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(distinct ur.user_id)::integer from public.user_roles ur
   where ur.role = 'super_admin' and not public.is_suspended(ur.user_id);
$$;

create function public.guard_last_super_admin()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_relevant boolean := tg_table_name = 'staff_suspensions';
begin
  if tg_table_name = 'user_roles' then
    v_relevant := old.role = 'super_admin';
  end if;
  if v_relevant and public.active_super_admin_count() = 0 then
    raise exception 'At least one active super admin must remain. Make someone else a super admin first.'
      using errcode = '42501';
  end if;
  return null;
end;
$$;

create trigger user_roles_keep_super_admin after delete or update on public.user_roles
  for each row execute function public.guard_last_super_admin();
create trigger staff_suspensions_keep_super_admin after insert on public.staff_suspensions
  for each row execute function public.guard_last_super_admin();

-- ---------------------------------------------------------------------------
-- Management functions (super admin only)
-- ---------------------------------------------------------------------------
create function public.require_super_admin()
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.has_role('super_admin') then
    raise exception 'Only a super admin can manage the team' using errcode = '42501';
  end if;
end;
$$;

create function public.parse_roles(p_roles text[])
returns public.app_role[]
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_role text;
begin
  foreach v_role in array coalesce(p_roles, '{}') loop
    if not coalesce(v_role = any (enum_range(null::public.app_role)::text[]), false) then
      raise exception 'Unknown role %', v_role;
    end if;
  end loop;
  return (select coalesce(array_agg(distinct r::public.app_role order by r::public.app_role), '{}')
            from unnest(coalesce(p_roles, '{}')) r);
end;
$$;

-- Staff accounts (anyone with a role or a suspension on record) and open
-- invitations.
create function public.admin_list_staff()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform public.require_super_admin();
  return jsonb_build_object(
    'members', coalesce((
      select jsonb_agg(jsonb_build_object(
               'user_id', u.id, 'email', u.email, 'full_name', p.full_name,
               'roles', coalesce((select jsonb_agg(ur.role order by ur.role) from public.user_roles ur
                                   where ur.user_id = u.id), '[]'::jsonb),
               'since', (select min(ur.granted_at) from public.user_roles ur where ur.user_id = u.id),
               'last_sign_in_at', (to_jsonb(u) ->> 'last_sign_in_at'),
               'suspended', s.id is not null, 'suspended_at', s.suspended_at, 'suspend_reason', s.reason,
               'is_you', u.id = auth.uid())
             order by u.email)
        from auth.users u
        left join public.profiles p on p.id = u.id
        left join public.staff_suspensions s on s.user_id = u.id and s.reinstated_at is null
       where exists (select 1 from public.user_roles ur where ur.user_id = u.id)
          or exists (select 1 from public.staff_suspensions x where x.user_id = u.id)), '[]'::jsonb),
    'invitations', coalesce((
      select jsonb_agg(jsonb_build_object('id', i.id, 'email', i.email, 'roles', to_jsonb(i.roles),
                                          'created_at', i.created_at, 'expires_at', i.expires_at,
                                          'expired', i.expires_at <= now(), 'invited_by_email', u.email)
             order by i.created_at desc)
        from public.staff_invitations i
        left join auth.users u on u.id = i.invited_by
       where i.accepted_at is null and i.revoked_at is null), '[]'::jsonb),
    'active_super_admins', public.active_super_admin_count());
end;
$$;

create function public.admin_invite_staff(p_email text, p_roles text[])
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_roles public.app_role[] := public.parse_roles(p_roles);
  v_old public.staff_invitations;
  v_id uuid;
  v_expires timestamptz;
begin
  perform public.require_super_admin();
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 254 then
    raise exception 'Enter a valid email address';
  end if;
  if cardinality(v_roles) = 0 then
    raise exception 'Choose at least one role';
  end if;
  if exists (select 1 from auth.users u join public.user_roles ur on ur.user_id = u.id
              where lower(u.email) = v_email) then
    raise exception 'This person is already on the team; change their roles instead';
  end if;
  -- A new invitation replaces an earlier open one for the same address.
  for v_old in select * from public.staff_invitations
                where email = v_email and accepted_at is null and revoked_at is null loop
    update public.staff_invitations set revoked_at = now(), revoked_by = auth.uid() where id = v_old.id;
  end loop;
  insert into public.staff_invitations (email, roles, invited_by)
  values (v_email, v_roles, auth.uid())
  returning id, expires_at into v_id, v_expires;

  perform public.queue_notification('staff_invitation', v_email,
    jsonb_build_object('roles', to_jsonb(v_roles), 'expires_at', v_expires,
                       'invited_by', (select coalesce(p.full_name, u.email) from auth.users u
                                        left join public.profiles p on p.id = u.id where u.id = auth.uid())),
    'staff_invitation:' || v_id);
  perform public.write_audit('staff_invited', 'staff', v_email, null,
    jsonb_build_object('email', v_email, 'roles', to_jsonb(v_roles), 'invitation_id', v_id), null);
  return v_id;
end;
$$;

create function public.admin_revoke_staff_invitation(p_invitation_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inv public.staff_invitations;
begin
  perform public.require_super_admin();
  update public.staff_invitations set revoked_at = now(), revoked_by = auth.uid()
   where id = p_invitation_id and accepted_at is null and revoked_at is null
  returning * into v_inv;
  if v_inv.id is null then
    raise exception 'This invitation is no longer open';
  end if;
  perform public.write_audit('staff_invitation_revoked', 'staff', v_inv.email, null,
    jsonb_build_object('email', v_inv.email, 'roles', to_jsonb(v_inv.roles), 'invitation_id', v_inv.id), null);
end;
$$;

-- Called by the app after sign-in: grants the roles of any open, unexpired
-- invitation for the signed-in user's confirmed email address.
create function public.accept_staff_invitations()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
  v_inv public.staff_invitations;
  v_count integer := 0;
begin
  if auth.uid() is null then
    return 0;
  end if;
  select lower(u.email) into v_email from auth.users u
   where u.id = auth.uid() and (to_jsonb(u) ->> 'email_confirmed_at') is not null;
  if v_email is null then
    return 0;
  end if;
  for v_inv in select * from public.staff_invitations
                where email = v_email and accepted_at is null and revoked_at is null and expires_at > now()
                for update loop
    insert into public.user_roles (user_id, role, granted_by)
    select auth.uid(), r, v_inv.invited_by from unnest(v_inv.roles) r
    on conflict (user_id, role) do nothing;
    update public.staff_invitations set accepted_at = now(), accepted_by = auth.uid() where id = v_inv.id;
    perform public.write_audit('staff_invitation_accepted', 'staff', v_email, null,
      jsonb_build_object('email', v_email, 'roles', to_jsonb(v_inv.roles), 'invitation_id', v_inv.id), null);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

create function public.admin_set_staff_roles(p_user_id uuid, p_roles text[], p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_roles public.app_role[] := public.parse_roles(p_roles);
  v_before public.app_role[];
  v_email text;
begin
  perform public.require_super_admin();
  select email into v_email from auth.users where id = p_user_id;
  if v_email is null then
    raise exception 'Unknown account';
  end if;
  select coalesce(array_agg(role order by role), '{}') into v_before from public.user_roles where user_id = p_user_id;
  if cardinality(v_before) = 0 and not exists (select 1 from public.staff_suspensions where user_id = p_user_id) then
    raise exception 'This account is not on the team; invite them instead';
  end if;
  if v_before = v_roles then
    raise exception 'Nothing to change';
  end if;
  if 'super_admin' = any (v_before) and not ('super_admin' = any (v_roles))
     and not public.is_suspended(p_user_id) and public.active_super_admin_count() <= 1 then
    raise exception 'At least one active super admin must remain. Make someone else a super admin first.';
  end if;
  delete from public.user_roles where user_id = p_user_id and not (role = any (v_roles));
  insert into public.user_roles (user_id, role, granted_by)
  select p_user_id, r, auth.uid() from unnest(v_roles) r
  on conflict (user_id, role) do nothing;
  perform public.write_audit('staff_roles_changed', 'staff', v_email,
    jsonb_build_object('email', v_email, 'roles', to_jsonb(v_before)),
    jsonb_build_object('email', v_email, 'roles', to_jsonb(v_roles)),
    nullif(trim(coalesce(p_reason, '')), ''));
end;
$$;

create function public.admin_suspend_staff(p_user_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
begin
  perform public.require_super_admin();
  if p_user_id = auth.uid() then
    raise exception 'You cannot suspend your own account';
  end if;
  select email into v_email from auth.users where id = p_user_id;
  if v_email is null or not exists (select 1 from public.user_roles where user_id = p_user_id) then
    raise exception 'This account is not on the team';
  end if;
  if public.is_suspended(p_user_id) then
    raise exception 'This account is already suspended';
  end if;
  if char_length(coalesce(trim(p_reason), '')) < 3 then
    raise exception 'A reason is required to suspend an account';
  end if;
  insert into public.staff_suspensions (user_id, suspended_by, reason)
  values (p_user_id, auth.uid(), trim(p_reason));
  perform public.write_audit('staff_suspended', 'staff', v_email, null,
    jsonb_build_object('email', v_email), trim(p_reason));
end;
$$;

create function public.admin_reinstate_staff(p_user_id uuid, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
begin
  perform public.require_super_admin();
  select email into v_email from auth.users where id = p_user_id;
  update public.staff_suspensions
     set reinstated_at = now(), reinstated_by = auth.uid(),
         reinstate_reason = nullif(trim(coalesce(p_reason, '')), '')
   where user_id = p_user_id and reinstated_at is null;
  if not found then
    raise exception 'This account is not suspended';
  end if;
  perform public.write_audit('staff_reinstated', 'staff', v_email, null,
    jsonb_build_object('email', v_email), nullif(trim(coalesce(p_reason, '')), ''));
end;
$$;

-- The invitation email is new: keep it away from the previously deployed
-- sender (which cannot render it), as for the application emails.
create or replace function public.claim_events(p_limit integer, p_with_applications boolean)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_claimed jsonb;
begin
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
-- Access
-- ---------------------------------------------------------------------------
alter table public.staff_suspensions enable row level security;
alter table public.staff_invitations enable row level security;
create policy staff_suspensions_read on public.staff_suspensions
  for select to authenticated using (public.has_role('super_admin'));
create policy staff_invitations_read on public.staff_invitations
  for select to authenticated using (public.has_role('super_admin'));
grant select, insert, update, delete on public.staff_suspensions, public.staff_invitations
  to anon, authenticated, service_role;

create trigger staff_suspensions_audit after insert or update or delete on public.staff_suspensions
  for each row execute function public.audit_row_change();

revoke execute on function public.is_suspended(uuid) from public, anon, authenticated;
revoke execute on function public.active_super_admin_count() from public, anon, authenticated;
revoke execute on function public.guard_last_super_admin() from public, anon, authenticated;
revoke execute on function public.require_super_admin() from public, anon, authenticated;
revoke execute on function public.parse_roles(text[]) from public, anon, authenticated;
revoke execute on function public.admin_list_staff() from public, anon;
revoke execute on function public.admin_invite_staff(text, text[]) from public, anon;
revoke execute on function public.admin_revoke_staff_invitation(uuid) from public, anon;
revoke execute on function public.accept_staff_invitations() from public, anon;
revoke execute on function public.admin_set_staff_roles(uuid, text[], text) from public, anon;
revoke execute on function public.admin_suspend_staff(uuid, text) from public, anon;
revoke execute on function public.admin_reinstate_staff(uuid, text) from public, anon;
grant execute on function public.admin_list_staff() to authenticated;
grant execute on function public.admin_invite_staff(text, text[]) to authenticated;
grant execute on function public.admin_revoke_staff_invitation(uuid) to authenticated;
grant execute on function public.accept_staff_invitations() to authenticated;
grant execute on function public.admin_set_staff_roles(uuid, text[], text) to authenticated;
grant execute on function public.admin_suspend_staff(uuid, text) to authenticated;
grant execute on function public.admin_reinstate_staff(uuid, text) to authenticated;
