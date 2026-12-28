-- Action permissions for finance and team management, and editable product costs.
--
-- Extends the existing roles; it does not replace them. A role is still what a
-- person is given. role_permissions says which actions a role allows and
-- has_permission() is the one check. super_admin holds every permission, as it
-- already holds every role; anything not listed is refused.
--
-- finance_operator becomes a read-only finance role: reports, costs, expenses
-- and receipts, no changes. The other modules keep their has_role() checks,
-- which already separate reading (policies) from changing (functions).
--
-- Replaces has_finance_access(), which allowed viewing and every change alike.

-- ---------------------------------------------------------------------------
-- 1. Permissions
-- ---------------------------------------------------------------------------
create table public.role_permissions (
  role public.app_role not null,
  permission text not null check (permission ~ '^[a-z_]+\.[a-z_]+$'),
  primary key (role, permission),
  -- Whoever manages the team can hand out any role, super admin included, so
  -- team permissions stay with super admins.
  constraint role_permissions_team_is_super_admin_only check (permission not like 'team.%')
);
comment on table public.role_permissions is
  'Actions each role allows, checked by has_permission(). super_admin has all of them implicitly. Changed by migration only.';
insert into public.role_permissions (role, permission) values
  ('finance_operator', 'finance_reports.view'),
  ('finance_operator', 'product_costs.view'),
  ('finance_operator', 'expenses.view'),
  ('finance_operator', 'expenses.view_receipts');
-- Super admins only, so not listed: product_costs.create, product_costs.edit,
-- product_costs.backfill, expenses.create, expenses.edit, expenses.archive,
-- team.view, team.invite, team.change_roles, team.suspend.

alter table public.role_permissions enable row level security;
create policy role_permissions_read on public.role_permissions
  for select to authenticated using (public.is_staff());
-- API grants as for every table; there is no write policy, so the API cannot change permissions.
grant select, insert, update, delete on public.role_permissions to anon, authenticated, service_role;
create trigger role_permissions_audit after insert or update or delete on public.role_permissions
  for each row execute function public.audit_row_change();

create function public.has_permission(p_permission text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.user_roles ur
     where ur.user_id = auth.uid()
       and (ur.role = 'super_admin'
            or exists (select 1 from public.role_permissions rp
                        where rp.role = ur.role and rp.permission = p_permission))
  ) and not public.is_suspended(auth.uid());
$$;
revoke execute on function public.has_permission(text) from public, anon;
grant execute on function public.has_permission(text) to authenticated;

-- For the screens only (super admins need no list); every action is checked again.
create function public.my_permissions()
returns setof text
language sql
stable
security definer
set search_path = ''
as $$
  select distinct rp.permission
    from public.user_roles ur join public.role_permissions rp on rp.role = ur.role
   where ur.user_id = auth.uid() and not public.is_suspended(auth.uid());
$$;
revoke execute on function public.my_permissions() from public, anon;
grant execute on function public.my_permissions() to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Reading: tables and private receipts
-- ---------------------------------------------------------------------------
alter policy product_costs_finance_read on public.product_costs
  using (public.has_permission('product_costs.view'));
alter policy sale_line_costs_finance_read on public.sale_line_costs
  using (public.has_permission('product_costs.view'));
alter policy expense_categories_finance_read on public.expense_categories
  using (public.has_permission('expenses.view'));
alter policy expenses_finance_read on public.expenses
  using (public.has_permission('expenses.view'));
alter policy expense_receipts_read on storage.objects
  using (bucket_id = 'expense-receipts' and public.has_permission('expenses.view_receipts'));
alter policy expense_receipts_insert on storage.objects
  with check (bucket_id = 'expense-receipts'
              and (public.has_permission('expenses.create') or public.has_permission('expenses.edit')));
alter policy expense_receipts_delete on storage.objects
  using (bucket_id = 'expense-receipts' and public.has_permission('expenses.edit'));

-- ---------------------------------------------------------------------------
-- 3. Actions: swap only the access check of each function, leaving the rest of
--    its body exactly as it is. Stops the migration if a check is not found.
-- ---------------------------------------------------------------------------
do $$
declare
  v_finance constant text := 'if not public.has_finance_access() then';
  v_team constant text := 'perform public.require_super_admin();';
  v_fn record;
  v_def text;
  v_new text;
begin
  for v_fn in
    select * from (values
      ('public.admin_finance_report(date,date,text,text,text)', v_finance, $q$'finance_reports.view'$q$),
      ('public.admin_backfill_sale_costs()', v_finance, $q$'product_costs.backfill'$q$),
      ('public.admin_save_expense(jsonb)', v_finance,
       $q$case when v_id is null then 'expenses.create' else 'expenses.edit' end$q$),
      ('public.admin_archive_expense(uuid,text)', v_finance, $q$'expenses.archive'$q$),
      ('public.admin_list_staff()', v_team, $q$'team.view'$q$),
      ('public.admin_invite_staff(text,text[])', v_team, $q$'team.invite'$q$),
      ('public.admin_revoke_staff_invitation(uuid)', v_team, $q$'team.invite'$q$),
      ('public.admin_set_staff_roles(uuid,text[],text)', v_team, $q$'team.change_roles'$q$),
      ('public.admin_suspend_staff(uuid,text)', v_team, $q$'team.suspend'$q$),
      ('public.admin_reinstate_staff(uuid,text)', v_team, $q$'team.suspend'$q$)
    ) t(signature, old_check, permission)
  loop
    v_def := pg_get_functiondef(v_fn.signature::regprocedure);
    v_new := replace(v_def, v_fn.old_check,
      'if not public.has_permission(' || v_fn.permission || ') then'
      || case when v_fn.old_check = v_team then
           $q$ raise exception 'Only a super admin can manage the team' using errcode = '42501'; end if;$q$
         else '' end);
    if v_new = v_def then
      raise exception 'Access check not found in %', v_fn.signature;
    end if;
    execute v_new;
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Product costs: record (no p_id) or edit (p_id)
--
-- An edit changes this record only. sale_line_costs holds its own copy of each
-- sold line's cost and is never touched here, so past profit stays as reported.
-- Recording a second cost for the same product, variant and date used to
-- overwrite the first; it is now refused, because that is an edit.
-- ---------------------------------------------------------------------------
drop function public.admin_save_product_cost(uuid, text, bigint, date, boolean, text);
create function public.admin_save_product_cost(
  p_product_id uuid, p_option_value text, p_unit_cost_kobo bigint, p_effective_from date,
  p_is_estimate boolean, p_note text default null, p_id uuid default null, p_reason text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_before public.product_costs;
  v_after public.product_costs;
  v_value text := coalesce(trim(p_option_value), '');
  v_note text := nullif(trim(coalesce(p_note, '')), '');
begin
  if not public.has_permission(case when p_id is null then 'product_costs.create' else 'product_costs.edit' end) then
    raise exception 'Not authorised' using errcode = '42501';
  end if;
  if not exists (select 1 from public.products where id = p_product_id) then
    raise exception 'Choose a product';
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

  begin
    if p_id is null then
      insert into public.product_costs (product_id, option_value, unit_cost_kobo, effective_from, is_estimate, note, created_by)
      values (p_product_id, v_value, p_unit_cost_kobo, p_effective_from, coalesce(p_is_estimate, false), v_note, auth.uid())
      returning * into v_after;
    else
      select * into v_before from public.product_costs where id = p_id for update;
      if not found then
        raise exception 'Unknown product cost';
      end if;
      update public.product_costs set
        product_id = p_product_id, option_value = v_value, unit_cost_kobo = p_unit_cost_kobo,
        effective_from = p_effective_from, is_estimate = coalesce(p_is_estimate, false), note = v_note
      where id = p_id returning * into v_after;
      if v_after = v_before then
        raise exception 'Nothing to change';
      end if;
    end if;
  exception when unique_violation then
    raise exception 'A cost for this product, variant and date is already on record. Edit that one instead.';
  end;

  perform public.write_audit(
    case when p_id is null then 'product_cost_created' else 'product_cost_updated' end,
    'product_costs', v_after.id::text,
    case when p_id is not null then
      to_jsonb(v_before) || jsonb_build_object('name', (select name from public.products where id = v_before.product_id)) end,
    to_jsonb(v_after) || jsonb_build_object('name', (select name from public.products where id = v_after.product_id)),
    nullif(trim(coalesce(p_reason, '')), ''));
  return v_after.id;
end;
$$;
revoke execute on function public.admin_save_product_cost(uuid, text, bigint, date, boolean, text, uuid, text) from public, anon;
grant execute on function public.admin_save_product_cost(uuid, text, bigint, date, boolean, text, uuid, text) to authenticated;

-- ---------------------------------------------------------------------------
-- 5. Retire the all-or-nothing check. Fails here if anything still uses it in a policy.
-- ---------------------------------------------------------------------------
drop function public.has_finance_access();
update public.app_settings
   set description = 'No longer used: finance access comes from role_permissions since 2026-12-28.'
 where key = 'finance_reports_for_finance_operators';
