-- =============================================================================
-- Availability models, Beans varieties on offline sales, offline order
-- fulfilment and payments, richer affiliate applications, application emails.
--
-- Additive and backwards compatible: new types, nullable or defaulted columns,
-- new functions, and replacements of existing functions that keep their
-- signatures. No rows are deleted.
--
-- 1. Availability model (products.availability_model):
--      stock_tracked     finished stock is counted, deducted and protected
--      procure_to_order  sourced after an order: no finished-stock balance needed
--      made_to_order     produced after an order (Kitchen Power)
--    track_inventory stays the field every stock function reads; a trigger
--    keeps it equal to (availability_model = 'stock_tracked'). Bundles have no
--    model: they follow their components. Beans (the product with the
--    bean_type option) becomes procure_to_order; its earlier stock movements
--    stay in the ledger untouched.
--
--    Future variety-level stock: every order line and offline sale line now
--    records option_key (e.g. 'bean_type=drum'). Stocking Honey and Drum Beans
--    separately later means keying the ledger and order_stock_requirements by
--    (product, option_key, location) and switching Beans back to
--    stock_tracked; no history needs rewriting.
--
-- 2. Offline sales (staff-created orders):
--    * customer name required for new sales (older sales keep what they have);
--    * required product options (Beans variety) chosen and stored per line,
--      so a sale may hold Honey and Drum Beans as separate lines;
--    * fulfilment status independent of payment, with the order lifecycle
--      stages (recorded -> preparing -> ready_for_dispatch -> dispatched ->
--      delivered -> completed); forward only, stages may be skipped; walk-in
--      sales can be recorded as completed at once. Existing sales are
--      completed (they were recorded as finished sales).
--    * payments received are recorded against the balance (no credit terms).
--    Every change is written to admin_audit_log.
--
-- 3. Affiliate applications collect platform, profile URL, audience size,
--    promotion plan and additional channels. Approval stays manual.
--
-- 4. Application emails through the existing notification_events outbox,
--    queued by triggers in the same transaction as the change (so only when it
--    commits), with unique idempotency keys. Business inbox recipient: the
--    existing business_notification_email setting.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Availability model
-- ---------------------------------------------------------------------------
create type public.availability_model as enum ('stock_tracked', 'procure_to_order', 'made_to_order');

alter table public.products add column availability_model public.availability_model;

update public.products p
   set availability_model = case
         when p.kind = 'custom_litre' then 'made_to_order'
         when exists (select 1 from public.product_options o
                       where o.product_id = p.id and o.code = 'bean_type') then 'procure_to_order'
         when p.track_inventory then 'stock_tracked'
         else 'made_to_order' end::public.availability_model
 where p.kind <> 'bundle';

update public.products
   set track_inventory = (availability_model = 'stock_tracked')
 where kind <> 'bundle' and track_inventory is distinct from (availability_model = 'stock_tracked');

create function public.products_sync_availability()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.kind = 'bundle' then
    -- Bundles follow their components (products_bundle_no_own_stock still applies).
    new.availability_model := null;
    return new;
  end if;
  if new.availability_model is null then
    new.availability_model := case
      when new.track_inventory then 'stock_tracked'
      when new.kind = 'custom_litre' then 'made_to_order'
      else 'procure_to_order' end::public.availability_model;
  end if;
  new.track_inventory := new.availability_model = 'stock_tracked';
  return new;
end;
$$;

create trigger products_sync_availability before insert or update on public.products
  for each row execute function public.products_sync_availability();

-- ---------------------------------------------------------------------------
-- Internal: validates a line's options against the product's options (same
-- rules as checkout) and returns the snapshot and canonical key.
-- ---------------------------------------------------------------------------
create function public.resolve_line_options(p_product public.products, p_given jsonb)
returns table (selected_options jsonb, option_key text)
language plpgsql
stable
set search_path = ''
as $$
declare
  v_given jsonb := coalesce(p_given, '{}'::jsonb);
  v_opt public.product_options;
  v_val public.product_option_values;
  v_selected jsonb := '[]'::jsonb;
  v_key text := '';
begin
  if jsonb_typeof(v_given) <> 'object' then
    raise exception 'Invalid options for %', p_product.name;
  end if;
  if exists (select 1 from jsonb_object_keys(v_given) k
              where not exists (select 1 from public.product_options o
                                 where o.product_id = p_product.id and o.code = k)) then
    raise exception '% has no such option', p_product.name;
  end if;
  for v_opt in select o.* from public.product_options o where o.product_id = p_product.id order by o.code loop
    if coalesce(v_given ->> v_opt.code, '') = '' then
      if v_opt.is_required then
        raise exception 'Choose the % for %', lower(v_opt.label), p_product.name;
      end if;
      continue;
    end if;
    select v.* into v_val from public.product_option_values v
     where v.option_id = v_opt.id and v.code = v_given ->> v_opt.code and v.is_active;
    if not found then
      raise exception 'That % is not available for %', lower(v_opt.label), p_product.name;
    end if;
    v_selected := v_selected || jsonb_build_object('code', v_opt.code, 'label', v_opt.label,
      'value', v_val.code, 'value_label', v_val.label);
    v_key := v_key || case when v_key = '' then '' else ';' end || v_opt.code || '=' || v_val.code;
  end loop;
  return query select v_selected, v_key;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Offline sales: options per line, fulfilment, payments
-- ---------------------------------------------------------------------------
alter table public.offline_sale_items
  add column selected_options jsonb not null default '[]'::jsonb
    check (jsonb_typeof(selected_options) = 'array'),
  -- '' for products without options and for lines recorded before varieties
  -- were captured (shown as "not recorded", never guessed).
  add column option_key text not null default '';

alter table public.offline_sale_items drop constraint offline_sale_items_sale_id_product_id_key;
alter table public.offline_sale_items
  add constraint offline_sale_items_sale_product_option_key unique (sale_id, product_id, option_key);

create type public.offline_fulfilment_status as enum (
  'recorded', 'preparing', 'ready_for_dispatch', 'dispatched', 'delivered', 'completed'
);

-- Existing sales were recorded as finished sales.
alter table public.offline_sales
  add column fulfilment_status public.offline_fulfilment_status not null default 'completed';
alter table public.offline_sales alter column fulfilment_status set default 'recorded';
create index offline_sales_open_idx on public.offline_sales (sold_at)
  where status = 'completed' and fulfilment_status <> 'completed';

create or replace function public.offline_sale_details(s public.offline_sales)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object(
    'channel', s.channel, 'payment_method', s.payment_method, 'payment_status', s.payment_status,
    'amount_paid_kobo', s.amount_paid_kobo, 'customer_name', s.customer_name,
    'customer_phone', s.customer_phone, 'customer_email', s.customer_email,
    'note', s.note, 'sold_at', s.sold_at, 'fulfilment_status', s.fulfilment_status);
$$;

-- ---------------------------------------------------------------------------
-- Records an offline sale or staff-created order and deducts stock for
-- stock-tracked products, all or nothing. Input as before, plus:
--   "customer": {"name" (required), "phone", "email"},
--   "fulfilment_status": one of offline_fulfilment_status (default 'recorded'),
--   items[].options: {"bean_type": "drum"} where the product has options.
-- ---------------------------------------------------------------------------
create or replace function public.admin_record_offline_sale(p jsonb)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_key text := trim(p ->> 'idempotency_key');
  v_existing public.offline_sales;
  v_sale public.offline_sales;
  v_location public.inventory_locations;
  v_items jsonb := p -> 'items';
  v_item jsonb;
  v_lines jsonb := '[]'::jsonb;
  v_product public.products;
  v_opts record;
  v_total bigint := 0;
  v_status public.offline_payment_status;
  v_fulfilment public.offline_fulfilment_status;
  v_sold_at timestamptz;
  v_stock record;
  v_available integer;
  v_name text := trim(coalesce(p #>> '{customer,name}', ''));
begin
  if not public.has_role('order_operator') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;

  select * into v_existing from public.offline_sales where idempotency_key = v_key;
  if found then
    return jsonb_build_object('id', v_existing.id, 'reference', v_existing.reference, 'duplicate', true);
  end if;

  if jsonb_typeof(v_items) is distinct from 'array' or jsonb_array_length(v_items) = 0 then
    raise exception 'Add at least one product';
  end if;
  if jsonb_array_length(v_items) > 50 then
    raise exception 'A sale can have at most 50 products';
  end if;
  if char_length(v_name) not between 1 and 200 then
    raise exception 'Enter the customer''s name';
  end if;

  select * into v_location from public.inventory_locations
   where id = (p ->> 'location_id')::uuid and is_active;
  if not found then
    raise exception 'Choose where the stock came from';
  end if;
  if not coalesce((p ->> 'channel') = any (enum_range(null::public.offline_sale_channel)::text[]), false) then
    raise exception 'Choose how the sale was made';
  end if;
  if not coalesce((p ->> 'payment_method') = any (enum_range(null::public.offline_payment_method)::text[]), false) then
    raise exception 'Choose the payment method';
  end if;
  if not coalesce((p ->> 'payment_status') = any (enum_range(null::public.offline_payment_status)::text[]), false) then
    raise exception 'Choose the payment status';
  end if;
  if not coalesce(coalesce(p ->> 'fulfilment_status', 'recorded')
                  = any (enum_range(null::public.offline_fulfilment_status)::text[]), false) then
    raise exception 'Choose the order status';
  end if;
  v_status := (p ->> 'payment_status')::public.offline_payment_status;
  v_fulfilment := coalesce(p ->> 'fulfilment_status', 'recorded')::public.offline_fulfilment_status;
  v_sold_at := (p ->> 'sold_at')::timestamptz;
  perform public.check_offline_sold_at(v_sold_at);

  for v_item in select * from jsonb_array_elements(v_items) loop
    select * into v_product from public.products
     where id = case when (v_item ->> 'product_id') ~ '^[0-9a-fA-F-]{36}$'
                     then (v_item ->> 'product_id')::uuid end;
    if not found then
      raise exception 'Unknown product';
    end if;
    -- coalesce: a missing field makes these null, which must fail, not pass.
    if not coalesce(jsonb_typeof(v_item -> 'quantity') = 'number' and (v_item ->> 'quantity') ~ '^\d{1,6}$'
                    and (v_item ->> 'quantity')::integer between 1 and 100000, false) then
      raise exception 'Enter a whole-number quantity for %', v_product.name;
    end if;
    if not coalesce(jsonb_typeof(v_item -> 'unit_price_kobo') = 'number'
                    and (v_item ->> 'unit_price_kobo') ~ '^\d{1,12}$', false) then
      raise exception 'Enter the price % was sold at', v_product.name;
    end if;
    select * into v_opts from public.resolve_line_options(v_product, v_item -> 'options');
    if exists (select 1 from jsonb_array_elements(v_lines) l
                where l ->> 'product_id' = v_product.id::text and l ->> 'option_key' = v_opts.option_key) then
      raise exception '% appears twice; combine the quantities', v_product.name;
    end if;
    v_lines := v_lines || jsonb_build_object(
      'product_id', v_product.id, 'quantity', (v_item ->> 'quantity')::integer,
      'unit_price_kobo', (v_item ->> 'unit_price_kobo')::bigint,
      'selected_options', v_opts.selected_options, 'option_key', v_opts.option_key);
    v_total := v_total + (v_item ->> 'quantity')::bigint * (v_item ->> 'unit_price_kobo')::bigint;
  end loop;

  -- Same locking and availability rule as checkout: per product and location,
  -- in product-id order. Only stock-tracked products (and bundles' stock-
  -- tracked components) are checked; procure- and made-to-order products are not.
  for v_stock in select * from public.order_stock_requirements(v_lines) loop
    perform pg_advisory_xact_lock(hashtextextended(v_stock.product_id::text || v_location.id::text, 0));
    v_available := public.available_stock(v_stock.product_id, v_location.id);
    if v_available < v_stock.quantity then
      raise exception 'Not enough stock: % needs %, but only % available in %',
        v_stock.name, v_stock.quantity, greatest(v_available, 0), v_location.name
        using errcode = 'P0001', hint = 'insufficient_stock';
    end if;
  end loop;

  insert into public.offline_sales (
    idempotency_key, location_id, channel, payment_method, payment_status, amount_paid_kobo,
    total_kobo, customer_name, customer_phone, customer_email, note, sold_at, recorded_by,
    fulfilment_status)
  values (
    v_key, v_location.id, (p ->> 'channel')::public.offline_sale_channel,
    (p ->> 'payment_method')::public.offline_payment_method, v_status,
    public.offline_amount_paid(v_status, v_total, (p ->> 'amount_paid_kobo')::bigint),
    v_total, v_name, nullif(trim(p #>> '{customer,phone}'), ''),
    nullif(lower(trim(p #>> '{customer,email}')), ''), nullif(trim(p ->> 'note'), ''),
    v_sold_at, auth.uid(), v_fulfilment)
  returning * into v_sale;

  insert into public.offline_sale_items (sale_id, product_id, product_name, product_kind, quantity,
                                         unit_price_kobo, selected_options, option_key)
  select v_sale.id, pr.id, pr.name, pr.kind, (x ->> 'quantity')::integer, (x ->> 'unit_price_kobo')::bigint,
         x -> 'selected_options', x ->> 'option_key'
    from jsonb_array_elements(v_lines) x
    join public.products pr on pr.id = (x ->> 'product_id')::uuid;

  insert into public.inventory_movements (product_id, location_id, quantity_delta, reason, note, actor_id, offline_sale_id)
  select r.product_id, v_location.id, -r.quantity, 'offline_sale', 'Offline sale ' || v_sale.reference,
         auth.uid(), v_sale.id
    from public.order_stock_requirements(v_lines) r;

  perform public.write_audit('offline_sale_recorded', 'offline_sales', v_sale.id::text, null,
    public.offline_sale_details(v_sale) || jsonb_build_object(
      'reference', v_sale.reference, 'location_id', v_sale.location_id, 'total_kobo', v_sale.total_kobo,
      'items', (select jsonb_agg(jsonb_build_object('product_id', i.product_id, 'quantity', i.quantity,
                                                    'unit_price_kobo', i.unit_price_kobo,
                                                    'options', i.selected_options))
                  from public.offline_sale_items i where i.sale_id = v_sale.id)),
    null);

  return jsonb_build_object('id', v_sale.id, 'reference', v_sale.reference, 'duplicate', false);
end;
$$;

-- Corrections may no longer remove a customer's name.
create or replace function public.admin_correct_offline_sale(p_sale_id uuid, p_changes jsonb, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sale public.offline_sales;
  v_new public.offline_sales;
  v_unknown text;
  v_status public.offline_payment_status;
begin
  if not public.has_role('order_operator') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  select * into v_sale from public.offline_sales where id = p_sale_id for update;
  if not found then
    raise exception 'Unknown sale';
  end if;
  if v_sale.status = 'voided' then
    raise exception 'A voided sale cannot be changed';
  end if;
  if char_length(coalesce(trim(p_reason), '')) < 3 then
    raise exception 'A reason is required for a correction';
  end if;
  select k into v_unknown from jsonb_object_keys(coalesce(p_changes, '{}')) k
   where k not in ('channel', 'payment_method', 'payment_status', 'amount_paid_kobo', 'customer_name',
                   'customer_phone', 'customer_email', 'note', 'sold_at')
   limit 1;
  if v_unknown is not null then
    raise exception 'The field % cannot be corrected', v_unknown;
  end if;

  v_new := v_sale;
  if p_changes ? 'channel' then
    if not coalesce((p_changes ->> 'channel') = any (enum_range(null::public.offline_sale_channel)::text[]), false) then
      raise exception 'Choose how the sale was made';
    end if;
    v_new.channel := (p_changes ->> 'channel')::public.offline_sale_channel;
  end if;
  if p_changes ? 'payment_method' then
    if not coalesce((p_changes ->> 'payment_method') = any (enum_range(null::public.offline_payment_method)::text[]), false) then
      raise exception 'Choose the payment method';
    end if;
    v_new.payment_method := (p_changes ->> 'payment_method')::public.offline_payment_method;
  end if;
  if p_changes ? 'payment_status' then
    if not coalesce((p_changes ->> 'payment_status') = any (enum_range(null::public.offline_payment_status)::text[]), false) then
      raise exception 'Choose the payment status';
    end if;
  end if;
  v_status := coalesce((p_changes ->> 'payment_status')::public.offline_payment_status, v_sale.payment_status);
  if p_changes ? 'payment_status' or p_changes ? 'amount_paid_kobo' then
    v_new.payment_status := v_status;
    v_new.amount_paid_kobo := public.offline_amount_paid(v_status, v_sale.total_kobo,
      coalesce((p_changes ->> 'amount_paid_kobo')::bigint, v_sale.amount_paid_kobo));
  end if;
  if p_changes ? 'customer_name' then
    v_new.customer_name := nullif(trim(p_changes ->> 'customer_name'), '');
    if v_new.customer_name is null then
      raise exception 'Enter the customer''s name';
    end if;
  end if;
  if p_changes ? 'customer_phone' then v_new.customer_phone := nullif(trim(p_changes ->> 'customer_phone'), ''); end if;
  if p_changes ? 'customer_email' then v_new.customer_email := nullif(lower(trim(p_changes ->> 'customer_email')), ''); end if;
  if p_changes ? 'note' then v_new.note := nullif(trim(p_changes ->> 'note'), ''); end if;
  if p_changes ? 'sold_at' then
    v_new.sold_at := (p_changes ->> 'sold_at')::timestamptz;
    perform public.check_offline_sold_at(v_new.sold_at);
  end if;

  if public.offline_sale_details(v_new) = public.offline_sale_details(v_sale) then
    raise exception 'Nothing to change';
  end if;

  update public.offline_sales
     set channel = v_new.channel, payment_method = v_new.payment_method,
         payment_status = v_new.payment_status, amount_paid_kobo = v_new.amount_paid_kobo,
         customer_name = v_new.customer_name, customer_phone = v_new.customer_phone,
         customer_email = v_new.customer_email, note = v_new.note, sold_at = v_new.sold_at
   where id = p_sale_id;

  perform public.write_audit('offline_sale_corrected', 'offline_sales', p_sale_id::text,
    public.offline_sale_details(v_sale), public.offline_sale_details(v_new), trim(p_reason));
end;
$$;

-- Moves an offline order forward through fulfilment (stages may be skipped,
-- never reversed). Payment is unaffected.
create function public.admin_set_offline_fulfilment(p_sale_id uuid, p_status text, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sale public.offline_sales;
  v_to public.offline_fulfilment_status;
begin
  if not public.has_role('order_operator') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  if not coalesce(p_status = any (enum_range(null::public.offline_fulfilment_status)::text[]), false) then
    raise exception 'Unknown order status';
  end if;
  v_to := p_status::public.offline_fulfilment_status;
  select * into v_sale from public.offline_sales where id = p_sale_id for update;
  if not found then
    raise exception 'Unknown sale';
  end if;
  if v_sale.status = 'voided' then
    raise exception 'A voided sale cannot be changed';
  end if;
  if v_to <= v_sale.fulfilment_status then
    raise exception 'This order is already %; it can only move forward',
      replace(v_sale.fulfilment_status::text, '_', ' ');
  end if;
  update public.offline_sales set fulfilment_status = v_to where id = p_sale_id;
  perform public.write_audit('offline_fulfilment_changed', 'offline_sales', p_sale_id::text,
    jsonb_build_object('fulfilment_status', v_sale.fulfilment_status),
    jsonb_build_object('fulfilment_status', v_to), nullif(trim(coalesce(p_note, '')), ''));
end;
$$;

-- Records money received towards an offline order. The status follows the
-- amount (part paid / paid); more than the balance is refused.
create function public.admin_record_offline_payment(
  p_sale_id uuid,
  p_amount_kobo bigint,
  p_payment_method text,
  p_note text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sale public.offline_sales;
  v_new public.offline_sales;
begin
  if not public.has_role('order_operator') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  select * into v_sale from public.offline_sales where id = p_sale_id for update;
  if not found then
    raise exception 'Unknown sale';
  end if;
  if v_sale.status = 'voided' then
    raise exception 'A voided sale cannot be changed';
  end if;
  if not coalesce(p_payment_method = any (enum_range(null::public.offline_payment_method)::text[]), false) then
    raise exception 'Choose the payment method';
  end if;
  if p_amount_kobo is null or p_amount_kobo <= 0 then
    raise exception 'Enter the amount received';
  end if;
  if v_sale.amount_paid_kobo + p_amount_kobo > v_sale.total_kobo then
    raise exception 'That is more than the balance of ₦%',
      to_char((v_sale.total_kobo - v_sale.amount_paid_kobo) / 100.0, 'FM999,999,999,990.00');
  end if;
  v_new := v_sale;
  v_new.amount_paid_kobo := v_sale.amount_paid_kobo + p_amount_kobo;
  v_new.payment_status := case when v_new.amount_paid_kobo = v_sale.total_kobo
                               then 'paid' else 'part_paid' end::public.offline_payment_status;
  v_new.payment_method := p_payment_method::public.offline_payment_method;
  update public.offline_sales
     set amount_paid_kobo = v_new.amount_paid_kobo, payment_status = v_new.payment_status,
         payment_method = v_new.payment_method
   where id = p_sale_id;
  perform public.write_audit('offline_payment_recorded', 'offline_sales', p_sale_id::text,
    public.offline_sale_details(v_sale),
    public.offline_sale_details(v_new) || jsonb_build_object('received_kobo', p_amount_kobo),
    nullif(trim(coalesce(p_note, '')), ''));
end;
$$;

-- List: fulfilment, balance and varieties; optional filter for open orders.
create or replace function public.admin_offline_sales(p_search text default null, p_limit integer default 50)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (public.has_role('order_operator') or public.has_role('finance_operator')) then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(x.r order by x.sold_at desc, x.reference desc)
      from (
        select s.sold_at, s.reference, jsonb_build_object(
          'id', s.id, 'reference', s.reference, 'sold_at', s.sold_at, 'created_at', s.created_at,
          'channel', s.channel, 'payment_status', s.payment_status, 'total_kobo', s.total_kobo,
          'amount_paid_kobo', s.amount_paid_kobo, 'fulfilment_status', s.fulfilment_status,
          'status', s.status, 'customer_name', s.customer_name, 'location_name', l.name,
          'items', (select string_agg(i.quantity || ' × ' || i.product_name
                                      || coalesce(' (' || (select string_agg(o ->> 'value_label', ', ')
                                                             from jsonb_array_elements(i.selected_options) o) || ')', ''),
                                      ', ' order by i.product_name)
                      from public.offline_sale_items i where i.sale_id = s.id)) as r
          from public.offline_sales s
          join public.inventory_locations l on l.id = s.location_id
         where p_search is null or trim(p_search) = ''
            or s.reference ilike '%' || trim(p_search) || '%'
            or s.customer_name ilike '%' || trim(p_search) || '%'
            or s.customer_phone ilike '%' || trim(p_search) || '%'
         order by s.sold_at desc, s.reference desc
         limit least(greatest(coalesce(p_limit, 50), 1), 200)
      ) x
  ), '[]'::jsonb);
end;
$$;

-- Stock adjustments: the reason (enum) is required; the note is optional.
-- (Relaxes the table rule that every manual movement carries a note.)
alter table public.inventory_movements drop constraint inventory_manual_reason_note;

create or replace function public.admin_adjust_stock(
  p_product_id uuid,
  p_location_id uuid,
  p_quantity_delta integer,
  p_reason public.inventory_movement_reason,
  p_note text
)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id bigint;
  v_available integer;
  v_note text := nullif(trim(coalesce(p_note, '')), '');
begin
  if not public.has_role('catalogue_manager') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  if p_reason is null then
    raise exception 'Choose a reason for the adjustment';
  end if;
  if p_reason::text in ('order_commit', 'order_cancel_return') then
    raise exception 'Order movements are created by the order workflow only';
  end if;
  if p_reason::text in ('offline_sale', 'offline_sale_return') then
    raise exception 'Offline sale movements are created by recording, returning or voiding an offline sale';
  end if;
  if coalesce(p_quantity_delta, 0) = 0 then
    raise exception 'Enter a quantity to add or remove';
  end if;
  if char_length(v_note) > 500 then
    raise exception 'Keep the note under 500 characters';
  end if;

  perform pg_advisory_xact_lock(hashtextextended(p_product_id::text || p_location_id::text, 0));
  v_available := public.available_stock(p_product_id, p_location_id);
  if v_available + p_quantity_delta < 0 then
    raise exception 'Adjustment would make available stock negative (available: %)', v_available;
  end if;

  insert into public.inventory_movements (product_id, location_id, quantity_delta, reason, note, actor_id)
  values (p_product_id, p_location_id, p_quantity_delta, p_reason, v_note, auth.uid())
  returning id into v_id;

  perform public.write_audit('stock_adjustment', 'inventory_movements', v_id::text, null,
    jsonb_build_object('product_id', p_product_id, 'location_id', p_location_id,
                       'quantity_delta', p_quantity_delta, 'reason', p_reason, 'note', v_note),
    v_note);
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Affiliate applications
-- ---------------------------------------------------------------------------
alter table public.affiliate_profiles
  add column primary_platform text check (primary_platform in
    ('youtube', 'instagram', 'tiktok', 'facebook', 'website', 'whatsapp', 'email_list', 'other')),
  add column primary_platform_other text check (char_length(primary_platform_other) <= 80),
  add column primary_profile_url text check (char_length(primary_profile_url) <= 300),
  add column audience_size integer check (audience_size between 0 and 1000000000),
  add column promotion_plan text check (char_length(promotion_plan) <= 1000),
  -- [{"platform": "tiktok", "url": "https://...", "other": null}, ...]
  add column additional_channels jsonb not null default '[]'::jsonb
    check (jsonb_typeof(additional_channels) = 'array');

-- Internal: validates one channel; returns it normalised.
create function public.affiliate_channel(p_platform text, p_url text, p_other text, p_label text)
returns jsonb
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_url text := nullif(trim(coalesce(p_url, '')), '');
  v_other text := nullif(trim(coalesce(p_other, '')), '');
begin
  if p_platform is null or p_platform not in
     ('youtube', 'instagram', 'tiktok', 'facebook', 'website', 'whatsapp', 'email_list', 'other') then
    raise exception 'Choose the % platform', p_label;
  end if;
  if p_platform = 'other' and char_length(coalesce(v_other, '')) not between 2 and 80 then
    raise exception 'Describe the % channel', p_label;
  end if;
  if p_platform in ('youtube', 'instagram', 'tiktok', 'facebook', 'website') and v_url is null then
    raise exception 'Enter the link to your % profile or site', p_label;
  end if;
  if v_url is not null and (v_url !~* '^https?://[^\s/]+\.[^\s]+$' or char_length(v_url) > 300) then
    raise exception 'Enter the % link as a full web address starting with https://', p_label;
  end if;
  return jsonb_build_object('platform', p_platform, 'url', v_url,
                            'other', case when p_platform = 'other' then v_other end);
end;
$$;

-- p: {"requested_code", "primary_platform", "primary_platform_other",
--     "primary_profile_url", "audience_size", "promotion_plan",
--     "additional_channels": [{"platform", "url", "other"}]}
create function public.submit_affiliate_application(p jsonb)
returns public.affiliate_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_code text := public.normalise_referral_code(p ->> 'requested_code');
  v_primary jsonb;
  v_plan text := trim(coalesce(p ->> 'promotion_plan', ''));
  v_audience integer;
  v_extra jsonb := '[]'::jsonb;
  v_c jsonb;
  v_existing public.affiliate_profiles;
begin
  if v_user is null then
    raise exception 'Sign in to apply' using errcode = '42501';
  end if;
  v_primary := public.affiliate_channel(p ->> 'primary_platform', p ->> 'primary_profile_url',
                                        p ->> 'primary_platform_other', 'main');
  if char_length(v_plan) not between 10 and 1000 then
    raise exception 'Tell us in a sentence or two how you will promote us (up to 1,000 characters)';
  end if;
  if coalesce(p ->> 'audience_size', '') <> '' then
    if (p ->> 'audience_size') !~ '^\d{1,10}$' or (p ->> 'audience_size')::bigint > 1000000000 then
      raise exception 'Enter the audience size as a whole number';
    end if;
    v_audience := (p ->> 'audience_size')::integer;
  end if;
  if jsonb_typeof(coalesce(p -> 'additional_channels', '[]'::jsonb)) <> 'array'
     or jsonb_array_length(coalesce(p -> 'additional_channels', '[]'::jsonb)) > 5 then
    raise exception 'Add at most 5 other channels';
  end if;
  for v_c in select * from jsonb_array_elements(coalesce(p -> 'additional_channels', '[]'::jsonb)) loop
    v_extra := v_extra || public.affiliate_channel(v_c ->> 'platform', v_c ->> 'url', v_c ->> 'other', 'additional');
  end loop;
  if v_code is not null and exists (select 1 from public.referral_codes where code = v_code) then
    raise exception 'That referral code is already taken' using errcode = '23505';
  end if;

  select * into v_existing from public.affiliate_profiles where user_id = v_user for update;
  if found and v_existing.status = 'pending' then
    raise exception 'Your application is already being reviewed' using errcode = '23505';
  end if;
  if found and v_existing.status::text <> 'rejected' then
    raise exception 'This account is already in the affiliate programme' using errcode = '23505';
  end if;

  if not found then
    insert into public.affiliate_profiles (user_id, status, current_level, applied_at, requested_code,
      primary_platform, primary_platform_other, primary_profile_url, audience_size, promotion_plan,
      additional_channels)
    values (v_user, 'pending', 1, now(), v_code, v_primary ->> 'platform', v_primary ->> 'other',
      v_primary ->> 'url', v_audience, v_plan, v_extra);
  else
    -- A rejected applicant may apply again; the earlier review stays in the audit log.
    update public.affiliate_profiles
       set status = 'pending', applied_at = now(), application_note = null, requested_code = v_code,
           reviewed_at = null, reviewed_by = null, review_note = null,
           primary_platform = v_primary ->> 'platform', primary_platform_other = v_primary ->> 'other',
           primary_profile_url = v_primary ->> 'url', audience_size = v_audience,
           promotion_plan = v_plan, additional_channels = v_extra
     where id = v_existing.id;
  end if;
  return 'pending';
end;
$$;

create or replace function public.admin_list_affiliates()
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
      'primary_platform', a.primary_platform,
      'primary_platform_other', a.primary_platform_other,
      'primary_profile_url', a.primary_profile_url,
      'audience_size', a.audience_size,
      'promotion_plan', a.promotion_plan,
      'additional_channels', a.additional_channels,
      'reviewed_at', a.reviewed_at,
      'review_note', a.review_note,
      'approved_at', a.approved_at,
      'created_at', a.created_at,
      'codes', coalesce((select jsonb_agg(rc.code order by rc.created_at)
                           from public.referral_codes rc
                          where rc.affiliate_id = a.id and rc.is_active), '[]'::jsonb),
      'attributed_orders', (select count(*) from public.order_attributions oa
                             where oa.affiliate_id = a.id and oa.eligible_for_commission),
      'balances', public.commission_balances(a.id))
      order by (a.status = 'pending') desc, coalesce(a.applied_at, a.created_at) desc)
      from public.affiliate_profiles a
      join auth.users u on u.id = a.user_id
      left join public.profiles p on p.id = a.user_id
  ), '[]'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Application emails
-- ---------------------------------------------------------------------------
-- Internal: queues one transactional email; a repeated key is ignored.
create function public.queue_notification(p_event text, p_recipient text, p_payload jsonb, p_key text)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.notification_events (event_type, category, recipient, payload, idempotency_key)
  select p_event, 'transactional', p_recipient, p_payload, p_key
   where nullif(trim(coalesce(p_recipient, '')), '') is not null
  on conflict (idempotency_key) do nothing;
$$;

create function public.notify_affiliate_application()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
  v_name text;
  v_business text := nullif(trim(public.setting('business_notification_email') #>> '{}'), '');
begin
  select u.email into v_email from auth.users u where u.id = new.user_id;
  select pr.full_name into v_name from public.profiles pr where pr.id = new.user_id;
  if new.status = 'pending' and (tg_op = 'INSERT' or old.status is distinct from new.status) then
    perform public.queue_notification('affiliate_application_received', v_business,
      jsonb_build_object('name', v_name, 'email', v_email,
        'primary_platform', new.primary_platform, 'primary_platform_other', new.primary_platform_other,
        'primary_profile_url', new.primary_profile_url, 'audience_size', new.audience_size,
        'promotion_plan', coalesce(new.promotion_plan, new.application_note),
        'additional_channels', new.additional_channels, 'requested_code', new.requested_code),
      'affiliate_application_received:' || new.id || ':' || extract(epoch from coalesce(new.applied_at, now())));
  elsif tg_op = 'UPDATE' and old.status = 'pending' and new.status::text in ('active', 'rejected') then
    perform public.queue_notification(
      case when new.status = 'active' then 'affiliate_application_approved' else 'affiliate_application_rejected' end,
      v_email,
      jsonb_build_object('name', v_name,
        -- review_note is the reason shown to the applicant on their account page.
        'message', case when new.status::text = 'rejected' then new.review_note end),
      'affiliate_application_' || new.status::text || ':' || new.id || ':'
        || extract(epoch from coalesce(new.reviewed_at, now())));
  end if;
  return null;
end;
$$;

create trigger affiliate_profiles_notify after insert or update of status on public.affiliate_profiles
  for each row execute function public.notify_affiliate_application();

create function public.notify_business_application()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_email text;
  v_business text := nullif(trim(public.setting('business_notification_email') #>> '{}'), '');
begin
  if tg_op = 'UPDATE' and old.status = new.status then
    return null;
  end if;
  select u.email into v_email from auth.users u where u.id = new.user_id;
  if new.status = 'pending' then
    perform public.queue_notification('business_application_received', v_business,
      jsonb_build_object('name', new.applicant_name, 'email', v_email, 'business_name', new.business_name,
        'business_type', new.business_type, 'phone', new.contact_phone_e164, 'state', new.state,
        'expected_volume', new.expected_volume,
        'resubmitted', tg_op = 'UPDATE'),
      'business_application_received:' || new.id || ':' || extract(epoch from new.updated_at));
  else
    perform public.queue_notification('business_application_' || new.status::text, v_email,
      jsonb_build_object('name', new.applicant_name, 'business_name', new.business_name,
        -- review_note is the reason/message shown to the applicant on their account page.
        'message', case when new.status::text <> 'approved' then new.review_note end),
      'business_application_' || new.status::text || ':' || new.id || ':'
        || extract(epoch from coalesce(new.reviewed_at, now())));
  end if;
  return null;
end;
$$;

create trigger business_applications_notify after insert or update of status on public.business_applications
  for each row execute function public.notify_business_application();

-- Claiming. The already-deployed sender calls claim_notification_events and
-- cannot render application emails (it would mark them skipped), so that
-- function leaves them queued. The updated sender calls
-- claim_notification_batch, which also returns them with their payload.
create function public.claim_events(p_limit integer, p_with_applications boolean)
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
          and (p_with_applications or q.event_type not like '%\_application\_%')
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

create or replace function public.claim_notification_events(p_limit integer)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select public.claim_events(p_limit, false);
$$;

create function public.claim_notification_batch(p_limit integer)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select public.claim_events(p_limit, true);
$$;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------
revoke execute on function public.products_sync_availability() from public, anon, authenticated;
revoke execute on function public.resolve_line_options(public.products, jsonb) from public, anon, authenticated;
revoke execute on function public.affiliate_channel(text, text, text, text) from public, anon, authenticated;
revoke execute on function public.queue_notification(text, text, jsonb, text) from public, anon, authenticated;
revoke execute on function public.notify_affiliate_application() from public, anon, authenticated;
revoke execute on function public.notify_business_application() from public, anon, authenticated;
revoke execute on function public.claim_events(integer, boolean) from public, anon, authenticated;
revoke execute on function public.claim_notification_batch(integer) from public, anon, authenticated;
grant execute on function public.claim_notification_batch(integer) to service_role;
revoke execute on function public.admin_set_offline_fulfilment(uuid, text, text) from public, anon;
revoke execute on function public.admin_record_offline_payment(uuid, bigint, text, text) from public, anon;
revoke execute on function public.submit_affiliate_application(jsonb) from public, anon;
grant execute on function public.admin_set_offline_fulfilment(uuid, text, text) to authenticated;
grant execute on function public.admin_record_offline_payment(uuid, bigint, text, text) to authenticated;
grant execute on function public.submit_affiliate_application(jsonb) to authenticated;

-- apply_as_affiliate (code + note only) stays callable for older clients; the
-- site now uses submit_affiliate_application.

-- Hardening: stock adjustments were executable by anon (the role check inside
-- always refused them). Signed-in staff only now.
revoke execute on function public.admin_adjust_stock(uuid, uuid, integer, public.inventory_movement_reason, text) from public, anon;
grant execute on function public.admin_adjust_stock(uuid, uuid, integer, public.inventory_movement_reason, text) to authenticated;
