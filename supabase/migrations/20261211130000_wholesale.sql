-- =============================================================================
-- Phase 3: wholesale (master plan 5.3, 7, 15).
--
-- * Business accounts: a signed-in customer applies; a super admin approves or
--   rejects (reason required) or asks for more information. A CAC number is
--   optional (owner, 2026-12-11). Approval creates a business profile, which is
--   the wholesale entitlement. It sits beside, never instead of, the customer
--   account and any affiliate membership.
-- * Wholesale pricing: per-category minimums and quantity tiers, configurable
--   in the database and applied only by the server (price_line, compute_quote).
--   Unit price stays the current retail price; the tier discount per unit is
--   shown as the line discount. A category's tier comes from its own total
--   quantity across lines; categories never count towards each other.
-- * Delivery, stock and payment are the retail checkout's, unchanged.
-- * Affiliate attribution works on wholesale orders, but they earn commission
--   only once `wholesale_affiliate_commission_enabled` is approved (A6).
-- * Quotations for exceptional orders: requested by a business, priced line
--   by line by a super admin, accepted or declined by the business. Only an
--   accepted, unexpired quotation can be ordered, through the ordinary
--   checkout, at exactly its quoted prices (payment arrangements: W3).
-- * No VAT is added (W2 open).
-- * Loyalty points do not exist yet (Phase 4). orders.pricing_context marks
--   wholesale orders so that the loyalty engine can exclude them.
-- =============================================================================

insert into public.app_settings (key, value, description, approval_status) values
  ('wholesale_affiliate_commission_enabled', 'false',
   'Affiliates earn their ordinary fixed commission on eligible units of wholesale orders they referred.',
   'pending_owner_approval')
on conflict (key) do nothing;

-- ---------------------------------------------------------------------------
-- Business applications and profiles
-- ---------------------------------------------------------------------------
create type public.business_application_status as enum ('pending', 'more_info_requested', 'approved', 'rejected');

create table public.business_applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete restrict,
  business_name text not null check (char_length(business_name) between 2 and 120),
  applicant_name text not null check (char_length(applicant_name) between 2 and 120),
  business_type text not null check (char_length(business_type) between 2 and 80),
  contact_phone_e164 text not null check (contact_phone_e164 ~ '^\+234[0-9]{10}$'),
  state text not null check (char_length(state) between 2 and 60),
  address text check (char_length(address) <= 300),
  registration_number text check (char_length(registration_number) <= 40),
  supporting_evidence text check (char_length(supporting_evidence) <= 500),
  expected_volume text check (char_length(expected_volume) <= 300),
  note text check (char_length(note) <= 1000),
  status public.business_application_status not null default 'pending',
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users (id),
  review_note text check (char_length(review_note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index business_applications_one_pending_idx
  on public.business_applications (user_id) where status in ('pending', 'more_info_requested');
create index business_applications_status_idx on public.business_applications (status, created_at);

create trigger business_applications_set_updated_at before update on public.business_applications
  for each row execute function public.set_updated_at();
create trigger business_applications_audit after insert or update or delete on public.business_applications
  for each row execute function public.audit_row_change();

create table public.business_profiles (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users (id) on delete restrict,
  application_id uuid not null references public.business_applications (id),
  business_name text not null check (char_length(business_name) between 2 and 120),
  status text not null default 'active' check (status in ('active', 'suspended')),
  approved_at timestamptz not null default now(),
  approved_by uuid references auth.users (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger business_profiles_set_updated_at before update on public.business_profiles
  for each row execute function public.set_updated_at();
create trigger business_profiles_audit after insert or update or delete on public.business_profiles
  for each row execute function public.audit_row_change();

-- Internal: the wholesale entitlement.
create function public.is_approved_business(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select p_user_id is not null
     and exists (select 1 from public.business_profiles b where b.user_id = p_user_id and b.status = 'active');
$$;

create function public.my_business_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select b.id from public.business_profiles b where b.user_id = auth.uid();
$$;

-- ---------------------------------------------------------------------------
-- Wholesale categories and tiers (master plan 7)
-- ---------------------------------------------------------------------------
create table public.wholesale_categories (
  code text primary key check (code ~ '^[a-z][a-z0-9_]{1,39}$'),
  name text not null check (char_length(name) between 2 and 80),
  product_id uuid not null unique references public.products (id) on delete restrict,
  unit_singular text not null,
  unit_plural text not null,
  min_quantity integer not null check (min_quantity > 0),
  is_enabled boolean not null default true,
  sort_order integer not null default 0,
  updated_at timestamptz not null default now()
);

create table public.wholesale_tiers (
  id uuid primary key default gen_random_uuid(),
  category_code text not null references public.wholesale_categories (code) on delete restrict,
  min_quantity integer not null check (min_quantity > 0),
  max_quantity integer check (max_quantity is null or max_quantity >= min_quantity),
  discount_kobo_per_unit bigint not null check (discount_kobo_per_unit > 0),
  unique (category_code, min_quantity)
);

create trigger wholesale_categories_set_updated_at before update on public.wholesale_categories
  for each row execute function public.set_updated_at();
create trigger wholesale_categories_audit after insert or update or delete on public.wholesale_categories
  for each row execute function public.audit_row_change();
create trigger wholesale_tiers_audit after insert or update or delete on public.wholesale_tiers
  for each row execute function public.audit_row_change();

insert into public.wholesale_categories
  (code, name, product_id, unit_singular, unit_plural, min_quantity, sort_order)
select v.code, v.name, p.id, v.one, v.many, v.min, v.sort
  from (values
    ('sauce_800g', 'Ewa Agoyin Sauce 800g', 'SAUCE-800G', 'jar', 'jars', 12, 1),
    ('sauce_litre', 'Sauce by the litre', 'SAUCE-LITRE', 'litre', 'litres', 10, 2),
    ('beans_3kg', 'Beans 3kg', 'BEANS-3KG', 'bag', 'bags', 10, 3),
    ('oil_1l', 'Spicy Agoyin Oil 1L', 'OIL-1L', 'bottle', 'bottles', 10, 4)
  ) as v(code, name, sku, one, many, min, sort)
  join public.products p on p.sku = v.sku;

-- Discount per unit in kobo. 1,000 jars is ₦2,000; only above 1,000 is ₦2,500.
insert into public.wholesale_tiers (category_code, min_quantity, max_quantity, discount_kobo_per_unit)
select v.* from (values
  ('sauce_800g', 12, 20, 50000::bigint),
  ('sauce_800g', 21, 50, 100000),
  ('sauce_800g', 51, 100, 150000),
  ('sauce_800g', 101, 1000, 200000),
  ('sauce_800g', 1001, null, 250000),
  ('sauce_litre', 10, 19, 50000),
  ('sauce_litre', 20, 49, 75000),
  ('sauce_litre', 50, null, 100000),
  ('beans_3kg', 10, 19, 20000),
  ('beans_3kg', 20, 49, 30000),
  ('beans_3kg', 50, null, 40000),
  ('oil_1l', 10, 19, 30000),
  ('oil_1l', 20, 49, 50000),
  ('oil_1l', 50, null, 70000)
) as v(category_code, min_quantity, max_quantity, discount_kobo_per_unit)
where exists (select 1 from public.wholesale_categories c where c.code = v.category_code);

-- Internal: discount per unit for a category's total quantity (0 below the tiers).
create function public.wholesale_discount_per_unit(p_category text, p_quantity integer)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select t.discount_kobo_per_unit from public.wholesale_tiers t
     where t.category_code = p_category and t.min_quantity <= p_quantity
       and (t.max_quantity is null or p_quantity <= t.max_quantity)
     order by t.min_quantity desc limit 1), 0);
$$;

-- ---------------------------------------------------------------------------
-- Pricing: the wholesale branch of price_line (the only place unit prices
-- and discounts are applied).
-- ---------------------------------------------------------------------------
drop function public.price_line(public.products, integer, text);

create function public.price_line(
  p_product public.products,
  p_quantity integer,
  p_context text,
  p_tier_quantity integer default null
)
returns table (unit_price_kobo bigint, discount_kobo bigint, price_source text)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_code text;
  v_discount bigint;
begin
  if p_context = 'retail' then
    return query select p_product.unit_price_kobo, 0::bigint, 'retail'::text;
    return;
  end if;
  if p_context <> 'wholesale' then
    raise exception 'Pricing context % is not available', p_context;
  end if;
  select c.code into v_code from public.wholesale_categories c
   where c.product_id = p_product.id and c.is_enabled;
  if v_code is null then
    raise exception '% is not sold wholesale', p_product.name;
  end if;
  v_discount := public.wholesale_discount_per_unit(v_code, coalesce(p_tier_quantity, p_quantity));
  if v_discount >= p_product.unit_price_kobo then
    raise exception 'The wholesale discount for % is not below its retail price', p_product.name;
  end if;
  return query select p_product.unit_price_kobo, v_discount * p_quantity, 'wholesale'::text;
end;
$$;

-- ---------------------------------------------------------------------------
-- Quotations for exceptional orders (functions below the checkout).
-- ---------------------------------------------------------------------------
create type public.business_quote_status as enum ('requested', 'quoted', 'accepted', 'declined', 'closed', 'ordered');

create sequence public.business_quote_number_seq start 1001;

create table public.business_quotes (
  id uuid primary key default gen_random_uuid(),
  quote_number text not null unique default ('Q-' || nextval('public.business_quote_number_seq')),
  business_id uuid not null references public.business_profiles (id),
  requested_by uuid not null references auth.users (id),
  items jsonb not null default '[]'::jsonb check (jsonb_typeof(items) = 'array'),
  request_note text not null check (char_length(request_note) between 10 and 2000),
  delivery_state text check (char_length(delivery_state) <= 60),
  needed_by date,
  status public.business_quote_status not null default 'requested',
  -- The agreed prices, line by line; the order is placed at exactly these.
  quoted_lines jsonb check (quoted_lines is null or jsonb_typeof(quoted_lines) = 'array'),
  quoted_total_kobo bigint check (quoted_total_kobo > 0),
  response_note text check (char_length(response_note) <= 2000),
  valid_until date,
  responded_at timestamptz,
  responded_by uuid references auth.users (id),
  decided_at timestamptz,
  close_reason text check (char_length(close_reason) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index business_quotes_business_idx on public.business_quotes (business_id, created_at desc);
create index business_quotes_status_idx on public.business_quotes (status, created_at);

create trigger business_quotes_set_updated_at before update on public.business_quotes
  for each row execute function public.set_updated_at();
create trigger business_quotes_audit after insert or update or delete on public.business_quotes
  for each row execute function public.audit_row_change();

-- One order per quotation.
alter table public.orders add column business_quote_id uuid unique references public.business_quotes (id);

-- ---------------------------------------------------------------------------
-- Checkout: compute_quote and create_order with the wholesale branch and
-- quotation orders. Retail behaviour is unchanged (pricing_context 'retail').
-- ---------------------------------------------------------------------------
create or replace function public.compute_quote(p jsonb, p_customer_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_errors jsonb := '[]'::jsonb;
  v_lines jsonb := '[]'::jsonb;
  v_item jsonb;
  v_product public.products;
  v_qty_num numeric;
  v_qty integer;
  v_price record;
  v_subtotal bigint := 0;
  v_discount bigint := 0;
  v_seen text[] := '{}';
  v_pid uuid;
  v_given jsonb;
  v_opt record;
  v_val record;
  v_selected jsonb;
  v_option_key text;
  v_option_error boolean;
  v_stock record;
  v_delivery record;
  v_state text := nullif(trim(p #>> '{delivery,state}'), '');
  v_area text := nullif(trim(p #>> '{delivery,area}'), '');
  v_method text := coalesce(p ->> 'payment_method', 'paystack');
  v_phone text := public.normalise_ng_phone(coalesce(p ->> 'phone', p #>> '{contact,phone}'));
  v_pod record;
  v_fee bigint;
  v_has_custom boolean := false;
  v_lead_min integer;
  v_lead_max integer;
  v_available integer;
  v_pod_blocked_by text;
  v_weight bigint := 0;
  v_weight_unknown boolean := false;
  v_line_weight bigint;
  v_requested text := nullif(trim(p #>> '{delivery,method}'), '');
  v_svc record;
  v_methods jsonb := '[]'::jsonb;
  v_serviceable integer := 0;
  v_quote_reason text;
  v_context text := coalesce(nullif(p ->> 'pricing_context', ''), 'retail');
  v_blocked boolean := false;
  v_cat public.wholesale_categories;
  v_cat_qty jsonb := '{}'::jsonb;
  v_wholesale jsonb := '[]'::jsonb;
  v_c record;
  v_bq public.business_quotes;
  v_qprice jsonb := '{}'::jsonb;
begin
  -- Give the delivery records their shape (all fields null) before any use.
  select * into v_delivery from public.delivery_methods_for(null, null, null) where false;
  select * into v_svc from public.delivery_methods_for(null, null, null) where false;

  -- Wholesale pricing only for an approved, active business account. Anyone
  -- else gets no lines and no prices, only the refusal.
  if v_context not in ('retail', 'wholesale') then
    v_blocked := true;
    v_errors := v_errors || jsonb_build_object('code', 'invalid_pricing', 'message', 'Unknown pricing.');
  elsif v_context = 'wholesale' and not public.is_approved_business(p_customer_id) then
    v_blocked := true;
    v_errors := v_errors || jsonb_build_object('code', 'wholesale_not_allowed',
      'message', 'Wholesale prices are only for approved business accounts. Sign in with your business account.');
  elsif v_context = 'wholesale' and coalesce(p ->> 'quote_id', '') <> '' then
    -- Ordering an accepted quotation: its lines and prices replace the cart.
    if p ->> 'quote_id' ~ '^[0-9a-fA-F-]{36}$' then
      select q.* into v_bq from public.business_quotes q
        join public.business_profiles b on b.id = q.business_id
       where q.id = (p ->> 'quote_id')::uuid and b.user_id = p_customer_id;
    end if;
    if v_bq.id is null or v_bq.status <> 'accepted'
       or v_bq.valid_until < (now() at time zone 'Africa/Lagos')::date then
      v_blocked := true;
      v_errors := v_errors || jsonb_build_object('code', 'quote_not_orderable',
        'message', 'This quotation cannot be ordered: it must be accepted, still valid and not ordered yet.');
    else
      p := jsonb_set(p, '{items}', (select jsonb_agg(jsonb_build_object('product_id', l -> 'product_id',
             'quantity', l -> 'quantity', 'options', coalesce(l -> 'options', '{}'::jsonb)))
             from jsonb_array_elements(v_bq.quoted_lines) l));
      select jsonb_object_agg((l ->> 'product_id') || '|' || (l ->> 'option_key'), (l ->> 'unit_price_kobo')::bigint)
        into v_qprice from jsonb_array_elements(v_bq.quoted_lines) l;
    end if;
  elsif v_context = 'wholesale' and jsonb_typeof(p -> 'items') = 'array' then
    -- Each category's tier comes from its total across lines (e.g. two bean
    -- types); categories never count towards each other.
    select coalesce(jsonb_object_agg(t.code, t.qty), '{}'::jsonb) into v_cat_qty
      from (select c.code, sum((i ->> 'quantity')::numeric)::bigint as qty
              from jsonb_array_elements(p -> 'items') i
              join public.wholesale_categories c on c.is_enabled and c.product_id::text = i ->> 'product_id'
             where jsonb_typeof(i -> 'quantity') = 'number'
             group by c.code) t;
  end if;

  if v_blocked then
    null;
  elsif jsonb_typeof(p -> 'items') is distinct from 'array' or jsonb_array_length(p -> 'items') = 0 then
    v_errors := v_errors || jsonb_build_object('code', 'cart_empty', 'message', 'Your cart is empty.');
  elsif jsonb_array_length(p -> 'items') > 50 then
    v_errors := v_errors || jsonb_build_object('code', 'cart_too_large', 'message', 'Too many cart lines.');
  else
    for v_item in select * from jsonb_array_elements(p -> 'items') loop
      if coalesce(v_item ->> 'product_id', '') !~ '^[0-9a-fA-F-]{36}$' then
        v_errors := v_errors || jsonb_build_object('code', 'invalid_product', 'message', 'Unknown product.');
        continue;
      end if;
      v_pid := (v_item ->> 'product_id')::uuid;

      select * into v_product from public.products where id = v_pid;
      if not found or not v_product.is_active then
        v_errors := v_errors || jsonb_build_object('code', 'invalid_product', 'product_id', v_pid,
          'message', 'This product is not available.');
        continue;
      end if;
      if not v_product.is_available then
        v_errors := v_errors || jsonb_build_object('code', 'unavailable', 'product_id', v_pid,
          'message', v_product.name || ' is currently unavailable.');
        continue;
      end if;

      -- Quantity must be a JSON integer (no fractions, no strings).
      if jsonb_typeof(v_item -> 'quantity') is distinct from 'number' then
        v_errors := v_errors || jsonb_build_object('code', 'invalid_quantity', 'product_id', v_pid,
          'message', 'Quantity must be a whole number.');
        continue;
      end if;
      v_qty_num := (v_item ->> 'quantity')::numeric;
      if v_qty_num <> trunc(v_qty_num) or v_qty_num < 1 or v_qty_num > 100000 then
        v_errors := v_errors || jsonb_build_object('code', 'invalid_quantity', 'product_id', v_pid,
          'message', 'Quantity must be a whole number.');
        continue;
      end if;
      v_qty := v_qty_num::integer;

      if v_context = 'wholesale' and v_bq.id is null then
        select * into v_cat from public.wholesale_categories c where c.product_id = v_pid and c.is_enabled;
        if not found then
          v_errors := v_errors || jsonb_build_object('code', 'not_wholesale', 'product_id', v_pid,
            'message', v_product.name || ' is not part of wholesale ordering. Order it from the shop instead.');
          continue;
        end if;
      end if;

      if v_qty < v_product.min_quantity then
        v_errors := v_errors || jsonb_build_object('code', 'below_minimum', 'product_id', v_pid,
          'minimum', v_product.min_quantity,
          'message', format('Minimum order for %s is %s %s.', v_product.name, v_product.min_quantity,
                            case when v_product.unit_label = 'litre' then 'litres' else 'items' end));
        continue;
      end if;
      if (v_qty - v_product.min_quantity) % v_product.quantity_step <> 0 then
        v_errors := v_errors || jsonb_build_object('code', 'invalid_step', 'product_id', v_pid,
          'message', format('%s must be ordered in steps of %s.', v_product.name, v_product.quantity_step));
        continue;
      end if;
      if v_product.max_quantity is not null and v_qty > v_product.max_quantity then
        v_errors := v_errors || jsonb_build_object('code', 'above_maximum', 'product_id', v_pid,
          'maximum', v_product.max_quantity,
          'message', format('Maximum order for %s is %s.', v_product.name, v_product.max_quantity));
        continue;
      end if;

      -- Options: every required option needs an active value; unknown options
      -- or values are rejected. The canonical key keeps lines distinct.
      v_given := coalesce(v_item -> 'options', '{}'::jsonb);
      if jsonb_typeof(v_given) is distinct from 'object' then
        v_errors := v_errors || jsonb_build_object('code', 'invalid_option', 'product_id', v_pid,
          'message', 'Invalid product options.');
        continue;
      end if;
      v_selected := '[]'::jsonb;
      v_option_key := '';
      v_option_error := false;
      for v_opt in select o.* from public.product_options o where o.product_id = v_pid order by o.code loop
        if coalesce(v_given ->> v_opt.code, '') = '' then
          if v_opt.is_required then
            v_errors := v_errors || jsonb_build_object('code', 'option_required', 'product_id', v_pid,
              'option', v_opt.code,
              'message', format('Choose a %s for %s.', lower(v_opt.label), v_product.name));
            v_option_error := true;
          end if;
          continue;
        end if;
        select v.* into v_val from public.product_option_values v
         where v.option_id = v_opt.id and v.code = v_given ->> v_opt.code and v.is_active;
        if not found then
          v_errors := v_errors || jsonb_build_object('code', 'invalid_option', 'product_id', v_pid,
            'option', v_opt.code,
            'message', format('That %s is not available for %s.', lower(v_opt.label), v_product.name));
          v_option_error := true;
          continue;
        end if;
        v_selected := v_selected || jsonb_build_object('code', v_opt.code, 'label', v_opt.label,
          'value', v_val.code, 'value_label', v_val.label);
        v_option_key := v_option_key || case when v_option_key = '' then '' else ';' end
          || v_opt.code || '=' || v_val.code;
      end loop;
      if exists (select 1 from jsonb_object_keys(v_given) k
                  where not exists (select 1 from public.product_options o
                                     where o.product_id = v_pid and o.code = k)) then
        v_errors := v_errors || jsonb_build_object('code', 'invalid_option', 'product_id', v_pid,
          'message', format('%s has no such option.', v_product.name));
        v_option_error := true;
      end if;
      if v_option_error then
        continue;
      end if;

      if (v_pid::text || '|' || v_option_key) = any (v_seen) then
        v_errors := v_errors || jsonb_build_object('code', 'duplicate_line', 'product_id', v_pid,
          'message', 'A product appears more than once.');
        continue;
      end if;
      v_seen := v_seen || (v_pid::text || '|' || v_option_key);

      if v_bq.id is not null then
        -- Agreed quotation price, never recalculated from current tiers.
        select (v_qprice ->> (v_pid::text || '|' || v_option_key))::bigint as unit_price_kobo,
               0::bigint as discount_kobo, 'wholesale'::text as price_source
          into v_price;
      else
        select * into v_price from public.price_line(v_product, v_qty, v_context,
          case when v_context = 'wholesale' then (v_cat_qty ->> v_cat.code)::integer end);
      end if;
      v_line_weight := public.estimated_weight_grams(v_product.id, v_qty);
      if v_line_weight is null then
        v_weight_unknown := true;
      else
        v_weight := v_weight + v_line_weight;
      end if;

      v_lines := v_lines || jsonb_build_object(
        'product_id', v_product.id,
        'sku', v_product.sku,
        'name', v_product.name,
        'kind', v_product.kind,
        'unit_label', v_product.unit_label,
        'unit_price_kobo', v_price.unit_price_kobo,
        'quantity', v_qty,
        'line_subtotal_kobo', v_price.unit_price_kobo * v_qty,
        'discount_kobo', v_price.discount_kobo,
        'line_total_kobo', v_price.unit_price_kobo * v_qty - v_price.discount_kobo,
        'price_source', v_price.price_source,
        'track_inventory', v_product.track_inventory,
        'production_lead_time_min_days', v_product.production_lead_time_min_days,
        'production_lead_time_max_days', v_product.production_lead_time_max_days,
        'options', v_selected,
        'option_key', v_option_key,
        'estimated_weight_grams', v_line_weight
      );
      if not v_product.pod_allowed and v_pod_blocked_by is null then
        v_pod_blocked_by := v_product.name;
      end if;
      v_subtotal := v_subtotal + v_price.unit_price_kobo * v_qty;
      v_discount := v_discount + v_price.discount_kobo;

      if v_product.production_lead_time_max_days is not null then
        v_has_custom := true;
        v_lead_min := greatest(coalesce(v_lead_min, 0), v_product.production_lead_time_min_days);
        v_lead_max := greatest(coalesce(v_lead_max, 0), v_product.production_lead_time_max_days);
      end if;
    end loop;
  end if;

  -- Wholesale: each category's minimum on its own, and its tier.
  if v_context = 'wholesale' and not v_blocked and v_bq.id is null then
    for v_c in
      select c.code, c.name, c.product_id, c.unit_plural, c.min_quantity, (v_cat_qty ->> c.code)::bigint as qty
        from public.wholesale_categories c
       where c.is_enabled and v_cat_qty ? c.code
       order by c.sort_order, c.code
    loop
      if v_c.qty < v_c.min_quantity then
        v_errors := v_errors || jsonb_build_object('code', 'below_wholesale_minimum', 'product_id', v_c.product_id,
          'minimum', v_c.min_quantity,
          'message', format('Wholesale %s needs at least %s %s (you have %s). Each product''s minimum applies on its own.',
                            v_c.name, v_c.min_quantity, v_c.unit_plural, v_c.qty));
      end if;
      v_wholesale := v_wholesale || jsonb_build_object(
        'category', v_c.code, 'name', v_c.name, 'product_id', v_c.product_id, 'quantity', v_c.qty,
        'minimum', v_c.min_quantity, 'meets_minimum', v_c.qty >= v_c.min_quantity,
        'discount_kobo_per_unit', public.wholesale_discount_per_unit(v_c.code, least(v_c.qty, 2147483647)::integer),
        'next_tier', (select jsonb_build_object('min_quantity', t.min_quantity,
                                               'discount_kobo_per_unit', t.discount_kobo_per_unit)
                        from public.wholesale_tiers t
                       where t.category_code = v_c.code and t.min_quantity > v_c.qty
                       order by t.min_quantity limit 1));
    end loop;
  end if;

  -- Delivery
  if v_state is null or v_area is null then
    v_errors := v_errors || jsonb_build_object('code', 'delivery_required',
      'message', 'Choose a delivery state and area.');
  else
    -- The rate table prices each enabled method for the estimated weight.
    for v_svc in
      select * from public.delivery_methods_for(v_state, v_area,
        case when v_weight_unknown then null else least(v_weight, 2147483647)::integer end)
    loop
      v_methods := v_methods || jsonb_build_object(
        'method', v_svc.method, 'status', v_svc.status, 'reason', v_svc.reason,
        'fee_kobo', v_svc.fee_kobo, 'transit_min', v_svc.transit_min, 'transit_max', v_svc.transit_max,
        'transit_unit', v_svc.transit_unit, 'max_weight_grams', v_svc.max_weight_grams);
      if v_svc.status = 'serviceable' then
        v_serviceable := v_serviceable + 1;
        if v_svc.method = v_requested or (v_requested is null and v_serviceable = 1) then
          v_delivery := v_svc;
        end if;
      elsif v_quote_reason is null or v_svc.reason = 'over_max_weight' then
        v_quote_reason := v_svc.reason;
      end if;
    end loop;

    if jsonb_array_length(v_methods) = 0 then
      v_errors := v_errors || jsonb_build_object('code', 'delivery_not_available_online',
        'status', 'quote_required', 'reason', 'not_priced_online',
        'message', 'We cannot price delivery to this location online yet. Please contact us for a delivery quote.');
    elsif v_requested is not null and not (v_methods @> jsonb_build_array(jsonb_build_object('method', v_requested))) then
      v_errors := v_errors || jsonb_build_object('code', 'invalid_delivery_method',
        'field', 'delivery.method', 'message', 'That delivery method is not available for this address.');
    elsif v_requested is null and v_serviceable > 1 then
      select * into v_delivery from public.delivery_methods_for(null, null, null) where false;
      v_errors := v_errors || jsonb_build_object('code', 'delivery_method_required',
        'field', 'delivery.method', 'message', 'Choose a delivery method.');
    elsif v_delivery.method is null then
      v_errors := v_errors || jsonb_build_object('code', 'delivery_not_available_online',
        'status', 'quote_required', 'reason', coalesce(v_quote_reason, 'no_rate'),
        'message', case when v_quote_reason = 'over_max_weight'
          then 'This order is heavier than we can price online for this destination. Please contact us for a delivery quote.'
          else 'We cannot price delivery to this location online yet. Please contact us for a delivery quote.' end);
    else
      v_fee := v_delivery.fee_kobo;
    end if;
  end if;

  -- Stock, per stock-tracked product: bundles count against their components,
  -- and a product on several lines (different options) is summed.
  if v_delivery.fulfilment_location_id is not null then
    for v_stock in select * from public.order_stock_requirements(v_lines) loop
      v_available := public.available_stock(v_stock.product_id, v_delivery.fulfilment_location_id);
      if v_available < v_stock.quantity then
        v_errors := v_errors || jsonb_build_object('code', 'insufficient_stock',
          'product_id', v_stock.product_id, 'available', greatest(v_available, 0),
          'message', case when v_available <= 0
            then format('%s is out of stock.', v_stock.name)
            else format('Only %s of %s available for this order (bundles include it).',
                        v_available, v_stock.name) end);
      end if;
    end loop;
  end if;

  -- Payment method + POD eligibility
  select * into v_pod from public.pod_eligibility(
    case when v_delivery.status = 'serviceable' then v_delivery.pod_enabled else false end,
    p_customer_id, v_phone);
  if v_pod.eligible and v_pod_blocked_by is not null then
    select false as eligible, 'product_not_eligible'::text as reason into v_pod;
  end if;

  if v_method not in ('paystack', 'pay_on_delivery') then
    v_errors := v_errors || jsonb_build_object('code', 'invalid_payment_method', 'message', 'Choose a payment method.');
  elsif v_method = 'pay_on_delivery' and not v_pod.eligible then
    v_errors := v_errors || jsonb_build_object('code', 'pod_not_available', 'reason', v_pod.reason,
      'message', 'Pay on Delivery is not available for this order. Please pay online.');
  end if;

  return jsonb_build_object(
    'ok', jsonb_array_length(v_errors) = 0,
    'pricing_context', v_context,
    'quote_id', v_bq.id,
    'wholesale', case when v_context = 'wholesale' then v_wholesale end,
    'errors', v_errors,
    'lines', v_lines,
    'subtotal_kobo', v_subtotal,
    'discount_kobo', v_discount,
    'delivery', case when v_delivery.status is null then null else jsonb_build_object(
      'status', v_delivery.status,
      'zone_id', v_delivery.zone_id,
      'zone_code', v_delivery.zone_code,
      'zone_name', v_delivery.zone_name,
      'fee_kobo', v_fee,
      'requires_confirmation', v_delivery.requires_confirmation,
      'fulfilment_location_id', v_delivery.fulfilment_location_id,
      'method', v_delivery.method,
      'transit_min', v_delivery.transit_min,
      'transit_max', v_delivery.transit_max,
      'transit_unit', v_delivery.transit_unit,
      'estimated_weight_grams', case when v_weight_unknown then null else v_weight end) end,
    'delivery_methods', v_methods,
    -- Estimated from stated product weights; not a courier-measured weight.
    'estimated_weight_grams', case when v_weight_unknown then null else v_weight end,
    'delivery_fee_kobo', v_fee,
    'total_kobo', case when v_fee is null then null else v_subtotal - v_discount + v_fee end,
    'production', case when v_has_custom then jsonb_build_object(
      'min_working_days', v_lead_min, 'max_working_days', v_lead_max) end,
    'payment_options', jsonb_build_object(
      'paystack', true,
      'pay_on_delivery', v_pod.eligible,
      'pay_on_delivery_reason', v_pod.reason)
  );
end;
$$;

create or replace function public.create_order(p jsonb, p_customer_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key text := p ->> 'idempotency_key';
  v_existing public.orders;
  v_quote jsonb;
  v_name text := trim(coalesce(p #>> '{contact,name}', ''));
  v_email text := lower(trim(coalesce(p #>> '{contact,email}', '')));
  v_phone text := public.normalise_ng_phone(p #>> '{contact,phone}');
  v_line1 text := trim(coalesce(p #>> '{delivery,address_line1}', ''));
  v_line2 text := nullif(trim(coalesce(p #>> '{delivery,address_line2}', '')), '');
  v_notes text := nullif(trim(coalesce(p #>> '{delivery,notes}', '')), '');
  v_terminal text := nullif(trim(coalesce(p #>> '{delivery,waybill_terminal}', '')), '');
  v_method public.payment_method;
  v_stock record;
  v_errors jsonb := '[]'::jsonb;
  v_order public.orders;
  v_line jsonb;
  v_location uuid;
  v_level integer;
  v_rule public.commission_rules;
  v_snapshot jsonb;
  v_visitor uuid;
  v_commission_ok boolean;
  v_minutes integer := coalesce((public.setting('checkout_reservation_minutes') #>> '{}')::integer, 60);
begin
  if v_key is null or v_key !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then
    return jsonb_build_object('ok', false, 'errors', jsonb_build_array(
      jsonb_build_object('code', 'invalid_request', 'message', 'Missing checkout key.')));
  end if;
  v_key := lower(v_key);

  select * into v_existing from public.orders where idempotency_key = v_key;
  if found then
    return jsonb_build_object('ok', true, 'duplicate', true, 'order_id', v_existing.id,
      'order_number', v_existing.order_number, 'total_kobo', v_existing.total_kobo,
      'payment_method', v_existing.payment_method, 'status', v_existing.status, 'email', v_existing.email);
  end if;

  if coalesce(p ->> 'visitor_id', '') ~ '^[0-9a-fA-F-]{36}$' then
    v_visitor := (p ->> 'visitor_id')::uuid;
  end if;

  -- Contact and address validation
  if char_length(v_name) not between 2 and 120 then
    v_errors := v_errors || jsonb_build_object('code', 'invalid_name', 'field', 'contact.name', 'message', 'Enter your name.');
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 254 then
    v_errors := v_errors || jsonb_build_object('code', 'invalid_email', 'field', 'contact.email', 'message', 'Enter a valid email address.');
  end if;
  if v_phone is null then
    v_errors := v_errors || jsonb_build_object('code', 'invalid_phone', 'field', 'contact.phone', 'message', 'Enter a valid Nigerian phone number.');
  end if;
  if char_length(v_line1) not between 3 and 200 then
    v_errors := v_errors || jsonb_build_object('code', 'invalid_address', 'field', 'delivery.address_line1', 'message', 'Enter your delivery address.');
  end if;
  if char_length(coalesce(v_line2, '')) > 200 or char_length(coalesce(v_notes, '')) > 500 then
    v_errors := v_errors || jsonb_build_object('code', 'invalid_address', 'field', 'delivery', 'message', 'Address details are too long.');
  end if;

  perform public.release_expired_reservations();
  v_quote := public.compute_quote(jsonb_set(p, '{phone}', to_jsonb(coalesce(v_phone, ''))), p_customer_id);
  v_errors := v_errors || (v_quote -> 'errors');

  -- Waybill delivery goes to a terminal the customer chooses.
  if v_quote #>> '{delivery,method}' = 'waybill' then
    if v_terminal is null or char_length(v_terminal) not between 2 and 200 then
      v_errors := v_errors || jsonb_build_object('code', 'invalid_terminal', 'field', 'delivery.waybill_terminal',
        'message', 'Enter the waybill terminal or park where you will collect your order.');
    end if;
  else
    v_terminal := null;
  end if;

  if jsonb_array_length(v_errors) > 0 then
    return jsonb_build_object('ok', false, 'errors', v_errors);
  end if;

  v_method := (p ->> 'payment_method')::public.payment_method;
  v_location := (v_quote #>> '{delivery,fulfilment_location_id}')::uuid;

  -- Lock tracked products at the fulfilment location and re-check stock so
  -- concurrent checkouts cannot oversell.
  -- Bundles lock and reserve their components (order_stock_requirements);
  -- locks are taken in product-id order to avoid deadlocks.
  for v_stock in select * from public.order_stock_requirements(v_quote -> 'lines') loop
    if v_location is null then
      return jsonb_build_object('ok', false, 'errors', jsonb_build_array(jsonb_build_object(
        'code', 'insufficient_stock', 'message', 'Stock location is not configured for this destination.')));
    end if;
    perform pg_advisory_xact_lock(hashtextextended(v_stock.product_id::text || v_location::text, 0));
    if public.available_stock(v_stock.product_id, v_location) < v_stock.quantity then
      return jsonb_build_object('ok', false, 'errors', jsonb_build_array(jsonb_build_object(
        'code', 'insufficient_stock', 'product_id', v_stock.product_id,
        'message', format('%s has just sold out at the requested quantity.', v_stock.name))));
    end if;
  end loop;

  insert into public.orders (
    customer_id, idempotency_key, access_token_hash, contact_name, email, phone_e164,
    address_line1, address_line2, area, state, delivery_notes, waybill_terminal,
    delivery_zone_id, delivery_snapshot, fulfilment_location_id,
    payment_method, status, payment_status, pod_collection_status,
    subtotal_kobo, discount_kobo, delivery_fee_kobo, total_kobo, pricing_context, business_quote_id)
  values (
    p_customer_id, v_key, public.sha256_hex(v_key), v_name, v_email, v_phone,
    v_line1, v_line2, trim(p #>> '{delivery,area}'), trim(p #>> '{delivery,state}'), v_notes, v_terminal,
    (v_quote #>> '{delivery,zone_id}')::uuid,
    (v_quote -> 'delivery') - 'fulfilment_location_id' || jsonb_build_object('production', v_quote -> 'production'),
    v_location,
    v_method,
    case when v_method = 'paystack' then 'pending_payment'::public.order_status else 'processing'::public.order_status end,
    'unpaid',
    case when v_method = 'pay_on_delivery' then 'pending'::public.pod_collection_status
         else 'not_applicable'::public.pod_collection_status end,
    (v_quote ->> 'subtotal_kobo')::bigint, (v_quote ->> 'discount_kobo')::bigint,
    (v_quote ->> 'delivery_fee_kobo')::bigint, (v_quote ->> 'total_kobo')::bigint,
    v_quote ->> 'pricing_context', (v_quote ->> 'quote_id')::uuid)
  returning * into v_order;

  -- A quotation becomes exactly one order (row lock: concurrent attempts fail).
  if v_order.business_quote_id is not null then
    update public.business_quotes set status = 'ordered'
     where id = v_order.business_quote_id and status = 'accepted';
    if not found then
      raise exception 'This quotation has already been ordered';
    end if;
  end if;

  v_level := public.attribute_order(v_order.id, p_customer_id, v_visitor, p ->> 'referral_code', v_email, v_phone);

  -- Wholesale orders are attributed like any other order, but earn commission
  -- only once the owner approves it (wholesale_affiliate_commission_enabled).
  v_commission_ok := v_order.pricing_context = 'retail'
    or coalesce((public.setting('wholesale_affiliate_commission_enabled') #>> '{}')::boolean, false);

  for v_line in select * from jsonb_array_elements(v_quote -> 'lines') loop
    v_snapshot := null;
    if v_level is not null then
      select * into v_rule from public.commission_rules r
       where r.product_id = (v_line ->> 'product_id')::uuid and r.affiliate_level = v_level and r.valid_to is null;
      v_snapshot := jsonb_build_object(
        'affiliate_level', v_level,
        'commission_rule_id', v_rule.id,
        'amount_kobo_per_unit', coalesce(v_rule.amount_kobo_per_unit, 0),
        'is_enabled', coalesce(v_rule.is_enabled, false) and v_commission_ok,
        'pricing_context', v_order.pricing_context,
        'approval_status', v_rule.approval_status,
        'eligible_units', (v_line ->> 'quantity')::integer,
        'estimated_commission_kobo',
          case when coalesce(v_rule.is_enabled, false) and v_commission_ok
               then v_rule.amount_kobo_per_unit * (v_line ->> 'quantity')::integer else 0 end);
    end if;

    insert into public.order_items (
      order_id, product_id, sku, product_name, product_kind, unit_label, unit_price_kobo, quantity,
      line_subtotal_kobo, discount_kobo, line_total_kobo, price_source,
      production_lead_time_min_days, production_lead_time_max_days, selected_options, option_key,
      commission_rule_snapshot)
    values (
      v_order.id, (v_line ->> 'product_id')::uuid, v_line ->> 'sku', v_line ->> 'name',
      (v_line ->> 'kind')::public.product_kind, v_line ->> 'unit_label',
      (v_line ->> 'unit_price_kobo')::bigint, (v_line ->> 'quantity')::integer,
      (v_line ->> 'line_subtotal_kobo')::bigint, (v_line ->> 'discount_kobo')::bigint,
      (v_line ->> 'line_total_kobo')::bigint, v_line ->> 'price_source',
      (v_line ->> 'production_lead_time_min_days')::integer, (v_line ->> 'production_lead_time_max_days')::integer,
      coalesce(v_line -> 'options', '[]'::jsonb), coalesce(v_line ->> 'option_key', ''),
      v_snapshot);
  end loop;

  -- One reservation per tracked product, bundles expanded to components.
  -- Online payment: held for checkout_reservation_minutes, committed when the
  -- payment is verified. Pay on Delivery: held until dispatch (no expiry).
  insert into public.stock_reservations (order_id, product_id, location_id, quantity, expires_at)
  select v_order.id, r.product_id, v_location, r.quantity,
         case when v_method = 'paystack' then now() + make_interval(mins => v_minutes) end
    from public.order_stock_requirements(v_quote -> 'lines') r;

  insert into public.order_status_history (order_id, from_status, to_status, actor_id, actor_type, reason)
  values (v_order.id, null, v_order.status, p_customer_id,
          case when p_customer_id is null then 'system' else 'customer' end, 'Order placed');

  if coalesce((p ->> 'marketing_opt_in')::boolean, false) then
    insert into public.marketing_subscriptions (channel, address, customer_id, status, source, consented_at)
    values ('email', v_email, p_customer_id, 'subscribed', 'checkout', now())
    on conflict (channel, address) do update
      set status = 'subscribed', consented_at = now(), unsubscribed_at = null,
          customer_id = coalesce(public.marketing_subscriptions.customer_id, excluded.customer_id);
  end if;

  insert into public.notification_events (event_type, category, order_id, recipient, payload, idempotency_key)
  values ('order_placed', 'transactional', v_order.id, v_email,
          jsonb_build_object('order_number', v_order.order_number), 'order_placed:' || v_order.id);

  return jsonb_build_object('ok', true, 'duplicate', false, 'order_id', v_order.id,
    'order_number', v_order.order_number, 'total_kobo', v_order.total_kobo,
    'payment_method', v_order.payment_method, 'status', v_order.status, 'email', v_order.email);
end;
$$;

-- ---------------------------------------------------------------------------
-- Customer: apply for a business account (or answer a request for more
-- information); see own status. CAC number and evidence are optional.
-- Input: {business_name, applicant_name, business_type, phone, state, address,
--         registration_number, supporting_evidence, expected_volume, note}
-- ---------------------------------------------------------------------------
create function public.apply_for_business(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := trim(coalesce(p ->> 'business_name', ''));
  v_applicant text := trim(coalesce(p ->> 'applicant_name', ''));
  v_type text := trim(coalesce(p ->> 'business_type', ''));
  v_phone text := public.normalise_ng_phone(p ->> 'phone');
  v_state text := trim(coalesce(p ->> 'state', ''));
  v_open public.business_applications;
  v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'Sign in to apply' using errcode = '42501';
  end if;
  if exists (select 1 from public.business_profiles b where b.user_id = auth.uid()) then
    raise exception 'You already have a business account';
  end if;
  select * into v_open from public.business_applications a
   where a.user_id = auth.uid() and a.status in ('pending', 'more_info_requested') for update;
  if v_open.status = 'pending' then
    raise exception 'Your application is already being reviewed';
  end if;
  if char_length(v_name) not between 2 and 120 then
    raise exception 'Enter the business or trading name';
  end if;
  if char_length(v_applicant) not between 2 and 120 then
    raise exception 'Enter your full name';
  end if;
  if char_length(v_type) not between 2 and 80 then
    raise exception 'Say what kind of business it is';
  end if;
  if v_phone is null then
    raise exception 'Enter a valid Nigerian phone number';
  end if;
  if char_length(v_state) not between 2 and 60 then
    raise exception 'Choose the state the business is in';
  end if;
  if v_open.id is not null then
    -- Answering a request for more information: the same application goes
    -- back for review (the audit log keeps every earlier version).
    update public.business_applications
       set business_name = v_name, applicant_name = v_applicant, business_type = v_type,
           contact_phone_e164 = v_phone, state = v_state,
           address = nullif(trim(coalesce(p ->> 'address', '')), ''),
           registration_number = nullif(trim(coalesce(p ->> 'registration_number', '')), ''),
           supporting_evidence = nullif(trim(coalesce(p ->> 'supporting_evidence', '')), ''),
           expected_volume = nullif(trim(coalesce(p ->> 'expected_volume', '')), ''),
           note = nullif(trim(coalesce(p ->> 'note', '')), ''),
           status = 'pending'
     where id = v_open.id;
    return v_open.id;
  end if;
  insert into public.business_applications
    (user_id, business_name, applicant_name, business_type, contact_phone_e164, state, address,
     registration_number, supporting_evidence, expected_volume, note)
  values (auth.uid(), v_name, v_applicant, v_type, v_phone, v_state,
          nullif(trim(coalesce(p ->> 'address', '')), ''),
          nullif(trim(coalesce(p ->> 'registration_number', '')), ''),
          nullif(trim(coalesce(p ->> 'supporting_evidence', '')), ''),
          nullif(trim(coalesce(p ->> 'expected_volume', '')), ''),
          nullif(trim(coalesce(p ->> 'note', '')), ''))
  returning id into v_id;
  return v_id;
end;
$$;

create function public.my_business()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'email', (select u.email from auth.users u where u.id = auth.uid()),
    'business', (select to_jsonb(b) - 'approved_by' from public.business_profiles b where b.user_id = auth.uid()),
    'application', (select to_jsonb(a) - 'reviewed_by' from public.business_applications a
                     where a.user_id = auth.uid() order by a.created_at desc limit 1));
$$;

-- ---------------------------------------------------------------------------
-- Staff: review applications; suspend or reinstate business accounts.
-- ---------------------------------------------------------------------------
create function public.admin_list_business_applications()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (public.has_role('super_admin') or public.has_role('order_operator')) then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(to_jsonb(a) || jsonb_build_object(
             'email', u.email,
             'business_id', b.id,
             'business_status', b.status)
           order by (a.status = 'pending') desc, a.created_at desc)
      from public.business_applications a
      join auth.users u on u.id = a.user_id
      left join public.business_profiles b on b.application_id = a.id), '[]'::jsonb);
end;
$$;

-- p_decision: 'approve', 'reject' (reason required) or 'more_info' (message
-- to the applicant required).
create function public.admin_review_business_application(p_application_id uuid, p_decision text, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_app public.business_applications;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  if not public.has_role('super_admin') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  if p_decision not in ('approve', 'reject', 'more_info') then
    raise exception 'Unknown decision';
  end if;
  select * into v_app from public.business_applications where id = p_application_id for update;
  if not found or v_app.status <> 'pending' then
    raise exception 'Only applications waiting for review can be decided';
  end if;
  if p_decision <> 'approve' and char_length(coalesce(v_reason, '')) < 3 then
    raise exception 'A reason or message for the applicant is required';
  end if;
  update public.business_applications
     set status = case p_decision when 'approve' then 'approved'::public.business_application_status
                                  when 'reject' then 'rejected'::public.business_application_status
                                  else 'more_info_requested'::public.business_application_status end,
         reviewed_at = now(), reviewed_by = auth.uid(), review_note = v_reason
   where id = p_application_id;
  if p_decision = 'approve' then
    insert into public.business_profiles (user_id, application_id, business_name, approved_by)
    values (v_app.user_id, v_app.id, v_app.business_name, auth.uid());
  end if;
end;
$$;

create function public.admin_set_business_status(p_business_id uuid, p_status text, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business public.business_profiles;
  v_reason text := trim(coalesce(p_reason, ''));
begin
  if not public.has_role('super_admin') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  if p_status not in ('active', 'suspended') then
    raise exception 'Unknown status';
  end if;
  if char_length(v_reason) < 3 then
    raise exception 'A reason is required';
  end if;
  select * into v_business from public.business_profiles where id = p_business_id for update;
  if not found or v_business.status = p_status then
    raise exception 'Nothing to change';
  end if;
  update public.business_profiles set status = p_status where id = p_business_id;
  perform public.write_audit('business_status_changed', 'business_profiles', p_business_id::text,
    jsonb_build_object('status', v_business.status), jsonb_build_object('status', p_status), v_reason);
end;
$$;

-- Super admin: replace a category's minimum, tiers and switch in one step.
-- p_tiers: [{"min_quantity": 12, "max_quantity": 20, "discount_kobo_per_unit": 50000}, ...]
-- Tiers must be contiguous (each starts one after the previous ends), only
-- the last may be open-ended, and every discount must be below retail price.
create function public.admin_set_wholesale_category(
  p_code text, p_min_quantity integer, p_enabled boolean, p_tiers jsonb, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cat public.wholesale_categories;
  v_price bigint;
  v_before jsonb;
  v_tier jsonb;
  v_prev_max integer;
  v_open boolean := false;
  v_n integer := 0;
  v_min integer;
  v_max integer;
  v_discount bigint;
begin
  if not public.has_role('super_admin') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  if char_length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'A reason is required to change wholesale pricing';
  end if;
  select * into v_cat from public.wholesale_categories where code = p_code for update;
  if not found then
    raise exception 'Unknown wholesale category';
  end if;
  if p_min_quantity is null or p_min_quantity < 1 then
    raise exception 'The minimum must be at least 1';
  end if;
  if jsonb_typeof(p_tiers) is distinct from 'array' or jsonb_array_length(p_tiers) = 0 then
    raise exception 'Add at least one tier';
  end if;
  select unit_price_kobo into v_price from public.products where id = v_cat.product_id;

  for v_tier in select t from jsonb_array_elements(p_tiers) t
                 order by (t ->> 'min_quantity')::integer loop
    v_n := v_n + 1;
    v_min := (v_tier ->> 'min_quantity')::integer;
    v_max := (v_tier ->> 'max_quantity')::integer;
    v_discount := (v_tier ->> 'discount_kobo_per_unit')::bigint;
    if v_open then
      raise exception 'Only the last tier can have no upper limit';
    end if;
    if v_min is null or v_min < 1 or (v_max is not null and v_max < v_min) then
      raise exception 'Tier % has an invalid quantity range', v_n;
    end if;
    if v_prev_max is not null and v_min <> v_prev_max + 1 then
      raise exception 'Tier % must start at %, right after the previous tier', v_n, v_prev_max + 1;
    end if;
    if v_discount is null or v_discount <= 0 or v_discount >= v_price then
      raise exception 'Tier % needs a discount above zero and below the retail price', v_n;
    end if;
    v_open := v_max is null;
    v_prev_max := v_max;
  end loop;

  select jsonb_build_object('min_quantity', v_cat.min_quantity, 'is_enabled', v_cat.is_enabled,
           'tiers', coalesce(jsonb_agg(jsonb_build_object('min_quantity', t.min_quantity,
             'max_quantity', t.max_quantity, 'discount_kobo_per_unit', t.discount_kobo_per_unit)
             order by t.min_quantity), '[]'::jsonb))
    into v_before
    from public.wholesale_tiers t where t.category_code = p_code;

  delete from public.wholesale_tiers where category_code = p_code;
  insert into public.wholesale_tiers (category_code, min_quantity, max_quantity, discount_kobo_per_unit)
  select p_code, (t ->> 'min_quantity')::integer, (t ->> 'max_quantity')::integer,
         (t ->> 'discount_kobo_per_unit')::bigint
    from jsonb_array_elements(p_tiers) t;
  update public.wholesale_categories set min_quantity = p_min_quantity, is_enabled = p_enabled
   where code = p_code;

  perform public.write_audit('wholesale_pricing_changed', 'wholesale_categories', p_code, v_before,
    jsonb_build_object('min_quantity', p_min_quantity, 'is_enabled', p_enabled, 'tiers', p_tiers),
    trim(p_reason));
end;
$$;

-- ---------------------------------------------------------------------------
-- Quotations for exceptional orders. Prices are proposed by a super admin and
-- recorded; accepting a quotation records the decision only. Payment and the
-- order itself are arranged by the team until the owner defines the process.
-- ---------------------------------------------------------------------------
-- Business: request a quotation. p_items: [{"product_id": uuid, "quantity": int}]
create function public.request_business_quote(
  p_note text, p_items jsonb default '[]'::jsonb, p_delivery_state text default null, p_needed_by date default null)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_business public.business_profiles;
  v_items jsonb := '[]'::jsonb;
  v_item jsonb;
  v_product public.products;
  v_number text;
begin
  select * into v_business from public.business_profiles where user_id = auth.uid() and status = 'active';
  if not found then
    raise exception 'Only approved business accounts can request quotations' using errcode = '42501';
  end if;
  if char_length(trim(coalesce(p_note, ''))) not between 10 and 2000 then
    raise exception 'Describe what you need in at least 10 characters';
  end if;
  if (select count(*) from public.business_quotes q
       where q.business_id = v_business.id and q.status in ('requested', 'quoted')) >= 10 then
    raise exception 'You have 10 open quotation requests. Please wait for a reply.';
  end if;
  if jsonb_typeof(coalesce(p_items, '[]'::jsonb)) <> 'array' or jsonb_array_length(coalesce(p_items, '[]'::jsonb)) > 20 then
    raise exception 'Too many products';
  end if;
  for v_item in select * from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) loop
    if coalesce(v_item ->> 'product_id', '') !~ '^[0-9a-fA-F-]{36}$'
       or jsonb_typeof(v_item -> 'quantity') <> 'number'
       or (v_item ->> 'quantity')::numeric <> trunc((v_item ->> 'quantity')::numeric)
       or (v_item ->> 'quantity')::numeric not between 1 and 1000000 then
      raise exception 'Each product needs a whole quantity';
    end if;
    select * into v_product from public.products where id = (v_item ->> 'product_id')::uuid and is_active;
    if not found then
      raise exception 'Unknown product';
    end if;
    v_items := v_items || jsonb_build_object('product_id', v_product.id, 'name', v_product.name,
      'unit_label', v_product.unit_label, 'quantity', (v_item ->> 'quantity')::integer);
  end loop;
  if p_needed_by is not null and p_needed_by < (now() at time zone 'Africa/Lagos')::date then
    raise exception 'The date needed cannot be in the past';
  end if;
  insert into public.business_quotes (business_id, requested_by, items, request_note, delivery_state, needed_by)
  values (v_business.id, auth.uid(), v_items, trim(p_note), nullif(trim(coalesce(p_delivery_state, '')), ''), p_needed_by)
  returning quote_number into v_number;
  return v_number;
end;
$$;

-- Business: accept or decline a quotation that is still valid.
create function public.decide_business_quote(p_quote_id uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.business_quotes q
     set status = case when p_accept then 'accepted'::public.business_quote_status
                       else 'declined'::public.business_quote_status end,
         decided_at = now()
   where q.id = p_quote_id and q.business_id = public.my_business_id() and q.status = 'quoted'
     and q.valid_until >= (now() at time zone 'Africa/Lagos')::date
     and public.is_approved_business(auth.uid());
  if not found then
    raise exception 'This quotation can no longer be accepted or declined';
  end if;
end;
$$;

-- Super admin: price a quotation line by line (or revise one not yet
-- decided). p_lines: [{"product_id": uuid, "quantity": int,
-- "options": {"bean_type": "drum"}, "unit_price_kobo": int}]. Delivery is
-- not included: it is charged at checkout as usual.
create function public.admin_answer_business_quote(
  p_quote_id uuid, p_lines jsonb, p_note text, p_valid_until date)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_line jsonb;
  v_product public.products;
  v_opt record;
  v_given jsonb;
  v_key text;
  v_keys text[] := '{}';
  v_lines jsonb := '[]'::jsonb;
  v_total bigint := 0;
  v_qty integer;
  v_price bigint;
begin
  if not public.has_role('super_admin') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  if char_length(trim(coalesce(p_note, ''))) < 3 then
    raise exception 'Explain what the quotation includes';
  end if;
  if p_valid_until is null or p_valid_until < (now() at time zone 'Africa/Lagos')::date then
    raise exception 'The quotation must be valid until today or later';
  end if;
  if jsonb_typeof(p_lines) is distinct from 'array' or jsonb_array_length(p_lines) not between 1 and 20 then
    raise exception 'Add between 1 and 20 priced products';
  end if;
  for v_line in select * from jsonb_array_elements(p_lines) loop
    if coalesce(v_line ->> 'product_id', '') !~ '^[0-9a-fA-F-]{36}$'
       or jsonb_typeof(v_line -> 'quantity') <> 'number' or jsonb_typeof(v_line -> 'unit_price_kobo') <> 'number'
       or (v_line ->> 'quantity')::numeric <> trunc((v_line ->> 'quantity')::numeric)
       or (v_line ->> 'unit_price_kobo')::numeric <> trunc((v_line ->> 'unit_price_kobo')::numeric)
       or (v_line ->> 'quantity')::numeric not between 1 and 100000
       or (v_line ->> 'unit_price_kobo')::numeric not between 1 and 100000000 then
      raise exception 'Each line needs a product, a whole quantity and a price in whole kobo';
    end if;
    select * into v_product from public.products where id = (v_line ->> 'product_id')::uuid and is_active;
    if not found then
      raise exception 'Unknown product';
    end if;
    v_qty := (v_line ->> 'quantity')::integer;
    v_price := (v_line ->> 'unit_price_kobo')::bigint;
    -- Options exactly as checkout will check them (canonical key by code).
    v_given := coalesce(v_line -> 'options', '{}'::jsonb);
    v_key := '';
    for v_opt in select o.* from public.product_options o where o.product_id = v_product.id order by o.code loop
      if coalesce(v_given ->> v_opt.code, '') = '' then
        if v_opt.is_required then
          raise exception 'Choose a % for %', lower(v_opt.label), v_product.name;
        end if;
        continue;
      end if;
      if not exists (select 1 from public.product_option_values v
                      where v.option_id = v_opt.id and v.code = v_given ->> v_opt.code and v.is_active) then
        raise exception 'That % is not available for %', lower(v_opt.label), v_product.name;
      end if;
      v_key := v_key || case when v_key = '' then '' else ';' end || v_opt.code || '=' || (v_given ->> v_opt.code);
    end loop;
    if (v_product.id::text || '|' || v_key) = any (v_keys) then
      raise exception '% appears twice', v_product.name;
    end if;
    v_keys := v_keys || (v_product.id::text || '|' || v_key);
    v_lines := v_lines || jsonb_build_object('product_id', v_product.id, 'name', v_product.name,
      'unit_label', v_product.unit_label, 'quantity', v_qty, 'options', v_given, 'option_key', v_key,
      'unit_price_kobo', v_price, 'line_total_kobo', v_price * v_qty);
    v_total := v_total + v_price * v_qty;
  end loop;
  update public.business_quotes
     set status = 'quoted', quoted_lines = v_lines, quoted_total_kobo = v_total, response_note = trim(p_note),
         valid_until = p_valid_until, responded_at = now(), responded_by = auth.uid()
   where id = p_quote_id and status in ('requested', 'quoted');
  if not found then
    raise exception 'Only open quotations can be answered';
  end if;
end;
$$;

-- Staff: close a request that will not be quoted (reason shown to the business).
create function public.admin_close_business_quote(p_quote_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (public.has_role('super_admin') or public.has_role('order_operator')) then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  if char_length(trim(coalesce(p_reason, ''))) < 3 then
    raise exception 'A reason is required';
  end if;
  update public.business_quotes set status = 'closed', close_reason = trim(p_reason)
   where id = p_quote_id and status in ('requested', 'quoted');
  if not found then
    raise exception 'Only open quotations can be closed';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- Settings guard: the new switches stay locked while awaiting the owner.
-- ---------------------------------------------------------------------------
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
                 'affiliate_level_progression_enabled', 'affiliate_qualifying_sales_rule',
                 'wholesale_affiliate_commission_enabled')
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

-- ---------------------------------------------------------------------------
-- Row-level security. Writes happen only through the functions above.
-- ---------------------------------------------------------------------------
alter table public.business_applications enable row level security;
alter table public.business_profiles enable row level security;
alter table public.wholesale_categories enable row level security;
alter table public.wholesale_tiers enable row level security;
alter table public.business_quotes enable row level security;

create policy business_applications_read on public.business_applications
  for select to authenticated
  using (user_id = auth.uid() or public.has_role('super_admin') or public.has_role('order_operator'));
create policy business_profiles_read on public.business_profiles
  for select to authenticated
  using (user_id = auth.uid() or public.has_role('super_admin') or public.has_role('order_operator'));
-- Wholesale prices: approved businesses and staff only.
create policy wholesale_categories_read on public.wholesale_categories
  for select to authenticated
  using (exists (select 1 from public.business_profiles b where b.user_id = auth.uid() and b.status = 'active')
         or public.is_staff());
create policy wholesale_tiers_read on public.wholesale_tiers
  for select to authenticated
  using (exists (select 1 from public.business_profiles b where b.user_id = auth.uid() and b.status = 'active')
         or public.is_staff());
create policy business_quotes_read on public.business_quotes
  for select to authenticated
  using (business_id = public.my_business_id() or public.has_role('super_admin') or public.has_role('order_operator'));

-- Project convention (20261129120000_api_table_grants): the API roles hold
-- table privileges and RLS decides rows. No insert/update/delete policies
-- exist, so writes happen only through the functions above; visitors match
-- no policy and see no rows.
grant select, insert, update, delete on public.business_applications, public.business_profiles,
  public.wholesale_categories, public.wholesale_tiers, public.business_quotes
  to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Function privileges
-- ---------------------------------------------------------------------------
revoke execute on function public.is_approved_business(uuid) from public, anon, authenticated;
revoke execute on function public.my_business_id() from public, anon;
grant execute on function public.my_business_id() to authenticated;
revoke execute on function public.wholesale_discount_per_unit(text, integer) from public, anon, authenticated;
revoke execute on function public.price_line(public.products, integer, text, integer) from public, anon, authenticated;
revoke execute on function public.apply_for_business(jsonb) from public, anon;
revoke execute on function public.my_business() from public, anon;
revoke execute on function public.admin_list_business_applications() from public, anon;
revoke execute on function public.admin_review_business_application(uuid, text, text) from public, anon;
revoke execute on function public.admin_set_business_status(uuid, text, text) from public, anon;
revoke execute on function public.admin_set_wholesale_category(text, integer, boolean, jsonb, text) from public, anon;
revoke execute on function public.request_business_quote(text, jsonb, text, date) from public, anon;
revoke execute on function public.decide_business_quote(uuid, boolean) from public, anon;
revoke execute on function public.admin_answer_business_quote(uuid, jsonb, text, date) from public, anon;
revoke execute on function public.admin_close_business_quote(uuid, text) from public, anon;
grant execute on function public.apply_for_business(jsonb) to authenticated;
grant execute on function public.my_business() to authenticated;
grant execute on function public.admin_list_business_applications() to authenticated;
grant execute on function public.admin_review_business_application(uuid, text, text) to authenticated;
grant execute on function public.admin_set_business_status(uuid, text, text) to authenticated;
grant execute on function public.admin_set_wholesale_category(text, integer, boolean, jsonb, text) to authenticated;
grant execute on function public.request_business_quote(text, jsonb, text, date) to authenticated;
grant execute on function public.decide_business_quote(uuid, boolean) to authenticated;
grant execute on function public.admin_answer_business_quote(uuid, jsonb, text, date) to authenticated;
grant execute on function public.admin_close_business_quote(uuid, text) to authenticated;
