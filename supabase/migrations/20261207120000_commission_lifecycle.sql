-- =============================================================================
-- Phase 2, increment 2: commission lifecycle, wallet balances and the
-- withdrawal/payout foundation (switched off until the owner approves it).
--
-- Commission per order item comes from the immutable Phase 1 snapshots:
-- order_items.commission_rule_snapshot (rule, level, units, estimated amount)
-- and order_attributions.eligible_for_commission. Nothing is recalculated
-- from current rules. Self-referrals, expired and inactive-affiliate orders
-- are never eligible; disabled rules (all bundles) estimate 0 and earn nothing.
--
-- Lifecycle (master plan 6.4), derived from the order on every change:
--   pending    order placed
--   locked     payment confirmed (Paystack verified, or POD cash collected)
--   available  order completed AND paid (POD: collection recorded)
--   reversed   order cancelled or refunded (from whichever bucket holds it)
-- Each move is a pair of append-only ledger rows (-from, +to) with unique
-- idempotency keys, so replays and duplicate triggers cannot double-count.
-- The order system supports only full refunds; per-item rows let a future
-- partial refund reverse individual lines.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Target bucket for an order's commission (internal).
-- ---------------------------------------------------------------------------
create function public.commission_target_bucket(o public.orders)
returns public.commission_bucket
language sql
immutable
set search_path = ''
as $$
  select case
    when o.status in ('cancelled', 'refunded') then 'reversed'::public.commission_bucket
    when o.status = 'completed' and o.payment_status = 'paid'
         and (o.payment_method = 'paystack' or o.pod_collection_status = 'collected')
      then 'available'::public.commission_bucket
    when o.payment_status = 'paid' then 'locked'::public.commission_bucket
    else 'pending'::public.commission_bucket
  end;
$$;

-- ---------------------------------------------------------------------------
-- Brings an order's commission ledger in line with the order (internal).
-- Idempotent and forward-only: pending → locked → available, and any of
-- those → reversed (final). Returns the number of ledger rows written.
-- ---------------------------------------------------------------------------
create function public.sync_order_commission(p_order_id uuid)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  v_target public.commission_bucket;
  v_current public.commission_bucket;
  v_item record;
  v_written integer := 0;
  v_count integer;
  v_rank constant jsonb := '{"pending": 0, "locked": 1, "available": 2, "reversed": 3}';
begin
  select * into v_order from public.orders where id = p_order_id;
  if not found then
    return 0;
  end if;
  v_target := public.commission_target_bucket(v_order);

  for v_item in
    select oi.id, oa.affiliate_id,
           nullif(oi.commission_rule_snapshot ->> 'commission_rule_id', '')::uuid as rule_id,
           (oi.commission_rule_snapshot ->> 'estimated_commission_kobo')::bigint as amount
      from public.order_items oi
      join public.order_attributions oa on oa.order_id = oi.order_id and oa.eligible_for_commission
     where oi.order_id = p_order_id
       and coalesce((oi.commission_rule_snapshot ->> 'is_enabled')::boolean, false)
       and coalesce((oi.commission_rule_snapshot ->> 'estimated_commission_kobo')::bigint, 0) > 0
     order by oi.id
  loop
    insert into public.commission_ledger
      (affiliate_id, order_id, order_item_id, commission_rule_id, bucket, amount_kobo, idempotency_key, note, actor_id)
    values (v_item.affiliate_id, p_order_id, v_item.id, v_item.rule_id, 'pending', v_item.amount,
            'commission:' || v_item.id || ':accrue', 'Order ' || v_order.order_number || ' placed', auth.uid())
    on conflict (idempotency_key) do nothing;
    get diagnostics v_count = row_count;
    v_written := v_written + v_count;

    -- The bucket currently holding this line's commission.
    select l.bucket into v_current
      from public.commission_ledger l
     where l.order_item_id = v_item.id
     group by l.bucket
    having sum(l.amount_kobo) > 0;

    if v_current = 'reversed' or (v_rank ->> v_target::text)::integer <= (v_rank ->> v_current::text)::integer then
      continue;
    end if;

    insert into public.commission_ledger
      (affiliate_id, order_id, order_item_id, commission_rule_id, bucket, amount_kobo, idempotency_key, note, actor_id)
    values
      (v_item.affiliate_id, p_order_id, v_item.id, v_item.rule_id, v_current, -v_item.amount,
       'commission:' || v_item.id || ':' || v_target || ':out',
       'Order ' || v_order.order_number || ': ' || v_current || ' → ' || v_target || ' (' || v_order.status || ')', auth.uid()),
      (v_item.affiliate_id, p_order_id, v_item.id, v_item.rule_id, v_target, v_item.amount,
       'commission:' || v_item.id || ':' || v_target || ':in',
       'Order ' || v_order.order_number || ': ' || v_current || ' → ' || v_target || ' (' || v_order.status || ')', auth.uid())
    on conflict (idempotency_key) do nothing;
    get diagnostics v_count = row_count;
    v_written := v_written + v_count;
  end loop;
  return v_written;
end;
$$;

create function public.commission_on_order_item()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.sync_order_commission(new.order_id);
  return null;
end;
$$;

create function public.commission_on_order_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.sync_order_commission(new.id);
  return null;
end;
$$;

create trigger order_items_commission after insert on public.order_items
  for each row execute function public.commission_on_order_item();

create trigger orders_commission after update of status, payment_status, pod_collection_status on public.orders
  for each row
  when (old.status is distinct from new.status
        or old.payment_status is distinct from new.payment_status
        or old.pod_collection_status is distinct from new.pod_collection_status)
  execute function public.commission_on_order_change();

-- Existing orders (development data): bring their ledgers up to date.
select public.sync_order_commission(o.id) from public.orders o;

-- ---------------------------------------------------------------------------
-- Withdrawals and manual payouts. Requests stay switched off until the owner
-- approves the minimum, schedule and payout process (OWNER_DECISIONS A5).
-- ---------------------------------------------------------------------------
insert into public.app_settings (key, value, description, approval_status) values
  ('affiliate_withdrawals_enabled', 'false',
   'Affiliates may request withdrawals of available commission (off until the payout policy is approved).',
   'pending_owner_approval'),
  ('affiliate_withdrawal_minimum_kobo', 'null',
   'Smallest withdrawal an affiliate may request, in kobo. Not set: requests are refused until it is.',
   'pending_owner_approval')
on conflict (key) do nothing;

create type public.withdrawal_status as enum ('requested', 'approved', 'rejected', 'cancelled', 'paid');

create table public.withdrawal_requests (
  id uuid primary key default gen_random_uuid(),
  affiliate_id uuid not null references public.affiliate_profiles (id),
  amount_kobo bigint not null check (amount_kobo > 0),
  status public.withdrawal_status not null default 'requested',
  note text check (char_length(note) <= 500),
  reviewed_at timestamptz,
  reviewed_by uuid references auth.users (id),
  review_note text check (char_length(review_note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index withdrawal_requests_affiliate_idx on public.withdrawal_requests (affiliate_id, created_at desc);
create index withdrawal_requests_status_idx on public.withdrawal_requests (status, created_at);

create trigger withdrawal_requests_set_updated_at before update on public.withdrawal_requests
  for each row execute function public.set_updated_at();
create trigger withdrawal_requests_audit after insert or update or delete on public.withdrawal_requests
  for each row execute function public.audit_row_change();

-- One payout per request; immutable. The destination is a text snapshot the
-- finance operator records at payout time: no bank details are stored on
-- affiliate profiles (master plan 6.4).
create table public.withdrawal_payouts (
  id uuid primary key default gen_random_uuid(),
  withdrawal_request_id uuid not null unique references public.withdrawal_requests (id),
  affiliate_id uuid not null references public.affiliate_profiles (id),
  amount_kobo bigint not null check (amount_kobo > 0),
  payout_reference text not null unique check (char_length(payout_reference) between 3 and 100),
  destination_snapshot text not null check (char_length(destination_snapshot) between 3 and 300),
  actor_id uuid,
  created_at timestamptz not null default now()
);

create trigger withdrawal_payouts_append_only
  before update or delete on public.withdrawal_payouts
  for each row execute function public.prevent_mutation();

alter table public.withdrawal_requests enable row level security;
alter table public.withdrawal_payouts enable row level security;

create policy withdrawal_requests_read on public.withdrawal_requests
  for select to authenticated
  using (affiliate_id = public.my_affiliate_id() or public.has_role('finance_operator'));
create policy withdrawal_payouts_read on public.withdrawal_payouts
  for select to authenticated
  using (affiliate_id = public.my_affiliate_id() or public.has_role('finance_operator'));

grant select, insert, update, delete on public.withdrawal_requests, public.withdrawal_payouts
  to anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Balances (internal): ledger sums per bucket, plus amounts held by open
-- withdrawal requests. Withdrawable = available − held, never below 0.
-- A refund after payout can leave "available" negative: later commission
-- repays it first.
-- ---------------------------------------------------------------------------
create function public.commission_balances(p_affiliate_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with sums as (
    select b.bucket, coalesce(sum(l.amount_kobo), 0)::bigint as total
      from unnest(enum_range(null::public.commission_bucket)) b(bucket)
      left join public.commission_ledger l on l.affiliate_id = p_affiliate_id and l.bucket = b.bucket
     group by b.bucket
  ), held as (
    select coalesce(sum(w.amount_kobo), 0)::bigint as total
      from public.withdrawal_requests w
     where w.affiliate_id = p_affiliate_id and w.status in ('requested', 'approved')
  )
  select jsonb_object_agg(s.bucket::text, s.total)
         || jsonb_build_object(
              'held_kobo', (select total from held),
              'withdrawable_kobo', greatest(0, (select total from sums where bucket = 'available') - (select total from held)))
    from sums s;
$$;

-- Affiliate: own balances.
create function public.my_commission_summary()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_affiliate uuid := public.my_affiliate_id();
begin
  if v_affiliate is null then
    raise exception 'Not an affiliate' using errcode = '42501';
  end if;
  return public.commission_balances(v_affiliate)
    || jsonb_build_object('withdrawals_enabled',
         coalesce((public.setting('affiliate_withdrawals_enabled') #>> '{}')::boolean, false));
end;
$$;

-- Affiliate: request a withdrawal of available commission.
create function public.request_withdrawal(p_amount_kobo bigint, p_note text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_affiliate public.affiliate_profiles;
  v_minimum bigint := (public.setting('affiliate_withdrawal_minimum_kobo') #>> '{}')::bigint;
  v_withdrawable bigint;
  v_id uuid;
begin
  select * into v_affiliate from public.affiliate_profiles where user_id = auth.uid() for update;
  if not found then
    raise exception 'Not an affiliate' using errcode = '42501';
  end if;
  if not coalesce((public.setting('affiliate_withdrawals_enabled') #>> '{}')::boolean, false) or v_minimum is null then
    raise exception 'Withdrawals are not open yet';
  end if;
  if v_affiliate.status <> 'active' then
    raise exception 'Only active affiliates can request withdrawals';
  end if;
  if p_amount_kobo is null or p_amount_kobo < v_minimum then
    raise exception 'The minimum withdrawal is % kobo', v_minimum;
  end if;
  v_withdrawable := (public.commission_balances(v_affiliate.id) ->> 'withdrawable_kobo')::bigint;
  if p_amount_kobo > v_withdrawable then
    raise exception 'Amount exceeds your available balance';
  end if;
  insert into public.withdrawal_requests (affiliate_id, amount_kobo, note)
  values (v_affiliate.id, p_amount_kobo, nullif(trim(coalesce(p_note, '')), ''))
  returning id into v_id;
  return v_id;
end;
$$;

-- Affiliate: cancel own request before it is reviewed.
create function public.cancel_my_withdrawal(p_request_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.withdrawal_requests
     set status = 'cancelled'
   where id = p_request_id and affiliate_id = public.my_affiliate_id() and status = 'requested';
  if not found then
    raise exception 'Only your own unreviewed requests can be cancelled';
  end if;
end;
$$;

-- Finance: approve or reject a request.
create function public.admin_review_withdrawal(p_request_id uuid, p_approve boolean, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request public.withdrawal_requests;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  if not public.has_role('finance_operator') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  select * into v_request from public.withdrawal_requests where id = p_request_id for update;
  if not found or v_request.status <> 'requested' then
    raise exception 'Only open requests can be reviewed';
  end if;
  if not p_approve and char_length(coalesce(v_reason, '')) < 3 then
    raise exception 'A reason is required to reject a request';
  end if;
  update public.withdrawal_requests
     set status = case when p_approve then 'approved'::public.withdrawal_status else 'rejected'::public.withdrawal_status end,
         reviewed_at = now(), reviewed_by = auth.uid(), review_note = v_reason
   where id = p_request_id;
end;
$$;

-- Finance: record a manual payout for an approved request. Moves the amount
-- from available to withdrawn in the ledger, once.
create function public.admin_record_payout(p_request_id uuid, p_reference text, p_destination text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request public.withdrawal_requests;
  v_available bigint;
  v_payout uuid;
begin
  if not public.has_role('finance_operator') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  select * into v_request from public.withdrawal_requests where id = p_request_id for update;
  if not found or v_request.status <> 'approved' then
    raise exception 'Only approved requests can be paid';
  end if;
  perform 1 from public.affiliate_profiles where id = v_request.affiliate_id for update;
  v_available := (public.commission_balances(v_request.affiliate_id) ->> 'available')::bigint;
  if v_request.amount_kobo > v_available then
    raise exception 'Available balance (% kobo) no longer covers this request', v_available;
  end if;

  insert into public.withdrawal_payouts
    (withdrawal_request_id, affiliate_id, amount_kobo, payout_reference, destination_snapshot, actor_id)
  values (p_request_id, v_request.affiliate_id, v_request.amount_kobo, trim(p_reference), trim(p_destination), auth.uid())
  returning id into v_payout;

  insert into public.commission_ledger (affiliate_id, bucket, amount_kobo, idempotency_key, note, actor_id) values
    (v_request.affiliate_id, 'available', -v_request.amount_kobo, 'withdrawal:' || p_request_id || ':out',
     'Payout ' || trim(p_reference), auth.uid()),
    (v_request.affiliate_id, 'withdrawn', v_request.amount_kobo, 'withdrawal:' || p_request_id || ':in',
     'Payout ' || trim(p_reference), auth.uid());

  update public.withdrawal_requests set status = 'paid' where id = p_request_id;
  perform public.write_audit('withdrawal_paid', 'withdrawal_requests', p_request_id::text,
    jsonb_build_object('status', 'approved'),
    jsonb_build_object('status', 'paid', 'payout_id', v_payout, 'amount_kobo', v_request.amount_kobo), trim(p_reference));
  return v_payout;
end;
$$;

-- Admin list: now with commission balances.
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
-- Privileges
-- ---------------------------------------------------------------------------
revoke execute on function public.commission_target_bucket(public.orders) from public, anon, authenticated;
revoke execute on function public.sync_order_commission(uuid) from public, anon, authenticated;
revoke execute on function public.commission_on_order_item() from public, anon, authenticated;
revoke execute on function public.commission_on_order_change() from public, anon, authenticated;
revoke execute on function public.commission_balances(uuid) from public, anon, authenticated;
revoke execute on function public.my_commission_summary() from public, anon;
revoke execute on function public.request_withdrawal(bigint, text) from public, anon;
revoke execute on function public.cancel_my_withdrawal(uuid) from public, anon;
revoke execute on function public.admin_review_withdrawal(uuid, boolean, text) from public, anon;
revoke execute on function public.admin_record_payout(uuid, text, text) from public, anon;
grant execute on function public.my_commission_summary() to authenticated;
grant execute on function public.request_withdrawal(bigint, text) to authenticated;
grant execute on function public.cancel_my_withdrawal(uuid) to authenticated;
grant execute on function public.admin_review_withdrawal(uuid, boolean, text) to authenticated;
grant execute on function public.admin_record_payout(uuid, text, text) to authenticated;
