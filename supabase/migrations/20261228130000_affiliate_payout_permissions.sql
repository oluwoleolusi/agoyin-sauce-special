-- Reviewing affiliate withdrawals and recording payouts become super admin only
-- (owner decision, 2026-12-28). Two separate permissions, so either can be given
-- to a role later with one role_permissions row. No row now: super admins only.
--
-- Swaps only the access check of each function; no records are touched and the
-- audit logging in and behind them stays as it is. Reading is unchanged.
do $$
declare
  v_old constant text := $q$if not public.has_role('finance_operator') then$q$;
  v_fn record;
  v_def text;
  v_new text;
begin
  for v_fn in
    select * from (values
      ('public.admin_review_withdrawal(uuid,boolean,text)', 'affiliate_withdrawals.review'),
      ('public.admin_record_payout(uuid,text,text)', 'affiliate_payouts.record')
    ) t(signature, permission)
  loop
    v_def := pg_get_functiondef(v_fn.signature::regprocedure);
    v_new := replace(v_def, v_old, format('if not public.has_permission(%L) then', v_fn.permission));
    if v_new = v_def then
      raise exception 'Access check not found in %', v_fn.signature;
    end if;
    execute v_new;
  end loop;
end;
$$;
