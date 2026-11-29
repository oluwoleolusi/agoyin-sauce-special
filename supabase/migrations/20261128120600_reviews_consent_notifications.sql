-- =============================================================================
-- Reviews (structure + RLS; moderation workflow is Phase 6), consent records,
-- marketing subscriptions and a notification outbox.
-- =============================================================================

create type public.review_status as enum ('pending', 'approved', 'rejected');

create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete restrict,
  -- One review per purchased order item (verified purchase).
  order_item_id uuid not null unique references public.order_items (id) on delete restrict,
  customer_id uuid not null references auth.users (id) on delete cascade,
  rating integer not null check (rating between 1 and 5),
  title text check (char_length(title) <= 120),
  body text check (char_length(body) <= 4000),
  status public.review_status not null default 'pending',
  created_at timestamptz not null default now(),
  moderated_at timestamptz,
  moderated_by uuid
);

create table public.review_moderation_events (
  id bigint generated always as identity primary key,
  review_id uuid not null references public.reviews (id),
  from_status public.review_status,
  to_status public.review_status not null,
  reason text,
  actor_id uuid,
  created_at timestamptz not null default now()
);

create trigger review_moderation_events_append_only
  before update or delete on public.review_moderation_events
  for each row execute function public.prevent_mutation();

alter table public.reviews enable row level security;
alter table public.review_moderation_events enable row level security;

-- Only approved reviews are public.
create policy reviews_public_read on public.reviews
  for select to anon, authenticated
  using (status = 'approved' or customer_id = auth.uid() or public.is_staff());

-- Verified purchasers only: the order item must belong to the customer, match
-- the product and the order must be delivered/completed. Always pending.
create policy reviews_insert_verified on public.reviews
  for insert to authenticated
  with check (
    customer_id = auth.uid()
    and status = 'pending'
    and moderated_at is null
    and exists (
      select 1 from public.order_items oi
      join public.orders o on o.id = oi.order_id
      where oi.id = order_item_id
        and oi.product_id = reviews.product_id
        and o.customer_id = auth.uid()
        and o.status in ('delivered', 'completed')
    )
  );

create policy review_moderation_events_read on public.review_moderation_events
  for select to authenticated using (public.is_staff());

-- ---------------------------------------------------------------------------
-- Consent records (append-only). Categories beyond 'necessary' default false.
-- ---------------------------------------------------------------------------
create table public.consent_records (
  id bigint generated always as identity primary key,
  visitor_id uuid,
  customer_id uuid references auth.users (id) on delete set null,
  analytics boolean not null default false,
  marketing boolean not null default false,
  policy_version text not null check (char_length(policy_version) between 1 and 40),
  source text not null default 'banner' check (source in ('banner', 'settings', 'checkout')),
  created_at timestamptz not null default now(),
  check (visitor_id is not null or customer_id is not null)
);

create trigger consent_records_append_only
  before update or delete on public.consent_records
  for each row execute function public.prevent_mutation();

create function public.record_consent(
  p_visitor_id uuid,
  p_analytics boolean,
  p_marketing boolean,
  p_policy_version text
)
returns bigint
language sql
security definer
set search_path = ''
as $$
  insert into public.consent_records (visitor_id, customer_id, analytics, marketing, policy_version)
  values (p_visitor_id, auth.uid(), coalesce(p_analytics, false), coalesce(p_marketing, false), p_policy_version)
  returning id;
$$;

alter table public.consent_records enable row level security;
create policy consent_records_read on public.consent_records
  for select to authenticated using (customer_id = auth.uid() or public.has_role('super_admin'));

-- ---------------------------------------------------------------------------
-- Marketing subscriptions: separate from transactional messages and optional.
-- ---------------------------------------------------------------------------
create type public.marketing_channel as enum ('email', 'sms', 'whatsapp');

create table public.marketing_subscriptions (
  id uuid primary key default gen_random_uuid(),
  channel public.marketing_channel not null,
  address text not null, -- email or E.164 phone
  customer_id uuid references auth.users (id) on delete set null,
  status text not null check (status in ('subscribed', 'unsubscribed')),
  source text not null,
  consented_at timestamptz,
  unsubscribed_at timestamptz,
  -- Secret for the one-click unsubscribe link in marketing emails.
  unsubscribe_token uuid not null unique default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (channel, address)
);

create trigger marketing_subscriptions_set_updated_at before update on public.marketing_subscriptions
  for each row execute function public.set_updated_at();

alter table public.marketing_subscriptions enable row level security;
create policy marketing_subscriptions_read on public.marketing_subscriptions
  for select to authenticated using (customer_id = auth.uid() or public.has_role('super_admin'));

-- Public: withdraws marketing consent from an unsubscribe link. Returns true
-- when the token matched (including when already unsubscribed), so the page
-- can confirm without revealing anything about other subscriptions.
create function public.unsubscribe_marketing(p_token text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(p_token, '') !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
    return false;
  end if;
  update public.marketing_subscriptions
     set status = 'unsubscribed',
         unsubscribed_at = coalesce(unsubscribed_at, now())
   where unsubscribe_token = p_token::uuid;
  return found;
end;
$$;

-- Signed-in customers: change their own email marketing preference.
create function public.set_my_marketing_email(p_subscribed boolean)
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
  insert into public.marketing_subscriptions (channel, address, customer_id, status, source, consented_at, unsubscribed_at)
  values ('email', v_email, auth.uid(),
          case when p_subscribed then 'subscribed' else 'unsubscribed' end, 'account',
          case when p_subscribed then now() end, case when p_subscribed then null else now() end)
  on conflict (channel, address) do update
    set status = excluded.status,
        customer_id = coalesce(public.marketing_subscriptions.customer_id, excluded.customer_id),
        consented_at = case when p_subscribed then now() else public.marketing_subscriptions.consented_at end,
        unsubscribed_at = case when p_subscribed then null else now() end;
  return case when p_subscribed then 'subscribed' else 'unsubscribed' end;
end;
$$;

revoke execute on function public.set_my_marketing_email(boolean) from public, anon;

-- ---------------------------------------------------------------------------
-- Notification outbox. Events are queued by order/payment functions and sent
-- by the send-notifications Edge Function through Resend (owner-approved
-- provider). Nothing is sent until RESEND_API_KEY and EMAIL_FROM are set.
-- ---------------------------------------------------------------------------
create table public.notification_templates (
  key text primary key check (key ~ '^[a-z][a-z0-9_]*$'),
  channel text not null check (channel in ('email', 'sms', 'whatsapp')),
  subject text,
  body text not null,
  is_active boolean not null default false,
  updated_at timestamptz not null default now()
);

create table public.notification_events (
  id bigint generated always as identity primary key,
  event_type text not null,
  category text not null check (category in ('transactional', 'marketing')),
  order_id uuid references public.orders (id),
  recipient text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'queued' check (status in ('queued', 'sending', 'sent', 'failed', 'skipped')),
  idempotency_key text not null unique,
  attempts integer not null default 0,
  last_error text,
  claimed_at timestamptz,
  provider_message_id text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

create index notification_events_queued_idx on public.notification_events (created_at) where status = 'queued';

alter table public.notification_templates enable row level security;
alter table public.notification_events enable row level security;
create policy notification_templates_staff on public.notification_templates
  for select to authenticated using (public.is_staff());
create policy notification_events_staff on public.notification_events
  for select to authenticated using (public.has_role('order_operator'));

-- Service role (send-notifications): claims a batch of queued events. Events
-- stuck in 'sending' for 10 minutes (a crashed run) are claimed again; Resend
-- receives the event's idempotency key, so a retry cannot send twice.
-- Returns a JSON array of the claimed events.
create function public.claim_notification_events(p_limit integer)
returns jsonb
language sql
security definer
set search_path = ''
as $$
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
  select coalesce(jsonb_agg(to_jsonb(c) order by c.id), '[]'::jsonb) from claimed c;
$$;

-- Service role: records the outcome of one send. A retryable failure goes back
-- to the queue until 5 attempts have been made.
create function public.complete_notification_event(
  p_id bigint,
  p_outcome text,
  p_error text default null,
  p_provider_message_id text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if p_outcome not in ('sent', 'skipped', 'retry', 'failed') then
    raise exception 'Unknown outcome %', p_outcome;
  end if;
  update public.notification_events
     set status = case
           when p_outcome = 'retry' and attempts < 5 then 'queued'
           when p_outcome = 'retry' then 'failed'
           else p_outcome end,
         last_error = left(p_error, 500),
         provider_message_id = coalesce(p_provider_message_id, provider_message_id),
         sent_at = case when p_outcome = 'sent' then now() else sent_at end
   where id = p_id and status = 'sending';
end;
$$;

-- Service role: the order details an email needs (no internal ids).
create function public.order_details_for_notification(p_order_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'order_number', o.order_number,
    'status', o.status,
    'payment_method', o.payment_method,
    'payment_status', o.payment_status,
    'contact_name', o.contact_name,
    'address_line1', o.address_line1,
    'address_line2', o.address_line2,
    'area', o.area,
    'state', o.state,
    'waybill_terminal', o.waybill_terminal,
    'delivery', o.delivery_snapshot - 'zone_id',
    'subtotal_kobo', o.subtotal_kobo,
    'discount_kobo', o.discount_kobo,
    'delivery_fee_kobo', o.delivery_fee_kobo,
    'total_kobo', o.total_kobo,
    'items', (select jsonb_agg(jsonb_build_object(
                'name', oi.product_name, 'unit_label', oi.unit_label, 'quantity', oi.quantity,
                'line_total_kobo', oi.line_total_kobo, 'options', oi.selected_options)
                order by oi.created_at)
              from public.order_items oi where oi.order_id = o.id))
  from public.orders o
  where o.id = p_order_id;
$$;

revoke execute on function public.claim_notification_events(integer) from public, anon, authenticated;
revoke execute on function public.complete_notification_event(bigint, text, text, text) from public, anon, authenticated;
revoke execute on function public.order_details_for_notification(uuid) from public, anon, authenticated;
grant execute on function public.claim_notification_events(integer) to service_role;
grant execute on function public.complete_notification_event(bigint, text, text, text) to service_role;
grant execute on function public.order_details_for_notification(uuid) to service_role;
