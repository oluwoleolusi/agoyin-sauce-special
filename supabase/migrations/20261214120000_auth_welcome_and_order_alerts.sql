-- Customer welcome email, richer order emails and business attention alerts
-- (2026-12-11). Additive only: no table, column, policy or grant is removed,
-- and no existing row is changed.
--
-- 1. Welcome email: queued once per account when Supabase Auth confirms its
--    email address (email/password or magic-link sign-up, after the customer
--    clicks the link), or when an account is created already confirmed by
--    Google. Existing accounts are never emailed. A failure here can
--    never block sign-up (the trigger swallows its own errors).
-- 2. order_details_for_notification also returns the order date, the
--    attention flags and the gift details of a Christmas gift-set order, so
--    order emails can show them. Still service-role only.
-- 3. Business attention alert: when an order gains a needs_attention flag
--    (payment amount mismatch, duplicate payment, paid while cancelled, stock
--    shortfall, stock location needed), the business inbox is emailed once
--    per distinct set of flags.

-- ---------------------------------------------------------------------------
-- 1. Welcome email
-- ---------------------------------------------------------------------------
create function public.queue_welcome_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  -- to_jsonb: app metadata is read by name so the function also works where
  -- auth.users lacks the column (the test shim).
  v_provider text := to_jsonb(new) -> 'raw_app_meta_data' ->> 'provider';
  v_meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  if new.email is null or new.email_confirmed_at is null then
    return new;
  end if;
  if tg_op = 'UPDATE' and old.email_confirmed_at is not null then
    return new; -- already confirmed before: not a new account
  end if;
  if tg_op = 'INSERT' and coalesce(v_provider, 'email') = 'email' then
    return new; -- email accounts are welcomed when they confirm, not when created
  end if;
  begin
    insert into public.notification_events (event_type, category, recipient, payload, idempotency_key)
    values ('welcome', 'transactional', lower(new.email),
            jsonb_strip_nulls(jsonb_build_object(
              'name', nullif(trim(coalesce(v_meta ->> 'full_name', v_meta ->> 'name', '')), ''))),
            'welcome:' || new.id)
    on conflict (idempotency_key) do nothing;
  exception when others then
    null; -- never block sign-up for an email
  end;
  return new;
end;
$$;

create trigger on_auth_user_welcome
  after insert or update of email_confirmed_at on auth.users
  for each row execute function public.queue_welcome_email();

revoke execute on function public.queue_welcome_email() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Order details for emails: + order date, attention flags, gift details
-- ---------------------------------------------------------------------------
create or replace function public.order_details_for_notification(p_order_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'order_number', o.order_number,
    'created_at', o.created_at,
    'status', o.status,
    'payment_method', o.payment_method,
    'payment_status', o.payment_status,
    'needs_attention', o.needs_attention,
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
              from public.order_items oi where oi.order_id = o.id),
    'gift', (select jsonb_build_object(
               'deliver_to', g.deliver_to,
               'recipient_name', g.recipient_name,
               'recipient_phone_e164', g.recipient_phone_e164,
               'sender_name', g.sender_name,
               'message', g.message,
               'message_help', g.message_help,
               'help_relationship', g.help_relationship,
               'help_message', g.help_message,
               'help_occasion', g.help_occasion)
             from public.order_gift_details g where g.order_id = o.id))
  from public.orders o
  where o.id = p_order_id;
$$;

-- ---------------------------------------------------------------------------
-- 3. Business attention alert
-- ---------------------------------------------------------------------------
create function public.queue_business_attention_notification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_recipient text := nullif(trim(public.setting('business_notification_email') #>> '{}'), '');
begin
  if v_recipient is null or new.needs_attention is null then
    return new;
  end if;
  -- Only flags that were not there before (clearing or re-ordering is silent).
  if tg_op = 'UPDATE' and old.needs_attention is not null and not exists (
       select 1 from unnest(string_to_array(new.needs_attention, '; ')) f
        where f <> '' and f <> all (string_to_array(old.needs_attention, '; '))) then
    return new;
  end if;
  begin
    insert into public.notification_events (event_type, category, order_id, recipient, payload, idempotency_key)
    values ('business_order_attention', 'transactional', new.id, v_recipient,
            jsonb_build_object('flags', new.needs_attention),
            'business_order_attention:' || new.id || ':' || md5(new.needs_attention))
    on conflict (idempotency_key) do nothing;
  exception when others then
    raise warning 'business attention alert not queued for order %: %', new.id, sqlerrm; -- never block an order or payment update
  end;
  return new;
end;
$$;

create trigger orders_business_attention
  after insert or update of needs_attention on public.orders
  for each row execute function public.queue_business_attention_notification();

revoke execute on function public.queue_business_attention_notification() from public, anon, authenticated;
