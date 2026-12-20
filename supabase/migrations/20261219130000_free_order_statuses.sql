-- Freely editable order statuses (written 2026-12-19)
--
-- Order operators (and super admins) may move an online or offline order to
-- any valid status: forward, backward, skipping steps, or reopening completed,
-- cancelled and refunded orders. The rules live here, not in the browser:
--
--   * A reason is required to move backward, cancel, refund or reopen.
--   * Completed needs full payment. Paid orders are refunded, not cancelled.
--   * Leaving Refunded restores payment_status 'paid' only when the original
--     payment is verified (a successful Paystack payment, or Pay on Delivery
--     cash recorded as collected) and Paystack has not reported the refund as
--     processed; otherwise the order becomes unpaid and is flagged. No refund
--     is ever started or reversed here and no payment rows are created.
--   * Stock is reconciled from the reservations, so a repeat never deducts
--     twice: a reservation is 'committed' exactly while its stock is off the
--     shelf. Reopening and re-dispatching deducts again. Moving an order that
--     has left the building (dispatched or later) back before dispatch, or
--     cancelling/refunding it, needs staff to say whether the goods physically
--     came back, and where to; stock is restored only when they confirm.
--   * Commission stays forward-only and reversals stay final; a backward move
--     or reopening that leaves commission ahead of the order is flagged
--     'commission_review' for a person to check. No commission is duplicated.
--   * Customer emails: one per order and status (idempotency key), including
--     Processing, which was never queued before. Re-entering a status sends
--     nothing.
--   * Every change is recorded in order_status_history (now also for offline
--     orders) and the audit log.

-- ---------------------------------------------------------------------------
-- 1. Stock: commit/return movements may repeat (each tied to a reservation
--    state change); dispatched_at marks stock that physically left.
-- ---------------------------------------------------------------------------
drop index public.inventory_movements_order_once_idx;

alter table public.stock_reservations add column dispatched_at timestamptz;
comment on column public.stock_reservations.dispatched_at is
  'Set while committed stock has physically left with the order (dispatched or later); cleared when it comes back.';

update public.stock_reservations r
   set dispatched_at = coalesce((select min(h.created_at) from public.order_status_history h
                                  where h.order_id = r.order_id and h.to_status = 'dispatched'), now())
 where r.status = 'committed' and r.order_id is not null
   and exists (select 1 from public.order_status_history h
                where h.order_id = r.order_id and h.to_status in ('dispatched', 'delivered', 'completed'));

-- ---------------------------------------------------------------------------
-- 2. Status history for offline orders too.
-- ---------------------------------------------------------------------------
alter table public.order_status_history
  alter column order_id drop not null,
  alter column to_status drop not null,
  add column offline_sale_id uuid references public.offline_sales (id) on delete restrict,
  add column from_offline_status public.offline_fulfilment_status,
  add column to_offline_status public.offline_fulfilment_status,
  add column payment_status_change text,
  add constraint order_status_history_one_order check (
    (order_id is not null and to_status is not null and offline_sale_id is null and to_offline_status is null)
    or (offline_sale_id is not null and to_offline_status is not null and order_id is null and to_status is null));
create index order_status_history_offline_idx on public.order_status_history (offline_sale_id)
  where offline_sale_id is not null;

drop policy order_status_history_select on public.order_status_history;
create policy order_status_history_select on public.order_status_history
  for select to authenticated
  using (
    (order_id is not null and exists (
      select 1 from public.orders o where o.id = order_id
        and (o.customer_id = auth.uid() or public.has_role('order_operator') or public.has_role('finance_operator'))))
    or (offline_sale_id is not null and (public.has_role('order_operator') or public.has_role('finance_operator'))));

-- Offline sales get their first history row when recorded.
create function public.offline_sale_history_on_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.order_status_history (offline_sale_id, from_offline_status, to_offline_status, actor_id, actor_type, reason)
  values (new.id, null, new.fulfilment_status, auth.uid(), 'staff', 'Sale recorded');
  return new;
end;
$$;
revoke execute on function public.offline_sale_history_on_insert() from public, anon, authenticated;
create trigger offline_sales_history_on_insert after insert on public.offline_sales
  for each row execute function public.offline_sale_history_on_insert();

insert into public.order_status_history (offline_sale_id, from_offline_status, to_offline_status, actor_id, actor_type, reason, created_at)
select s.id, null, s.fulfilment_status, s.recorded_by, 'staff', 'Status when the history began', s.created_at
  from public.offline_sales s;

-- ---------------------------------------------------------------------------
-- 3. Helpers
-- ---------------------------------------------------------------------------
-- Position of a status in the normal flow (null for cancelled / refunded).
create function public.order_status_rank(p_status public.order_status)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case p_status
    when 'pending_payment' then 0 when 'payment_confirmed' then 1 when 'processing' then 2
    when 'ready_for_dispatch' then 3 when 'dispatched' then 4 when 'delivered' then 5
    when 'completed' then 6 end;
$$;

-- Appends a needs_attention code once.
create function public.with_attention(p_current text, p_code text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case when p_code = any (string_to_array(coalesce(p_current, ''), '; ')) then p_current
              else concat_ws('; ', nullif(p_current, ''), p_code) end;
$$;

-- Puts committed stock back on the shelf (internal). p_physical: only stock
-- that left with the order (dispatched_at set), to p_location when given;
-- otherwise only stock still in the building. Reservations become 'active'
-- (held again) or 'released'.
create function public.return_order_stock(p_order_id uuid, p_physical boolean, p_location uuid, p_hold boolean, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_res record;
  v_to uuid;
begin
  for v_res in select r.id, r.product_id, r.location_id, r.quantity
                 from public.stock_reservations r
                where r.order_id = p_order_id and r.status = 'committed'
                  and (r.dispatched_at is not null) = p_physical
                order by r.product_id
                for update of r loop
    v_to := coalesce(p_location, v_res.location_id);
    perform public.stock_lock(v_res.product_id, v_to);
    insert into public.inventory_movements (product_id, location_id, quantity_delta, reason, order_id, note, actor_id)
    values (v_res.product_id, v_to, v_res.quantity, 'order_cancel_return', p_order_id, p_note, auth.uid());
    update public.stock_reservations
       set status = case when p_hold then 'active'::public.reservation_status else 'released'::public.reservation_status end,
           expires_at = null, dispatched_at = null
     where id = v_res.id;
  end loop;
end;
$$;
revoke execute on function public.return_order_stock(uuid, boolean, uuid, boolean, text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 4. Online orders
-- ---------------------------------------------------------------------------
drop function public.admin_update_order_status(uuid, public.order_status, text);

create function public.admin_update_order_status(
  p_order_id uuid,
  p_to public.order_status,
  p_reason text,
  p_goods_returned boolean default null,
  p_return_location uuid default null
)
returns public.order_status
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order public.orders;
  v_from public.order_status;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
  v_reopen boolean;
  v_backward boolean;
  v_payment public.order_payment_status;
  v_refund_seen boolean := false;
  v_paid_after boolean;
  v_out boolean;
  v_hold boolean;
  v_left boolean;
  v_short boolean := false;
  v_changed boolean := false;
  v_res record;
  v_after public.orders;
  v_rank constant jsonb := '{"pending": 0, "locked": 1, "available": 2, "reversed": 3}';
begin
  if not public.has_role('order_operator') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  select * into v_order from public.orders where id = p_order_id for update;
  if not found then
    raise exception 'Order not found';
  end if;
  v_from := v_order.status;
  if p_to = v_from then
    raise exception 'This order is already %', replace(v_from::text, '_', ' ');
  end if;

  v_reopen := v_from in ('completed', 'cancelled', 'refunded') and p_to not in ('cancelled', 'refunded');
  v_backward := public.order_status_rank(p_to) < public.order_status_rank(v_from);
  if (v_reopen or v_backward or p_to in ('cancelled', 'refunded') or v_from in ('cancelled', 'refunded'))
     and char_length(coalesce(v_reason, '')) < 3 then
    raise exception 'A reason is required to move an order back, cancel, refund or reopen it';
  end if;

  -- Payment status after the change.
  v_payment := v_order.payment_status;
  if p_to = 'refunded' then
    if v_order.payment_status <> 'paid' then
      raise exception 'Only paid orders can be refunded';
    end if;
    v_payment := 'refunded';
  elsif v_from = 'refunded' then
    select exists (
      select 1 from public.payment_events e
        join public.payments pay on pay.order_id = p_order_id
       where e.event_type like 'refund.%' and e.event_type not in ('refund.pending', 'refund.failed')
         and (e.reference = pay.reference or e.payload #>> '{data,transaction_reference}' = pay.reference))
      into v_refund_seen;
    if not v_refund_seen and (
         (v_order.payment_method = 'paystack'
          and exists (select 1 from public.payments pay where pay.order_id = p_order_id and pay.status = 'success'))
         or (v_order.payment_method = 'pay_on_delivery' and v_order.pod_collection_status = 'collected')) then
      v_payment := 'paid';
    else
      v_payment := 'unpaid';
    end if;
  end if;
  v_paid_after := v_payment = 'paid';

  if p_to = 'completed' and not v_paid_after then
    raise exception 'Order cannot be completed until payment is confirmed or collected';
  end if;
  if p_to = 'cancelled' and v_paid_after then
    raise exception 'Paid orders cannot be cancelled; record a refund instead';
  end if;
  if p_to = 'pending_payment' and (v_order.payment_method <> 'paystack' or v_paid_after) then
    raise exception 'Only unpaid online orders can await payment';
  end if;
  if p_to = 'payment_confirmed' and not v_paid_after then
    raise exception 'Payment has not been confirmed for this order';
  end if;
  if v_order.payment_method = 'paystack' and not v_paid_after
     and p_to not in ('pending_payment', 'cancelled', 'refunded') then
    raise exception 'This online order is not paid, so it can only await payment or be cancelled';
  end if;

  -- Stock
  v_out := p_to in ('dispatched', 'delivered', 'completed')
           or (v_order.payment_method = 'paystack' and v_paid_after
               and p_to in ('payment_confirmed', 'processing', 'ready_for_dispatch'));
  if v_out then
    if not public.commit_order_stock(p_order_id) and p_to in ('dispatched', 'delivered', 'completed') then
      raise exception '%', public.order_stock_problem(p_order_id) using hint = 'stock_not_ready';
    end if;
    if p_to in ('dispatched', 'delivered', 'completed') then
      update public.stock_reservations set dispatched_at = coalesce(dispatched_at, now())
       where order_id = p_order_id and status = 'committed';
    end if;
  else
    -- Held again (before dispatch) or let go (cancelled / refunded).
    v_hold := p_to not in ('cancelled', 'refunded');
    select exists (select 1 from public.stock_reservations
                    where order_id = p_order_id and status = 'committed' and dispatched_at is not null)
      into v_left;
    if v_left then
      if p_goods_returned is null then
        raise exception 'This order has left with the rider or customer. Say whether the goods came back before changing it.'
          using hint = 'confirm_goods_return';
      end if;
      if p_goods_returned then
        if p_return_location is not null and not exists (
             select 1 from public.inventory_locations l
              where l.id = p_return_location and l.is_active and not l.holds_unassigned) then
          raise exception 'Choose a real stock location for the returned goods';
        end if;
        perform public.return_order_stock(p_order_id, true, p_return_location, v_hold,
          'Goods returned: ' || coalesce(v_reason, p_to::text));
        v_changed := true;
      end if;
    end if;
    -- Stock set aside but never sent goes back where it was.
    perform public.return_order_stock(p_order_id, false, null, v_hold,
      'Back on the shelf: order ' || replace(p_to::text, '_', ' '));
    if v_hold then
      if v_order.payment_method = 'pay_on_delivery' then
        for v_res in select r.id, r.product_id, r.location_id from public.stock_reservations r
                      where r.order_id = p_order_id and r.status = 'released' order by r.product_id for update loop
          perform public.stock_lock(v_res.product_id, v_res.location_id);
          update public.stock_reservations set status = 'active', expires_at = null where id = v_res.id;
          v_short := v_short or public.available_stock(v_res.product_id, v_res.location_id) < 0;
          v_changed := true;
        end loop;
      end if;
    else
      update public.stock_reservations set status = 'released' where order_id = p_order_id and status = 'active';
      v_changed := true;
    end if;
    -- Stock flags are recalculated only when stock changed here.
    update public.orders
       set needs_attention = public.with_stock_flags(needs_attention,
             v_hold and exists (select 1 from public.stock_reservations r
                                  join public.inventory_locations l on l.id = r.location_id
                                 where r.order_id = p_order_id and r.status = 'active' and l.holds_unassigned),
             v_short)
     where id = p_order_id and v_changed;
  end if;

  update public.orders
     set status = p_to,
         payment_status = v_payment,
         needs_attention = case when v_refund_seen and v_from = 'refunded'
                                then public.with_attention(needs_attention, 'refund_processed_check_payment')
                                else needs_attention end
   where id = p_order_id
  returning * into v_after;

  -- Commission is never moved backward; flag it for a person instead.
  if (v_reopen or v_backward) and exists (
       select 1 from (select l.bucket from public.commission_ledger l where l.order_id = p_order_id
                       group by l.order_item_id, l.bucket having sum(l.amount_kobo) > 0) c
        where (v_rank ->> c.bucket::text)::integer
              > (v_rank ->> public.commission_target_bucket(v_after)::text)::integer) then
    update public.orders set needs_attention = public.with_attention(needs_attention, 'commission_review')
     where id = p_order_id;
  end if;

  insert into public.order_status_history (order_id, from_status, to_status, actor_id, actor_type, reason, payment_status_change)
  values (p_order_id, v_from, p_to, auth.uid(), 'staff', v_reason,
          case when v_payment <> v_order.payment_status then v_order.payment_status || ' → ' || v_payment end);

  -- One email per order and status (re-entering a status sends nothing).
  if p_to in ('processing', 'dispatched', 'delivered', 'cancelled', 'refunded') then
    insert into public.notification_events (event_type, category, order_id, recipient, payload, idempotency_key)
    values ('order_' || p_to::text, 'transactional', p_order_id, v_order.email,
            jsonb_build_object('order_number', v_order.order_number),
            'order_' || p_to::text || ':' || p_order_id)
    on conflict (idempotency_key) do nothing;
  end if;

  perform public.write_audit('order_status_change', 'orders', p_order_id::text,
    jsonb_build_object('status', v_from, 'payment_status', v_order.payment_status),
    jsonb_build_object('status', p_to, 'payment_status', v_payment, 'goods_returned', p_goods_returned,
                       'return_location_id', p_return_location),
    v_reason);
  return p_to;
end;
$$;
revoke execute on function public.admin_update_order_status(uuid, public.order_status, text, boolean, uuid) from public, anon;
grant execute on function public.admin_update_order_status(uuid, public.order_status, text, boolean, uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Offline orders: any status except after a void. Their stock was taken
--    when recorded (shortfalls when ready), so a status move changes no stock;
--    returns and voids keep their own flows.
-- ---------------------------------------------------------------------------
create or replace function public.admin_set_offline_fulfilment(p_sale_id uuid, p_status text, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sale public.offline_sales;
  v_to public.offline_fulfilment_status;
  v_problem text;
  v_reason text := nullif(trim(coalesce(p_note, '')), '');
  v_email text;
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
  if v_to = v_sale.fulfilment_status then
    raise exception 'This order is already %', replace(v_to::text, '_', ' ');
  end if;
  if v_to < v_sale.fulfilment_status and char_length(coalesce(v_reason, '')) < 3 then
    raise exception 'A reason is required to move an order back or reopen it';
  end if;
  if v_to = 'completed' and v_sale.payment_status <> 'paid' then
    raise exception 'This order still has % to pay. Record the payment before completing it.',
      public.naira(v_sale.total_kobo - v_sale.amount_paid_kobo);
  end if;
  if v_to >= 'ready_for_dispatch' then
    v_problem := public.offline_issue_stock(p_sale_id);
    if v_problem is not null then
      raise exception 'Stock is still short: %. Restock it first.', v_problem using hint = 'stock_not_ready';
    end if;
  end if;
  update public.offline_sales set fulfilment_status = v_to where id = p_sale_id;

  insert into public.order_status_history (offline_sale_id, from_offline_status, to_offline_status, actor_id, actor_type, reason)
  values (p_sale_id, v_sale.fulfilment_status, v_to, auth.uid(), 'staff', v_reason);

  -- Customer email once per sale and status, only with a usable address.
  v_email := lower(trim(coalesce(v_sale.customer_email, '')));
  if v_to in ('preparing', 'dispatched', 'delivered') and v_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    perform public.queue_notification('offline_order_' || v_to::text, v_email,
      public.offline_sale_email_payload(p_sale_id), 'offline_order_' || v_to::text || ':' || p_sale_id);
  end if;

  perform public.write_audit('offline_fulfilment_changed', 'offline_sales', p_sale_id::text,
    jsonb_build_object('fulfilment_status', v_sale.fulfilment_status, 'reference', v_sale.reference),
    jsonb_build_object('fulfilment_status', v_to, 'reference', v_sale.reference),
    v_reason);
end;
$$;

-- What an offline order email may show (the customer's own order only).
create function public.offline_sale_email_payload(p_sale_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'reference', s.reference,
    'customer_name', s.customer_name,
    'total_kobo', s.total_kobo,
    'amount_paid_kobo', s.amount_paid_kobo,
    'items', (select coalesce(jsonb_agg(jsonb_build_object(
                'name', i.product_name, 'quantity', i.quantity,
                'unit_label', case when i.product_kind = 'custom_litre' then 'litre' else 'item' end,
                'line_total_kobo', i.line_total_kobo) order by i.product_name), '[]'::jsonb)
              from public.offline_sale_items i
             where i.sale_id = s.id))
  from public.offline_sales s where s.id = p_sale_id;
$$;
revoke execute on function public.offline_sale_email_payload(uuid) from public, anon, authenticated;
