# Launch checklist

**Last updated:** 2026-11-29. Tick items only when they are actually done and verified.

---

## ⚠️ PRE-LAUNCH REMINDER: PRODUCT PHOTOGRAPHS MUST BE REPLACED OR APPROVED ⚠️

The current photographs are used for now so development is not delayed. **Before public launch, the owner must replace each of these, or explicitly approve it as it is:**

- [ ] **800g sauce jar:** shows a "50g EXTRA FREE" sticker.
- [ ] **Oil bottle:** shows a "50g EXTRA FREE" sticker.
- [ ] **Kitchen Power tub:** shows a Nutrition Facts panel.
- [ ] **Bundle photographs:** show Drum Beans, but customers can choose either bean type.
- [ ] **Standalone beans:** the photograph says Honey Beans, but both types are available.

**Pre-deployment task (recorded 2026-12-04):**

- [ ] The owner supplies **updated product photographs**.
- [ ] They are integrated (product cards, product pages and any secondary gallery images) **before production deployment**.

Until then the current product photos and their implementation stay as they are. This does not block Phase 1b development, and the product-gallery images were taken out of the Phase 1b generation scope (`docs/IMAGE_ASSET_MANIFEST.md`).

This reminder is also tracked as item R12 in OWNER_DECISIONS_REQUIRED.md. **Do not remove it until every box above is ticked.**

---

## 0. 24-hour launch path (2026-12-09, D74) — this section supersedes the gating below

The owner decided to launch the existing retail store now. Sections 1 and 5 (owner copy, photographs, Phase 1b refinement, Lighthouse) are **not** launch blockers any more; they continue after launch.

### Verified on development (`wvuhqfafhytcdixvjzwy`), 2026-12-09

- `checkout` (v1, JWT check on) and `paystack-webhook` (v1, `--no-verify-jwt`) deployed; `send-notifications` v4.
- Live calls to the deployed checkout: guest Pay on Delivery order created (AGY-100007), server price used (a client-sent price of 1 kobo was ignored: ₦12,530 + ₦5,000 Yaba delivery); the same checkout key returned the same order; over-stock refused (`insufficient_stock`); Kitchen Power with POD refused (`pod_not_available`); affiliate code `WOLEI` attributed (AGY-100009) with one pending ₦1,000 commission; anonymous REST read of `orders` returns nothing; online payment returns 503 until the Paystack secret is set; the webhook refuses everything until then.
- Not yet verified for real: a Paystack test-card payment and webhook delivery (needs the owner's test secret), dispatched/delivered/cancelled/refunded emails (email paused; templates covered by automated tests), any browser or phone pass.

### Remaining before launch (blockers only)

1. **Owner:** set the Paystack **test** secret on dev (steps below), set the test webhook URL in Paystack, then run one test-card order and one abandoned payment; the developer verifies stock, status and the webhook record.
2. **Owner:** verify a sending domain in Resend (SPF/DKIM) and set `EMAIL_FROM` to it. Until then customers receive no email (the test sender reaches only the business inbox). If this cannot be done in time, launch with email paused and confirm orders by WhatsApp/phone (staff see every order in Admin → Orders).
3. **Owner:** one checkout on a real Android phone and one on an iPhone against the deployed site.
4. **Owner:** real opening stock per location (Admin → Inventory) on production. Dev test stock (`DEV TEST STOCK`) must never be copied.

### Setting the Paystack test secret on dev (owner's own terminal; never paste it into chat)

```
# 1. Put the key in the gitignored file supabase/functions/.env:
#      PAYSTACK_SECRET_KEY=sk_test_...
# 2. Then:
npx supabase secrets set --env-file supabase/functions/.env
# 3. Paystack dashboard (Test mode) → Settings → API Keys & Webhooks → Test Webhook URL:
#      https://wvuhqfafhytcdixvjzwy.supabase.co/functions/v1/paystack-webhook
```

The functions pick up the new secret without redeploying. `APP_BASE_URL` on dev points at `http://localhost:5173`, so test payments return to a local `npm run dev`.

### Production project (D75, 2026-12-09)

`wvuhqfafhytcdixvjzwy` is now production. Cleaned 2026-12-09 at about 21:20 UTC (22:20 Lagos) after two verified backups (kept by the owner outside the repository, restore-tested: all 60 application tables identical after restore). Result: 0 operational rows in 37 tables; 21 configuration tables identical to the backup; stock zero (no movements, no holds); one account (owner, super admin); order numbers restart at AGY-100001; append-only guards and both cron jobs in place; RLS on all 60 tables. Steps still to do on it:

1. **Paystack:** replace the test key with the live key (owner's terminal: `PAYSTACK_SECRET_KEY=sk_live_…` in `supabase/functions/.env.production`, then `npx supabase secrets set --env-file supabase/functions/.env.production`). Live Webhook URL: `https://wvuhqfafhytcdixvjzwy.supabase.co/functions/v1/paystack-webhook`. Live mode: "Pass transaction fees to customers" unticked. Until then the test key is live on the production database: place no more test orders.
2. **Site address:** `APP_BASE_URL=https://<domain>` and `ALLOWED_ORIGINS=https://<domain>,https://www.<domain>` (same file and command); Auth → URL configuration: Site URL and redirect URLs on the domain.
3. **Email:** verify the domain in Resend, set `EMAIL_FROM`, then resume in Settings → Email delivery (the queue is empty). Auth SMTP through Resend.
4. **Backups/keep-alive:** add the four repository secrets listed in the workflow file, push (approval), run it once by hand and check the artifact opens with the passphrase. GitHub disables scheduled workflows after 60 days without repository activity; re-enable from the Actions tab if warned.
5. **Opening stock** per location, then Netlify variables, domain, publish (approval), one small live payment and refund.

### Production status found on 2026-12-09

- **Supabase:** no production project. The account has two active projects (`calorie-tracker-dev`, `agoyin-sauce-special-dev`); a third free project is normally not allowed, so the owner either upgrades the organisation to Pro (recommended for a live store: no auto-pause after a week idle, daily backups) or pauses another project themselves.
- **Migrations:** 29 files; they create schema, catalogue, prices, delivery rates and settings only. No orders, payments, stock or users are inserted, so production starts clean with zero stock. Scripts in `supabase/scripts/` are development-only and must never be run on production. `email_delivery` starts un-paused on a new project, and it has no backlog.
- **Paystack:** dev test payment AGY-100010 verified end to end (signature valid, `applied_success`, ₦17,530, one success, no duplicates). The fee setting must also be checked in **Live** mode ("Pass transaction fees to customers" unticked); otherwise the webhook flags a paid order `payment_amount_mismatch` and leaves it unpaid.
- **Netlify:** no Netlify CLI or linked site in the repo; `netlify.toml` is ready (build, SPA redirect, headers). `main` is 12 commits ahead of GitHub. If the Netlify site deploys from GitHub `main`, pushing publishes the site.
- **Domain/email:** no domain bought yet (P7). Without it, customers get no order emails; the site can run on the `*.netlify.app` address meanwhile.
- **Production secrets file:** `supabase/functions/.env.production` is gitignored; set with `npx supabase secrets set --env-file supabase/functions/.env.production`.

### Production deployment checklist (each step needs owner approval)

1. **Supabase production project:** create it (separate from dev); enable `pg_cron` and `pg_net` _before_ migrations (the abandoned-cart schedule is created only if `pg_cron` exists); `npx supabase link`, `npx supabase db push --dry-run`, then `db push`; create the first super admin (OPERATIONS.md "First administrator").
2. **Auth:** Site URL and redirect URLs = `https://<domain>` (and `https://www.<domain>`); SMTP through Resend on the verified domain.
3. **Edge Functions:** `functions deploy checkout`, `functions deploy paystack-webhook --no-verify-jwt`, `functions deploy send-notifications --no-verify-jwt` (add `--use-api` without Docker). If the production project only issues `sb_publishable_…` keys (not JWTs), deploy `checkout` with `--no-verify-jwt` too; it identifies signed-in users itself.
4. **Secrets (production, owner's terminal):** `PAYSTACK_SECRET_KEY` (live `sk_live_…`, only after a successful test run), `APP_BASE_URL=https://<domain>`, `ALLOWED_ORIGINS=https://<domain>,https://www.<domain>`, `RESEND_API_KEY`, `EMAIL_FROM` (verified domain), `EMAIL_REPLY_TO`, `SUPPORT_PHONE`, `NOTIFICATIONS_CRON_SECRET`; then the email cron job (EMAIL_SETUP.md).
5. **Paystack live:** business activated for live payments; Live Webhook URL `https://<prod-ref>.supabase.co/functions/v1/paystack-webhook`.
6. **Netlify:** `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` (production public key), `VITE_APP_BASE_URL=https://<domain>`; build `npm run build`, publish `dist` (netlify.toml already has the SPA redirect and security headers). No server secrets in Netlify.
7. **Domain/DNS:** custom domain on Netlify with HTTPS; Resend DNS records on the same domain.
8. **Store data:** real opening stock per location; Settings → New-order email address; Abuja POD stays off.
9. **Smoke test on production:** one small live card payment end to end, then refund it from the Paystack dashboard and record the refund in Admin.

## 1. Owner decisions still needed before launch (post-launch since D74, except where listed in §0)

See OWNER_DECISIONS_REQUIRED.md for details.

- [ ] **R12** Product photographs (above).
- [ ] **N3** Ingredients and shelf-life wording for the oil and the beans (their pages currently show none).
- [ ] **P2** Legal review of the preliminary Privacy Policy and Terms & Conditions under Nigerian law (NDPA 2023), including P1 (referral storage disclosure) and data retention.
- [ ] **P6** Confirm the social media links (hidden until confirmed).

## 2. External services and credentials (owner)

- [ ] Supabase project created; project ref, URL and anon key supplied (OPERATIONS.md §1). Never send the service-role key.
- [ ] Migrations applied with approval (`supabase db push`); Edge Functions deployed (`checkout`, `paystack-webhook`, `send-notifications`).
- [ ] First super admin created on the **production** project. (Development: done 2026-11-29, the owner's Supabase account, `super_admin`.)
- [ ] Paystack **test** secret key set as a Supabase secret; webhook URL set in Paystack.
- [ ] Netlify site connected to the repository, with the three public `VITE_` variables.
- [x] **Development email** (EMAIL_SETUP.md): Auth URLs set; free Resend account owned by `agoyinsaucespecial@gmail.com`, with an API key; secrets set; `send-notifications` deployed and scheduled; test emails accepted by Resend (2026-11-29).
- [ ] **Launch email:** buy the domain; verify it in Resend (SPF and DKIM); switch `EMAIL_FROM` to `orders@<domain>` (or similar). Until this is done, customers cannot receive order emails (the test sender only reaches the business inbox).
- [ ] Email schedule created on the **production** project (pg_cron + pg_net calling `send-notifications`). Development: done.
- [ ] Supabase Auth email (sign-in links) sent through Resend SMTP, with the same verified domain. The built-in service reaches team members only, 2 an hour.
- [ ] Backups: plan, frequency and a tested restore confirmed.

## 3. Store data (staff, in admin)

- [ ] **Opening stock entered** for the 800g sauce, beans and oil in Admin → Inventory. Stock tracking is on for these products, so they (and every bundle that contains them) show as out of stock until stock is recorded.
- [ ] Prices checked in Admin → Products (all are owner-confirmed as of 2026-11-29).
- [x] Delivery rates approved and configured (DELIVERY_RATES.md): Lagos, Mowe and Redemption Camp flat ₦5,000; interstate weight bands for Standard, Longer and Longest; every state's category approved; oil at 1 kg per litre; manual quote above 8 kg.
- [ ] Abuja Pay on Delivery left **off** until stock is held in Abuja and local fulfilment is in place.

## 4. End-to-end testing on the real project (developer, with approval)

- [ ] Paystack test-card order: payment verified, stock deducted, emails sent.
- [ ] Duplicate webhook delivery: no double processing.
- [ ] Abandoned online payment: stock released after 60 minutes.
- [ ] Lagos Pay on Delivery order: stock held, deducted at dispatch, payment collected recorded.
- [ ] Kitchen Power order: POD refused; online payment works; production time shown.
- [ ] Bundle order: component stock reserved and deducted.
- [ ] Cancellation before dispatch: stock released; cancellation email sent.
- [ ] Each transactional email received and checked: order, payment, dispatch, delivery, cancellation, refund, and the business new-order email.
- [ ] Unsubscribe link and account email preference work.
- [ ] Real phones (Android and iPhone), slow network, and a screen-reader pass.
- [x] Rate limiting on the public database endpoints: newsletter, referral capture, quote (2026-12-08).
- [ ] Rate limiting on the checkout function (Edge Function; `create_order` is service-role only).

## 5. Phase 1b, storefront refinement (MASTER_PLAN §16)

The current storefront is functional but not visually final. Retail launch waits for this phase.

- [ ] Owner inputs supplied (can start now, in parallel with Phase 1 integration):
  - hero, food and serving photography;
  - product photos replaced or approved (R12);
  - final brand colours and fonts;
  - About page story;
  - taste descriptions;
  - FAQ answers.
- [ ] Phase 1b deliverables implemented (redesign done 2026-12-06 and awaiting owner review; delivery estimator and taste descriptions still open):
  - visual identity;
  - homepage;
  - product presentation and gallery;
  - About page;
  - FAQ;
  - delivery estimator;
  - mobile experience;
  - image and performance optimisation.
- [ ] Checkout, payment, Pay on Delivery and pricing unchanged: all tests pass and the section 4 end-to-end checks are re-run.
- [ ] Real-device and Lighthouse checks meet the Phase 1b acceptance criteria.
  - **2026-12-05, local production build, Lighthouse mobile:**

    | Page       | Performance | Accessibility | Best practices |
    | ---------- | ----------: | ------------: | -------------: |
    | Home       |       82–91 |           100 |            100 |
    | 800g sauce |          81 |           100 |            100 |
    | About      |       91–92 |           100 |            100 |
    | Wholesale  |       86–93 |           100 |            100 |

  - **2026-12-06, after the redesign, same method (local `vite preview` build, headless Edge, Lighthouse 12.8.2 mobile, development store), repeated runs:**

    | Page       | Performance | Accessibility | Best practices | SEO |
    | ---------- | ----------: | ------------: | -------------: | --: |
    | Home       |       77–86 |           100 |            100 |  92 |
    | 800g sauce |       72–79 |           100 |            100 |  92 |
    | Shop       |          83 |           100 |            100 |  92 |
    | About      |          88 |           100 |            100 |  92 |
    | Wholesale  |          88 |           100 |            100 |  92 |

    CLS is 0 on every page. Home LCP is 3.8–4.3 s; the product page LCP is 5.0 s.

  - **2026-12-06, after the design refinement and copy audit, same method:**

    | Page       | Performance | Accessibility | Best practices | SEO |
    | ---------- | ----------: | ------------: | -------------: | --: |
    | Home       |       82–89 |           100 |            100 |  92 |
    | 800g sauce |          79 |           100 |            100 |  92 |

    Home CLS is 0.013 and LCP is 3.3–4.3 s. The product page has CLS 0 and LCP 4.9–5.0 s. **Both pages are still below the Phase 1b target of 90 for performance.** A trial that loaded a larger mobile hero image (for the closer crop) cost about 8 points, so it was reverted: the crop is done with CSS on the same image.

  - **2026-12-06, after the owner-review refinements, same method, 3 runs each:**

    | Page       | Performance | Accessibility | Best practices | SEO | LCP       | CLS   |
    | ---------- | ----------: | ------------: | -------------: | --: | --------- | ----- |
    | Home       |          80 |           100 |            100 |  92 | 4.4 s     | 0.013 |
    | 800g sauce |       77–80 |           100 |            100 |  92 | 4.6–4.8 s | 0     |

    **Not met:** the target of 90 on both pages.

    **Where the LCP time goes (Lighthouse breakdown):**
    - **Home:** the LCP element is the hero photo. It is preloaded correctly: the 800 px file matches what the page selects, and it is fetched at about 70 ms and finished at about 110 ms. About 3.1 s of the LCP is **render delay**: the photo can only paint after the JavaScript app has loaded and rendered.
    - **800g page:** the LCP element is the product photo. About 3.9 s is **load delay**: the photo's address is only known once the catalogue requests to the database have returned.

    **Fix options** (structural; not part of a visual refinement pass):
    - prerender the homepage hero, or the whole page, into static HTML;
    - keep the Supabase client (55 kB) off the first render;
    - preload each product's main photo by slug. This is best done once the replacement product photos (R12) are in place, so the preload does not point at photos about to change.
    - The 1.0–1.3 MB bundle PNGs on the homepage and product pages also compete for bandwidth until they are replaced.

  - **Remaining performance gaps:**
    - On product pages, the main image waits for the catalogue data (Lighthouse: about 7 s of resource-load delay under mobile throttling). This holds the product page below the earlier 81. Fix options: server-side rendering or prerendering, or a static image map per slug.
    - The current product PNGs (1.0–1.3 MB each) are fixed by the updated product photos (pre-deployment task above).
    - SEO 92: there is no `robots.txt` (the app shell is served in its place). Add one at deployment, with the final domain.
    - Done: fonts self-hosted (no Google Fonts stylesheet), and the routes and vendor libraries split into separate chunks (the largest is React, 315 kB, 99 kB gzipped).
- [ ] Owner sign-off on every customer page.

## 6. Go-live (owner approval required)

- [ ] Paystack live keys (separate approval).
- [ ] Production deploy approved by the owner.
- [ ] Privacy Policy and Terms: reviewed versions published, "Preliminary draft" banner removed.
