-- Guest order claim (2026-12-10)
--
-- Version note: numbered after 20261213180000 (D70: versions are ordering keys).
--
-- A customer who checked out as a guest can add that order to their account.
-- Proof of ownership is BOTH:
--   * the order's own access token (the random secret returned only to the
--     browser that placed the order and kept on that device), and
--   * a signed-in account whose email address is verified and equals the
--     order's email (case-insensitive).
-- Email alone, or the token alone, is never enough. The claim is single-use
-- (it sets customer_id once; another account can never take it afterwards),
-- only possible within 30 days of the order, and every refusal returns the
-- same message so nothing about the order or its email is revealed.
-- Nothing else about the order changes; no existing order is modified by
-- this migration.

create function public.claim_guest_order(p_order_number text, p_token text)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
  v_email text;
  v_order public.orders;
begin
  if v_uid is null then
    raise exception 'Sign in to add this order to your account' using errcode = '42501';
  end if;
  select lower(email) into v_email
    from auth.users
   where id = v_uid and email_confirmed_at is not null;

  select * into v_order
    from public.orders
   where order_number = p_order_number
     and access_token_hash = public.sha256_hex(lower(coalesce(p_token, '')))
   for update;

  if found and v_order.customer_id = v_uid then
    return 'already_linked';
  end if;
  if not found
     or v_email is null
     or lower(v_order.email) <> v_email
     or v_order.customer_id is not null
     or v_order.created_at < now() - interval '30 days' then
    raise exception 'This order could not be added to your account' using errcode = 'P0001';
  end if;

  update public.orders set customer_id = v_uid where id = v_order.id;
  perform public.write_audit('guest_order_claimed', 'orders', v_order.id::text,
    jsonb_build_object('customer_id', null),
    jsonb_build_object('customer_id', v_uid, 'order_number', v_order.order_number), null);
  return 'linked';
end;
$$;

revoke execute on function public.claim_guest_order(text, text) from public, anon;
grant execute on function public.claim_guest_order(text, text) to authenticated;
