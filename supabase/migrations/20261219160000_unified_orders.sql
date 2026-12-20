-- One Orders list for online (AGY-) and offline (OFS-) orders (written 2026-12-19)
--
-- The two kinds stay in their own tables; this adds a shared view of them for
-- staff: one list with the same search and filters, shared status names and
-- dashboard counts that include both. Offline sales can also be marked as
-- wholesale (for financial reports); they count as retail otherwise.
--
-- Shared statuses (payment stays separate):
--   awaiting_payment   online pending_payment
--   received           online payment_confirmed, offline recorded
--   processing         online processing, offline preparing
--   ready_for_dispatch, dispatched, delivered, completed   (both)
--   cancelled          online cancelled, offline voided
--   refunded           online refunded
-- Processing is not split into more statuses; each order says whether it
-- needs preparing (made to order), procuring (procure to order), or both.

alter table public.offline_sales
  add column pricing_context text not null default 'retail' check (pricing_context in ('retail', 'wholesale'));

create function public.admin_set_offline_pricing_context(p_sale_id uuid, p_context text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_before text;
begin
  if not public.has_role('order_operator') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  if p_context not in ('retail', 'wholesale') then
    raise exception 'Choose retail or wholesale';
  end if;
  select pricing_context into v_before from public.offline_sales where id = p_sale_id for update;
  if not found then
    raise exception 'Unknown sale';
  end if;
  update public.offline_sales set pricing_context = p_context where id = p_sale_id;
  perform public.write_audit('offline_pricing_context_changed', 'offline_sales', p_sale_id::text,
    jsonb_build_object('pricing_context', v_before), jsonb_build_object('pricing_context', p_context), null);
end;
$$;
revoke execute on function public.admin_set_offline_pricing_context(uuid, text) from public, anon;
grant execute on function public.admin_set_offline_pricing_context(uuid, text) to authenticated;

create function public.shared_order_status(p_online public.order_status, p_offline public.offline_fulfilment_status, p_voided boolean)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_voided then 'cancelled'
    when p_online is not null then case p_online::text
      when 'pending_payment' then 'awaiting_payment'
      when 'payment_confirmed' then 'received'
      else p_online::text end
    else case p_offline::text
      when 'recorded' then 'received'
      when 'preparing' then 'processing'
      else p_offline::text end
  end;
$$;

-- Every order, both kinds, newest first, as staff search and filter them.
create function public.admin_all_orders(
  p_search text default null,
  p_status text default null,
  p_kind text default null,
  p_attention_only boolean default false,
  p_limit integer default 100
)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_term text := nullif(trim(coalesce(p_search, '')), '');
  v_result jsonb;
begin
  if not public.has_role('order_operator') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  with all_orders as (
    select 'online' as kind, o.id, o.order_number as reference, o.created_at as placed_at,
           o.contact_name as customer_name, o.phone_e164 as customer_phone, o.email as customer_email,
           o.state, o.status::text as status,
           public.shared_order_status(o.status, null, false) as shared_status,
           o.payment_method::text as payment_method, o.payment_status::text as payment_status,
           o.pricing_context, o.total_kobo, o.needs_attention,
           exists (select 1 from public.order_gift_details g where g.order_id = o.id) as is_gift,
           exists (select 1 from public.order_items i join public.products p on p.id = i.product_id
                    where i.order_id = o.id
                      and (i.product_kind = 'custom_litre' or p.availability_model = 'made_to_order')) as needs_preparation,
           exists (select 1 from public.order_items i join public.products p on p.id = i.product_id
                    where i.order_id = o.id and p.availability_model = 'procure_to_order') as needs_procurement,
           null::text as channel
      from public.orders o
    union all
    select 'offline', s.id, s.reference, s.sold_at,
           s.customer_name, s.customer_phone, s.customer_email,
           null, case when s.status = 'voided' then 'voided' else s.fulfilment_status::text end,
           public.shared_order_status(null, s.fulfilment_status, s.status = 'voided'),
           s.payment_method::text, s.payment_status::text,
           s.pricing_context, s.total_kobo, null,
           exists (select 1 from public.offline_sale_gift_details g where g.sale_id = s.id),
           exists (select 1 from public.offline_sale_items i join public.products p on p.id = i.product_id
                    where i.sale_id = s.id
                      and (i.product_kind = 'custom_litre' or p.availability_model = 'made_to_order')),
           exists (select 1 from public.offline_sale_items i join public.products p on p.id = i.product_id
                    where i.sale_id = s.id and p.availability_model = 'procure_to_order'),
           s.channel::text
      from public.offline_sales s
  )
  select coalesce(jsonb_agg(to_jsonb(a) order by a.placed_at desc), '[]'::jsonb) into v_result
    from (select * from all_orders a
           where (p_kind is null or a.kind = p_kind)
             and (p_status is null or a.shared_status = p_status)
             and (not coalesce(p_attention_only, false) or a.needs_attention is not null)
             and (v_term is null
                  or a.reference ilike '%' || v_term || '%'
                  or a.customer_name ilike '%' || v_term || '%'
                  or a.customer_phone ilike '%' || v_term || '%'
                  or a.customer_email ilike '%' || v_term || '%')
           order by a.placed_at desc
           limit greatest(1, least(coalesce(p_limit, 100), 500))) a;
  return v_result;
end;
$$;
revoke execute on function public.admin_all_orders(text, text, text, boolean, integer) from public, anon;
grant execute on function public.admin_all_orders(text, text, text, boolean, integer) to authenticated;

-- Dashboard counts by shared status, both kinds (open orders only).
create function public.admin_order_counts()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if not public.has_role('order_operator') then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'by_status', coalesce(jsonb_object_agg(x.shared_status, x.n), '{}'::jsonb),
    'needs_attention', (select count(*) from public.orders where needs_attention is not null))
    into v_result
    from (select shared_status, count(*) as n from (
            select public.shared_order_status(o.status, null, false) as shared_status from public.orders o
            union all
            select public.shared_order_status(null, s.fulfilment_status, s.status = 'voided') from public.offline_sales s
          ) u group by shared_status) x;
  return v_result;
end;
$$;
revoke execute on function public.admin_order_counts() from public, anon;
grant execute on function public.admin_order_counts() to authenticated;
