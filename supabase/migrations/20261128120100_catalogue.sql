-- =============================================================================
-- Catalogue: categories, products, images, bundle components.
-- Prices are data, edited by catalogue managers; never constants in UI code.
-- =============================================================================

create type public.product_kind as enum (
  'standard',     -- fixed SKU sold per item
  'bundle',       -- fixed-price bundle; commission configured on the bundle itself
  'custom_litre'  -- quantity-based: price = litres x per-litre price
);

create type public.wholesale_category as enum ('sauce_800g', 'sauce_litre', 'beans_3kg', 'oil_1l');

create table public.product_categories (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (char_length(name) between 1 and 120),
  description text,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  sku text not null unique check (sku ~ '^[A-Z0-9][A-Z0-9-]{1,39}$'),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name text not null check (char_length(name) between 1 and 200),
  category_id uuid references public.product_categories (id) on delete set null,
  kind public.product_kind not null default 'standard',
  -- Retail price per unit (per litre for custom_litre), in kobo.
  unit_price_kobo bigint not null check (unit_price_kobo > 0),
  -- Optional "was" price shown crossed out (e.g. the cost of buying a bundle's
  -- items separately). Display only: never used to price an order.
  compare_at_price_kobo bigint check (compare_at_price_kobo > unit_price_kobo),
  unit_label text not null default 'item' check (unit_label in ('item', 'litre')),
  min_quantity integer not null default 1 check (min_quantity >= 1),
  quantity_step integer not null default 1 check (quantity_step >= 1),
  max_quantity integer check (max_quantity is null or max_quantity >= min_quantity),
  -- is_active: visible in the storefront. is_available: can be purchased now.
  is_active boolean not null default false,
  is_available boolean not null default true,
  -- Bundles never hold their own stock: their availability is derived from
  -- their components (see order_stock_requirements).
  track_inventory boolean not null default false,
  -- Estimated shipping weight per unit (per litre for custom_litre), in grams,
  -- from the stated product weight; packaging is ignored (owner decision).
  -- Bundles leave this null: their weight is the sum of their components.
  -- null on a standard product = weight not yet known.
  shipping_weight_grams integer check (shipping_weight_grams > 0),
  -- Whether Pay on Delivery may be used for an order containing this product
  -- (e.g. made-to-order items). Default true; changing it is an owner decision.
  pod_allowed boolean not null default true,
  -- Content fields: null means "not published". Only verified copy goes here.
  short_description text,
  description text,
  ingredients text,
  preparation text,
  storage_info text,
  shelf_life text check (char_length(shelf_life) between 1 and 200),
  production_lead_time_min_days integer check (production_lead_time_min_days >= 0),
  production_lead_time_max_days integer,
  -- Owner-confirmation flags surfaced in admin and launch checklists.
  price_confirmed boolean not null default true,
  bundle_contents_confirmed boolean not null default false,
  -- Phase 3 hook: which wholesale category this product belongs to.
  wholesale_category public.wholesale_category,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint products_lead_time_range check (
    (production_lead_time_min_days is null and production_lead_time_max_days is null)
    or (production_lead_time_min_days is not null
        and production_lead_time_max_days >= production_lead_time_min_days)
  ),
  constraint products_custom_litre_unit check (kind <> 'custom_litre' or unit_label = 'litre'),
  constraint products_bundle_no_own_stock check (
    kind <> 'bundle' or (not track_inventory and shipping_weight_grams is null)
  )
);

create index products_category_idx on public.products (category_id);

create table public.product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  -- Path inside the "product-images" storage bucket, or a site-relative path
  -- (starting with "/") for images shipped with the frontend.
  storage_path text not null check (char_length(storage_path) between 1 and 500),
  alt_text text not null check (char_length(alt_text) between 1 and 300),
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create index product_images_product_idx on public.product_images (product_id, sort_order);

create table public.bundle_components (
  bundle_product_id uuid not null references public.products (id) on delete cascade,
  component_product_id uuid not null references public.products (id) on delete restrict,
  quantity integer not null check (quantity > 0),
  primary key (bundle_product_id, component_product_id),
  check (bundle_product_id <> component_product_id)
);

create function public.check_bundle_component()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if (select p.kind from public.products p where p.id = new.bundle_product_id) <> 'bundle' then
    raise exception 'bundle_components.bundle_product_id must reference a bundle product';
  end if;
  if (select p.kind from public.products p where p.id = new.component_product_id) = 'bundle' then
    raise exception 'Nested bundles are not supported';
  end if;
  return new;
end;
$$;

create trigger bundle_components_check
  before insert or update on public.bundle_components
  for each row execute function public.check_bundle_component();

-- Product options (e.g. bean type). A required option must be chosen before a
-- product can be added to an order; the choice is snapshotted on the order item.
-- Options do not change the price (no price deltas exist in the catalogue yet).
create table public.product_options (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  code text not null check (code ~ '^[a-z][a-z0-9_]{0,39}$'),
  label text not null check (char_length(label) between 1 and 80),
  is_required boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (product_id, code)
);

create table public.product_option_values (
  id uuid primary key default gen_random_uuid(),
  option_id uuid not null references public.product_options (id) on delete cascade,
  code text not null check (code ~ '^[a-z][a-z0-9_]{0,39}$'),
  label text not null check (char_length(label) between 1 and 80),
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (option_id, code)
);

create trigger product_options_audit after insert or update or delete on public.product_options
  for each row execute function public.audit_row_change();
create trigger product_option_values_audit after insert or update or delete on public.product_option_values
  for each row execute function public.audit_row_change();

create trigger product_categories_set_updated_at before update on public.product_categories
  for each row execute function public.set_updated_at();
create trigger products_set_updated_at before update on public.products
  for each row execute function public.set_updated_at();

create trigger product_categories_audit after insert or update or delete on public.product_categories
  for each row execute function public.audit_row_change();
create trigger products_audit after insert or update or delete on public.products
  for each row execute function public.audit_row_change();
create trigger product_images_audit after insert or update or delete on public.product_images
  for each row execute function public.audit_row_change();
create trigger bundle_components_audit after insert or update or delete on public.bundle_components
  for each row execute function public.audit_row_change();

-- ---------------------------------------------------------------------------
-- RLS: public can read active catalogue; catalogue managers manage it.
-- Bundle contents are only public once confirmed by the owner.
-- ---------------------------------------------------------------------------
alter table public.product_categories enable row level security;
alter table public.products enable row level security;
alter table public.product_images enable row level security;
alter table public.bundle_components enable row level security;
alter table public.product_options enable row level security;
alter table public.product_option_values enable row level security;

create policy categories_public_read on public.product_categories
  for select to anon, authenticated
  using (is_active or public.is_staff());
create policy categories_manage on public.product_categories
  for all to authenticated
  using (public.has_role('catalogue_manager'))
  with check (public.has_role('catalogue_manager'));

create policy products_public_read on public.products
  for select to anon, authenticated
  using (is_active or public.is_staff());
create policy products_manage on public.products
  for all to authenticated
  using (public.has_role('catalogue_manager'))
  with check (public.has_role('catalogue_manager'));

create policy product_images_public_read on public.product_images
  for select to anon, authenticated
  using (
    public.is_staff()
    or exists (select 1 from public.products p where p.id = product_id and p.is_active)
  );
create policy product_images_manage on public.product_images
  for all to authenticated
  using (public.has_role('catalogue_manager'))
  with check (public.has_role('catalogue_manager'));

create policy bundle_components_public_read on public.bundle_components
  for select to anon, authenticated
  using (
    public.is_staff()
    or exists (
      select 1 from public.products p
      where p.id = bundle_product_id and p.is_active and p.bundle_contents_confirmed
    )
  );
create policy bundle_components_manage on public.bundle_components
  for all to authenticated
  using (public.has_role('catalogue_manager'))
  with check (public.has_role('catalogue_manager'));

create policy product_options_public_read on public.product_options
  for select to anon, authenticated
  using (
    public.is_staff()
    or exists (select 1 from public.products p where p.id = product_id and p.is_active)
  );
create policy product_options_manage on public.product_options
  for all to authenticated
  using (public.has_role('catalogue_manager'))
  with check (public.has_role('catalogue_manager'));

create policy product_option_values_public_read on public.product_option_values
  for select to anon, authenticated
  using (
    public.is_staff()
    or (is_active and exists (
      select 1 from public.product_options o join public.products p on p.id = o.product_id
      where o.id = option_id and p.is_active))
  );
create policy product_option_values_manage on public.product_option_values
  for all to authenticated
  using (public.has_role('catalogue_manager'))
  with check (public.has_role('catalogue_manager'));

-- ---------------------------------------------------------------------------
-- Storage bucket for product images (public read, catalogue-manager write).
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public)
values ('product-images', 'product-images', true)
on conflict (id) do nothing;

create policy product_images_bucket_insert on storage.objects
  for insert to authenticated
  with check (bucket_id = 'product-images' and public.has_role('catalogue_manager'));
create policy product_images_bucket_update on storage.objects
  for update to authenticated
  using (bucket_id = 'product-images' and public.has_role('catalogue_manager'));
create policy product_images_bucket_delete on storage.objects
  for delete to authenticated
  using (bucket_id = 'product-images' and public.has_role('catalogue_manager'));
