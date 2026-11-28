# Testing

## How to run

```bash
npm run test              # everything (frontend + database + Edge Function handlers)
npm run test:db           # database and Edge Function tests only
npm run check             # format, lint, typecheck, tests, build (what CI runs)
npm run check:functions   # Deno type-check of the Edge Function entry points (downloads Deno via npx)
```

## Test layers

| Layer                                                            | Tool                                    | What is real                                                                                                          | What is simulated                                                                                                    |
| ---------------------------------------------------------------- | --------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Database (`supabase/tests/*.test.ts`)                            | Vitest + PGlite (PostgreSQL 19 in WASM) | All migrations, SQL functions, constraints, triggers, RLS policies, role grants                                       | Supabase's `auth.users`/`auth.uid()`, `storage` tables and API roles, via `supabase/tests/helpers/supabase-shim.sql` |
| Edge Function handlers (`supabase/tests/edge-functions.test.ts`) | Vitest + PGlite                         | Handler code, HMAC-SHA512 signature verification, database calls against the real schema                              | Paystack HTTP API (mocked responses); the Supabase client (replaced by direct SQL calls as `service_role`)           |
| Frontend (`src/**/*.test.ts[x]`)                                 | Vitest + Testing Library + jsdom        | Pricing estimates, cart state and persistence, attribution storage, consent gating, routing and pages in preview mode | No backend (preview mode)                                                                                            |

Each database test file migrates one template database and clones it for every test, so tests are independent.

| Browser (manual run, not in CI) | Microsoft Edge (headless) via Playwright, plus axe-core | The built app in a real browser engine at desktop (1366×900) and mobile (390×844) sizes; all SQL logic (via a local PGlite-backed stand-in for Supabase's HTTP API) | Supabase's HTTP layer (a local emulator), Auth (a fake session token), Paystack (redirects straight back) |

### Browser check (2026-11-28)

A local harness (kept outside the repository) served the real migrations through a small emulation of PostgREST, the checkout Edge Function handler and auth. The Vite dev server pointed at it. The run covered:

- home, shop and all 8 product pages, with photos and the logo loading;
- bean type required before add-to-cart;
- Kitchen Power: 4-litre minimum, 3 litres refused, 6 litres priced at ₦93,900;
- the cart, showing bean type and litres;
- guest checkout to Lagos: Pay on Delivery offered, subtotal, discounts, ₦5,000 delivery and total shown; order placed; confirmation shows the bean type;
- Kano: waybill, 3–5 working days, ₦8,000, no POD, terminal required; order placed through fake Paystack;
- Oyo: "delivery quote needed";
- all admin pages, including order detail (bean type, terminal) and product choices;
- keyboard tab order through checkout;
- no horizontal scrolling on mobile.

The last run had **0 failed checks and 0 console errors**. After the contrast fixes (D35), axe-core reports **no violations** on home, shop, a product page, cart, checkout, delivery and about pages, at both sizes.

This was **not** a test against real Supabase, real Paystack or physical phones. Real-device testing (iOS Safari, Android Chrome) and a screen-reader pass are still needed.

**Not tested** (needs a live Supabase project and Paystack test keys):

- Supabase Auth flows (magic link);
- the real PostgREST/Edge runtime;
- Storage uploads;
- real Paystack transactions and webhooks;
- the admin screens against live data.

Supabase hosts PostgreSQL 17, while PGlite runs PostgreSQL 19. The migrations avoid version-specific features, but the first `db push` to a real project is the definitive check.

## Acceptance coverage (Phase 1)

| Requirement                                                                                                                      | Tests                                                                                                                             |
| -------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Product price and total cannot be manipulated from the browser                                                                   | `checkout.test.ts` "ignores any price supplied by the client"; `edge-functions.test.ts` "drops client-supplied prices and totals" |
| Custom sauce under 4 litres or fractional rejected server-side                                                                   | `checkout.test.ts` "custom sauce by the litre" (quote and create_order)                                                           |
| Custom sauce priced litres × per-litre price; Kitchen Power Bundle separate                                                      | `checkout.test.ts`                                                                                                                |
| Delivery fee shown before payment; configurable; no assumed serviceability                                                       | `checkout.test.ts` "delivery calculation"                                                                                         |
| POD only in enabled zones and for eligible identity; restricted phone/customer blocked; can still prepay; reinstatement; history | `checkout.test.ts` "Pay on Delivery"                                                                                              |
| Guest POD stays off until the owner approves                                                                                     | `checkout.test.ts` "is not offered to guests until…"                                                                              |
| Paystack webhook marks payment correctly (after re-verification)                                                                 | `edge-functions.test.ts` "marks the order paid only after re-verifying"                                                           |
| Webhook signature verification                                                                                                   | `edge-functions.test.ts` "Paystack signature verification", "rejects unsigned…"                                                   |
| Duplicate webhook cannot duplicate payment/order/stock events                                                                    | `edge-functions.test.ts` "processes duplicate webhooks only once"; `payments.test.ts` idempotency and stock commit tests          |
| Failed payment does not become paid; amount mismatch not paid                                                                    | `payments.test.ts`, `edge-functions.test.ts`                                                                                      |
| Duplicate order submission                                                                                                       | `checkout.test.ts` idempotency; `edge-functions.test.ts` double submit                                                            |
| Stock reservation, no overselling, expiry                                                                                        | `checkout.test.ts` "stock handling"                                                                                               |
| Order item snapshots immutable                                                                                                   | `checkout.test.ts` "preserves item price snapshots"                                                                               |
| Referral captured; persists through direct return within window; first touch kept                                                | `attribution.test.ts`                                                                                                             |
| Self-referral, suspended affiliates, expired attribution                                                                         | `attribution.test.ts`                                                                                                             |
| Order stores immutable attribution snapshot                                                                                      | `attribution.test.ts` "makes attribution snapshots immutable"                                                                     |
| Commission per unit and per litre; bundles disabled; none on beans                                                               | `attribution.test.ts` "commission snapshots"                                                                                      |
| No commission released on payment confirmation                                                                                   | `attribution.test.ts` (no ledger rows written)                                                                                    |
| Admin authorisation; customers cannot change prices, roles or orders                                                             | `admin-rls.test.ts`                                                                                                               |
| Order status workflow; completion requires payment or collection                                                                 | `admin-rls.test.ts` "order status workflow"                                                                                       |
| RLS enabled on all tables                                                                                                        | `migrations.test.ts`                                                                                                              |
| Preview catalogue matches seeded data                                                                                            | `preview-catalogue.test.ts`                                                                                                       |
| Cart calculations, persistence and tamper handling                                                                               | `src/features/cart/pricing.test.ts`                                                                                               |
| Browser referral capture, blocked storage, first touch                                                                           | `src/features/attribution/attribution.test.ts`                                                                                    |
| Non-essential tracking off without consent                                                                                       | `src/features/consent/consent.test.ts`                                                                                            |
| Bean type required, preserved in cart, order and summary; only the two confirmed values                                          | `checkout.test.ts` "bean type options"; `src/features/cart/pricing.test.ts`; `router.test.tsx`                                    |
| Kitchen Power is the single by-the-litre product                                                                                 | `checkout.test.ts`; `router.test.tsx`                                                                                             |
| Lagos POD for guests and signed-in customers; restrictions not enforced until a matching policy is chosen                        | `checkout.test.ts` "Pay on Delivery"                                                                                              |
| Doorstep and waybill timings; terminal required for waybill                                                                      | `checkout.test.ts` "delivery calculation"; `edge-functions.test.ts`                                                               |
| Every product image exists in `public/`                                                                                          | `preview-catalogue.test.ts`                                                                                                       |
| Mobile layout and keyboard/accessibility                                                                                         | Headless Edge at a mobile size, plus axe-core (see above). **Not tested on real devices or with a screen reader.**                |

## Before launch (manual)

1. Run the migrations on a Supabase project and re-run a checkout end to end with Paystack **test** keys.
2. Send a Paystack test webhook and confirm the signature check and idempotency.
3. Test mobile checkout on real devices and common browsers.
4. Do a keyboard-only and screen-reader pass of the shop, cart and checkout.
