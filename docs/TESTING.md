# Testing

## How to run

```bash
npm run test              # everything (frontend + database + Edge Function handlers)
npm run test:db           # database and Edge Function tests only
npm run check             # format, lint, typecheck, tests, build (what CI runs)
npm run check:functions   # Deno type-check of the Edge Function entry points (downloads Deno via npx)
```

## Test layers

| Layer                                                                                     | Tool                                    | What is real                                                                                                               | What is simulated                                                                                                    |
| ----------------------------------------------------------------------------------------- | --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| Database (`supabase/tests/*.test.ts`)                                                     | Vitest + PGlite (PostgreSQL 19 in WASM) | All migrations, SQL functions, constraints, triggers, RLS policies, role grants                                            | Supabase's `auth.users`/`auth.uid()`, `storage` tables and API roles, via `supabase/tests/helpers/supabase-shim.sql` |
| Edge Function handlers (`supabase/tests/edge-functions.test.ts`, `notifications.test.ts`) | Vitest + PGlite                         | Handler code, HMAC-SHA512 signature verification, email templates, the email queue, database calls against the real schema | Paystack and Resend HTTP APIs (mocked); the Supabase client (replaced by direct SQL calls as `service_role`)         |
| Frontend (`src/**/*.test.ts[x]`)                                                          | Vitest + Testing Library + jsdom        | Pricing estimates, cart state and persistence, attribution storage, consent gating, routing and pages in preview mode      | No backend (preview mode)                                                                                            |

The stand-in reproduces the hosted project's defaults (verified 2026-11-29): the API roles get **no** table privileges unless a migration grants them, and functions are executable by `PUBLIC` unless revoked. Vitest blanks `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (`vite.config.ts`), so tests never use `.env.local`.

Each database test file migrates one template database and clones it for every test, so tests are independent. The template has a test opening stock of 100 for each stock-tracked product in Lagos (`TEST_OPENING_STOCK`); `setLagosStock()` sets exact levels. The approved interstate waybill fees ship in the migrations. Tests that need an unapproved fee (e.g. a doorstep fee) add it with `addTestRateBand()`.

| Browser (manual run, not in CI) | Microsoft Edge (headless) via Playwright, plus axe-core | The built app in a real browser engine at desktop (1366×900) and mobile (390×844) sizes; all SQL logic (via a local PGlite-backed stand-in for Supabase's HTTP API) | Supabase's HTTP layer (a local emulator), Auth (a fake session token), Paystack (redirects straight back) |

### Browser check (2026-11-29, owner decisions)

The same local harness (real migrations on PGlite, a PostgREST emulation now including insert, upsert and delete, the checkout handler, fake Paystack, test opening stock) ran in headless Microsoft Edge at desktop (1366×900) and mobile (390×844) sizes. The script is `browser-check2.cjs`, outside the repository. It checked:

- **3-jar bundle:** ₦35,618 with ₦37,590 crossed out and "Save ₦1,972"; sauce ingredients and shelf life shown per item.
- **Kitchen Power:** marked online payment only, with no "freeze" wording.
- **Standalone beans:** a bean type is required.
- **Lagos cart with Kitchen Power (5 L) and a jar:**
  - Pay on Delivery is disabled, with the reason given;
  - the total is ₦95,780;
  - the prepaid order is placed through fake Paystack.
- **Lagos guest Pay on Delivery** with beans (Oloyin) and the 3-jar bundle: the doorstep message about paying in full is shown, the order is placed, and the confirmation shows the bean type.
- **Mowe:** ₦5,000 doorstep, with Pay on Delivery.
- **Kano before any interstate fee:** "Delivery quote needed"; submission and Pay on Delivery are disabled.
- **Admin, through the real Delivery screen (test values, local harness only):**
  - set a Longest-distance waybill fee;
  - set two Abuja waybill weight bands and a doorstep fee;
  - enabled FCT doorstep delivery with a state override;
  - the states table lists 37 rows.
- **Admin, Inventory:** shows calculated bundle availability.
- **Admin, Products:** shows shipping weight per litre and shelf life.
- **Kano after the fee was entered:** ₦8,000 waybill; the terminal is required and appears on the order.
- **FCT:**
  - the method picker lists only the enabled methods with their fees (waybill ₦4,000, doorstep ₦9,000);
  - a method must be chosen first, and Abuja Pay on Delivery stays off;
  - a 6 kg Kitchen Power order uses the over-5 kg band (₦6,000).
- **Policy and contact pages:** Privacy Policy, Terms, Returns, Delivery, Contact and Unsubscribe render without horizontal scrolling.
  - The draft banners are shown.
  - The footer has the phone, email and policy links, and no social links.
  - An invalid unsubscribe token is rejected.

**Result:** 0 failed checks and 0 console errors at both sizes. axe-core found one minor issue (empty table headers on Admin → Delivery), which was fixed; every other page scanned had no violations. Email sending was tested with mocked Resend responses only; no real email was sent.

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

### Owner decisions of 2026-11-29

| Requirement                                                                                                                                                                                                                                                                                                                         | Tests                                                                                                                                                                                                                                                            |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Lagos flat ₦5,000 at any weight; Mowe and Redemption Camp priced as Lagos with POD                                                                                                                                                                                                                                                  | `checkout.test.ts` "delivery calculation", "Pay on Delivery"                                                                                                                                                                                                     |
| Approved interstate bands at their exact boundaries (2 000 / 2 001 / 5 000 / 5 001 / 8 000 / 8 001 g) for Standard, Longer and Longest; fractional weights; real carts (1.6–8 kg); above 8 kg → manual quote, no fee or total, no order; oil → quote; Abuja priced as Standard with no separate category; classifications unchanged | `checkout.test.ts` "applies the approved bands at their exact boundaries…", "handles fractional weights…", "prices real carts…", "requires a manual quote above 8 kg…", "prices Abuja (FCT) exactly as Standard…", "leaves the state classifications unchanged…" |
| Weight bands from estimated weight (bundles by component, Kitchen Power 1 kg/L); maximum weight leads to a manual quote; unknown weight leads to a quote                                                                                                                                                                            | `checkout.test.ts` "picks the weight band…", "requires a manual quote above…", "asks for a quote when…"                                                                                                                                                          |
| Only enabled methods offered; doorstep by state or area override; method choice required                                                                                                                                                                                                                                            | `checkout.test.ts` "offers interstate doorstep only where staff enable it…"                                                                                                                                                                                      |
| Rate changes versioned, operator-only, reason required; states reassigned without code                                                                                                                                                                                                                                              | `checkout.test.ts` "versions rate changes…", "lets staff reassign a state…"                                                                                                                                                                                      |
| Kitchen Power prepaid only, including mixed carts                                                                                                                                                                                                                                                                                   | `checkout.test.ts` "makes any order containing Kitchen Power online-payment only"; `notifications.test.ts` catalogue data                                                                                                                                        |
| Oil at 1 kg per litre, alone and in bundles (1.0–6.6 kg carts; 9.6 kg → quote), in all three categories; every state approved; no approval flags                                                                                                                                                                                    | `checkout.test.ts` "prices oil at 1 kg per litre…", "has every state classified and approved…"                                                                                                                                                                   |
| Business new-order email (POD at placement, online after verified payment, once; editable or blank recipient); separate customer and business sends; refused sends marked `failed`, never `sent`; customer email and phone redacted from logs                                                                                       | `notifications.test.ts` "business order notification"                                                                                                                                                                                                            |
| Abuja POD is a per-state switch, independent of fees and other states; Mowe and Redemption Camp keep Lagos POD                                                                                                                                                                                                                      | `checkout.test.ts` "keeps Abuja POD off until switched on for the FCT alone…", "does not let a state-level POD switch override…"                                                                                                                                 |
| Component-based bundle stock: reservations, overselling across bundles and singles, public status, staff availability                                                                                                                                                                                                               | `checkout.test.ts` "stock handling"                                                                                                                                                                                                                              |
| 60-minute online hold; POD held until dispatch, then deducted; cancellation releases                                                                                                                                                                                                                                                | `checkout.test.ts` "stock handling"; `admin-rls.test.ts`                                                                                                                                                                                                         |
| Bean type on standalone beans                                                                                                                                                                                                                                                                                                       | `notifications.test.ts`; `pricing.test.ts`; `router.test.tsx`                                                                                                                                                                                                    |
| 3-jar comparison price and saving; ingredients, shelf life and storage; no "freeze" or allergen-free claims                                                                                                                                                                                                                         | `notifications.test.ts` "approved catalogue data"; `router.test.tsx`                                                                                                                                                                                             |
| Transactional emails queued once per event; secret required; nothing sent without Resend configuration; idempotent sending, retries, marketing never sent; HTML escaped                                                                                                                                                             | `notifications.test.ts`                                                                                                                                                                                                                                          |
| Marketing opt-in only when ticked; unsubscribe link; account preference                                                                                                                                                                                                                                                             | `notifications.test.ts` "marketing consent"                                                                                                                                                                                                                      |
| Policy pages labelled as preliminary drafts; returns rules; contact details; social links hidden                                                                                                                                                                                                                                    | `router.test.tsx`                                                                                                                                                                                                                                                |

## Before launch (manual)

1. Run the migrations on a Supabase project and re-run a checkout end to end with Paystack **test** keys.
2. Send a Paystack test webhook and confirm the signature check and idempotency.
3. Test mobile checkout on real devices and common browsers.
4. Do a keyboard-only and screen-reader pass of the shop, cart and checkout.
