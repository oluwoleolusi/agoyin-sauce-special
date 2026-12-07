-- =============================================================================
-- Phase 2, increment 1: affiliate onboarding and referral identity.
--
-- A signed-in customer applies; a super admin approves (issuing the referral
-- code) or rejects with a reason; approved affiliates can later be suspended,
-- reinstated or terminated. Builds on the Phase 1 tables (…120500_affiliate):
-- capture_referral and attribute_order already accept only active codes of
-- active affiliates, so pending, rejected and suspended affiliates earn
-- nothing without any change to the checkout functions.
--
-- Manual approval is the conservative default: no owner decision allows
-- automatic approval (OWNER_DECISIONS_REQUIRED.md A7).
-- =============================================================================

-- Only referenced inside function bodies below, so it is safe to add in the
-- same transaction as those functions.
alter type public.affiliate_status add value if not exists 'rejected' after 'pending';

alter table public.affiliate_profiles
  add column applied_at timestamptz,
  add column application_note text check (char_length(application_note) <= 1000),
  -- Code the applicant would like; issued only on approval, if still free.
  add column requested_code text check (requested_code ~ '^[A-Z0-9][A-Z0-9_-]{2,31}$'),
  add column reviewed_at timestamptz,
  add column reviewed_by uuid references auth.users (id),
  add column review_note text check (char_length(review_note) <= 1000);

create index affiliate_profiles_status_idx on public.affiliate_profiles (status, applied_at);

-- ---------------------------------------------------------------------------
-- Referral code generation (internal). Codes are public identifiers shared in
-- links, not secrets; uniqueness is enforced by referral_codes.code.
-- ---------------------------------------------------------------------------
create function public.generate_referral_code()
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  -- No 0/O, 1/I/L: codes are read aloud and typed from social posts.
  v_alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_code text;
begin
  loop
    v_code := '';
    for i in 1..8 loop
      v_code := v_code || substr(v_alphabet, 1 + floor(random() * length(v_alphabet))::integer, 1);
    end loop;
    exit when not exists (select 1 from public.referral_codes where code = v_code);
  end loop;
  return v_code;
end;
$$;

create function public.normalise_referral_code(p_code text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_code text := nullif(upper(trim(coalesce(p_code, ''))), '');
begin
  if v_code is not null and v_code !~ '^[A-Z0-9][A-Z0-9_-]{2,31}$' then
    raise exception 'Referral codes are 3 to 32 letters, numbers, hyphens or underscores, starting with a letter or number'
      using errcode = '22023';
  end if;
  return v_code;
end;
$$;

-- ---------------------------------------------------------------------------
-- Customer: apply to join the affiliate programme.
-- ---------------------------------------------------------------------------
create function public.apply_as_affiliate(p_requested_code text default null, p_note text default null)
returns public.affiliate_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_code text := public.normalise_referral_code(p_requested_code);
  v_note text := nullif(trim(coalesce(p_note, '')), '');
  v_existing public.affiliate_profiles;
begin
  if v_user is null then
    raise exception 'Sign in to apply' using errcode = '42501';
  end if;
  if char_length(v_note) > 1000 then
    raise exception 'Keep the note under 1,000 characters' using errcode = '22023';
  end if;
  if v_code is not null and exists (select 1 from public.referral_codes where code = v_code) then
    raise exception 'That referral code is already taken' using errcode = '23505';
  end if;

  select * into v_existing from public.affiliate_profiles where user_id = v_user for update;
  if not found then
    insert into public.affiliate_profiles (user_id, status, current_level, applied_at, application_note, requested_code)
    values (v_user, 'pending', 1, now(), v_note, v_code);
    return 'pending';
  end if;

  if v_existing.status::text = 'rejected' then
    -- A rejected applicant may apply again; the earlier review stays in the audit log.
    update public.affiliate_profiles
       set status = 'pending', applied_at = now(), application_note = v_note, requested_code = v_code,
           reviewed_at = null, reviewed_by = null, review_note = null
     where id = v_existing.id;
    return 'pending';
  end if;
  if v_existing.status = 'pending' then
    raise exception 'Your application is already being reviewed' using errcode = '23505';
  end if;
  raise exception 'This account is already in the affiliate programme' using errcode = '23505';
end;
$$;

-- ---------------------------------------------------------------------------
-- Admin: approve (issuing the referral code) or reject a pending application.
-- ---------------------------------------------------------------------------
create function public.admin_review_affiliate(
  p_affiliate_id uuid,
  p_approve boolean,
  p_code text default null,
  p_reason text default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_affiliate public.affiliate_profiles;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
  v_code text;
begin
  if not public.has_role('super_admin') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  select * into v_affiliate from public.affiliate_profiles where id = p_affiliate_id for update;
  if not found then
    raise exception 'Affiliate not found';
  end if;
  if v_affiliate.status <> 'pending' then
    raise exception 'Only pending applications can be reviewed (this one is %)', v_affiliate.status;
  end if;

  if not p_approve then
    if char_length(coalesce(v_reason, '')) < 3 then
      raise exception 'A reason is required to reject an application';
    end if;
    update public.affiliate_profiles
       set status = 'rejected', reviewed_at = now(), reviewed_by = auth.uid(), review_note = v_reason
     where id = p_affiliate_id;
    perform public.write_audit('affiliate_rejected', 'affiliate_profiles', p_affiliate_id::text,
      jsonb_build_object('status', v_affiliate.status), jsonb_build_object('status', 'rejected'), v_reason);
    return null;
  end if;

  v_code := coalesce(public.normalise_referral_code(p_code), v_affiliate.requested_code);
  if v_code is not null and exists (select 1 from public.referral_codes where code = v_code) then
    raise exception 'Referral code % is already taken; choose another or leave it blank to generate one', v_code
      using errcode = '23505';
  end if;
  v_code := coalesce(v_code, public.generate_referral_code());

  update public.affiliate_profiles
     set status = 'active', approved_at = now(), approved_by = auth.uid(),
         reviewed_at = now(), reviewed_by = auth.uid(), review_note = v_reason
   where id = p_affiliate_id;

  -- Level 1 is reached on registration (master plan 6.1).
  insert into public.affiliate_level_history (affiliate_id, from_level, to_level, reason, actor_id)
  values (p_affiliate_id, null, v_affiliate.current_level, 'Registration approved', auth.uid());

  insert into public.referral_codes (affiliate_id, code) values (p_affiliate_id, v_code);

  perform public.write_audit('affiliate_approved', 'affiliate_profiles', p_affiliate_id::text,
    jsonb_build_object('status', v_affiliate.status),
    jsonb_build_object('status', 'active', 'referral_code', v_code), v_reason);
  return v_code;
end;
$$;

-- ---------------------------------------------------------------------------
-- Admin: suspend, reinstate or terminate an approved affiliate. Suspended and
-- terminated affiliates' links stop attributing (capture_referral and
-- attribute_order require an active affiliate). Termination is final.
-- ---------------------------------------------------------------------------
create function public.admin_set_affiliate_status(
  p_affiliate_id uuid,
  p_status public.affiliate_status,
  p_reason text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_affiliate public.affiliate_profiles;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  if not public.has_role('super_admin') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  if char_length(coalesce(v_reason, '')) < 3 then
    raise exception 'A reason is required for this change';
  end if;
  select * into v_affiliate from public.affiliate_profiles where id = p_affiliate_id for update;
  if not found then
    raise exception 'Affiliate not found';
  end if;
  if not (
    (v_affiliate.status = 'active' and p_status in ('suspended', 'terminated'))
    or (v_affiliate.status = 'suspended' and p_status in ('active', 'terminated'))
  ) then
    raise exception 'Cannot move an affiliate from % to %', v_affiliate.status, p_status;
  end if;

  update public.affiliate_profiles set status = p_status where id = p_affiliate_id;
  perform public.write_audit('affiliate_status_change', 'affiliate_profiles', p_affiliate_id::text,
    jsonb_build_object('status', v_affiliate.status), jsonb_build_object('status', p_status), v_reason);
end;
$$;

-- ---------------------------------------------------------------------------
-- Admin: affiliates with contact details (auth emails are not readable through
-- the API), active codes and attributed-order counts.
-- ---------------------------------------------------------------------------
create function public.admin_list_affiliates()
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
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', a.id,
      'email', u.email,
      'full_name', p.full_name,
      'phone_e164', p.phone_e164,
      'status', a.status,
      'current_level', a.current_level,
      'applied_at', a.applied_at,
      'application_note', a.application_note,
      'requested_code', a.requested_code,
      'reviewed_at', a.reviewed_at,
      'review_note', a.review_note,
      'approved_at', a.approved_at,
      'created_at', a.created_at,
      'codes', coalesce((select jsonb_agg(rc.code order by rc.created_at)
                           from public.referral_codes rc
                          where rc.affiliate_id = a.id and rc.is_active), '[]'::jsonb),
      'attributed_orders', (select count(*) from public.order_attributions oa
                             where oa.affiliate_id = a.id and oa.eligible_for_commission))
      order by (a.status = 'pending') desc, coalesce(a.applied_at, a.created_at) desc)
      from public.affiliate_profiles a
      join auth.users u on u.id = a.user_id
      left join public.profiles p on p.id = a.user_id
  ), '[]'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges: internal helpers are not callable through the API; the RPCs
-- check the caller themselves.
-- ---------------------------------------------------------------------------
revoke execute on function public.generate_referral_code() from public, anon, authenticated;
revoke execute on function public.apply_as_affiliate(text, text) from public, anon;
revoke execute on function public.admin_review_affiliate(uuid, boolean, text, text) from public, anon;
revoke execute on function public.admin_set_affiliate_status(uuid, public.affiliate_status, text) from public, anon;
revoke execute on function public.admin_list_affiliates() from public, anon;
grant execute on function public.apply_as_affiliate(text, text) to authenticated;
grant execute on function public.admin_review_affiliate(uuid, boolean, text, text) to authenticated;
grant execute on function public.admin_set_affiliate_status(uuid, public.affiliate_status, text) to authenticated;
grant execute on function public.admin_list_affiliates() to authenticated;
