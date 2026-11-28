# Database

PostgreSQL on Supabase. All schema changes are SQL migrations in `supabase/migrations/`, applied in filename order. **Status:** the migrations have been executed and tested against PGlite, an in-memory build of PostgreSQL, with a stand-in for Supabase's `auth`/`storage` schemas and roles (`supabase/tests/helpers/supabase-shim.sql`). They have **not** yet been applied to a real Supabase project.

## Conventions

| Rule                | How it is applied                                                                                                                                               |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Money               | `bigint` kobo, columns suffixed `_kobo` (₦1 = 100 kobo). UI formats via `src/lib/money.ts`.                                                                     |
| Time                | `timestamptz` (UTC). Displayed in Africa/Lagos (`src/lib/dates.ts`).                                                                                            |
| Ledgers and history | Append-only. A `prevent_mutation()` trigger blocks `UPDATE`/`DELETE`. Corrections are new rows.                                                                 |
| Snapshots           | Orders copy product name, SKU, unit price, quantity, discounts, lead time, commission rule and attribution at creation.                                         |
| Trusted logic       | `SECURITY DEFINER` functions with `search_path = ''` and fully qualified names.                                                                                 |
| Function access     | Supabase grants `EXECUTE` to `anon`/`authenticated` by default, so internal and service-only functions are explicitly revoked. Tests assert this.               |
| RLS                 | Enabled on every table in `public`. A test fails if any table lacks it.                                                                                         |
| Configurable rules  | `app_settings` (with `approval_status`), zone and rate tables, and commission rules. Each carries an approval flag where the owner has not confirmed the value. |

## Migrations

| File                                        | Contents                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `…120000_foundation.sql`                    | Helpers, `profiles` (auto-created per auth user), `app_role` + `user_roles`, `has_role()`/`is_staff()`/`my_roles()`, `app_settings`, `admin_audit_log` and generic audit trigger, `normalise_ng_phone()`                                                                                                                                                                         |
| `…120100_catalogue.sql`                     | `product_categories`, `products` (kinds: `standard`, `bundle`, `custom_litre`; `pod_allowed`), `product_images`, `bundle_components`, `product_options` + `product_option_values` (e.g. bean type), `product-images` storage bucket and policies                                                                                                                                 |
| `…120200_inventory.sql`                     | `inventory_locations`, `inventory_movements` (ledger), `stock_reservations`, `available_stock()`, `inventory_levels` view, `release_expired_reservations()`, `admin_adjust_stock()`                                                                                                                                                                                              |
| `…120300_delivery_pod.sql`                  | `delivery_zones` (incl. `delivery_method`, transit time), versioned `delivery_rates`, `delivery_area_overrides`, `resolve_delivery()`, `list_delivery_options()`, `admin_set_delivery_rate()`, `pod_restrictions` and events, `admin_set_pod_restriction()`, `pod_eligibility()`                                                                                                 |
| `…120400_orders_payments.sql`               | `orders` (incl. `waybill_terminal`), `order_items` (immutable; `selected_options` snapshot), `order_status_history`, `payments`, `payment_events`                                                                                                                                                                                                                                |
| `…120500_affiliate.sql`                     | `affiliate_levels`, `affiliate_profiles`, `affiliate_level_history`, `referral_codes`, `attribution_events`, `customer_attributions`, `order_attributions` (immutable), `commission_rules`, `commission_ledger` (structure only), `admin_create_affiliate()`                                                                                                                     |
| `…120600_reviews_consent_notifications.sql` | `reviews` (verified-purchase insert policy) and moderation events, `consent_records`, `record_consent()`, `marketing_subscriptions`, `notification_templates`, `notification_events` (outbox)                                                                                                                                                                                    |
| `…120700_checkout_functions.sql`            | `price_line()`, `compute_quote()`, `quote_order()`, `capture_referral()`, `attribute_order()`, `create_order()`, payment functions, `get_order_summary()`, `order_id_for_token()`, `admin_update_order_status()`, `admin_record_pod_collection()`                                                                                                                                |
| `…120800_initial_business_data.sql`         | Settings, locations, categories, the 8 products (Kitchen Power is the by-the-litre product), confirmed bundle contents, bean-type options, product images (site-relative paths into `public/products/`), delivery zones/rates/overrides with methods and timings, affiliate levels, commission rules. This is a data migration, so hosted projects receive it through `db push`. |
| `…120900_public_stock_status.sql`           | `public_stock_status()`: in-stock yes/no only, no quantities                                                                                                                                                                                                                                                                                                                     |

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

delivery_zones ─┬─ delivery_rates (versioned; one current per zone)
                └─ delivery_area_overrides (state + area → zone / quote / unavailable)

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

### Delivery (`resolve_delivery`)

1. An area override for (state, normalised area) wins: `serviceable` uses its zone (plus an optional fee override), while `quote_required` and `unavailable` block online checkout.
2. Otherwise the first active zone whose `states` contains the state is used.
3. Otherwise the result is `quote_required`. A state is never assumed to be serviceable.

The fee is the zone's current `delivery_rates` row. Rate changes close the old row and open a new one, so history is kept.

The result also carries the zone's `delivery_method` (`doorstep` or `waybill`) and typical transit time. `create_order` requires `delivery.waybill_terminal` for waybill destinations.

### Pay on Delivery (`pod_eligibility`)

POD depends on the destination (owner-confirmed) and is the same for guests and signed-in customers. It is refused when:

- the zone or area override does not have POD enabled;
- any product in the order has `pod_allowed = false` (all are true by default);
- `pod_restriction_matching` is `account` and the signed-in account is restricted;
- `pod_restriction_matching` is `account_or_phone` and the account or the order's normalised phone is restricted.

The default `not_enforced` means restrictions are recorded but block nothing until the owner decides (OWNER_DECISIONS_REQUIRED.md R2).

Restrictions and reinstatements are recorded with actor, time, reason and previous/new state.

### Stock

- Only products with `track_inventory = true` are checked. All seeded products have it off until real stock is entered.
- `create_order` takes a per-product/location advisory lock, re-checks availability and inserts reservations in the same transaction.
- **Paystack orders:** reservations expire after `checkout_reservation_minutes`. They are committed (an `order_commit` movement) when payment is verified. A late payment is committed if stock allows; otherwise the order is flagged `stock_shortfall`.
- **POD orders:** reservations do not expire and are committed at `dispatched`.
- **Cancelling or refunding before dispatch** releases reservations and returns committed stock.
- Bundle component deduction is **not** active. A bundle can track its own SKU stock until the operating model is confirmed.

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

### Guest order access

The checkout's random UUID idempotency key doubles as the guest access token, and only its SHA-256 hash is stored. `get_order_summary(order_number, token)` returns a limited view of the order.

## Planned (not yet in the schema)

| Area                  | Planned tables / changes                                                                                                                                                                                        | Phase |
| --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----- |
| Wholesale             | `business_profiles`, `business_applications`, `business_approvals`, `wholesale_tiers` (keyed on `products.wholesale_category`, which already exists), `business_quotes`; a `wholesale` branch in `price_line()` | 3     |
| Commission operations | Accrual on order creation, lock on payment and release on completion via `commission_ledger`; `withdrawal_requests`, `withdrawal_payouts`                                                                       | 2     |
| Loyalty               | `loyalty_rules`, `loyalty_ledger`, `store_credit_ledger`, `loyalty_redemptions`, `engagement_reward_submissions`                                                                                                | 4     |
| Ambassador            | `ambassador_periods`, `ambassador_rankings`, `ambassador_appointments`, `ambassador_bonus_ledger`                                                                                                               | 5     |
| Automations           | `automation_definitions`, `automation_runs`                                                                                                                                                                     | 6     |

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

Never edit a migration after it has been applied to a shared or hosted database. Add a new migration instead. None of the current files has been applied anywhere yet.
