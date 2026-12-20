-- Abandoned-cart email to the business (written 2026-12-19)
--
-- When a cart is first classified as abandoned (carts.abandoned_at goes from
-- empty to set, which happens once per cart), one email is queued to the
-- business inbox (app setting business_notification_email), but only if the
-- shopper left a name, email or phone number. It goes through the usual
-- outbox: retries, and the email pause switch. The idempotency key is the
-- cart, so a cart never produces a second email. Nothing goes to the shopper.

create function public.queue_abandoned_cart_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_recipient text := nullif(trim(public.setting('business_notification_email') #>> '{}'), '');
begin
  if v_recipient is null
     or (new.email is null and new.phone_e164 is null and new.contact_name is null) then
    return new;
  end if;
  begin
    perform public.queue_notification('business_abandoned_cart', v_recipient,
      jsonb_build_object(
        'cart_id', new.id,
        'items', coalesce(new.abandoned_items, new.items),
        'subtotal_kobo', coalesce(new.abandoned_subtotal_kobo, new.subtotal_kobo),
        'stage', coalesce(new.abandoned_stage, new.stage),
        'contact_name', new.contact_name,
        'email', new.email,
        'phone_e164', new.phone_e164,
        'marketing_opt_in', new.marketing_opt_in,
        'abandoned_at', new.abandoned_at),
      'business_abandoned_cart:' || new.id);
  exception when others then
    null; -- an email problem never stops cart classification
  end;
  return new;
end;
$$;
revoke execute on function public.queue_abandoned_cart_email() from public, anon, authenticated;

create trigger carts_abandoned_email
  after update of abandoned_at on public.carts
  for each row when (old.abandoned_at is null and new.abandoned_at is not null)
  execute function public.queue_abandoned_cart_email();
