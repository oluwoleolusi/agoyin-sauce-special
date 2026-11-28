-- =============================================================================
-- Orders, immutable order-item snapshots, status history, payments and
-- payment (webhook) events. Rows are written only by trusted functions.
-- =============================================================================

create type public.order_status as enum (
  'pending_payment',
  'payment_confirmed',
  'processing',
  'ready_for_dispatch',
  'dispatched',
  'delivered',
  'completed',
  'cancelled',
  'refunded'
);

create type public.payment_method as enum ('paystack', 'pay_on_delivery');
create type public.order_payment_status as enum ('unpaid', 'paid', 'refunded');
create type public.pod_collection_status as enum ('not_applicable', 'pending', 'collected', 'failed');

create sequence public.order_number_seq start with 100001;

create table public.orders (
  id uuid primary key default gen_random_uuid(),
  order_number text not null unique default ('AGY-' || nextval('public.order_number_seq')::text),
  customer_id uuid references auth.users (id) on delete set null,
  -- Client-generated key: resubmitting the same checkout returns the same order.
  idempotency_key text not null unique check (char_length(idempotency_key) between 16 and 100),
  -- SHA-256 (hex) of the guest access token; the raw token is shown once.
  access_token_hash text not null,

  contact_name text not null check (char_length(contact_name) between 2 and 120),
  email text not null check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 254),
  phone_e164 text not null check (phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  address_line1 text not null check (char_length(address_line1) between 3 and 200),
  address_line2 text check (char_length(address_line2) <= 200),
  area text not null check (char_length(area) between 2 and 120),
  state text not null check (char_length(state) between 2 and 60),
  delivery_notes text check (char_length(delivery_notes) <= 500),
  -- Waybill orders: the logistics terminal/park the customer will collect from.
  waybill_terminal text check (char_length(waybill_terminal) between 2 and 200),

  delivery_zone_id uuid references public.delivery_zones (id),
  delivery_snapshot jsonb not null,
  fulfilment_location_id uuid references public.inventory_locations (id),

  payment_method public.payment_method not null,
  status public.order_status not null,
  payment_status public.order_payment_status not null default 'unpaid',
  pod_collection_status public.pod_collection_status not null default 'not_applicable',
  pricing_context text not null default 'retail' check (pricing_context in ('retail', 'wholesale')),

  subtotal_kobo bigint not null check (subtotal_kobo >= 0),
  discount_kobo bigint not null default 0 check (discount_kobo >= 0),
  delivery_fee_kobo bigint not null check (delivery_fee_kobo >= 0),
  total_kobo bigint not null,
  currency text not null default 'NGN' check (currency = 'NGN'),

  -- Free-text flag for staff (e.g. amount mismatch, stock shortfall).
  needs_attention text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  constraint orders_total_matches check (total_kobo = subtotal_kobo - discount_kobo + delivery_fee_kobo),
  constraint orders_discount_le_subtotal check (discount_kobo <= subtotal_kobo),
  constraint orders_pod_consistency check (
    (payment_method = 'pay_on_delivery' and pod_collection_status <> 'not_applicable')
    or (payment_method = 'paystack' and pod_collection_status = 'not_applicable')
  )
);

create index orders_customer_idx on public.orders (customer_id, created_at desc);
create index orders_status_idx on public.orders (status, created_at desc);
create index orders_phone_idx on public.orders (phone_e164);

create trigger orders_set_updated_at before update on public.orders
  for each row execute function public.set_updated_at();

create table public.order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete restrict,
  product_id uuid not null references public.products (id) on delete restrict,
  -- Snapshot at order time; later catalogue edits never change these.
  sku text not null,
  product_name text not null,
  product_kind public.product_kind not null,
  unit_label text not null,
  unit_price_kobo bigint not null check (unit_price_kobo > 0),
  quantity integer not null check (quantity > 0),
  line_subtotal_kobo bigint not null,
  discount_kobo bigint not null default 0 check (discount_kobo >= 0),
  line_total_kobo bigint not null,
  price_source text not null default 'retail' check (price_source in ('retail', 'wholesale')),
  production_lead_time_min_days integer,
  production_lead_time_max_days integer,
  -- Chosen product options, e.g. [{"code":"bean_type","label":"Bean type",
  -- "value":"drum","value_label":"Drum Beans"}], and a canonical key for them.
  selected_options jsonb not null default '[]'::jsonb check (jsonb_typeof(selected_options) = 'array'),
  option_key text not null default '',
  -- Applicable affiliate commission rule at order time (null if unattributed).
  commission_rule_snapshot jsonb,
  created_at timestamptz not null default now(),
  unique (order_id, product_id, option_key),
  check (line_subtotal_kobo = unit_price_kobo * quantity),
  check (line_total_kobo = line_subtotal_kobo - discount_kobo)
);

create trigger order_items_append_only
  before update or delete on public.order_items
  for each row execute function public.prevent_mutation();

create table public.order_status_history (
  id bigint generated always as identity primary key,
  order_id uuid not null references public.orders (id) on delete restrict,
  from_status public.order_status,
  to_status public.order_status not null,
  actor_id uuid,
  actor_type text not null check (actor_type in ('system', 'customer', 'staff', 'payment_provider')),
  reason text,
  created_at timestamptz not null default now()
);

create index order_status_history_order_idx on public.order_status_history (order_id, created_at);

create trigger order_status_history_append_only
  before update or delete on public.order_status_history
  for each row execute function public.prevent_mutation();

alter table public.inventory_movements
  add constraint inventory_movements_order_fk foreign key (order_id) references public.orders (id);
alter table public.stock_reservations
  add constraint stock_reservations_order_fk foreign key (order_id) references public.orders (id);

-- ---------------------------------------------------------------------------
-- Payments
-- ---------------------------------------------------------------------------
create type public.payment_attempt_status as enum ('initialized', 'success', 'failed', 'abandoned', 'reversed');

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders (id) on delete restrict,
  provider text not null default 'paystack' check (provider in ('paystack')),
  reference text not null unique check (char_length(reference) between 8 and 100),
  amount_kobo bigint not null check (amount_kobo > 0),
  currency text not null default 'NGN' check (currency = 'NGN'),
  status public.payment_attempt_status not null default 'initialized',
  authorization_url text,
  access_code text,
  channel text,
  gateway_response text,
  provider_transaction_id text,
  paid_at timestamptz,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index payments_order_idx on public.payments (order_id);
-- An order can be paid successfully at most once.
create unique index payments_one_success_per_order_idx on public.payments (order_id) where status = 'success';

create trigger payments_set_updated_at before update on public.payments
  for each row execute function public.set_updated_at();

-- Raw provider events (webhooks). idempotency_key is unique, so duplicates
-- are recorded once; processed_at marks completed processing.
create table public.payment_events (
  id bigint generated always as identity primary key,
  provider text not null default 'paystack',
  idempotency_key text not null unique,
  event_type text not null,
  reference text,
  signature_valid boolean not null,
  payload jsonb not null,
  received_at timestamptz not null default now(),
  processed_at timestamptz,
  outcome text
);

create index payment_events_reference_idx on public.payment_events (reference);

-- ---------------------------------------------------------------------------
-- RLS. Customers read their own orders; guests use get_order_summary() with
-- their access token. No direct client writes: all through functions.
-- ---------------------------------------------------------------------------
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.order_status_history enable row level security;
alter table public.payments enable row level security;
alter table public.payment_events enable row level security;

create policy orders_select on public.orders
  for select to authenticated
  using (customer_id = auth.uid() or public.has_role('order_operator') or public.has_role('finance_operator'));

create policy order_items_select on public.order_items
  for select to authenticated
  using (exists (
    select 1 from public.orders o where o.id = order_id
      and (o.customer_id = auth.uid() or public.has_role('order_operator') or public.has_role('finance_operator'))
  ));

create policy order_status_history_select on public.order_status_history
  for select to authenticated
  using (exists (
    select 1 from public.orders o where o.id = order_id
      and (o.customer_id = auth.uid() or public.has_role('order_operator') or public.has_role('finance_operator'))
  ));

create policy payments_select on public.payments
  for select to authenticated
  using (public.has_role('finance_operator') or public.has_role('order_operator'));

create policy payment_events_select on public.payment_events
  for select to authenticated
  using (public.has_role('finance_operator'));
