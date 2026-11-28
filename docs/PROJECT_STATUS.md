# Project status

- **Current phase:** Phase 1 (retail storefront and order foundation). The owner's confirmations, assets and Selar research are integrated. Waiting on external setup and the owner decisions below.
- **Last updated:** 2026-11-28
- **Git:** branch `main`, remote `origin` → `https://github.com/oluwoleolusi/agoyin-sauce-special.git`. The initial commit was approved by the owner on 2026-11-28.

## Status by area

| Area                                                                        | Status                                                                                                                      |
| --------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| Phase 0 foundation (tooling, CI config, Netlify config, env handling, docs) | ✅ Implemented and verified locally                                                                                         |
| Database schema, RLS and business functions (10 migrations)                 | ✅ Implemented; tested on PGlite. ⚠️ **Not yet applied to a real Supabase project**                                         |
| Catalogue: 8 products, confirmed prices, bundle contents and photos         | ✅ Implemented and tested; photos load in a real browser                                                                    |
| Kitchen Power sold by the litre (minimum 4, whole litres, server-validated) | ✅ Implemented and tested. 🟡 ₦15,650/L **awaiting final price confirmation**                                               |
| Bean type selection (two bean bundles)                                      | ✅ Implemented and tested (server, cart, order, confirmation, admin)                                                        |
| Cart (persistent, options, line totals, custom quantities)                  | ✅ Implemented and tested                                                                                                   |
| Guest checkout, delivery (doorstep / waybill + terminal), confirmation      | ✅ Implemented; tested at the DB/function layer and in headless Edge against a local emulator. ⚠️ Not against real Supabase |
| Pay on Delivery (location-based; guests included; Abuja toggle)             | ✅ Implemented and tested. 🟡 Restriction enforcement **off until the owner chooses a matching policy**                     |
| Paystack (server initialisation, signed webhook, idempotency, verification) | ✅ Implemented; tested with mocked Paystack. ⚠️ **No real Paystack transaction or webhook tested**                          |
| Referral capture and immutable order attribution                            | ✅ Implemented and tested. 🟡 30-day window and first-touch rule **proposed, not approved**                                 |
| Commission rules and order-item commission snapshots                        | ✅ Implemented (ledger operations are Phase 2). Bundle commission disabled                                                  |
| Admin                                                                       | ✅ Implemented; renders against the local emulator; authorisation tested at the DB layer. ⚠️ Not against live data          |
| Accounts (magic-link sign-in, own orders)                                   | 🔧 Scaffolded; needs a Supabase project                                                                                     |
| Consent and analytics foundation                                            | ✅ Registry and gating implemented; no tracking installed                                                                   |
| Notifications                                                               | 🔧 Events are queued; ⛔ no email provider, so nothing is sent                                                              |
| Netlify deployment                                                          | ⛔ Needs a Netlify site connected to the repository                                                                         |
| Real-device mobile and screen-reader testing                                | ❌ Not done. Headless-Edge mobile-size and axe checks pass                                                                  |

Legend:

- ✅ implemented;
- ⚠️ caveat;
- 🔧 scaffolded, not operational;
- ⛔ blocked on external setup;
- 🟡 awaiting owner approval;
- ❌ not done.

## Verification (2026-11-28, Windows, Node 26.13.1)

| Check                      | Command                                | Result                                                                                                                    |
| -------------------------- | -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Format                     | `npm run format:check`                 | Pass                                                                                                                      |
| Lint                       | `npm run lint`                         | Pass                                                                                                                      |
| Types                      | `npm run typecheck`                    | Pass                                                                                                                      |
| Edge Function entry points | `npm run check:functions` (Deno)       | Pass                                                                                                                      |
| Tests                      | `npm run test`                         | **15 files, 163 tests passed** (110 database/function on PGlite, 53 frontend)                                             |
| Build                      | `npm run build`                        | Pass. Main JS 179 kB gzip; admin chunk 9 kB gzip                                                                          |
| Browser                    | Headless Microsoft Edge via Playwright | Desktop and mobile walkthrough: 0 failed checks, 0 console errors; axe-core: no violations on the main pages (TESTING.md) |

Not run: real Supabase, real Paystack, Netlify, GitHub Actions CI (it runs on push), physical phones, screen readers.

## Waiting on external setup

1. **Supabase project:** the project ref, URL and anon key (OPERATIONS.md §1).
2. **Paystack test secret key** (set as a Supabase secret) and the webhook URL (OPERATIONS.md §2).
3. **Netlify site** connected to the repository (OPERATIONS.md §3).
4. **Contact details:** WhatsApp number, phone and support email.
5. **Email provider** and sender details.

## Owner decisions

All open decisions are in **OWNER_DECISIONS_REQUIRED.md**. The ones that block launch:

- **R1** destination coverage;
- **R3** Mowe and Redemption Camp POD;
- **R6** Kitchen Power price;
- **R7** POD for made-to-order sauce;
- **R8** ingredient wording;
- **R9** shelf-life and storage wording;
- **R10** bean type on standalone beans;
- **R12** product photos with printed claims;
- **R13** refund policy;
- **P1** consent for referral storage;
- **P2** privacy policy and terms;
- **P3** email provider;
- **P5** contact details.

## Next recommended milestone

**Phase 1 integration testing on a real Supabase project.**

1. Apply the migrations, deploy the functions and create the first admin.
2. Place test orders end to end with Paystack test cards. Send a duplicate webhook. Place a POD order.
3. Connect the Netlify preview.
4. Test on real phones and do a screen-reader pass.
5. Add rate limiting, generate database types and optimise the bundle photos.

Phase 2 (affiliate accounts and commission operations) should start only after this, and after decisions A1–A6.
