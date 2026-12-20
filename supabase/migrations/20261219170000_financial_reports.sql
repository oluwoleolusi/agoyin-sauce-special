-- Financial reports (written 2026-12-19)
--
-- Super admins only for now: has_finance_access() is the single check used
-- by every table policy and function here. Setting
-- finance_reports_for_finance_operators = true later lets finance operators
-- in too, with no other change.
--
--   product_costs    what a product (or one bean type of it) costs per unit
--                    (per litre for Kitchen Power), from a date; actual or
--                    estimated. Never on a public or customer-readable table.
--   sale_line_costs  the unit cost snapshotted on each new order line and
--                    offline sale line, so later cost changes never rewrite
--                    past profit. Bundles are costed from their components.
--                    Older lines can be backfilled from current costs; those
--                    are always marked as estimates. Nothing is invented: a
--                    line with no known cost stays uncosted and lowers the
--                    cost-coverage figure.
--   expenses         operating expenses by category, with an optional private
--                    receipt, edits and archiving audited.
--
-- When a sale counts (Africa/Lagos dates):
--   online:  when payment is verified: the successful Paystack payment, or
--            Pay on Delivery cash recorded as collected. Cancelled orders do
--            not count. A refund is subtracted on the day it was recorded.
--   offline: on the sale date, paid or not (what is unpaid is outstanding).
--            Voided sales do not count. Refunds paid out are subtracted on
--            their date; returned goods take their cost back out.
-- Sales, cash received and outstanding balances are separate figures.
-- Paystack's own fees come from the verified charge events (one per payment).

-- ---------------------------------------------------------------------------
-- 1. Access
-- ---------------------------------------------------------------------------
insert into public.app_settings (key, value, description, approval_status) values
  ('finance_reports_for_finance_operators', 'false'::jsonb,
   'Whether finance operators (not only super admins) can see financial reports, costs and expenses.', 'confirmed')
on conflict (key) do nothing;

create function public.has_finance_access()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.has_role('super_admin')
    or (coalesce((public.setting('finance_reports_for_finance_operators') #>> '{}')::boolean, false)
        and public.has_role('finance_operator'));
$$;
revoke execute on function public.has_finance_access() from public, anon;
grant execute on function public.has_finance_access() to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Product costs
-- ---------------------------------------------------------------------------
create table public.product_costs (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete restrict,
  -- '' for every variant, else one option value code (e.g. a bean type).
  option_value text not null default '' check (option_value ~ '^[a-z0-9_-]{0,60}$'),
  unit_cost_kobo bigint not null check (unit_cost_kobo >= 0),
  effective_from date not null,
  is_estimate boolean not null default false,
  note text check (char_length(note) <= 500),
  created_by uuid,
  created_at timestamptz not null default now(),
  unique (product_id, option_value, effective_from)
);
alter table public.product_costs enable row level security;
create policy product_costs_finance_read on public.product_costs
  for select to authenticated using (public.has_finance_access());
-- API grants as for every table; RLS allows finance reads only and refuses every write through the API.
grant select, insert, update, delete on public.product_costs to anon, authenticated, service_role;

-- The cost in force for a product (and its chosen option values) on a day.
create function public.product_cost_on(p_product_id uuid, p_values text[], p_day date)
returns table (unit_cost_kobo bigint, is_estimate boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select c.unit_cost_kobo, c.is_estimate
    from public.product_costs c
   where c.product_id = p_product_id and c.effective_from <= p_day
     and (c.option_value = '' or c.option_value = any (coalesce(p_values, '{}')))
   order by (c.option_value <> '') desc, c.effective_from desc
   limit 1;
$$;

-- A line's unit cost: bundles add up their components (all must be known).
create function public.line_unit_cost(p_product_id uuid, p_option_key text, p_day date)
returns table (unit_cost_kobo bigint, is_estimate boolean)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_values text[] := array(select split_part(kv, '=', 2)
                             from unnest(string_to_array(coalesce(p_option_key, ''), ';')) kv where kv <> '');
  v_total bigint := 0;
  v_estimate boolean := false;
  v_part record;
  v_cost record;
begin
  if exists (select 1 from public.bundle_components where bundle_product_id = p_product_id) then
    for v_part in select component_product_id, quantity from public.bundle_components
                   where bundle_product_id = p_product_id loop
      select * into v_cost from public.product_cost_on(v_part.component_product_id, v_values, p_day);
      if not found then
        return;
      end if;
      v_total := v_total + v_cost.unit_cost_kobo * v_part.quantity;
      v_estimate := v_estimate or v_cost.is_estimate;
    end loop;
    return query select v_total, v_estimate;
    return;
  end if;
  return query select * from public.product_cost_on(p_product_id, v_values, p_day);
end;
$$;

create table public.sale_line_costs (
  id bigint generated always as identity primary key,
  order_item_id uuid unique references public.order_items (id) on delete restrict,
  offline_sale_item_id uuid unique references public.offline_sale_items (id) on delete restrict,
  unit_cost_kobo bigint not null check (unit_cost_kobo >= 0),
  is_estimate boolean not null,
  source text not null check (source in ('snapshot', 'backfill')),
  created_at timestamptz not null default now(),
  check ((order_item_id is null) <> (offline_sale_item_id is null)),
  check (source = 'snapshot' or is_estimate)
);
alter table public.sale_line_costs enable row level security;
create policy sale_line_costs_finance_read on public.sale_line_costs
  for select to authenticated using (public.has_finance_access());
-- API grants as for every table; RLS allows finance reads only and refuses every write through the API.
grant select, insert, update, delete on public.sale_line_costs to anon, authenticated, service_role;

create function public.snapshot_order_item_cost()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cost record;
begin
  select * into v_cost from public.line_unit_cost(new.product_id, new.option_key, (now() at time zone 'Africa/Lagos')::date);
  if found then
    insert into public.sale_line_costs (order_item_id, unit_cost_kobo, is_estimate, source)
    values (new.id, v_cost.unit_cost_kobo, v_cost.is_estimate, 'snapshot') on conflict do nothing;
  end if;
  return new;
end;
$$;
create trigger order_items_snapshot_cost after insert on public.order_items
  for each row execute function public.snapshot_order_item_cost();

create function public.snapshot_offline_item_cost()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cost record;
  v_day date;
begin
  select (s.sold_at at time zone 'Africa/Lagos')::date into v_day from public.offline_sales s where s.id = new.sale_id;
  select * into v_cost from public.line_unit_cost(new.product_id, coalesce(to_jsonb(new) ->> 'option_key', ''), v_day);
  if found then
    insert into public.sale_line_costs (offline_sale_item_id, unit_cost_kobo, is_estimate, source)
    values (new.id, v_cost.unit_cost_kobo, v_cost.is_estimate, 'snapshot') on conflict do nothing;
  end if;
  return new;
end;
$$;
create trigger offline_sale_items_snapshot_cost after insert on public.offline_sale_items
  for each row execute function public.snapshot_offline_item_cost();

-- Records a product cost from a date (a second entry for the same product,
-- option and date replaces it).
create function public.admin_save_product_cost(
  p_product_id uuid, p_option_value text, p_unit_cost_kobo bigint, p_effective_from date,
  p_is_estimate boolean, p_note text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_before jsonb;
  v_value text := coalesce(trim(p_option_value), '');
begin
  if not public.has_finance_access() then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  if p_unit_cost_kobo is null or p_unit_cost_kobo < 0 then
    raise exception 'Enter a cost of ₦0 or more';
  end if;
  if p_effective_from is null then
    raise exception 'Choose the date the cost applies from';
  end if;
  if v_value <> '' and not exists (
       select 1 from public.product_options o join public.product_option_values v on v.option_id = o.id
        where v.code = v_value
          and (o.product_id = p_product_id
               or o.product_id in (select bundle_product_id from public.bundle_components where component_product_id = p_product_id))) then
    raise exception 'That option does not belong to this product';
  end if;
  select to_jsonb(c) into v_before from public.product_costs c
   where c.product_id = p_product_id and c.option_value = v_value and c.effective_from = p_effective_from;
  insert into public.product_costs (product_id, option_value, unit_cost_kobo, effective_from, is_estimate, note, created_by)
  values (p_product_id, v_value, p_unit_cost_kobo, p_effective_from, coalesce(p_is_estimate, false),
          nullif(trim(coalesce(p_note, '')), ''), auth.uid())
  on conflict (product_id, option_value, effective_from) do update
    set unit_cost_kobo = excluded.unit_cost_kobo, is_estimate = excluded.is_estimate,
        note = excluded.note, created_by = excluded.created_by, created_at = now()
  returning id into v_id;
  perform public.write_audit('product_cost_saved', 'product_costs', v_id::text, v_before,
    jsonb_build_object('product_id', p_product_id, 'option_value', v_value, 'unit_cost_kobo', p_unit_cost_kobo,
                       'effective_from', p_effective_from, 'is_estimate', coalesce(p_is_estimate, false)),
    nullif(trim(coalesce(p_note, '')), ''));
  return v_id;
end;
$$;

-- Fills in costs for older lines that have none, from the costs in force on
-- their sale date. Always marked as estimates. Returns the number filled.
create function public.admin_backfill_sale_costs()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer := 0;
  v_n integer;
begin
  if not public.has_finance_access() then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  insert into public.sale_line_costs (order_item_id, unit_cost_kobo, is_estimate, source)
  select i.id, c.unit_cost_kobo, true, 'backfill'
    from public.order_items i join public.orders o on o.id = i.order_id
    cross join lateral public.line_unit_cost(i.product_id, i.option_key, (o.created_at at time zone 'Africa/Lagos')::date) c
   where not exists (select 1 from public.sale_line_costs s where s.order_item_id = i.id);
  get diagnostics v_n = row_count;
  v_count := v_n;
  insert into public.sale_line_costs (offline_sale_item_id, unit_cost_kobo, is_estimate, source)
  select i.id, c.unit_cost_kobo, true, 'backfill'
    from public.offline_sale_items i join public.offline_sales s on s.id = i.sale_id
    cross join lateral public.line_unit_cost(i.product_id, coalesce(to_jsonb(i) ->> 'option_key', ''),
                                             (s.sold_at at time zone 'Africa/Lagos')::date) c
   where not exists (select 1 from public.sale_line_costs x where x.offline_sale_item_id = i.id);
  get diagnostics v_n = row_count;
  v_count := v_count + v_n;
  perform public.write_audit('sale_costs_backfilled', 'sale_line_costs', 'all',
    null, jsonb_build_object('lines', v_count), 'Backfilled as estimates from current product costs');
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Expenses
-- ---------------------------------------------------------------------------
create table public.expense_categories (
  code text primary key,
  name text not null,
  sort_order integer not null
);
insert into public.expense_categories (code, name, sort_order) values
  ('ingredients_production', 'Ingredients and production', 1),
  ('packaging', 'Packaging', 2),
  ('logistics_delivery', 'Logistics and delivery', 3),
  ('salaries_wages', 'Salaries and wages', 4),
  ('rent', 'Rent', 5),
  ('utilities_power', 'Utilities and power', 6),
  ('marketing', 'Marketing', 7),
  ('payment_fees', 'Payment fees', 8),
  ('maintenance_equipment', 'Maintenance and equipment', 9),
  ('professional_services', 'Professional services', 10),
  ('miscellaneous', 'Miscellaneous', 11);
alter table public.expense_categories enable row level security;
create policy expense_categories_finance_read on public.expense_categories
  for select to authenticated using (public.has_finance_access());
-- API grants as for every table; RLS allows finance reads only and refuses every write through the API.
grant select, insert, update, delete on public.expense_categories to anon, authenticated, service_role;

create table public.expenses (
  id uuid primary key default gen_random_uuid(),
  category_code text not null references public.expense_categories (code) on delete restrict,
  description text not null check (char_length(description) between 2 and 300),
  amount_kobo bigint not null check (amount_kobo > 0),
  spent_on date not null,
  payment_method text not null check (payment_method in ('cash', 'bank_transfer', 'pos', 'card', 'other')),
  notes text check (char_length(notes) <= 2000),
  -- Object path in the private expense-receipts bucket.
  receipt_path text check (receipt_path ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,120}$'),
  archived_at timestamptz,
  archived_by uuid,
  archive_reason text,
  created_by uuid,
  updated_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((archived_at is null) = (archive_reason is null))
);
create index expenses_spent_on_idx on public.expenses (spent_on) where archived_at is null;
alter table public.expenses enable row level security;
create policy expenses_finance_read on public.expenses
  for select to authenticated using (public.has_finance_access());
-- API grants as for every table; RLS allows finance reads only and refuses every write through the API.
grant select, insert, update, delete on public.expenses to anon, authenticated, service_role;

-- Creates (no id) or edits an expense. Input: {id?, category_code, description,
-- amount_kobo, spent_on, payment_method, notes, receipt_path}
create function public.admin_save_expense(p jsonb)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid := nullif(p ->> 'id', '')::uuid;
  v_before public.expenses;
  v_after public.expenses;
  v_amount bigint;
begin
  if not public.has_finance_access() then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  begin
    v_amount := (p ->> 'amount_kobo')::bigint;
  exception when others then
    raise exception 'Enter the amount';
  end;
  if v_amount is null or v_amount <= 0 then
    raise exception 'Enter an amount above ₦0';
  end if;
  if v_id is not null then
    select * into v_before from public.expenses where id = v_id for update;
    if not found then
      raise exception 'Unknown expense';
    end if;
    if v_before.archived_at is not null then
      raise exception 'Archived expenses cannot be edited';
    end if;
    update public.expenses set
      category_code = p ->> 'category_code',
      description = trim(p ->> 'description'),
      amount_kobo = v_amount,
      spent_on = (p ->> 'spent_on')::date,
      payment_method = p ->> 'payment_method',
      notes = nullif(trim(coalesce(p ->> 'notes', '')), ''),
      receipt_path = nullif(p ->> 'receipt_path', ''),
      updated_by = auth.uid(), updated_at = now()
    where id = v_id returning * into v_after;
  else
    insert into public.expenses (category_code, description, amount_kobo, spent_on, payment_method, notes,
                                 receipt_path, created_by, updated_by)
    values (p ->> 'category_code', trim(p ->> 'description'), v_amount, (p ->> 'spent_on')::date,
            p ->> 'payment_method', nullif(trim(coalesce(p ->> 'notes', '')), ''),
            nullif(p ->> 'receipt_path', ''), auth.uid(), auth.uid())
    returning * into v_after;
  end if;
  perform public.write_audit(case when v_id is null then 'expense_created' else 'expense_updated' end,
    'expenses', v_after.id::text,
    case when v_id is null then null else to_jsonb(v_before) - 'updated_at' - 'updated_by' end,
    to_jsonb(v_after) - 'updated_at' - 'updated_by', null);
  return v_after.id;
end;
$$;

create function public.admin_archive_expense(p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_before public.expenses;
begin
  if not public.has_finance_access() then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  if char_length(coalesce(trim(p_reason), '')) < 3 then
    raise exception 'A reason is required to archive an expense';
  end if;
  select * into v_before from public.expenses where id = p_id for update;
  if not found then
    raise exception 'Unknown expense';
  end if;
  if v_before.archived_at is not null then
    raise exception 'This expense is already archived';
  end if;
  update public.expenses set archived_at = now(), archived_by = auth.uid(), archive_reason = trim(p_reason),
         updated_by = auth.uid(), updated_at = now()
   where id = p_id;
  perform public.write_audit('expense_archived', 'expenses', p_id::text,
    jsonb_build_object('archived', false), jsonb_build_object('archived', true), trim(p_reason));
end;
$$;

-- Private receipts: finance access only; PDF or images up to 5 MB.
insert into storage.buckets (id, name, public) values ('expense-receipts', 'expense-receipts', false)
on conflict (id) do nothing;
do $$
begin
  if exists (select 1 from information_schema.columns
              where table_schema = 'storage' and table_name = 'buckets' and column_name = 'allowed_mime_types') then
    execute $q$update storage.buckets
                  set public = false, file_size_limit = 5242880,
                      allowed_mime_types = array['application/pdf', 'image/jpeg', 'image/png', 'image/webp']
                where id = 'expense-receipts'$q$;
  end if;
end;
$$;
create policy expense_receipts_read on storage.objects
  for select to authenticated using (bucket_id = 'expense-receipts' and public.has_finance_access());
create policy expense_receipts_insert on storage.objects
  for insert to authenticated with check (bucket_id = 'expense-receipts' and public.has_finance_access());
create policy expense_receipts_delete on storage.objects
  for delete to authenticated using (bucket_id = 'expense-receipts' and public.has_finance_access());

-- ---------------------------------------------------------------------------
-- 4. The report
-- ---------------------------------------------------------------------------
-- Every amount that makes up the report, one row per event, dated in Lagos.
-- kind 'online'/'offline'; context 'retail'/'wholesale'.
create function public.finance_facts(p_from date, p_to date)
returns table (
  day date, kind text, context text, ref text,
  product_sales bigint, delivery_income bigint, gift_income bigint,
  refunds bigint, cogs bigint, costed_sales bigint, estimated_sales bigint,
  cash_in bigint, outstanding bigint, orders integer, paystack_fees bigint)
language sql
stable
security definer
set search_path = ''
as $$
  with online as (
    select o.*,
           coalesce(
             case when o.payment_method = 'paystack'
                  then (select min(pay.paid_at) from public.payments pay where pay.order_id = o.id and pay.status = 'success') end,
             case when o.payment_method = 'pay_on_delivery' and o.pod_collection_status = 'collected'
                  then (select max(a.created_at) from public.admin_audit_log a
                         where a.entity_type = 'orders' and a.entity_id = o.id::text and a.action = 'pod_collection'
                           and a.after_data ->> 'pod_collection_status' = 'collected') end) as recognised_at
      from public.orders o
     where o.status <> 'cancelled'
  )
  -- Online sales, on the day payment was verified.
  select (o.recognised_at at time zone 'Africa/Lagos')::date, 'online', o.pricing_context, o.order_number,
         o.subtotal_kobo - o.discount_kobo, o.delivery_fee_kobo, o.gift_fee_kobo,
         0::bigint,
         coalesce((select sum(c.unit_cost_kobo * i.quantity) from public.order_items i
                     join public.sale_line_costs c on c.order_item_id = i.id where i.order_id = o.id), 0)::bigint,
         coalesce((select sum(i.line_total_kobo) from public.order_items i
                    where i.order_id = o.id and exists (select 1 from public.sale_line_costs c where c.order_item_id = i.id)), 0)::bigint,
         coalesce((select sum(i.line_total_kobo) from public.order_items i
                    where i.order_id = o.id and exists (select 1 from public.sale_line_costs c where c.order_item_id = i.id and c.is_estimate)), 0)::bigint,
         o.total_kobo, 0::bigint, 1,
         coalesce((select sum(f.fee) from (
                     select distinct on (pay.reference) (e.payload #>> '{data,fees}')::bigint as fee
                       from public.payments pay
                       join public.payment_events e on e.reference = pay.reference and e.event_type = 'charge.success'
                      where pay.order_id = o.id and pay.status = 'success'
                        and (e.payload #>> '{data,fees}') ~ '^[0-9]+$'
                      order by pay.reference, e.id) f), 0)::bigint
    from online o
   where o.recognised_at is not null
     and (o.recognised_at at time zone 'Africa/Lagos')::date between p_from and p_to
  union all
  -- Online refunds, on the day the order was last moved to Refunded.
  select (h.created_at at time zone 'Africa/Lagos')::date, 'online', o.pricing_context, o.order_number,
         0, 0, 0, o.total_kobo, 0, 0, 0, 0, 0, 0, 0
    from public.orders o
    cross join lateral (select max(h.created_at) as created_at from public.order_status_history h
                         where h.order_id = o.id and h.to_status = 'refunded') h
   where o.payment_status = 'refunded' and h.created_at is not null
     and (h.created_at at time zone 'Africa/Lagos')::date between p_from and p_to
  union all
  -- Offline sales, on the sale date.
  select (s.sold_at at time zone 'Africa/Lagos')::date, 'offline', s.pricing_context, s.reference,
         s.total_kobo, 0, 0, 0,
         coalesce((select sum(c.unit_cost_kobo * i.quantity) from public.offline_sale_items i
                     join public.sale_line_costs c on c.offline_sale_item_id = i.id where i.sale_id = s.id), 0)::bigint,
         coalesce((select sum(i.line_total_kobo) from public.offline_sale_items i
                    where i.sale_id = s.id and exists (select 1 from public.sale_line_costs c where c.offline_sale_item_id = i.id)), 0)::bigint,
         coalesce((select sum(i.line_total_kobo) from public.offline_sale_items i
                    where i.sale_id = s.id and exists (select 1 from public.sale_line_costs c where c.offline_sale_item_id = i.id and c.is_estimate)), 0)::bigint,
         0, s.total_kobo - s.amount_paid_kobo, 1, 0
    from public.offline_sales s
   where s.status <> 'voided' and (s.sold_at at time zone 'Africa/Lagos')::date between p_from and p_to
  union all
  -- Offline money received, on the day it was received.
  select (pay.received_at at time zone 'Africa/Lagos')::date, 'offline', s.pricing_context, s.reference,
         0, 0, 0, 0, 0, 0, 0, pay.amount_kobo, 0, 0, 0
    from public.offline_sale_payments pay join public.offline_sales s on s.id = pay.sale_id
   where pay.voided_at is null and s.status <> 'voided'
     and (pay.received_at at time zone 'Africa/Lagos')::date between p_from and p_to
  union all
  -- Offline refunds paid out, and the cost of returned goods coming back out.
  select (r.refunded_at at time zone 'Africa/Lagos')::date, 'offline', s.pricing_context, s.reference,
         0, 0, 0, r.amount_kobo, 0, 0, 0, 0, 0, 0, 0
    from public.offline_sale_refunds r join public.offline_sales s on s.id = r.sale_id
   where s.status <> 'voided' and (r.refunded_at at time zone 'Africa/Lagos')::date between p_from and p_to
  union all
  select (rt.created_at at time zone 'Africa/Lagos')::date, 'offline', s.pricing_context, s.reference,
         0, 0, 0, 0, -(c.unit_cost_kobo * rt.quantity), 0, 0, 0, 0, 0, 0
    from public.offline_sale_returns rt
    join public.offline_sale_items i on i.id = rt.sale_item_id
    join public.offline_sales s on s.id = i.sale_id
    join public.sale_line_costs c on c.offline_sale_item_id = i.id
   where rt.restocked and s.status <> 'voided'
     and (rt.created_at at time zone 'Africa/Lagos')::date between p_from and p_to;
$$;
revoke execute on function public.finance_facts(date, date) from public, anon, authenticated;

-- p_kind: null | 'online' | 'offline'; p_context: null | 'retail' | 'wholesale';
-- p_group: 'month' | 'quarter' | 'year' (the breakdown rows).
create function public.admin_finance_report(p_from date, p_to date, p_kind text default null,
                                            p_context text default null, p_group text default 'month')
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_filtered boolean := p_kind is not null or p_context is not null;
  v_result jsonb;
begin
  if not public.has_finance_access() then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 3700 then
    raise exception 'Choose a valid period';
  end if;
  if coalesce(p_group, 'month') not in ('month', 'quarter', 'year') then
    raise exception 'Unknown breakdown';
  end if;

  with facts as (
    select * from public.finance_facts(p_from, p_to) f
     where (p_kind is null or f.kind = p_kind) and (p_context is null or f.context = p_context)
  ),
  expense_rows as (
    select e.spent_on as day, e.category_code, e.amount_kobo from public.expenses e
     where e.archived_at is null and e.spent_on between p_from and p_to
    union all
    select f.day, 'paystack_fees', f.paystack_fees from facts f where f.paystack_fees > 0
  ),
  bucketed as (
    select to_char(date_trunc(coalesce(p_group, 'month'), f.day), 'YYYY-MM-DD') as period,
           sum(f.product_sales + f.delivery_income + f.gift_income) as gross,
           sum(f.product_sales + f.delivery_income + f.gift_income - f.refunds) as net,
           sum(f.cogs) as cogs
      from facts f group by 1
  ),
  expense_buckets as (
    select to_char(date_trunc(coalesce(p_group, 'month'), x.day), 'YYYY-MM-DD') as period, sum(x.amount_kobo) as opex
      from expense_rows x group by 1
  ),
  totals as (
    select coalesce(sum(product_sales), 0) as product_sales, coalesce(sum(delivery_income), 0) as delivery_income,
           coalesce(sum(gift_income), 0) as gift_income, coalesce(sum(refunds), 0) as refunds,
           coalesce(sum(cogs), 0) as cogs, coalesce(sum(costed_sales), 0) as costed_sales,
           coalesce(sum(estimated_sales), 0) as estimated_sales,
           coalesce(sum(cash_in), 0) as cash_in, coalesce(sum(outstanding), 0) as outstanding,
           coalesce(sum(orders), 0) as orders, coalesce(sum(paystack_fees), 0) as paystack_fees
      from facts
  )
  select jsonb_build_object(
    'from', p_from, 'to', p_to, 'filtered', v_filtered,
    'product_sales_kobo', t.product_sales,
    'delivery_income_kobo', t.delivery_income,
    'gift_income_kobo', t.gift_income,
    'gross_sales_kobo', t.product_sales + t.delivery_income + t.gift_income,
    'refunds_kobo', t.refunds,
    'net_sales_kobo', t.product_sales + t.delivery_income + t.gift_income - t.refunds,
    'cogs_kobo', t.cogs,
    'gross_profit_kobo', t.product_sales + t.delivery_income + t.gift_income - t.refunds - t.cogs,
    -- Expenses belong to the whole business: shown only for the unfiltered report.
    'operating_expenses_kobo', case when v_filtered then null else (select coalesce(sum(amount_kobo), 0) from expense_rows) end,
    'net_operating_profit_kobo', case when v_filtered then null else
       t.product_sales + t.delivery_income + t.gift_income - t.refunds - t.cogs
       - (select coalesce(sum(amount_kobo), 0) from expense_rows) end,
    'paystack_fees_kobo', t.paystack_fees,
    'orders', t.orders,
    'average_order_value_kobo', case when t.orders > 0
       then round((t.product_sales + t.delivery_income + t.gift_income)::numeric / t.orders) end,
    'cash_received_kobo', t.cash_in,
    'outstanding_kobo', t.outstanding,
    'cost_coverage_percent', case when t.product_sales > 0
       then round(100.0 * least(t.costed_sales, t.product_sales) / t.product_sales, 1) end,
    'estimated_cost_percent', case when t.product_sales > 0
       then round(100.0 * least(t.estimated_sales, t.product_sales) / t.product_sales, 1) end,
    'expenses_by_category', case when v_filtered then '[]'::jsonb else (
       select coalesce(jsonb_agg(jsonb_build_object('code', x.code, 'name', x.name, 'amount_kobo', x.amount)
                                 order by x.sort_order), '[]'::jsonb)
         from (select r.category_code as code,
                      coalesce(c.name, 'Paystack fees (automatic)') as name,
                      coalesce(c.sort_order, 99) as sort_order, sum(r.amount_kobo) as amount
                 from expense_rows r left join public.expense_categories c on c.code = r.category_code
                group by 1, 2, 3) x) end,
    'periods', (select coalesce(jsonb_agg(jsonb_build_object(
                  'period', p.period, 'gross_sales_kobo', coalesce(b.gross, 0), 'net_sales_kobo', coalesce(b.net, 0),
                  'cogs_kobo', coalesce(b.cogs, 0),
                  'operating_expenses_kobo', case when v_filtered then null else coalesce(e.opex, 0) end,
                  'net_operating_profit_kobo', case when v_filtered then null
                     else coalesce(b.net, 0) - coalesce(b.cogs, 0) - coalesce(e.opex, 0) end) order by p.period), '[]'::jsonb)
                  from (select period from bucketed union select period from expense_buckets where not v_filtered) p
                  left join bucketed b on b.period = p.period
                  left join expense_buckets e on e.period = p.period))
    into v_result
    from totals t;
  return v_result;
end;
$$;

revoke execute on function public.product_cost_on(uuid, text[], date) from public, anon, authenticated;
revoke execute on function public.line_unit_cost(uuid, text, date) from public, anon, authenticated;
revoke execute on function public.snapshot_order_item_cost() from public, anon, authenticated;
revoke execute on function public.snapshot_offline_item_cost() from public, anon, authenticated;
revoke execute on function public.admin_save_product_cost(uuid, text, bigint, date, boolean, text) from public, anon;
revoke execute on function public.admin_backfill_sale_costs() from public, anon;
revoke execute on function public.admin_save_expense(jsonb) from public, anon;
revoke execute on function public.admin_archive_expense(uuid, text) from public, anon;
revoke execute on function public.admin_finance_report(date, date, text, text, text) from public, anon;
grant execute on function public.admin_save_product_cost(uuid, text, bigint, date, boolean, text) to authenticated;
grant execute on function public.admin_backfill_sale_costs() to authenticated;
grant execute on function public.admin_save_expense(jsonb) to authenticated;
grant execute on function public.admin_archive_expense(uuid, text) to authenticated;
grant execute on function public.admin_finance_report(date, date, text, text, text) to authenticated;
