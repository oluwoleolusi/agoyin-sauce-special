# Architecture

> The business source of truth is [`MASTER_PLAN.md`](./MASTER_PLAN.md). See [`DATABASE.md`](./DATABASE.md) for the schema and [`OPERATIONS.md`](./OPERATIONS.md) for setup.
> **Status:** Phase 1 is implemented and tested locally. No live Supabase, Paystack or Netlify connection exists yet.

## 1. System overview

```
 Browser (React SPA on Netlify)          Supabase
 ┌───────────────────────────┐  anon key + user JWT   ┌──────────────────────────────────────┐
 │ catalogue, cart, checkout │ ─────────────────────▶ │ PostgREST → PostgreSQL (RLS)         │
 │ referral capture, admin   │   reads + public RPCs  │   SQL functions: pricing, delivery,  │
 │ NO secrets                │                        │   POD, stock, attribution, workflow  │
 └─────────────┬─────────────┘                        │ Auth (magic link)   Storage (images) │
               │ POST /functions/v1/checkout          │ Edge Functions:                      │
               └────────────────────────────────────▶ │   checkout  (service role + Paystack │
                                                      │              secret)                 │
 ┌───────────────────────────┐   redirect             │   paystack-webhook (HMAC verified)   │
 │ Paystack hosted checkout  │ ◀──────────────────────┤                                      │
 └─────────────┬─────────────┘                        └──────────────────▲───────────────────┘
               │ signed webhook  ───────────────────────────────────────┘
```

- **Netlify** serves static files only and holds only public `VITE_` variables.
- **PostgreSQL** is the single source of truth for prices, delivery fees, eligibility and order state. Business rules live in SQL functions, which run in one transaction with row locks, so they are consistent no matter which client calls them.
- **Edge Functions** do the two things the browser must not: create orders using the service role, and talk to Paystack with the secret key.

## 2. Request flows

### Browse and cart

1. The SPA reads active products, categories, images and confirmed bundle contents directly (public RLS policies), plus `public_stock_status()`.
2. The cart (`localStorage`) stores only `{productId, quantity, options}`. Prices shown in the cart are estimates from the catalogue.
3. Bundles have no stock of their own: `public_stock_status()` derives their availability from their components.

### Checkout

1. Contact details and destination are entered. `quote_order` (public RPC) returns **authoritative** line prices, the estimated shipment weight, the delivery methods enabled for the destination (each priced from the weight-band rate table), the fee for the chosen method, total, production time and Pay on Delivery eligibility. This is what the summary displays. When several methods are offered, the customer picks one and the quote is refreshed.
2. Submit calls the `checkout` Edge Function with a client-generated idempotency key. It forwards only whitelisted fields to `create_order(p, customer_id)`.
3. `create_order` re-validates everything, locks and re-checks stock, inserts the order, item snapshots, attribution snapshot, reservations, status history and a notification-outbox row, all in one transaction.
4. **Paystack:** the function calls `create_payment_attempt` (amount taken from the order), initialises Paystack and returns the `authorization_url`. **POD:** it returns the confirmation link.

### Payment confirmation

1. Paystack POSTs to `paystack-webhook`, which verifies the `x-paystack-signature` HMAC-SHA512 over the raw body.
2. `record_payment_event` deduplicates. For charge events the function calls Paystack's verify API and passes the **verified** amount and status to `apply_paystack_verification`.
3. That function checks amount, currency and reference, then marks the payment and order paid, commits stock and queues a notification. It is idempotent.
4. The confirmation page polls `get_order_summary` until the status changes. The browser redirect alone never marks anything paid.

### Transactional email

1. Order and status functions insert rows into `notification_events` (an outbox), inside the same transaction as the change. A trigger adds the business new-order email as its own row.
2. A scheduler (pg_cron + pg_net) calls the `send-notifications` Edge Function every minute, with a shared secret.
3. The function claims a batch, renders each email from the order details (`_shared/email-templates.ts`) and sends it through the Resend API. The event's idempotency key goes in Resend's `Idempotency-Key` header, so a retried send cannot deliver twice.
4. Outcomes are recorded per event: sent, retried (up to 5 attempts) or failed.
5. Account sign-in emails come from Supabase Auth through Resend SMTP.

### Referral attribution

1. A landing URL with `?ref=CODE` (any page) triggers `ReferralCapture`. It calls `capture_referral` with a random first-party visitor id, stores the code locally as a fallback, then removes `?ref` from the address bar.
2. On a later direct visit, the visitor id links the browser to its server-side first-touch record.
3. At checkout, `attribute_order` decides and snapshots the attribution. See DATABASE.md for the rules.

Limitations, which should be stated in the affiliate terms: clearing storage, private browsing, blocked storage or switching devices without signing in breaks continuity. Cross-device attribution happens only for a signed-in customer.

## 3. Frontend organisation

```
src/
  main.tsx, router.tsx         Providers (Auth, Cart) and route table
  config/                      env.ts (public env), business.ts (contact/social placeholders)
  lib/                         supabase client + callRpc/rowsOf, money, phone, dates, storage, errors
  hooks/useAsync.ts
  components/                  Button, Notice, Logo, PageHeader, Spinner
  layouts/                     RootLayout, SiteHeader, SiteFooter
  pages/                       Home, Shop, Product, Cart, Checkout, OrderConfirmation, Account, ContentPages
  features/
    catalogue/                 data access, preview data, product card/image/stepper, options
    cart/                      reducer + persistence, pricing estimates (context-based for wholesale)
    checkout/                  quote/submit API, validation, Nigerian states
    orders/                    status labels and transitions, guest order tokens
    attribution/               referral capture (browser side)
    consent/                   consent store + integration registry (no integrations yet)
    auth/                      AuthProvider (magic link), roles for UI only
    account/                   customer account layout and sections (/account/*)
    admin/                     lazily loaded admin application with its own shell (/admin/*);
                               record pages for products (/admin/products/:id) and orders
supabase/
  migrations/                  schema + business data (SQL)
  functions/_shared/           Edge Function logic (Web APIs only; unit/integration tested)
  functions/<name>/index.ts    Deno entry points (wiring only)
  tests/                       PGlite-based database + function tests
```

**Static assets.** The owner-supplied files live in `public/` and Vite serves them at the site root:

```
public/
  brand/logo.png                           logo, transparent PNG (also the favicon)
  products/<product-folder>/<file>         one original photo per product, unaltered
```

`product_images.storage_path` holds either a site-relative path (starting with `/`, for these shipped photos) or a path in the `product-images` Supabase Storage bucket (for photos uploaded in admin). `imageUrl()` resolves both, and products can have several images (`sort_order`).

To add a photo:

- **Through admin:** upload it in Admin → Products; it goes to Storage.
- **In the repository:** add the file under `public/products/<folder>/`, then add a `product_images` row in a new migration.

**Preview mode.** With no `VITE_SUPABASE_*` variables, the catalogue comes from `preview-catalogue.ts`. That file mirrors the data migration exactly (products, images, bundle contents and options), and a test enforces it. A banner explains that checkout, accounts and admin are disabled.

## 4. Security boundaries and principles

Binding for all phases:

1. **Server-side pricing.** Prices, discounts, delivery and totals are computed only in SQL (`compute_quote`/`create_order`). Client-sent prices are discarded.
2. **Verified payments only.** An order is paid only after a signature-verified webhook plus a server-side Paystack verify call.
3. **Row Level Security** on every table; default deny. Staff access uses `has_role()`, where `super_admin` implies every role.
4. **No frontend-only enforcement.** Admin route hiding is cosmetic. Every admin read and write is checked by RLS or inside a `SECURITY DEFINER` function.
5. **Ledgers, not balances.** Inventory movements, payment events, status history, attribution events, POD restriction events, commission ledger and audit log are append-only (trigger-enforced).
6. **Idempotency.** Unique keys on order idempotency key, payment reference, payment event key, commit and return stock movements, notification events and commission ledger entries.
7. **Snapshots.** Order items and order attribution are immutable copies taken at order time.
8. **Audited, permissioned admin actions.** Generic row audit trigger on configuration tables; explicit audit entries (with reason) from admin functions.
9. **Secrets.**
   - Browser: only `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and `VITE_APP_BASE_URL`.
   - `PAYSTACK_SECRET_KEY` exists only as a Supabase function secret.
   - `SUPABASE_SERVICE_ROLE_KEY` is injected by Supabase into functions and stored nowhere else.
10. **Money and time.** Integer kobo; UTC storage, displayed in Africa/Lagos.
11. **Privacy.** Referral events store no IP address or user agent. Guest order access uses an unguessable token, stored only as a hash.

### Consent and tracking

- No analytics or advertising tags are installed.
- `features/consent` provides a registry: future GA4 and Meta integrations register with a category and are loaded only after opt-in. Events carry a unique `event_id` for de-duplication.
- The consent banner appears only once a non-essential integration exists.
- Strictly necessary storage (cart, checkout key, guest order tokens, sign-in) and referral attribution are treated as functional first-party storage. Whether attribution needs consent is an open owner/legal decision (DECISIONS.md D20).

## 5. Known gaps

- **Rate limiting:** not implemented on `capture_referral`, `quote_order`, `unsubscribe_marketing` or `checkout`. Use Supabase/Netlify edge rate limiting or a limiter table before launch.
- **Email:** built and tested against a mocked Resend API only. No real email has been sent: the sending domain, sender identity and API key are still needed.
- **Interstate delivery:** the approved weight-band fees up to 8 kg and the state classifications are live. Above 8 kg, interstate orders need a manual quote (approved behaviour).
- **Database types:** the frontend uses hand-written row types. Generate them with `supabase gen types` once a project exists.
- **Bundle size:** the main JS bundle is about 179 kB gzipped (supabase-js included). Admin is split into its own chunk.
- **Image weight:** three bundle photos are 1.0–1.3 MB PNGs. Before launch, consider adding WebP versions alongside the originals (keeping the originals), or Netlify Image CDN.

## 6. How future phases fit

| Phase                    | Lands in                                                                                                                                                                                                                                                                                                                                  |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1b Storefront refinement | Existing pages, components and `@theme` tokens only: visual identity, homepage, product gallery, FAQ, About, a delivery estimator reusing the checkout quote, and image and code-splitting optimisation. No schema or business-rule changes.                                                                                              |
| 2 Affiliate              | `features/affiliate` (account section and `AffiliateDashboard`) and `features/admin/AdminAffiliates` / `AdminCommissions`. Commission ledger moves are database triggers on order changes (`sync_order_commission`); withdrawals and payouts are functions, switched off until approved. Marketing sign-up lives in `features/marketing`. |
| 3 Wholesale              | Business tables, the `wholesale` branch of `price_line()`, a `pricing_context` on quotes; RLS hides wholesale prices from non-approved users.                                                                                                                                                                                             |
| 4 Loyalty                | Separate loyalty and store-credit ledgers; redemption as an order discount line.                                                                                                                                                                                                                                                          |
| 5 Ambassador             | Period, ranking and bonus tables and scheduled jobs.                                                                                                                                                                                                                                                                                      |
| 6 Reviews & marketing    | Moderation UI on the existing `reviews` tables; marketing email (needs approval, and the unsubscribe token in every message); consent-gated integrations.                                                                                                                                                                                 |
