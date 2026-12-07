-- =============================================================================
-- Marketing subscriptions: guest sign-up (homepage and footer), consent
-- history, registration opt-in, account linking, admin unsubscribe, and a
-- database guarantee that marketing email only goes to current subscribers.
--
-- Builds on marketing_subscriptions (…120600): one row per (channel, address)
-- with the current state and the unsubscribe token. Every change of consent
-- is now also written to the append-only marketing_subscription_events.
-- No marketing email is sent: send-notifications still skips the category.
-- =============================================================================

alter table public.marketing_subscriptions
  -- Version label of the consent wording the person agreed to (frontend constant).
  add column consent_version text check (char_length(consent_version) <= 60);

create table public.marketing_subscription_events (
  id bigint generated always as identity primary key,
  subscription_id uuid not null references public.marketing_subscriptions (id),
  channel public.marketing_channel not null,
  address text not null,
  customer_id uuid references auth.users (id) on delete set null,
  action text not null check (action in ('subscribed', 'unsubscribed')),
  source text not null check (source in
    ('homepage', 'footer', 'account', 'registration', 'checkout', 'unsubscribe_link', 'admin')),
  consent_version text,
  -- e.g. {"prechecked": true} for the registration box, or an admin's reason.
  detail jsonb,
  actor_id uuid,
  created_at timestamptz not null default now()
);

create index marketing_subscription_events_sub_idx
  on public.marketing_subscription_events (subscription_id, created_at);

create trigger marketing_subscription_events_append_only
  before update or delete on public.marketing_subscription_events
  for each row execute function public.prevent_mutation();

alter table public.marketing_subscription_events enable row level security;
create policy marketing_subscription_events_read on public.marketing_subscription_events
  for select to authenticated using (customer_id = auth.uid() or public.has_role('super_admin'));
grant select, insert, update, delete on public.marketing_subscription_events to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- History trigger. Writers set app.marketing_source / app.marketing_detail
-- for the transaction; create_order (checkout opt-in, …120700) is the one
-- writer that does not, hence the 'checkout' fallback on updates.
-- ---------------------------------------------------------------------------
create function public.log_marketing_subscription_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE'
     and new.status = old.status
     and new.consented_at is not distinct from old.consented_at then
    return null; -- no change of consent (e.g. account linking)
  end if;
  insert into public.marketing_subscription_events
    (subscription_id, channel, address, customer_id, action, source, consent_version, detail, actor_id)
  values (
    new.id, new.channel, new.address, new.customer_id, new.status,
    coalesce(nullif(current_setting('app.marketing_source', true), ''),
             case when tg_op = 'INSERT' then new.source else 'checkout' end),
    case when new.status = 'subscribed' then new.consent_version end,
    nullif(current_setting('app.marketing_detail', true), '')::jsonb,
    auth.uid());
  return null;
end;
$$;

create trigger marketing_subscriptions_history
  after insert or update on public.marketing_subscriptions
  for each row execute function public.log_marketing_subscription_change();

-- ---------------------------------------------------------------------------
-- Internal: set an email address's marketing preference. Links the row to
-- the account with that email when there is one.
-- ---------------------------------------------------------------------------
create function public.set_marketing_email(
  p_email text,
  p_subscribed boolean,
  p_source text,
  p_consent_version text default null,
  p_detail jsonb default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_customer uuid;
begin
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 254 then
    raise exception 'Enter a valid email address' using errcode = '22023';
  end if;
  select u.id into v_customer from auth.users u where lower(u.email) = v_email;
  perform set_config('app.marketing_source', p_source, true);
  perform set_config('app.marketing_detail', coalesce(p_detail::text, ''), true);

  insert into public.marketing_subscriptions
    (channel, address, customer_id, status, source, consented_at, unsubscribed_at, consent_version)
  values ('email', v_email, v_customer,
          case when p_subscribed then 'subscribed' else 'unsubscribed' end, p_source,
          case when p_subscribed then now() end, case when p_subscribed then null else now() end,
          case when p_subscribed then p_consent_version end)
  on conflict (channel, address) do update
    set customer_id = coalesce(public.marketing_subscriptions.customer_id, excluded.customer_id),
        status = excluded.status,
        consented_at = case when p_subscribed then now() else public.marketing_subscriptions.consented_at end,
        unsubscribed_at = case when p_subscribed then null
                               else coalesce(public.marketing_subscriptions.unsubscribed_at, now()) end,
        consent_version = case when p_subscribed then p_consent_version
                               else public.marketing_subscriptions.consent_version end
    -- An unsubscribe of an already unsubscribed address changes nothing.
    where p_subscribed or public.marketing_subscriptions.status = 'subscribed';

  perform set_config('app.marketing_source', '', true);
  perform set_config('app.marketing_detail', '', true);
  return case when p_subscribed then 'subscribed' else 'unsubscribed' end;
end;
$$;

-- ---------------------------------------------------------------------------
-- Public: subscribe from the homepage or footer form. No account needed. The
-- answer is the same whether or not the address was already subscribed, so
-- the form reveals nothing about other people's subscriptions.
-- ---------------------------------------------------------------------------
create function public.subscribe_marketing_email(p_email text, p_source text, p_consent_version text)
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
  return public.set_marketing_email(p_email, true, p_source, trim(p_consent_version), null);
end;
$$;

-- Signed-in customers: change their own preference (account page).
create or replace function public.set_my_marketing_email(p_subscribed boolean)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
begin
  if auth.uid() is null then
    raise exception 'Sign in required' using errcode = '42501';
  end if;
  select lower(u.email) into v_email from auth.users u where u.id = auth.uid();
  if v_email is null then
    raise exception 'No email address on this account';
  end if;
  return public.set_marketing_email(v_email, coalesce(p_subscribed, false), 'account',
    case when p_subscribed then 'account-toggle' end, null);
end;
$$;

-- Public: one-click unsubscribe link (unchanged contract, now with history).
create or replace function public.unsubscribe_marketing(p_token text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_address text;
begin
  if coalesce(p_token, '') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
    return false;
  end if;
  select s.address into v_address from public.marketing_subscriptions s
   where s.unsubscribe_token = p_token::uuid and s.channel = 'email';
  if not found then
    return false;
  end if;
  perform public.set_marketing_email(v_address, false, 'unsubscribe_link', null, null);
  return true;
end;
$$;

-- Admin: unsubscribe someone on request. Admins cannot subscribe people.
create function public.admin_unsubscribe_marketing(p_subscription_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_address text;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  if not public.has_role('super_admin') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  if char_length(coalesce(v_reason, '')) < 3 then
    raise exception 'A reason is required';
  end if;
  select s.address into v_address from public.marketing_subscriptions s
   where s.id = p_subscription_id and s.channel = 'email';
  if not found then
    raise exception 'Subscription not found';
  end if;
  perform public.set_marketing_email(v_address, false, 'admin', null, jsonb_build_object('reason', v_reason));
end;
$$;

-- ---------------------------------------------------------------------------
-- New accounts: link an earlier guest subscription to the account, and apply
-- the registration opt-in sent with the sign-up (auth user metadata
-- marketing_opt_in / marketing_consent_version / marketing_prechecked).
-- An existing record (subscribed or unsubscribed) is never overridden, so a
-- person who opted out is not re-subscribed by creating an account.
-- ---------------------------------------------------------------------------
create function public.marketing_on_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text := lower(trim(coalesce(new.email, '')));
  v_meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  if v_email = '' then
    return new;
  end if;
  update public.marketing_subscriptions
     set customer_id = new.id
   where channel = 'email' and address = v_email and customer_id is null;
  if not found and coalesce((v_meta ->> 'marketing_opt_in')::boolean, false) then
    perform public.set_marketing_email(v_email, true, 'registration',
      left(coalesce(v_meta ->> 'marketing_consent_version', 'unknown'), 60),
      jsonb_build_object('prechecked', coalesce((v_meta ->> 'marketing_prechecked')::boolean, false)));
  end if;
  return new;
end;
$$;

create trigger on_auth_user_created_marketing
  after insert on auth.users
  for each row execute function public.marketing_on_new_auth_user();

-- Existing accounts: link guest-era rows to matching accounts.
update public.marketing_subscriptions s
   set customer_id = u.id
  from auth.users u
 where s.customer_id is null and s.channel = 'email' and lower(u.email) = s.address;

-- ---------------------------------------------------------------------------
-- Sending guarantee: marketing events go only to current subscribers. The
-- check runs when events are claimed for sending, so an unsubscribe takes
-- effect even for messages already queued.
-- ---------------------------------------------------------------------------
create function public.marketing_email_allowed(p_address text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.marketing_subscriptions s
     where s.channel = 'email' and s.address = lower(trim(p_address)) and s.status = 'subscribed');
$$;

create or replace function public.claim_notification_events(p_limit integer)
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
        where q.status = 'queued'
           or (q.status = 'sending' and q.claimed_at < now() - interval '10 minutes')
        order by q.created_at
        limit greatest(1, least(coalesce(p_limit, 20), 100))
        for update skip locked)
    returning e.id, e.event_type, e.category, e.order_id, e.recipient, e.idempotency_key, e.attempts
  )
  select coalesce(jsonb_agg(to_jsonb(c) order by c.id), '[]'::jsonb) into v_claimed from claimed c;
  return v_claimed;
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------
revoke execute on function public.log_marketing_subscription_change() from public, anon, authenticated;
revoke execute on function public.set_marketing_email(text, boolean, text, text, jsonb) from public, anon, authenticated;
revoke execute on function public.marketing_on_new_auth_user() from public, anon, authenticated;
revoke execute on function public.marketing_email_allowed(text) from public, anon, authenticated;
revoke execute on function public.admin_unsubscribe_marketing(uuid, text) from public, anon;
grant execute on function public.subscribe_marketing_email(text, text, text) to anon, authenticated;
grant execute on function public.admin_unsubscribe_marketing(uuid, text) to authenticated;
