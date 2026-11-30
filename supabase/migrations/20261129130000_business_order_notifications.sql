-- =============================================================================
-- Business "new order" email: the business inbox is told when an order is
-- ready to fulfil — a Pay on Delivery order when it is placed, an online order
-- when its payment is verified. Queued as its own notification event (own
-- idempotency key and retries), so a failure for one recipient never affects
-- the customer's email. The recipient is an editable setting.
-- =============================================================================

insert into public.app_settings (key, value, description, approval_status) values
  ('business_notification_email', '"agoyinsaucespecial@gmail.com"',
   'Inbox that receives new-order emails (owner-confirmed business address). Empty string = none.',
   'confirmed');

-- Order details for emails, now including the customer contact the business
-- needs to arrange delivery. Still service-role only.
create or replace function public.order_details_for_notification(p_order_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'order_number', o.order_number,
    'status', o.status,
    'payment_method', o.payment_method,
    'payment_status', o.payment_status,
    'contact_name', o.contact_name,
    'email', o.email,
    'phone_e164', o.phone_e164,
    'address_line1', o.address_line1,
    'address_line2', o.address_line2,
    'area', o.area,
    'state', o.state,
    'waybill_terminal', o.waybill_terminal,
    'delivery_notes', o.delivery_notes,
    'delivery', o.delivery_snapshot - 'zone_id',
    'subtotal_kobo', o.subtotal_kobo,
    'discount_kobo', o.discount_kobo,
    'delivery_fee_kobo', o.delivery_fee_kobo,
    'total_kobo', o.total_kobo,
    'items', (select jsonb_agg(jsonb_build_object(
                'name', oi.product_name, 'unit_label', oi.unit_label, 'quantity', oi.quantity,
                'line_total_kobo', oi.line_total_kobo, 'options', oi.selected_options)
                order by oi.created_at)
              from public.order_items oi where oi.order_id = o.id))
  from public.orders o
  where o.id = p_order_id;
$$;

create function public.queue_business_order_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_recipient text := nullif(trim(public.setting('business_notification_email') #>> '{}'), '');
begin
  if v_recipient is null or new.category <> 'transactional' or new.order_id is null then
    return new;
  end if;
  if new.event_type = 'payment_confirmed'
     or (new.event_type = 'order_placed' and exists (
           select 1 from public.orders o where o.id = new.order_id and o.payment_method = 'pay_on_delivery')) then
    insert into public.notification_events (event_type, category, order_id, recipient, payload, idempotency_key)
    values ('business_new_order', 'transactional', new.order_id, v_recipient, new.payload,
            'business_new_order:' || new.order_id)
    on conflict (idempotency_key) do nothing;
  end if;
  return new;
end;
$$;

create trigger notification_events_business_copy
  after insert on public.notification_events
  for each row execute function public.queue_business_order_notification();

revoke execute on function public.queue_business_order_notification() from public, anon, authenticated;
