-- =============================================================================
-- Affiliate foundation: profiles, levels, referral codes, attribution events,
-- customer (first-touch) attribution, immutable order attribution snapshots,
-- commission rules and the commission ledger (ledger operations: Phase 2).
-- =============================================================================

create type public.affiliate_status as enum ('pending', 'active', 'suspended', 'terminated');

create table public.affiliate_levels (
  level integer primary key check (level between 1 and 10),
  name text not null,
  -- Cumulative confirmed qualifying sales required to reach this level.
  min_qualifying_sales_kobo bigint not null check (min_qualifying_sales_kobo >= 0),
  approval_status text not null default 'confirmed'
    check (approval_status in ('confirmed', 'proposed', 'pending_owner_approval'))
);

create table public.affiliate_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users (id) on delete restrict,
  status public.affiliate_status not null default 'pending',
  current_level integer not null default 1 references public.affiliate_levels (level),
  approved_at timestamptz,
  approved_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger affiliate_profiles_set_updated_at before update on public.affiliate_profiles
  for each row execute function public.set_updated_at();
create trigger affiliate_profiles_audit after insert or update or delete on public.affiliate_profiles
  for each row execute function public.audit_row_change();

create table public.affiliate_level_history (
  id bigint generated always as identity primary key,
  affiliate_id uuid not null references public.affiliate_profiles (id),
  from_level integer,
  to_level integer not null,
  reason text not null,
  actor_id uuid,
  created_at timestamptz not null default now()
);

create trigger affiliate_level_history_append_only
  before update or delete on public.affiliate_level_history
  for each row execute function public.prevent_mutation();

create table public.referral_codes (
  id uuid primary key default gen_random_uuid(),
  affiliate_id uuid not null references public.affiliate_profiles (id) on delete restrict,
  -- Stored uppercase; matching is case-insensitive.
  code text not null unique check (code ~ '^[A-Z0-9][A-Z0-9_-]{2,31}$'),
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create trigger referral_codes_audit after insert or update or delete on public.referral_codes
  for each row execute function public.audit_row_change();

-- Every valid referral landing and every attribution decision, for disputes.
create type public.attribution_event_type as enum (
  'click_attributed',      -- first valid touch recorded
  'click_kept_existing',   -- valid click, but an unexpired first touch already exists
  'click_replaced_expired',-- earlier attribution had expired; this touch replaces it
  'order_attributed',
  'order_rejected'
);

create table public.attribution_events (
  id bigint generated always as identity primary key,
  event_type public.attribution_event_type not null,
  affiliate_id uuid references public.affiliate_profiles (id),
  referral_code text,
  visitor_id uuid,
  customer_id uuid,
  order_id uuid references public.orders (id),
  landing_path text check (char_length(landing_path) <= 500),
  detail jsonb,
  created_at timestamptz not null default now()
);

create index attribution_events_visitor_idx on public.attribution_events (visitor_id, created_at desc);
create index attribution_events_affiliate_idx on public.attribution_events (affiliate_id, created_at desc);

create trigger attribution_events_append_only
  before update or delete on public.attribution_events
  for each row execute function public.prevent_mutation();

-- Current first-touch attribution per browser visitor and/or customer.
create table public.customer_attributions (
  id uuid primary key default gen_random_uuid(),
  visitor_id uuid unique,
  customer_id uuid unique references auth.users (id) on delete cascade,
  affiliate_id uuid not null references public.affiliate_profiles (id),
  referral_code text not null,
  first_touch_at timestamptz not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (visitor_id is not null or customer_id is not null),
  check (expires_at > first_touch_at)
);

create trigger customer_attributions_set_updated_at before update on public.customer_attributions
  for each row execute function public.set_updated_at();

-- Immutable snapshot of the attribution decision for an order.
create type public.order_attribution_outcome as enum (
  'attributed',
  'rejected_self_referral',
  'rejected_affiliate_inactive',
  'rejected_expired'
);

create table public.order_attributions (
  order_id uuid primary key references public.orders (id) on delete restrict,
  affiliate_id uuid not null references public.affiliate_profiles (id),
  referral_code text not null,
  outcome public.order_attribution_outcome not null,
  eligible_for_commission boolean not null,
  affiliate_level_at_order integer,
  source text not null check (source in ('customer_record', 'visitor_record', 'checkout_code')),
  visitor_id uuid,
  first_touch_at timestamptz not null,
  expires_at timestamptz not null,
  policy_snapshot jsonb not null,
  created_at timestamptz not null default now(),
  check (eligible_for_commission = (outcome = 'attributed'))
);

create trigger order_attributions_append_only
  before update or delete on public.order_attributions
  for each row execute function public.prevent_mutation();

-- Fixed commission per eligible unit, per product and affiliate level.
create table public.commission_rules (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete restrict,
  affiliate_level integer not null references public.affiliate_levels (level),
  amount_kobo_per_unit bigint not null check (amount_kobo_per_unit >= 0),
  is_enabled boolean not null default false,
  approval_status text not null default 'pending_owner_approval'
    check (approval_status in ('confirmed', 'proposed', 'pending_owner_approval')),
  valid_from timestamptz not null default now(),
  valid_to timestamptz,
  created_at timestamptz not null default now(),
  check (not is_enabled or approval_status = 'confirmed')
);

create unique index commission_rules_current_idx
  on public.commission_rules (product_id, affiliate_level) where valid_to is null;

create trigger commission_rules_audit after insert or update or delete on public.commission_rules
  for each row execute function public.audit_row_change();

-- Append-only commission ledger. Balances per bucket are sums of entries.
-- Writing to it is Phase 2; the structure and constraints exist now so the
-- Phase 1 order snapshots map onto it without migration of history.
create type public.commission_bucket as enum ('pending', 'locked', 'available', 'withdrawn', 'reversed');

create table public.commission_ledger (
  id bigint generated always as identity primary key,
  affiliate_id uuid not null references public.affiliate_profiles (id),
  order_id uuid references public.orders (id),
  order_item_id uuid references public.order_items (id),
  commission_rule_id uuid references public.commission_rules (id),
  bucket public.commission_bucket not null,
  amount_kobo bigint not null check (amount_kobo <> 0),
  idempotency_key text not null unique,
  note text,
  actor_id uuid,
  created_at timestamptz not null default now()
);

create trigger commission_ledger_append_only
  before update or delete on public.commission_ledger
  for each row execute function public.prevent_mutation();

-- ---------------------------------------------------------------------------
-- RLS: affiliates may read their own records; staff read all.
-- ---------------------------------------------------------------------------
alter table public.affiliate_levels enable row level security;
alter table public.affiliate_profiles enable row level security;
alter table public.affiliate_level_history enable row level security;
alter table public.referral_codes enable row level security;
alter table public.attribution_events enable row level security;
alter table public.customer_attributions enable row level security;
alter table public.order_attributions enable row level security;
alter table public.commission_rules enable row level security;
alter table public.commission_ledger enable row level security;

create function public.my_affiliate_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select a.id from public.affiliate_profiles a where a.user_id = auth.uid();
$$;

create policy affiliate_levels_read on public.affiliate_levels
  for select to anon, authenticated using (true);

create policy affiliate_profiles_read on public.affiliate_profiles
  for select to authenticated using (user_id = auth.uid() or public.is_staff());
create policy affiliate_profiles_manage on public.affiliate_profiles
  for update to authenticated
  using (public.has_role('super_admin')) with check (public.has_role('super_admin'));

create policy affiliate_level_history_read on public.affiliate_level_history
  for select to authenticated using (affiliate_id = public.my_affiliate_id() or public.is_staff());

create policy referral_codes_read on public.referral_codes
  for select to authenticated using (affiliate_id = public.my_affiliate_id() or public.is_staff());

create policy attribution_events_read on public.attribution_events
  for select to authenticated
  using (public.has_role('super_admin') or public.has_role('finance_operator'));

create policy customer_attributions_read on public.customer_attributions
  for select to authenticated
  using (public.has_role('super_admin') or public.has_role('finance_operator'));

create policy order_attributions_read on public.order_attributions
  for select to authenticated
  using (affiliate_id = public.my_affiliate_id() or public.is_staff());

create policy commission_rules_read on public.commission_rules
  for select to authenticated using (public.is_staff());

create policy commission_ledger_read on public.commission_ledger
  for select to authenticated
  using (affiliate_id = public.my_affiliate_id() or public.has_role('finance_operator'));

-- ---------------------------------------------------------------------------
-- Admin: create an affiliate (with first referral code) for an existing user.
-- Full affiliate application/approval flow arrives in Phase 2.
-- ---------------------------------------------------------------------------
create function public.admin_create_affiliate(p_user_email text, p_code text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid;
  v_affiliate_id uuid;
  v_code text := upper(trim(p_code));
begin
  if not public.has_role('super_admin') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  select u.id into v_user_id from auth.users u where lower(u.email) = lower(trim(p_user_email));
  if v_user_id is null then
    raise exception 'No user account with that email';
  end if;

  insert into public.affiliate_profiles (user_id, status, current_level, approved_at, approved_by)
  values (v_user_id, 'active', 1, now(), auth.uid())
  returning id into v_affiliate_id;

  insert into public.affiliate_level_history (affiliate_id, from_level, to_level, reason, actor_id)
  values (v_affiliate_id, null, 1, 'Registration', auth.uid());

  insert into public.referral_codes (affiliate_id, code) values (v_affiliate_id, v_code);
  return v_affiliate_id;
end;
$$;
