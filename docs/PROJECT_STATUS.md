# Project status

- **Current phase:** Phase 1 (retail storefront and order foundation): **integration** on the development project. The owner's 2026-11-29 decisions are implemented. Waiting on external setup and the remaining decisions below.
- **Roadmap (2026-11-30, D56):** Phase 1 integration → **Phase 1b, storefront refinement** → first retail launch → Phases 2–7. Phase 1b must be completed before retail launch. **Phase 1b is in progress, not complete:** asset preparation (brief, optimised images, videos, posters) and the **initial asset integration** into the existing pages are done and committed as an intermediate checkpoint (2026-12-06). **The frontend redesign itself remains in progress** (see the staged plan in CHANGELOG, 2026-12-06).
- **Last updated:** 2026-12-06
- **Git:** branch `main`, remote `origin` → `https://github.com/oluwoleolusi/agoyin-sauce-special.git`.
  - `4a938e8` initial commit, pushed with owner approval on 2026-11-28.
  - `365c13a` owner decisions and finalised delivery rates, pushed with owner approval on 2026-11-29. `main` = `origin/main`.
  - `7a586e7` development project integration, business order email, transparent logo, Phase 1b roadmap.
  - Phase 1b checkpoint commit (2026-12-06, owner-approved): asset preparation and initial asset integration. Frontend redesign not started.

## Status by area

| Area                                                                                            | Status                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| ----------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Database schema, RLS and business functions (12 migrations)                                     | ✅ Applied to the **development** Supabase project on 2026-11-29 and verified (SUPABASE_READINESS_AUDIT.md §11); tested on PGlite                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| Catalogue: 8 products, confirmed prices, bundle contents, photos                                | ✅ Implemented and tested. 🔶 Photos must be replaced or approved before launch                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Kitchen Power by the litre, ₦15,650/L confirmed, online payment only                            | ✅ Implemented and tested                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Bean type (two bundles and standalone beans)                                                    | ✅ Implemented and tested                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| 3-jar comparison price and saving                                                               | ✅ Implemented and tested                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Ingredients, shelf life and storage (sauce)                                                     | ✅ Published. 🟡 Oil and beans wording not supplied (N3)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Delivery rate tables (state → category → method → weight bands; overrides)                      | ✅ Implemented, tested and editable in admin                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Lagos, Mowe and Redemption Camp delivery (₦5,000, doorstep, POD)                                | ✅ Active                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Interstate waybill fees (weight bands up to 8 kg; above 8 kg quoted)                            | ✅ Approved and active; all state classifications approved; oil 1 kg per litre                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Abuja (FCT)                                                                                     | ✅ Priced as Standard; its own POD switch (off) and method switches                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Interstate doorstep delivery                                                                    | ✅ Supported; switched off as instructed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Component-based bundle inventory and reservation rules                                          | ✅ Implemented and tested. 🔶 Opening stock must be entered                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Pay on Delivery (location-based; Kitchen Power excluded)                                        | ✅ Implemented and tested. 🟡 Misuse restrictions not enforced (R2)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Paystack                                                                                        | ✅ Tested with mocked Paystack. ⚠️ **No real Paystack transaction or webhook tested**                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Returns & refunds policy page                                                                   | ✅ Published (approved policy)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Privacy Policy and Terms & Conditions                                                           | 🟡 Preliminary drafts, labelled as such, pending Nigerian legal review                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Transactional email (Resend), plus the business new-order email to agoyinsaucespecial@gmail.com | ✅ **Working on the dev project** (2026-11-29): `send-notifications` deployed and run every minute by pg_cron. The three emails for test order AGY-100001 were accepted by Resend. ⚠️ Development test sender only reaches the business inbox; customers need the launch domain (EMAIL_SETUP.md)                                                                                                                                                                                                                                                                                  |
| Marketing consent (opt-in, unsubscribe, account preference)                                     | ✅ Implemented and tested. No marketing email is sent                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Contact details                                                                                 | ✅ Published. 🟡 Social links hidden until confirmed                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| Referral capture and attribution                                                                | ✅ Implemented and disclosed. 🔵 Window and precedence deferred to Phase 2                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Commission                                                                                      | 🔵 Estimates only; no payouts (Phase 2)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Admin                                                                                           | ✅ First `super_admin` assigned on the dev project (the owner's Supabase account). RLS verified as that user: every admin section's data is readable. Visual check in the owner's browser still to confirm                                                                                                                                                                                                                                                                                                                                                                        |
| Accounts (magic link)                                                                           | ✅ Owner sign-in through the dev project works (Supabase built-in email; team members only, 2 an hour)                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Storefront visual design (Phase 1b)                                                             | 🟡 **In progress.** ✅ Asset preparation complete (brief, 41 web images, 2 videos, posters, logo and favicon set). ✅ Initial asset integration complete: palette tokens, homepage hero, imagery and videos on Home, product, About and Wholesale pages (IMAGE_ASSET_MANIFEST.md §7). ❌ **Frontend redesign not started:** design system, header and navigation, homepage hierarchy, shop grid, product pages, cart and checkout presentation, FAQ, delivery estimator, taste descriptions, real-device checks, owner sign-off. Updated product photos are a pre-deployment task |
| Netlify deployment                                                                              | ⛔ Needs a site connected to the repository                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Real-device and screen-reader testing                                                           | ❌ Not done                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |

**Legend:**

- ✅ implemented;
- 🟡 provisional or awaiting the owner;
- 🔶 pre-launch action;
- 🔵 deferred;
- 🔧 scaffolded, not operational;
- ⛔ blocked on external setup;
- ⚠️ caveat;
- ❌ not done.

## Verification (2026-12-05, Windows)

| Check                             | Command                                                                    | Result                                                                                                    |
| --------------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Format, lint, types, tests, build | `npm run check`                                                            | Pass. **18 files, 224 tests** (database and function tests on PGlite, plus frontend). Main JS 185 kB gzip |
| Edge Function entry points        | `npm run check:functions` (Deno)                                           | Pass (checkout, paystack-webhook, send-notifications)                                                     |
| Browser                           | Headless Microsoft Edge via Playwright, desktop and mobile, local stand-in | 0 failed checks, 0 console errors; one minor axe finding fixed (TESTING.md)                               |

**Live on the development project (2026-11-29):**

- 12 migrations applied, and their content is identical to the local files (re-checked 2026-11-30);
- security rules (RLS) and grants checked;
- `send-notifications` sent the three test emails through Resend (EMAIL_SETUP.md §8).

**Not run:** real Paystack (`checkout` and `paystack-webhook` not deployed), Netlify, GitHub Actions CI on these changes, physical phones, screen readers.

Re-run on 2026-11-29 for the readiness audit, against commit `365c13a` (Node 26.13.1): same results. GitHub Actions results were not checked; the GitHub CLI is not installed here. Docker is not installed, so the local Supabase stack (`supabase start`) has not been run.

## Waiting on external setup

See SUPABASE_READINESS_AUDIT.md for the full checklist and the blockers B1–B6.

1. ✅ Development Supabase project `agoyin-sauce-special-dev` (`wvuhqfafhytcdixvjzwy`): connected locally (`.env.local`, Git-ignored, legacy anon key) and migrations applied. `send-notifications` deployed and scheduled; first admin assigned. Still needed there: `checkout` and `paystack-webhook` deployment, Paystack test key, opening stock. **Test data:** order AGY-100001 ("TEST ORDER (development)", payment reference AGY-DEVTEST-EMAIL-1, channel `simulated`) is a simulated order for email testing; no money was taken.
2. Paystack test secret key and webhook.
3. Netlify site.
4. Email.
   - ✅ **Development, done 2026-11-29** (EMAIL_SETUP.md §6, §8):
     - Auth Site URL and Redirect URLs configured;
     - free Resend account and API key;
     - email secrets set;
     - development email testing complete.
   - The first admin is the owner's existing Supabase account. The business Gmail is not added to the Supabase organisation.
   - ⛔ **Production customer email:** still needs a business domain bought and verified in Resend. Until then only the business inbox receives email.
5. Opening stock counts.

## Owner decisions still open

See OWNER_DECISIONS_REQUIRED.md:

- **N3** oil and beans ingredients and shelf life;
- **N4** shelf-life basis;
- **N6** refund method and timing;
- **R2** POD misuse rules;
- **P1/P2** legal review of the policies;
- **P6** social links;
- **P7** email: owner account actions now, domain at launch;
- **R12** product photographs (pre-launch reminder).

The full pre-launch list is in LAUNCH_CHECKLIST.md.

## Next recommended milestone

**Immediate priority: finish Phase 1 integration on the development project.**

1. ✅ Development project created, linked and migrated; `send-notifications` deployed and scheduled; first admin assigned; Resend configured (2026-11-29).
2. Deploy `checkout` and `paystack-webhook` (needs approval) and set the Paystack **test** key.
3. Enter opening stock (the approved interstate fees are already in the data migration).
4. Test end to end with Paystack test cards: POD, a bundle, Kitchen Power, cancellation, and each email.
5. Connect the Netlify preview.
6. Test on real phones.
7. Add rate limiting.

**Then: Phase 1b, storefront refinement** (MASTER_PLAN §16), before the first retail launch.

**In parallel, owner side:** prepare the Phase 1b inputs:

- photography (hero, food and serving, product photos for R12);
- final brand colours and fonts;
- About page story;
- taste descriptions;
- FAQ answers;
- oil and beans wording (N3).
