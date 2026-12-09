-- One-off, Agoyin project wvuhqfafhytcdixvjzwy ONLY (owner-approved 2026-12-09).
-- Converts the former development project into production by removing every
-- test/operational record. Keeps the schema and all business configuration:
-- catalogue, prices, bundles, options, wholesale tiers, delivery, inventory
-- locations and thresholds, commission rules, affiliate levels, settings and
-- their audit history, and the owner's super admin account.
-- Backup taken first, kept by the owner outside the repository (verified by restore).
-- Runs as one transaction: any failed guard or statement undoes everything.
begin;

-- Guards: this must be the Agoyin database with exactly one super admin.
do $$
begin
  if (select count(*) from public.products) <> 8
     or (select count(*) from public.user_roles where role = 'super_admin') <> 1
     or (select count(*) from auth.users) > 5 then
    raise exception 'Guard failed: not the expected Agoyin database state; nothing changed';
  end if;
end $$;

-- Operational data. No CASCADE: if anything outside this list referenced these
-- tables, the statement would fail instead of silently emptying it.
-- RESTART IDENTITY resets the id counters of these tables.
truncate table
  public.orders, public.order_items, public.order_status_history, public.order_attributions,
  public.payments, public.payment_events, public.stock_reservations, public.inventory_movements,
  public.offline_sales, public.offline_sale_items, public.offline_sale_payments,
  public.offline_sale_refunds, public.offline_sale_returns,
  public.affiliate_profiles, public.affiliate_level_history, public.referral_codes,
  public.attribution_events, public.customer_attributions, public.commission_ledger,
  public.withdrawal_requests, public.withdrawal_payouts,
  public.business_applications, public.business_profiles, public.business_quotes,
  public.notification_events, public.carts, public.unfulfilled_purchase_attempts,
  public.marketing_subscriptions, public.marketing_subscription_events, public.consent_records,
  public.rate_limit_counters, public.pod_restrictions, public.pod_restriction_events,
  public.reviews, public.review_moderation_events, public.staff_invitations, public.staff_suspensions
  restart identity;

-- Human-readable numbers start again at AGY-100001 / the first offline sale / quote.
alter sequence public.order_number_seq restart;
alter sequence public.offline_sale_number_seq restart;
alter sequence public.business_quote_number_seq restart;

-- Test accounts (everyone except the owner's super admin). Profiles and roles
-- cascade; their sign-in sessions go with them.
delete from auth.refresh_tokens
 where user_id not in (select user_id::text from public.user_roles where role = 'super_admin');
delete from auth.users
 where id not in (select user_id from public.user_roles where role = 'super_admin');

-- Audit history of the removed operational records. Configuration history
-- (products, prices, delivery, commission rules, wholesale, settings, the super
-- admin grant) is kept. The append-only guard is lifted for this statement only.
alter table public.admin_audit_log disable trigger admin_audit_log_append_only;
delete from public.admin_audit_log
 where entity_type in ('orders', 'offline_sales', 'inventory_movements', 'affiliate_profiles',
                       'business_applications', 'business_profiles', 'referral_codes');
alter table public.admin_audit_log enable trigger admin_audit_log_append_only;

-- Scheduler run log (test-period history only; the jobs themselves are kept).
delete from cron.job_run_details;

-- The cleanup itself is recorded.
insert into public.admin_audit_log (actor_id, action, entity_type, entity_id, before_data, after_data, reason)
values (null, 'production_cleanup', 'database', 'wvuhqfafhytcdixvjzwy', null,
        jsonb_build_object('kept', 'schema, catalogue, prices, bundles, options, wholesale tiers, delivery, inventory locations, commission rules, settings, owner super admin'),
        'Pre-launch: test and operational records removed before production use (owner approval 2026-12-09)');

-- Verification (runs inside the transaction, before commit).
select
  (select count(*) from public.orders) orders,
  (select count(*) from public.payments) payments,
  (select count(*) from public.payment_events) webhook_events,
  (select count(*) from public.inventory_movements) stock_movements,
  (select count(*) from public.stock_reservations) reservations,
  (select count(*) from public.offline_sales) offline_sales,
  (select count(*) from public.affiliate_profiles) affiliates,
  (select count(*) from public.commission_ledger) commissions,
  (select count(*) from public.business_applications) business_apps,
  (select count(*) from public.notification_events) emails,
  (select count(*) from public.carts) carts,
  (select count(*) from auth.users) users,
  (select count(*) from public.user_roles) roles,
  (select count(*) from public.profiles) profiles,
  (select count(*) from public.admin_audit_log) audit_rows,
  (select count(*) from public.products) products,
  (select count(*) from public.bundle_components) bundle_parts,
  (select count(*) from public.product_option_values) option_values,
  (select count(*) from public.wholesale_tiers) wholesale_tiers,
  (select count(*) from public.delivery_destinations) delivery_destinations,
  (select count(*) from public.delivery_rate_bands) rate_bands,
  (select count(*) from public.commission_rules) commission_rules,
  (select count(*) from public.inventory_locations) locations,
  (select count(*) from public.app_settings) settings,
  (select case when is_called then last_value + 1 else last_value end from public.order_number_seq) next_order_number;

commit;
