-- Christmas 2026 campaign (written 2026-12-10)
--
-- Version note: numbered after 20261213190000 (D70: versions are ordering keys).
--
-- 1. campaign_offers: temporary campaign prices, separate from every normal
--    product price (nothing in products is overwritten). An offer is live only
--    while is_active and starts_at <= now() < ends_at, so it expires by itself:
--    11 December 2026 00:00 to 20 December 2026 00:00, Africa/Lagos (WAT, +01).
--    Kitchen Power's offer applies only to exactly 4 litres.
-- 2. Three Christmas Gift Sets: new bundle products made of the same component
--    products as the regular bundles, so stock is held and counted only once
--    (bundles never hold their own stock). They are sold only while their
--    offer is live, only for delivery in Lagos State, and need gift details.
-- 3. Pricing (server-side, cannot be set by the browser):
--    * price_line applies a live offer's price to retail lines (price_source
--      'campaign'); individual products keep their normal prices.
--    * compute_quote (wrapped): any live offer in the order makes the whole
--      order's delivery free (the normal delivery method still applies: Lagos
--      doorstep, other states waybill to a park/terminal). Gift sets are refused
--      outside Lagos State and once the campaign has ended.
-- 4. order_gift_details: recipient, card message and delivery choice for a
--    gift-set order, written with the order in one transaction; readable only
--    by order staff.
-- Delivery settings, normal prices and existing orders are not changed.

-- ---------------------------------------------------------------------------
-- 1. Campaign offers
-- ---------------------------------------------------------------------------
create table public.campaign_offers (
  product_id uuid primary key references public.products (id) on delete restrict,
  campaign text not null check (campaign ~ '^[a-z0-9_]{3,40}$'),
  offer_type text not null check (offer_type in ('bundle', 'gift_set')),
  -- Per unit (per litre for Kitchen Power), in kobo.
  unit_price_kobo bigint not null check (unit_price_kobo > 0),
  -- Set when the offer is for one exact quantity only (Kitchen Power: 4 litres).
  exact_quantity integer check (exact_quantity >= 1),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_at > starts_at)
);

create trigger campaign_offers_set_updated_at before update on public.campaign_offers
  for each row execute function public.set_updated_at();
create trigger campaign_offers_audit after insert or update or delete on public.campaign_offers
  for each row execute function public.audit_row_change();

alter table public.campaign_offers enable row level security;
-- Prices and dates are public (they are advertised); only catalogue staff change them.
create policy campaign_offers_public_read on public.campaign_offers
  for select to anon, authenticated using (true);
create policy campaign_offers_manage on public.campaign_offers
  for all to authenticated
  using (public.has_role('catalogue_manager'))
  with check (public.has_role('catalogue_manager'));
-- API grants as for every table (20261129120000); RLS decides which rows.
grant select, insert, update, delete on public.campaign_offers to anon, authenticated, service_role;

create function public.campaign_offer_live(o public.campaign_offers)
returns boolean
language sql
stable
set search_path = ''
as $$
  select o.is_active and now() >= o.starts_at and now() < o.ends_at;
$$;

-- ---------------------------------------------------------------------------
-- 2. Gift sets: same components (and bean choice) as the regular bundles.
-- ---------------------------------------------------------------------------
insert into public.products (
  sku, slug, name, category_id, kind, unit_price_kobo, unit_label, min_quantity, quantity_step,
  is_active, is_available, pod_allowed, short_description, price_confirmed,
  bundle_contents_confirmed, sort_order)
select g.sku, g.slug, g.name, null, 'bundle', g.price, 'item', 1, 1,
       true, true, b.pod_allowed, g.short_description, true, true, g.sort_order
  from (values
    ('GIFT-TASTE-OF-HOME', 'BNDL-TASTE-OF-HOME', 'taste-of-home-christmas-gift-set',
     'Taste of Home Christmas Gift Set', 3185000::bigint, 30,
     'Agoyin Sauce and Agoyin Oil in a handwoven gift basket with a handwritten card.'),
    ('GIFT-10-MINUTE', 'BNDL-10-MINUTE', '10-minute-survival-christmas-gift-set',
     '10-Minute Survival Christmas Gift Set', 3341000::bigint, 31,
     'Agoyin Sauce and 3kg of clean-picked beans in a handwoven gift basket with a handwritten card.'),
    ('GIFT-COMPLETE', 'BNDL-COMPLETE', 'complete-ewa-agoyin-christmas-gift-set',
     'Complete Ewa Agoyin Christmas Gift Set', 4041000::bigint, 32,
     'Agoyin Sauce, Agoyin Oil and 3kg of clean-picked beans in a handwoven gift basket with a handwritten card.')
  ) g(sku, base_sku, slug, name, price, sort_order, short_description)
  join public.products b on b.sku = g.base_sku;

insert into public.bundle_components (bundle_product_id, component_product_id, quantity)
select gift.id, c.component_product_id, c.quantity
  from (values ('GIFT-TASTE-OF-HOME', 'BNDL-TASTE-OF-HOME'), ('GIFT-10-MINUTE', 'BNDL-10-MINUTE'),
               ('GIFT-COMPLETE', 'BNDL-COMPLETE')) m(gift_sku, base_sku)
  join public.products gift on gift.sku = m.gift_sku
  join public.products base on base.sku = m.base_sku
  join public.bundle_components c on c.bundle_product_id = base.id;

insert into public.product_options (product_id, code, label, is_required, sort_order)
select gift.id, o.code, o.label, o.is_required, o.sort_order
  from (values ('GIFT-10-MINUTE', 'BNDL-10-MINUTE'), ('GIFT-COMPLETE', 'BNDL-COMPLETE')) m(gift_sku, base_sku)
  join public.products gift on gift.sku = m.gift_sku
  join public.products base on base.sku = m.base_sku
  join public.product_options o on o.product_id = base.id;

insert into public.product_option_values (option_id, code, label, sort_order, is_active)
select go.id, v.code, v.label, v.sort_order, v.is_active
  from (values ('GIFT-10-MINUTE', 'BNDL-10-MINUTE'), ('GIFT-COMPLETE', 'BNDL-COMPLETE')) m(gift_sku, base_sku)
  join public.products gift on gift.sku = m.gift_sku
  join public.products base on base.sku = m.base_sku
  join public.product_options bo on bo.product_id = base.id
  join public.product_options go on go.product_id = gift.id and go.code = bo.code
  join public.product_option_values v on v.option_id = bo.id;

insert into public.campaign_offers (product_id, campaign, offer_type, unit_price_kobo, exact_quantity, starts_at, ends_at)
select p.id, 'christmas_2026', o.offer_type, o.price, o.exact_quantity,
       '2026-12-11 00:00:00+01', '2026-12-20 00:00:00+01'
  from (values
    ('BNDL-TASTE-OF-HOME', 'bundle', 2385000::bigint, null::integer),
    ('BNDL-10-MINUTE', 'bundle', 2541000, null),
    ('BNDL-COMPLETE', 'bundle', 3241000, null),
    ('BNDL-SAUCE-3JAR', 'bundle', 3799900, null),
    ('SAUCE-LITRE', 'bundle', 1500000, 4),
    ('GIFT-TASTE-OF-HOME', 'gift_set', 3185000, null),
    ('GIFT-10-MINUTE', 'gift_set', 3341000, null),
    ('GIFT-COMPLETE', 'gift_set', 4041000, null)
  ) o(sku, offer_type, price, exact_quantity)
  join public.products p on p.sku = o.sku;

-- ---------------------------------------------------------------------------
-- 3. Pricing
-- ---------------------------------------------------------------------------
alter table public.order_items drop constraint order_items_price_source_check;
alter table public.order_items add constraint order_items_price_source_check
  check (price_source in ('retail', 'wholesale', 'campaign'));

create or replace function public.price_line(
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
  v_offer bigint;
begin
  if p_context = 'retail' then
    select o.unit_price_kobo into v_offer
      from public.campaign_offers o
     where o.product_id = p_product.id
       and public.campaign_offer_live(o)
       and (o.exact_quantity is null or o.exact_quantity = p_quantity);
    if v_offer is not null then
      return query select v_offer, 0::bigint, 'campaign'::text;
      return;
    end if;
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

-- compute_quote: the existing function is kept untouched under a new name and
-- wrapped (create_order and quote_order call it by name, so both get the rules).
alter function public.compute_quote(jsonb, uuid) rename to compute_quote_core;
revoke execute on function public.compute_quote_core(jsonb, uuid) from public, anon, authenticated, service_role;

create function public.compute_quote(p jsonb, p_customer_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_quote jsonb := public.compute_quote_core(p, p_customer_id);
  v_errors jsonb := coalesce(v_quote -> 'errors', '[]'::jsonb);
  v_free boolean;
  v_gift_ended boolean;
  v_gift boolean;
  v_state text := nullif(trim(p #>> '{delivery,state}'), '');
begin
  if v_quote ->> 'pricing_context' is distinct from 'retail' then
    return v_quote;
  end if;

  select coalesce(bool_or(l ->> 'price_source' = 'campaign'), false),
         coalesce(bool_or(o.offer_type = 'gift_set'), false),
         coalesce(bool_or(o.offer_type = 'gift_set' and l ->> 'price_source' <> 'campaign'), false)
    into v_free, v_gift, v_gift_ended
    from jsonb_array_elements(coalesce(v_quote -> 'lines', '[]'::jsonb)) l
    left join public.campaign_offers o on o.product_id = (l ->> 'product_id')::uuid;

  if v_gift_ended then
    v_errors := v_errors || jsonb_build_object('code', 'gift_set_unavailable',
      'message', 'The Christmas Gift Sets are not available to order at the moment.');
  end if;
  if v_gift and v_state is not null and v_state <> 'Lagos' then
    v_errors := v_errors || jsonb_build_object('code', 'gift_set_lagos_only', 'field', 'delivery.state',
      'message', 'Christmas Gift Sets are delivered within Lagos State only. Choose a Lagos address, or remove the gift set to order for delivery elsewhere.');
  end if;

  if v_free then
    -- The order's normal delivery method still applies; only its fee is waived.
    v_quote := v_quote || jsonb_build_object(
      'free_delivery', true,
      'delivery_methods', (select coalesce(jsonb_agg(case when m ->> 'status' = 'serviceable'
                                then jsonb_set(m, '{fee_kobo}', '0'::jsonb) else m end), '[]'::jsonb)
                             from jsonb_array_elements(coalesce(v_quote -> 'delivery_methods', '[]'::jsonb)) m));
    if v_quote ->> 'delivery_fee_kobo' is not null then
      v_quote := v_quote || jsonb_build_object(
        'delivery_fee_kobo', 0,
        'total_kobo', (v_quote ->> 'subtotal_kobo')::bigint - (v_quote ->> 'discount_kobo')::bigint);
      v_quote := jsonb_set(v_quote, '{delivery,fee_kobo}', '0'::jsonb);
    end if;
  else
    v_quote := v_quote || jsonb_build_object('free_delivery', false);
  end if;

  return v_quote || jsonb_build_object('errors', v_errors, 'ok', jsonb_array_length(v_errors) = 0);
end;
$$;

revoke execute on function public.compute_quote(jsonb, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Gift details
-- ---------------------------------------------------------------------------
create table public.order_gift_details (
  order_id uuid primary key references public.orders (id) on delete restrict,
  -- 'recipient': the order's delivery address is the recipient's.
  -- 'sender': delivered to the customer, who presents it personally.
  deliver_to text not null check (deliver_to in ('recipient', 'sender')),
  recipient_name text not null check (char_length(recipient_name) between 2 and 120),
  recipient_phone_e164 text check (recipient_phone_e164 ~ '^\+[1-9][0-9]{7,14}$'),
  sender_name text not null check (char_length(sender_name) between 1 and 120),
  -- Written on the card exactly as given (never generated or rewritten here).
  message text check (char_length(message) between 1 and 600),
  message_help boolean not null default false,
  help_relationship text check (char_length(help_relationship) <= 200),
  help_message text check (char_length(help_message) <= 1000),
  help_occasion text check (char_length(help_occasion) <= 300),
  created_at timestamptz not null default now(),
  check (message is not null or message_help),
  check (deliver_to = 'sender' or recipient_phone_e164 is not null),
  check (not message_help or (help_relationship is not null and help_message is not null))
);

alter table public.order_gift_details enable row level security;
create policy order_gift_details_staff_read on public.order_gift_details
  for select to authenticated using (public.has_role('order_operator'));
-- API grants as for every table; with only the staff read policy, RLS returns
-- nothing to anyone else and refuses every write through the API.
grant select, insert, update, delete on public.order_gift_details to anon, authenticated, service_role;

-- create_order: validates the gift details when the order has a gift set and
-- stores them with the order in the same transaction. Otherwise unchanged.
create or replace function public.create_order(p jsonb, p_customer_id uuid default null)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
  v_gift jsonb := case when jsonb_typeof(p -> 'gift') = 'object' then p -> 'gift' else '{}'::jsonb end;
  v_has_gift boolean;
  v_errors jsonb := '[]'::jsonb;
  v_to text := v_gift ->> 'deliver_to';
  v_recipient text := nullif(trim(coalesce(v_gift ->> 'recipient_name', '')), '');
  v_rphone text := public.normalise_ng_phone(coalesce(v_gift ->> 'recipient_phone', ''));
  v_sender text := nullif(trim(coalesce(v_gift ->> 'sender_name', '')), '');
  v_message text := nullif(trim(coalesce(v_gift ->> 'message', '')), '');
  v_help boolean := coalesce((v_gift ->> 'message_help') = 'true', false);
  v_rel text := nullif(trim(coalesce(v_gift ->> 'help_relationship', '')), '');
  v_hmsg text := nullif(trim(coalesce(v_gift ->> 'help_message', '')), '');
  v_occ text := nullif(trim(coalesce(v_gift ->> 'help_occasion', '')), '');
begin
  select exists (
    select 1 from jsonb_array_elements(case when jsonb_typeof(p -> 'items') = 'array' then p -> 'items' else '[]'::jsonb end) i
      join public.campaign_offers o on o.offer_type = 'gift_set' and o.product_id::text = i ->> 'product_id')
    into v_has_gift;

  if v_has_gift then
    if v_to is null or v_to not in ('recipient', 'sender') then
      v_errors := v_errors || jsonb_build_object('code', 'gift_invalid', 'field', 'gift.deliver_to',
        'message', 'Choose who the gift should be delivered to.');
    end if;
    if char_length(coalesce(v_recipient, '')) not between 2 and 120 then
      v_errors := v_errors || jsonb_build_object('code', 'gift_invalid', 'field', 'gift.recipient_name',
        'message', 'Enter the recipient''s full name.');
    end if;
    if v_to = 'recipient' and v_rphone is null then
      v_errors := v_errors || jsonb_build_object('code', 'gift_invalid', 'field', 'gift.recipient_phone',
        'message', 'Enter the recipient''s Nigerian phone number.');
    end if;
    if char_length(coalesce(v_sender, '')) not between 1 and 120 then
      v_errors := v_errors || jsonb_build_object('code', 'gift_invalid', 'field', 'gift.sender_name',
        'message', 'Enter the name the gift is from.');
    end if;
    if char_length(coalesce(v_message, '')) > 600 then
      v_errors := v_errors || jsonb_build_object('code', 'gift_invalid', 'field', 'gift.message',
        'message', 'The card message can be up to 600 characters.');
    elsif v_message is null and not v_help then
      v_errors := v_errors || jsonb_build_object('code', 'gift_invalid', 'field', 'gift.message',
        'message', 'Write your card message, or ask us to help you write it.');
    end if;
    if v_help and (char_length(coalesce(v_rel, '')) not between 2 and 200
                   or char_length(coalesce(v_hmsg, '')) not between 3 and 1000
                   or char_length(coalesce(v_occ, '')) > 300) then
      v_errors := v_errors || jsonb_build_object('code', 'gift_invalid', 'field', 'gift.help',
        'message', 'Tell us who the recipient is and what you would like the message to say.');
    end if;
    if jsonb_array_length(v_errors) > 0 then
      return jsonb_build_object('ok', false, 'errors', v_errors);
    end if;
  end if;

  v_result := public.create_order_core(p, p_customer_id);
  if coalesce((v_result ->> 'ok')::boolean, false) then
    if v_has_gift and not coalesce((v_result ->> 'duplicate')::boolean, false) then
      insert into public.order_gift_details (
        order_id, deliver_to, recipient_name, recipient_phone_e164, sender_name, message,
        message_help, help_relationship, help_message, help_occasion)
      values ((v_result ->> 'order_id')::uuid, v_to, v_recipient,
              case when v_to = 'recipient' then v_rphone end, v_sender, v_message,
              v_help, case when v_help then v_rel end, case when v_help then v_hmsg end,
              case when v_help then v_occ end);
    end if;
    if coalesce(p ->> 'cart_id', '') ~* '^[0-9a-f-]{36}$' and (v_result ->> 'order_id') is not null then
      begin
        update public.carts set converted_at = coalesce(converted_at, now()),
               converted_order_id = coalesce(converted_order_id, (v_result ->> 'order_id')::uuid),
               stage = 'submitted'
         where id = (p ->> 'cart_id')::uuid
           and (customer_id is null or customer_id is not distinct from p_customer_id);
      exception when others then
        null; -- never affects the order
      end;
    end if;
  else
    perform public.record_unfulfilled_attempt(p, p_customer_id, v_result -> 'errors', true);
  end if;
  return v_result;
end;
$$;
