# Project status

- **Current phase:** Phase 1 (retail storefront and order foundation). The owner's 2026-11-29 decisions are implemented. Waiting on external setup and the remaining decisions below.
- **Last updated:** 2026-11-29
- **Git:** branch `main`, remote `origin` → `https://github.com/oluwoleolusi/agoyin-sauce-special.git`.
  - Initial commit `4a938e8`, pushed with owner approval on 2026-11-28.
  - The 2026-11-29 changes are **not committed or pushed**: the owner must approve that first.

## Status by area

| Area                                                                       | Status                                                                                                                  |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| Database schema, RLS and business functions (10 migrations)                | ✅ Tested on PGlite. ⚠️ **Not yet applied to a real Supabase project**                                                  |
| Catalogue: 8 products, confirmed prices, bundle contents, photos           | ✅ Implemented and tested. 🔶 Photos must be replaced or approved before launch                                         |
| Kitchen Power by the litre, ₦15,650/L confirmed, online payment only       | ✅ Implemented and tested                                                                                               |
| Bean type (two bundles and standalone beans)                               | ✅ Implemented and tested                                                                                               |
| 3-jar comparison price and saving                                          | ✅ Implemented and tested                                                                                               |
| Ingredients, shelf life and storage (sauce)                                | ✅ Published. 🟡 Oil and beans wording not supplied (N3)                                                                |
| Delivery rate tables (state → category → method → weight bands; overrides) | ✅ Implemented, tested and editable in admin                                                                            |
| Lagos, Mowe and Redemption Camp delivery (₦5,000, doorstep, POD)           | ✅ Active                                                                                                               |
| Interstate waybill fees (weight bands up to 8 kg; above 8 kg quoted)       | ✅ Approved and active; all state classifications approved; oil 1 kg per litre                                          |
| Abuja (FCT)                                                                | ✅ Priced as Standard; its own POD switch (off) and method switches                                                     |
| Interstate doorstep delivery                                               | ✅ Supported; switched off as instructed                                                                                |
| Component-based bundle inventory and reservation rules                     | ✅ Implemented and tested. 🔶 Opening stock must be entered                                                             |
| Pay on Delivery (location-based; Kitchen Power excluded)                   | ✅ Implemented and tested. 🟡 Misuse restrictions not enforced (R2)                                                     |
| Paystack                                                                   | ✅ Tested with mocked Paystack. ⚠️ **No real Paystack transaction or webhook tested**                                   |
| Returns & refunds policy page                                              | ✅ Published (approved policy)                                                                                          |
| Privacy Policy and Terms & Conditions                                      | 🟡 Preliminary drafts, labelled as such, pending Nigerian legal review                                                  |
| Transactional email (Resend)                                               | 🔧 Built and tested with a mocked Resend API. ⛔ Needs a verified domain, sender and API key; **nothing has been sent** |
| Marketing consent (opt-in, unsubscribe, account preference)                | ✅ Implemented and tested. No marketing email is sent                                                                   |
| Contact details                                                            | ✅ Published. 🟡 Social links hidden until confirmed                                                                    |
| Referral capture and attribution                                           | ✅ Implemented and disclosed. 🔵 Window and precedence deferred to Phase 2                                              |
| Commission                                                                 | 🔵 Estimates only; no payouts (Phase 2)                                                                                 |
| Admin                                                                      | ✅ Rendered and exercised in a browser against the local stand-in. ⚠️ Not against live data                             |
| Accounts (magic link)                                                      | 🔧 Needs a Supabase project                                                                                             |
| Netlify deployment                                                         | ⛔ Needs a site connected to the repository                                                                             |
| Real-device and screen-reader testing                                      | ❌ Not done                                                                                                             |

**Legend:**

- ✅ implemented;
- 🟡 provisional or awaiting the owner;
- 🔶 pre-launch action;
- 🔵 deferred;
- 🔧 scaffolded, not operational;
- ⛔ blocked on external setup;
- ⚠️ caveat;
- ❌ not done.

## Verification (2026-11-29, Windows)

| Check                             | Command                                                                    | Result                                                                                                    |
| --------------------------------- | -------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Format, lint, types, tests, build | `npm run check`                                                            | Pass. **16 files, 206 tests** (database and function tests on PGlite, plus frontend). Main JS 185 kB gzip |
| Edge Function entry points        | `npm run check:functions` (Deno)                                           | Pass (checkout, paystack-webhook, send-notifications)                                                     |
| Browser                           | Headless Microsoft Edge via Playwright, desktop and mobile, local stand-in | 0 failed checks, 0 console errors; one minor axe finding fixed (TESTING.md)                               |

**Not run:** real Supabase, real Paystack, real Resend, Netlify, GitHub Actions CI on these changes, physical phones, screen readers.

## Waiting on external setup

1. Supabase project: ref, URL and anon key.
2. Paystack test secret key and webhook.
3. Netlify site.
4. Resend: verified domain (SPF/DKIM), sender identity, API key.
5. Opening stock counts.

## Owner decisions still open

See OWNER_DECISIONS_REQUIRED.md:

- **N3** oil and beans ingredients and shelf life;
- **N4** shelf-life basis;
- **N6** refund method and timing;
- **R2** POD misuse rules;
- **P1/P2** legal review of the policies;
- **P6** social links;
- **P7** email sender identity;
- **R12** product photographs (pre-launch reminder).

The full pre-launch list is in LAUNCH_CHECKLIST.md.

## Next recommended milestone

**Phase 1 integration on a real Supabase project.**

1. Apply the migrations, deploy the three functions and create the first admin.
2. Enter opening stock (the approved interstate fees are already in the data migration).
3. Configure Resend.
4. Test end to end with Paystack test cards: POD, a bundle, Kitchen Power, cancellation, and each email.
5. Connect the Netlify preview.
6. Test on real phones.
7. Add rate limiting.
