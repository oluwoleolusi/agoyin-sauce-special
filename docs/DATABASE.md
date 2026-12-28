# Database

PostgreSQL on Supabase. All schema changes are SQL migrations in `supabase/migrations/`, applied in filename order. **Status:** the migrations have been executed and tested against PGlite, an in-memory build of PostgreSQL, with a stand-in for Supabase's `auth`/`storage` schemas and roles (`supabase/tests/helpers/supabase-shim.sql`). On 2026-11-29 all 12 migrations were applied to the **development** project `agoyin-sauce-special-dev` (`wvuhqfafhytcdixvjzwy`, PostgreSQL 17.12). Its schema matches a PGlite build of the same files object for object (see SUPABASE_READINESS_AUDIT.md §11). No production project exists.

## Conventions

| Rule                | How it is applied                                                                                                                                                                                                                                                                                                                                                                                                |
| ------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Money               | `bigint` kobo, columns suffixed `_kobo` (₦1 = 100 kobo). UI formats via `src/lib/money.ts`.                                                                                                                                                                                                                                                                                                                      |
| Time                | `timestamptz` (UTC). Displayed in Africa/Lagos (`src/lib/dates.ts`).                                                                                                                                                                                                                                                                                                                                             |
| Ledgers and history | Append-only. A `prevent_mutation()` trigger blocks `UPDATE`/`DELETE`. Corrections are new rows.                                                                                                                                                                                                                                                                                                                  |
| Snapshots           | Orders copy product name, SKU, unit price, quantity, discounts, lead time, commission rule and attribution at creation.                                                                                                                                                                                                                                                                                          |
| Trusted logic       | `SECURITY DEFINER` functions with `search_path = ''` and fully qualified names.                                                                                                                                                                                                                                                                                                                                  |
| Function access     | New functions are executable by `PUBLIC` (PostgreSQL default), so internal and service-only functions are explicitly revoked (27 statements). Revoking from `PUBLIC` also removes `authenticated`, so any function meant for signed-in users needs an explicit grant (as in `20261129120000`). A test asserts this for `create_order` only.                                                                      |
| Table access        | The hosted project gives the API roles **no** table privileges by default (Data API auto-exposure off). `20261129120000_api_table_grants.sql` grants `select, insert, update, delete` (not `truncate`) on all public tables to `anon`, `authenticated` and `service_role`; RLS decides rows. **New tables need their own grants.** A test enforces this, and the PGlite stand-in reproduces the hosted defaults. |
| RLS                 | Enabled on every table in `public`. A test fails if any table lacks it.                                                                                                                                                                                                                                                                                                                                          |
| Configurable rules  | `app_settings` (with `approval_status`), zone and rate tables, and commission rules. Each carries an approval flag where the owner has not confirmed the value.                                                                                                                                                                                                                                                  |

## Migrations

| File                                                       | Contents                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ---------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `…120000_foundation.sql`                                   | Helpers, `profiles` (auto-created per auth user), `app_role` + `user_roles`, `has_role()`/`is_staff()`/`my_roles()`, `app_settings`, `admin_audit_log` and generic audit trigger, `normalise_ng_phone()`                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `…120100_catalogue.sql`                                    | `product_categories`, `products` (kinds: `standard`, `bundle`, `custom_litre`; `pod_allowed`), `product_images`, `bundle_components`, `product_options` + `product_option_values` (e.g. bean type), `product-images` storage bucket and policies                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `…120200_inventory.sql`                                    | `inventory_locations`, `inventory_movements` (ledger), `stock_reservations`, `available_stock()`, `inventory_levels` view, `release_expired_reservations()`, `admin_adjust_stock()`                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `…120300_delivery_pod.sql`                                 | Rate tables: `delivery_zones` (categories), `delivery_destinations`, `delivery_services`, versioned `delivery_rate_bands`, `delivery_method_overrides`, `delivery_area_overrides`; `delivery_methods_for()`, `list_delivery_options()`, `admin_set_rate_band()`, `admin_remove_rate_band()`; `pod_restrictions` and events, `admin_set_pod_restriction()`, `pod_eligibility()`                                                                                                                                                                                                                                                                                   |
| `…120400_orders_payments.sql`                              | `orders` (incl. `waybill_terminal`), `order_items` (immutable; `selected_options` snapshot), `order_status_history`, `payments`, `payment_events`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| `…120500_affiliate.sql`                                    | `affiliate_levels`, `affiliate_profiles`, `affiliate_level_history`, `referral_codes`, `attribution_events`, `customer_attributions`, `order_attributions` (immutable), `commission_rules`, `commission_ledger` (structure only), `admin_create_affiliate()`                                                                                                                                                                                                                                                                                                                                                                                                     |
| `…120600_reviews_consent_notifications.sql`                | `reviews` (verified-purchase insert policy) and moderation events, `consent_records`, `record_consent()`, `marketing_subscriptions`, `notification_templates`, `notification_events` (outbox)                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `…120700_checkout_functions.sql`                           | `price_line()`, `compute_quote()`, `quote_order()`, `capture_referral()`, `attribute_order()`, `create_order()`, payment functions, `get_order_summary()`, `order_id_for_token()`, `admin_update_order_status()`, `admin_record_pod_collection()`                                                                                                                                                                                                                                                                                                                                                                                                                |
| `…120800_initial_business_data.sql`                        | Settings, locations, categories, the 8 products (Kitchen Power is the by-the-litre product), confirmed bundle contents, bean-type options, product images (site-relative paths into `public/products/`), delivery zones/rates/overrides with methods and timings, affiliate levels, commission rules. This is a data migration, so hosted projects receive it through `db push`.                                                                                                                                                                                                                                                                                 |
| `…120900_public_stock_status.sql`                          | `public_stock_status()`: in-stock yes/no only, no quantities                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `20261206120000_affiliate_onboarding.sql` (Phase 2)        | `affiliate_status` + `rejected`; application and review columns on `affiliate_profiles`; `apply_as_affiliate()`, `admin_review_affiliate()`, `admin_set_affiliate_status()`, `admin_list_affiliates()`, internal `generate_referral_code()` and `normalise_referral_code()`. Applied to the development project 2026-12-07.                                                                                                                                                                                                                                                                                                                                      |
| `20261207120000_commission_lifecycle.sql` (Phase 2)        | `commission_target_bucket()`, `sync_order_commission()` and triggers on `order_items` (insert) and `orders` (status, payment, POD collection); `commission_balances()`, `my_commission_summary()`; `withdrawal_requests`, `withdrawal_payouts` (append-only); `request_withdrawal()`, `cancel_my_withdrawal()`, `admin_review_withdrawal()`, `admin_record_payout()`; settings `affiliate_withdrawals_enabled` (false) and `affiliate_withdrawal_minimum_kobo` (unset); `admin_list_affiliates()` gains balances. Applied to dev 2026-12-07.                                                                                                                     |
| `20261207130000_marketing_subscriptions.sql`               | `marketing_subscriptions.consent_version`; append-only `marketing_subscription_events` with its logging trigger; internal `set_marketing_email()`; public `subscribe_marketing_email()`; `set_my_marketing_email()` and `unsubscribe_marketing()` rewritten on top of it; `admin_unsubscribe_marketing()`; trigger on `auth.users` for registration opt-in and guest-row linking; `marketing_email_allowed()`; `claim_notification_events()` skips marketing events for non-subscribers. Applied to dev 2026-12-07.                                                                                                                                              |
| `20261208120000_affiliate_operations.sql` (Phase 2)        | `my_affiliate_dashboard()`; `admin_commission_ledger()`, `admin_commission_order()` (finance or super admin); `admin_adjust_commission()` (super admin); internal `commission_line_bucket()`, `affiliate_order_stage()`; `rate_limit_counters` with `request_ip()` and `rate_limit_exceeded()`; rate limits added to `subscribe_marketing_email()`, `capture_referral()` and `quote_order()` (now volatile); affiliates lose direct read of `order_attributions`; Kitchen Power description without repeated conditions. Applied to dev 2026-12-08.                                                                                                              |
| `20261208130000_rate_limit_grants.sql`                     | Table grants on `rate_limit_counters` per project convention (RLS with no policies keeps it private). Applied to dev 2026-12-08.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `20261209120000_admin_settings_audit.sql`                  | `app_settings_guard` trigger (`guard_app_setting_change()`): API callers cannot change approval status or undecided rules, and values are validated; `admin_audit_feed()` and `admin_audit_actors()` for finance and super admins. Applied to dev 2026-12-09.                                                                                                                                                                                                                                                                                                                                                                                                    |
| `20261210120000_admin_delivery_preview.sql`                | `admin_delivery_preview(state, area, weight)`: order operators see exactly what `delivery_methods_for()` offers at checkout. Read-only. Applied to dev 2026-12-10.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| `20261211120000_affiliate_level_progression.sql` (Phase 2) | `affiliate_qualifying_sales()`, `evaluate_affiliate_level()` (trigger on order changes; off by setting), `my_affiliate_level_progress()`, `admin_affiliate_level_progress()`, `admin_set_affiliate_level()`, `admin_evaluate_affiliate_levels()`; settings guard locks the two new settings. Applied to dev 2026-12-11.                                                                                                                                                                                                                                                                                                                                          |
| `20261211130000_wholesale.sql` (Phase 3)                   | `business_applications`, `business_profiles`, `wholesale_categories`, `wholesale_tiers`, `business_quotes` (+ `orders.business_quote_id`); `price_line()` with tier quantity; `compute_quote()`/`create_order()` with `pricing_context` and `quote_id`; `apply_for_business()`, `my_business()`, `admin_list_business_applications()`, `admin_review_business_application()`, `admin_set_business_status()`, `admin_set_wholesale_category()`, `request_business_quote()`, `decide_business_quote()`, `admin_answer_business_quote()`, `admin_close_business_quote()`; locked setting `wholesale_affiliate_commission_enabled` (off). Applied to dev 2026-12-11. |
| `…20261129120000_api_table_grants.sql`                     | Table and sequence privileges for `anon`, `authenticated`, `service_role`; `EXECUTE` for `authenticated` on `set_my_marketing_email` and `admin_bundle_availability` (added after the first real push showed they were missing).                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `…20261129130000_business_order_notifications.sql`         | `business_notification_email` setting; `order_details_for_notification` now includes the customer email, phone and delivery notes; trigger that queues `business_new_order`. Applied to the dev project.                                                                                                                                                                                                                                                                                                                                                                                                                                                         |

## Entity overview

```
auth.users ─┬─ profiles
            ├─ user_roles (staff)
            ├─ affiliate_profiles ── referral_codes
            │        └─ affiliate_level_history
            └─ orders (customer_id nullable: guest checkout)

product_categories ── products ─┬─ product_images
                                ├─ product_options ── product_option_values
                                ├─ bundle_components (bundle → component)
                                ├─ commission_rules (per affiliate level)
                                └─ inventory_movements / stock_reservations ── inventory_locations

delivery_zones (category) ─┬─ delivery_destinations (state → category)
                           ├─ delivery_services (doorstep / waybill) ── delivery_rate_bands (weight → fee, versioned)
                           └─ delivery_area_overrides (state + area → category / quote / unavailable)
delivery_method_overrides (state or area: method on/off)

orders ─┬─ order_items (snapshot, immutable) ── reviews ── review_moderation_events
        ├─ order_status_history (append-only)
        ├─ payments (attempts) ··· payment_events (webhook log, by reference)
        ├─ order_attributions (immutable snapshot) ── affiliate_profiles
        ├─ stock_reservations / inventory_movements
        └─ notification_events (outbox)

customer_attributions (first touch per visitor and/or customer) ── attribution_events (audit)
pod_restrictions ── pod_restriction_events      admin_audit_log      app_settings
consent_records      marketing_subscriptions    commission_ledger (Phase 2)
```

## Key rules implemented in SQL

### Pricing (`compute_quote`, `price_line`)

- Only `product_id`, `quantity` and `options` are read from the client. Prices come from `products.unit_price_kobo`.
- **Options:** every required option (e.g. `bean_type` on the two bean bundles) must have an active value. Unknown options or values are rejected (`option_required` / `invalid_option`). The chosen values are returned on the line and snapshotted in `order_items.selected_options`. The same product may appear on several lines only with different options.
- Quantity must be a JSON integer, at least `min_quantity`, on the `quantity_step` grid and at most `max_quantity`. Custom sauce is `min_quantity = 4`, `step = 1`, so fewer than 4 litres or any fraction is rejected.
- `price_line()` takes a pricing context. Only `retail` exists. Wholesale tiers (Phase 3) add a branch here, and `order_items.price_source` records which one was used.
- `total_kobo = subtotal − discount + delivery` is enforced by a check constraint on `orders`.

### Delivery rate tables (`delivery_methods_for`)

| Table                       | Holds                                                                                                                                                                                                    |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `delivery_zones`            | Pricing categories (Lagos, Standard / Longer / Longest distance): active flag, POD switch, approval flag, stock location                                                                                 |
| `delivery_destinations`     | One row per state and the FCT: its category, approximate road km (reference only), `proposed`/`approved` classification, and an optional per-state POD switch (`pod_enabled`, null = use the category's) |
| `delivery_services`         | Methods per category (`doorstep`, `waybill`): enabled flag, transit time, optional maximum weight                                                                                                        |
| `delivery_rate_bands`       | Versioned fees per service by weight: up to `max_weight_grams` (null = any weight above the other bands)                                                                                                 |
| `delivery_method_overrides` | Turns a method on or off for a whole state (`area_key = ''`) or one area                                                                                                                                 |
| `delivery_area_overrides`   | Area exceptions, e.g. Mowe and Redemption Camp priced as Lagos; or quote-only / unavailable                                                                                                              |

How a destination is resolved:

1. An area override for (state, normalised area) wins. `quote_required` and `unavailable` return no methods. `serviceable` uses its category, plus an optional fixed fee.
2. Otherwise the state's active `delivery_destinations` row gives the category.
3. For each service in the category that is enabled (area override, then state override, then the service flag):
   - a weight above the service maximum is `quote_required` / `over_max_weight`;
   - no current band is `no_rate`;
   - an unknown weight is priced only by a single all-weights band, otherwise `weight_unknown`;
   - otherwise the fee is the smallest band at or above the weight, falling back to the open band.

No method means the destination is not priced online; a state is never assumed to be serviceable.

`compute_quote`:

- returns every method as `delivery_methods`;
- uses `delivery.method` when given; picks the only priced method automatically; asks for a choice (`delivery_method_required`) when there are several;
- rejects a method that is not offered (`invalid_delivery_method`).

The estimated weight (`estimated_weight_grams()`: stated product weights; bundles from components; packaging ignored) is returned and stored in the order's delivery snapshot.

Fees change only through `admin_set_rate_band` / `admin_remove_rate_band` (order operators, with a reason). Old rows are closed, never edited.

`create_order` requires `delivery.waybill_terminal` for waybill orders.

**Shipped configuration:**

- Lagos (one ₦5,000 band, doorstep, 24–48 hours) and Mowe / Redemption Camp priced as Lagos.
- Interstate waybill fees (approved), by estimated weight: up to 2 kg, above 2 kg up to 5 kg, above 5 kg up to 8 kg, with a service maximum of 8 kg (above it, a manual quote):
  - Standard ₦4,000 / ₦5,000 / ₦7,000;
  - Longer ₦5,000 / ₦6,000 / ₦8,000;
  - Longest ₦8,000 / ₦10,000 / ₦12,000.
- State assignments: all approved (the FCT is in Standard). No category or area exception has `requires_confirmation` set.
- Product weights: 800g sauce 800 g, beans 3,000 g, oil 1,000 g per litre, Kitchen Power 1,000 g per litre; bundles are the sum of their components.
- **Abuja** has no pricing category of its own. Its POD is a state-level switch (`delivery_destinations.pod_enabled = false`), and its methods are changed with `delivery_method_overrides`.
- Doorstep delivery is set up but disabled outside Lagos.

### Pay on Delivery (`pod_eligibility`)

POD depends on the destination (owner-confirmed) and is the same for guests and signed-in customers. It is refused when:

- POD is not enabled for the destination. An area exception (e.g. Mowe) uses its own setting, else its category's. Otherwise the state's own switch is used (e.g. Abuja), else the category's;
- any product in the order has `pod_allowed = false` (Kitchen Power: online payment only, owner decision);
- `pod_restriction_matching` is `account` and the signed-in account is restricted;
- `pod_restriction_matching` is `account_or_phone` and the account or the order's normalised phone is restricted.

The default `not_enforced` means restrictions are recorded but block nothing until the owner decides (OWNER_DECISIONS_REQUIRED.md R2).

Restrictions and reinstatements are recorded with actor, time, reason and previous/new state.

### Stock (component-based bundles)

- The 800g sauce, beans and oil have `track_inventory = true`. Kitchen Power is made to order and is not tracked.
- **Bundles cannot hold stock** (`products_bundle_no_own_stock`). `order_stock_requirements(lines)` turns quote lines into per-product requirements: tracked products directly, plus each bundle's components × bundle quantity, summed.
- Every stock check, lock, reservation and deduction uses `order_stock_requirements`, so selling a bundle draws down its components, and selling a component reduces what bundles can be sold.
- `create_order` takes a per-product/location advisory lock (in product-id order), re-checks availability and inserts reservations in the same transaction, so concurrent orders cannot oversell.
- **Online payment:** reservations expire after `checkout_reservation_minutes` (60, owner-approved). When payment is verified the hold loses its expiry; stock is committed (an `order_commit` movement) only once staff choose the supplying Lagos place and it has the stock (migration `20261213150000`; until then the order is flagged `location_needed`). A late payment is committed if stock allows; otherwise the order is flagged `stock_shortfall`.
- **POD:** reservations do not expire and are committed at `dispatched`.
- **Cancelling or refunding before dispatch** releases reservations and returns committed stock.
- `public_stock_status()` reports bundles as in stock only if every tracked component is available. `admin_bundle_availability()` gives staff the sellable count and the limiting item.

### Offline sales and stock thresholds (`20261212140000`)

Applied to the development project only (dry run clean; additive: new types, tables, a nullable `inventory_movements.offline_sale_id`, new functions, and an extra guard in `admin_adjust_stock`).

- **Offline sales** (`offline_sales`, `offline_sale_items`, `offline_sale_returns`) record sales made outside the website: channel, payment method and status (paid, part paid with amount, unpaid), optional customer, note, `sold_at` (when it happened, may be in the past, never the future) and `created_at`/`recorded_by` (when and by whom it was entered). Reference `OFS-100001…`; an `idempotency_key` makes a resubmitted form return the same sale.
- **Same stock mechanism as orders:** `admin_record_offline_sale` expands lines with `order_stock_requirements` (bundles → components; untracked products such as Kitchen Power move nothing), takes the same per-product/location advisory lock in product-id order, checks `available_stock` (on hand minus active reservations) and writes `offline_sale` movements to `inventory_movements`, linked by `offline_sale_id`, in the same transaction as the sale. Insufficient stock refuses the whole sale. Stock never goes negative.
- **Nothing is deleted:** sales cannot be deleted; lines and returns are append-only. Returns (`admin_return_offline_sale_item`) record quantity, refund and reason, and put stock back (`offline_sale_return`) unless written off. A void (`admin_void_offline_sale`, reason required) marks the sale voided and reverses each of its movements exactly; a sale with returns cannot be voided. `admin_correct_offline_sale` changes details only (not products, quantities or prices: void and re-record), with a reason; before/after go to `admin_audit_log` (entity `offline_sales`).
- `admin_adjust_stock` refuses the offline-sale movement reasons, so they can only come from these functions.
- **Access:** `order_operator` records, returns, corrects and voids; `order_operator` and `finance_operator` can read. No write policies: all changes go through the functions.
- **Thresholds** (`inventory_thresholds`): per product **and location**, stock-tracked products only (Kitchen Power and bundles are refused). `low_stock_level` (low when available ≤ it) and `restock_to_level` (recommended restock = restock_to_level − available). Set or cleared by `catalogue_manager` via `admin_set_stock_threshold`; audited.
- `admin_stock_status()` returns on hand (physical), reserved (held for unpaid and Pay on Delivery orders), available, the threshold, a state (`out_of_stock`, `low`, `healthy`, `no_threshold`, `not_stocked` for a place a product was never stocked and has no threshold) and the recommended restock. Active products and locations only.
- **Locations:** Lagos and Abuja already exist, so sales and thresholds are per location. There are no transfers between locations; moving stock is two adjustments (remove here, add there) until transfers are needed.

### Notifications and marketing consent

- Order and status functions queue `notification_events`: `order_placed`, `payment_confirmed`, `order_dispatched`, `order_delivered`, `order_cancelled`, `order_refunded`. Each has a unique idempotency key, so each is queued at most once.
- A trigger (`notification_events_business_copy`) adds a separate `business_new_order` event for the inbox in the `business_notification_email` setting (default `agoyinsaucespecial@gmail.com`; blank = off): POD orders when placed, online orders when payment is verified.
- `claim_notification_events` (service role) claims a batch (`skip locked`; reclaims stalled events after 10 minutes).
- `complete_notification_event` records the outcome: `sent` / `skipped` / `retry`, with at most 5 attempts before the event is marked `failed`.
- `order_details_for_notification` supplies the email content.
- Marketing: `marketing_subscriptions.unsubscribe_token` is used by the public `unsubscribe_marketing()`. `set_my_marketing_email()` lets a signed-in customer change their own preference.

### Orders and status workflow (`admin_update_order_status`)

| From               | Allowed staff moves                                               |
| ------------------ | ----------------------------------------------------------------- |
| pending_payment    | cancelled                                                         |
| payment_confirmed  | processing, refunded                                              |
| processing         | ready_for_dispatch, cancelled (unpaid only), refunded (paid only) |
| ready_for_dispatch | dispatched, processing, cancelled (unpaid), refunded (paid)       |
| dispatched         | delivered, ready_for_dispatch                                     |
| delivered          | completed (only if paid or POD collected), refunded               |
| completed          | refunded                                                          |

`pending_payment → payment_confirmed` happens only through verified Paystack payment. POD orders start at `processing` with `pod_collection_status = pending`, and `admin_record_pod_collection` marks them paid once cash is collected.

### Payments

- `create_payment_attempt` creates a `payments` row whose amount is the order total from the database.
- `record_payment_event` stores each webhook once (unique `idempotency_key` = `paystack:<event>:<transaction id>`). It returns `new`, `reprocess` (seen but processing never finished) or `duplicate`.
- `apply_paystack_verification` is idempotent. It requires the verified amount to equal the payment amount and the order total, and the currency to be NGN. At most one successful payment per order is allowed (partial unique index). A second success is flagged for staff.

### Referral attribution

- **`capture_referral(code, visitor_id)`:** the public RPC called on landing with `?ref=`.
  - It accepts only active codes of active affiliates. Self-clicks by a signed-in affiliate are ignored.
  - It keeps an unexpired first touch and replaces it only once it has expired. The window comes from the `attribution_window_days` setting.
  - Events are throttled to one per visitor and code per hour.
- **`attribute_order`:** runs inside `create_order`.
  - It picks the earliest unexpired touch from the customer record or the visitor record. Failing that, a valid code typed or stored at checkout counts as a touch at that moment.
  - It writes an immutable `order_attributions` row with the outcome: `attributed`, `rejected_self_referral` (matched by account, email or phone), `rejected_affiliate_inactive` or `rejected_expired`.
  - A visitor first touch is copied to the customer, so later orders by that customer keep the first affiliate even on another device.
- **Commission:** each order item stores `commission_rule_snapshot` (level, per-unit amount, enabled/approval state, estimated amount). **No commission ledger entries are written in Phase 1.** Bundle rules exist with 0 and are disabled; a check constraint stops a rule being enabled until its `approval_status` is `confirmed`.

### Affiliate onboarding (Phase 2, increment 1)

- **Lifecycle:** `pending` (applied) → `active` (approved) or `rejected` (with a reason; may apply again); `active` ⇄ `suspended`; `active`/`suspended` → `terminated` (final). Approval is manual (no owner decision allows automatic approval).
- **Codes:** issued only on approval. The applicant may request one; the admin may override it; otherwise an 8-character code from `ABCDEFGHJKMNPQRSTUVWXYZ23456789` is generated. `referral_codes.code` stays the uniqueness guarantee.
- **Level:** approval records Level 1 ("Registration approved") in `affiliate_level_history`. Progression to Levels 2–3 is a later increment.
- **Attribution:** unchanged. Only active codes of active affiliates are captured; orders that reach a suspended affiliate are recorded as `rejected_affiliate_inactive` and never earn.
- **Access:** applicants read only their own row and codes (RLS); admins use `admin_list_affiliates()`, because auth emails are not readable through the API. Review and status changes are super-admin only and written to `admin_audit_log`.

### Commission lifecycle (Phase 2, increment 2)

- **Source of amounts:** the immutable order snapshots. A line earns only if its order's attribution is `eligible_for_commission` and its `commission_rule_snapshot` is enabled with an estimate above 0, so self-referrals, expired or inactive-affiliate orders, beans (₦0) and bundles (disabled) earn nothing. Current rules and levels are never re-read.
- **Buckets per line:** `pending` (order placed) → `locked` (`payment_status = paid`: Paystack verified or POD cash collected) → `available` (`status = completed` and paid, and for POD `pod_collection_status = collected`); `reversed` from any of them when the order is `cancelled` or `refunded`. Forward-only; `reversed` is final.
- **How:** `sync_order_commission(order)` runs from triggers on `order_items` insert and on changes to `orders.status`, `payment_status` and `pod_collection_status`. Each move is two append-only rows (−from, +to) with idempotency keys `commission:<item>:<bucket>:out|in`, so replays write nothing.
- **POD:** commission stays `pending` through dispatch and delivery until collection is recorded (D58). A failed collection leaves it pending.
- **Refunds:** the order system supports only full refunds; every line is reversed. Lines are separate, so a future partial refund can reverse individual lines.
- **Balances:** `commission_balances()` sums each bucket, minus amounts held by open withdrawal requests. A refund after a payout can make `available` negative; later commission repays it and withdrawals are blocked meanwhile.
- **Withdrawals:** `request_withdrawal()` refuses unless `affiliate_withdrawals_enabled` is true **and** a minimum is set (both owner decisions, A5). A super admin approves or rejects (`admin_review_withdrawal`, permission `affiliate_withdrawals.review`), then records a manual payout (`admin_record_payout`, permission `affiliate_payouts.record`: reference, destination snapshot, actor), which moves the amount from `available` to `withdrawn` once. No bank details are stored on profiles.

### Marketing subscriptions

- **One row per email** in `marketing_subscriptions` (current state, first source, consent wording version, unsubscribe token, linked account). Every subscribe or unsubscribe is also an append-only row in `marketing_subscription_events` (action, source, wording version, detail such as `prechecked` or an admin's reason, actor).
- **Sources:** `homepage`, `footer`, `account`, `registration`, `checkout`, `unsubscribe_link`, `admin`.
- **Guests:** `subscribe_marketing_email(email, source, version)` (anon and signed-in) answers the same for every address, so it reveals nothing about others. An unsubscribed address is subscribed again only by an explicit sign-up.
- **Accounts:** a guest row is linked to the account with the same email (at sign-up, and by any later subscribe). A new account is subscribed only if its sign-up metadata says `marketing_opt_in = true` **and** no row exists for that email, so earlier opt-outs are never overridden.
- **Sending:** `claim_notification_events()` marks queued marketing events for non-subscribers `skipped` (`not_subscribed`) before claiming, so an unsubscribe applies even to queued messages. `send-notifications` still skips all marketing email (not enabled). Transactional email is independent of these preferences.

### Availability models, offline orders, application emails (`20261213120000`, `20261213130000`)

Applied to the development project only (dry runs clean). Additive: new types, columns and functions; two rules were relaxed (no data changed): `inventory_movements.inventory_manual_reason_note` (adjustment notes are optional) and `offline_sale_items (sale_id, product_id)` uniqueness widened to `(sale_id, product_id, option_key)`.

- **`products.availability_model`** (`stock_tracked`, `procure_to_order`, `made_to_order`; null for bundles). Trigger `products_sync_availability` keeps `track_inventory = (availability_model = 'stock_tracked')`, so every stock function keeps reading `track_inventory`. Beans (the product with the `bean_type` option) became `procure_to_order`, Kitchen Power `made_to_order`, the rest `stock_tracked`.
- **Varieties:** `offline_sale_items.selected_options` and `option_key`, filled by `resolve_line_options` with the same rules as checkout (required options, active values). `order_items` already had both. Future variety stock: key the ledger and `order_stock_requirements` by `(product, option_key, location)` and switch Beans back to `stock_tracked`; history already carries the variety.
- **Offline orders:** `offline_sales.fulfilment_status` (`recorded` … `completed`, existing rows `completed`), moved forward only by `admin_set_offline_fulfilment`; `admin_record_offline_payment` adds money received (status follows the amount; overpayment refused). Customer name required by `admin_record_offline_sale` and kept by `admin_correct_offline_sale`. All changes in `admin_audit_log`.
- **Affiliate applications:** `affiliate_profiles.primary_platform`, `primary_platform_other`, `primary_profile_url`, `audience_size`, `promotion_plan`, `additional_channels`, written by `submit_affiliate_application(p)`; `apply_as_affiliate` remains for older clients.
- **Application emails:** triggers on `affiliate_profiles` and `business_applications` call `queue_notification` (idempotency key per event and timestamp) into `notification_events` with a recipient-safe payload. `claim_notification_events` (used by the deployed sender) leaves application events queued; `claim_notification_batch` (used by the updated sender) returns them with their payload.
- **Hardening:** `admin_adjust_stock` and six older staff functions are no longer executable by `anon`.

### Affiliate operations (Phase 2, increment 3)

- **Affiliate dashboard:** `my_affiliate_dashboard()` returns the caller's status, codes, recorded referral visits, credited orders (number, date, stage, per-line commission and bucket), adjustments, balances and whether withdrawals are open. Nothing about the customer.
- **Admin:** `admin_commission_ledger(search, bucket, affiliate, limit)` and `admin_commission_order(order_number)` for finance and super admins. `admin_adjust_commission(affiliate, amount, reason, request_key, order?)` for super admins writes one `adjustment:<key>` ledger row in `available` and an audit entry.
- **Rate limiting:** `rate_limit_exceeded(bucket, subject, max, window)` counts hits per fixed window in `rate_limit_counters` (subject hashed). Callers: newsletter sign-up, referral capture, quote.

### Guest order access

The checkout's random UUID idempotency key doubles as the guest access token, and only its SHA-256 hash is stored. `get_order_summary(order_number, token)` returns a limited view of the order.

### Lagos places, payments, refunds and team (`20261213140000`–`20261213170000`)

- `inventory_locations.region` and `holds_unassigned` (one holder per region: `lagos` = "Lagos (unassigned)"); new `lagos_mainland`, `lagos_island`. Movement reasons `transfer`, `location_correction`.
- `stock_reservations.offline_sale_id` (exactly one of order / offline sale). Helpers `location_on_hand`, `location_allocated`, region-aware `available_stock`, `sale_available_stock`, `stock_lock`. `commit_order_stock` takes stock only at a physical place with stock on hand.
- RPCs: `admin_set_order_location`, `admin_transfer_stock`, `admin_stock_status` (adds region, holds_unassigned, shortfall; states `short`, `unassigned`), `admin_stock_shortfalls`.
- `offline_sale_payments` and `offline_sale_refunds` (append-only; payments can be voided once). `offline_sales.payment_method` nullable; constraint `offline_sales_completed_is_paid`. RPCs: `admin_record_offline_payment` (5 args), `admin_void_offline_payment`, `admin_set_offline_location`, `admin_offline_refund_suggestion`, `admin_return_offline_sale_item` (7 args), `admin_record_offline_refund`, `admin_offline_sales(search, limit, open_only)`.
- `staff_suspensions`, `staff_invitations`; `is_suspended`; `has_role`/`is_staff`/`my_roles` exclude suspended users; trigger `guard_last_super_admin`. RPCs: `admin_list_staff`, `admin_invite_staff`, `admin_revoke_staff_invitation`, `accept_staff_invitations`, `admin_set_staff_roles`, `admin_suspend_staff`, `admin_reinstate_staff`. `claim_events` (old sender) skips `staff_invitation`.

### Lost demand and email pause (`20261213180000`)

- `unfulfilled_purchase_attempts` (grouped stock refusals) and `carts` (browser carts, abandonment snapshot, conversion link). RLS with no policies: API callers see no rows.
- `record_unfulfilled_attempt` (called by `quote_order` and the `create_order` wrapper; never raises), `create_order_core` (the previous `create_order`, internal), `track_cart` and `link_cart_order` (anon + authenticated), `classify_abandoned_carts` (service role, cron), staff RPCs `admin_abandoned_carts`, `admin_abandoned_cart`, `admin_unfulfilled_attempts`, `admin_review_unfulfilled_attempts`, `admin_lost_demand_summary`.
- Settings `abandoned_cart_minutes` (60) and `email_delivery` (`{"paused": …}`); `pause_email_delivery`, `resume_email_delivery`, `email_delivery_status`; `claim_events` claims nothing while paused.

### Role permissions and product cost editing (`20261228120000`)

- `role_permissions (role, permission)` lists the actions each role allows; `has_permission(text)` is the check used by finance policies, receipt storage policies, and finance and team functions. Super admins hold every permission implicitly; anything unlisted is refused; suspended accounts have none. `my_permissions()` feeds the screens only.
- **Adding a permission:** check it with `has_permission('area.action')` in the policy or function, add it to `Permission` in `auth-context.ts`, and insert a `role_permissions` row (in a migration) for each role other than super admin that should have it. No row means super admins only.
- `team.*` cannot be given to another role (table constraint): whoever changes roles could make themselves super admin.
- Other modules still use `has_role()`. `has_finance_access()` is gone and the `finance_reports_for_finance_operators` setting is no longer read.
- `admin_save_product_cost(…, p_id, p_reason)` records a cost, or edits the one given by `p_id`. It never touches `sale_line_costs`, and refuses a second record for the same product, variant and date.

## Planned (not yet in the schema)

| Area        | Planned tables / changes                                                                                                                                                                                        | Phase |
| ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| Wholesale   | `business_profiles`, `business_applications`, `business_approvals`, `wholesale_tiers` (keyed on `products.wholesale_category`, which already exists), `business_quotes`; a `wholesale` branch in `price_line()` | 3     |
| Loyalty     | `loyalty_rules`, `loyalty_ledger`, `store_credit_ledger`, `loyalty_redemptions`, `engagement_reward_submissions`                                                                                                | 4     |
| Ambassador  | `ambassador_periods`, `ambassador_rankings`, `ambassador_appointments`, `ambassador_bonus_ledger`                                                                                                               | 5     |
| Automations | `automation_definitions`, `automation_runs`                                                                                                                                                                     | 6     |

## Migration workflow

```bash
npx supabase migration new <name>       # new file in supabase/migrations
npm run test:db                         # run all DB tests on PGlite (no Docker needed)
# With Docker installed:
npx supabase start && npx supabase db reset
# Hosted project (requires explicit approval for production):
npx supabase link --project-ref <ref>
npx supabase db push
npx supabase gen types typescript --linked > src/types/database.ts
```

Never edit a migration after it has been applied to a shared or hosted database. Add a new migration instead. **All current files are now applied to the development project, so none of them may be edited from now on.** Every change is a new migration.
