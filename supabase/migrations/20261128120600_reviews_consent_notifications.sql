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
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (channel, address)
);

create trigger marketing_subscriptions_set_updated_at before update on public.marketing_subscriptions
  for each row execute function public.set_updated_at();

alter table public.marketing_subscriptions enable row level security;
create policy marketing_subscriptions_read on public.marketing_subscriptions
  for select to authenticated using (customer_id = auth.uid() or public.has_role('super_admin'));

-- ---------------------------------------------------------------------------
-- Notification outbox. Events are queued by order/payment functions; sending
-- requires an email provider (not yet selected), so nothing is sent yet.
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
  status text not null default 'queued' check (status in ('queued', 'sent', 'failed', 'skipped')),
  idempotency_key text not null unique,
  attempts integer not null default 0,
  last_error text,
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
