# Changelog

All meaningful implementation changes. Dates in Africa/Lagos.

## [Unreleased]

### Phase 1b frontend redesign — 2026-12-06

**The complete customer-facing redesign, delivered as one project. It awaits owner review; Phase 1b is not complete** (open inputs in PHASE_1B_REDESIGN_PLAN.md).

- **Direction:** contemporary Nigerian food culture meets premium editorial design. Colour-field sections, photography-led layouts, a fact ticker, a gold sticker, leaf and arch image frames, a giant footer wordmark.
- **Fonts:** Bricolage Grotesque and Instrument Serif, self-hosted (SIL OFL), replacing Fraunces and Manrope from Google Fonts (DECISIONS D5).
- **Every customer page redesigned:**
  - header, mobile menu and footer;
  - Home, Shop, product pages;
  - Cart, Checkout and Confirmation (presentation only);
  - Account, About, Wholesale, Contact, Delivery, Returns, Privacy, Terms, 404.
- **New:** the `/faq` page, restating published policy wording with links to the source. Serving shots are added as extra gallery images for the 800g sauce and the 3-jar bundle (after the product photo, never replacing it).
- **Accessibility:**
  - axe clean on 17 routes at 390 and 1440 px;
  - keyboard-tested mobile menu;
  - gold focus rings on dark grounds;
  - reduced motion stops the ticker.
- **Performance:**
  - the routes beyond the shopping path load on demand;
  - React and Supabase are in their own chunks;
  - long cache headers for fonts, images and videos.
- **Unchanged:** data, pricing, cart calculations, checkout, Paystack, Pay on Delivery, delivery pricing and eligibility, orders, auth, admin and Edge Functions.

### Phase 1b checkpoint: asset preparation and initial asset integration — 2026-12-05/06

**Intermediate checkpoint. Phase 1b is not complete:** the frontend redesign is still ahead. This records the approved assets and their first placement in the existing pages.

- **Palette:**
  - final tokens in `src/index.css`;
  - `ink` changes from `#000000` to Deep Charcoal `#1A1714`;
  - new `gold` (`#E9B22A`) and `cocoa` (`#6B4532`) tokens from the logo.
- **Homepage:**
  - **Hero:** a photo-led split with a tomato-red fact bar. It fills the first screen from 1024 px, and on phones the photo comes first. Its image is preloaded on `/` only.
  - **"Shop by need":** a photo on each card.
  - **"How to serve":** a click-to-play preparation video and a "From pot to plate" strip of three photos.
- **Product page:**
  - the demo video in "How to prepare" (800g sauce);
  - the ingredients image in "Ingredients" (sauce products and bundles);
  - a second gallery image with thumbnails (Kitchen Power).
  - Product photos and their implementation are unchanged.
- **About:** a lead image and two illustrated sections (the slow-fried sauce, Lagos street-food heritage). **Wholesale:** a catering image beside "How it will work".
- **New components:** `VideoPlayer`, a click-to-play player with native controls, no preloading and a fallback link; `SiteImg`, a responsive image. Media are listed in `src/config/siteImages.ts` and `src/features/catalogue/productMedia.ts`.
- **Logo and sharing:**
  - the header logo uses 96/144 px copies (7–12 KB) instead of the 949 KB master;
  - favicon set and Apple touch icon added;
  - link-preview tags added (`og:image` filled from `VITE_APP_BASE_URL` at build, left out without it).
- **Performance fix:** the product page's loading state is now full height. That removes a layout shift (Lighthouse CLS 0.8 → 0) when the catalogue arrives.
- **Media tooling:**
  - `npm run media:images` and `npm run media:videos` (`scripts/media/`);
  - `sharp` added as a dev dependency;
  - `image-masters/` is Git-ignored.
  - The product-demo poster is now a caption-free frame. Details are in `docs/IMAGE_ASSET_MANIFEST.md`.
- **Tests:** VideoPlayer behaviour, page media, and media files present on disk (224 tests).

### Roadmap — 2026-11-30 (documentation only)

- **Phase 1b, storefront refinement,** was added to MASTER_PLAN §16 (v1.1), after Phase 1 integration and before the first retail launch (D56).
  - It covers objectives, owner inputs, deliverables and acceptance criteria.
  - The storefront is recorded as functional but not visually final.
  - Owner photography and content can be prepared in parallel.
  - It is a refinement, not a rebuild.
- **Updated:** PROJECT_STATUS, LAUNCH_CHECKLIST (new section 5) and ARCHITECTURE §6.
- **Unchanged:** Phase 1 integration stays the immediate priority, and no code, database or configuration changed.

### Logo — 2026-11-30

- The owner replaced the logo with a transparent PNG (`public/brand/logo.png`, 1080×1080 RGBA). The navbar logo and the favicon now use it; the old `logo.jpeg` is removed. Navbar size is unchanged.

### Development project — 2026-11-29 (email live, first admin)

- `send-notifications` is deployed to the dev project and scheduled every minute (pg_cron + pg_net, with the secret in Vault). Test order AGY-100001 (simulated payment, clearly labelled test data) produced three emails, all accepted by Resend.
- The owner's Supabase account was made `super_admin` using the documented SQL. RLS was checked as that user for every admin section.

### Email — 2026-11-29

- Business new-order email to `agoyinsaucespecial@gmail.com` (editable `business_notification_email` setting). It is sent for POD orders when placed and for online orders when payment is verified, as its own queued event. Migration `20261129130000_business_order_notifications.sql`, applied to the dev project.
- Email addresses and phone numbers are redacted from provider errors before logging or storage.
- `docs/EMAIL_SETUP.md`:
  - an inventory of emails;
  - the Gmail SMTP assessment (not used);
  - the zero-subscription development and launch arrangement;
  - the remote Auth settings found;
  - the owner steps.

### Database — 2026-11-29 (development Supabase project)

- Linked the repository to the development project `agoyin-sauce-special-dev` and applied all migrations. The schema is verified identical to the PGlite build.
- New migration `20261129120000_api_table_grants.sql`. The hosted project gives the API roles no table privileges by default, so the storefront got 42501. It grants `select`, `insert`, `update` and `delete` (not `truncate`) on public tables, and sequence use, to `anon`, `authenticated` and `service_role`, with RLS still deciding rows. It also grants `authenticated` execute on `set_my_marketing_email` and `admin_bundle_availability`, which had become uncallable.
- Tests: the PGlite stand-in now reproduces the hosted defaults, and a new test checks table grants. Vitest ignores the `.env.local` Supabase values, so frontend tests stay in preview mode.

### Docs — 2026-11-29 (Supabase readiness audit)

- Added `docs/SUPABASE_READINESS_AUDIT.md`: a static audit of the migrations, RLS, Edge Functions, environment, Auth and deployment steps, with blockers and owner inputs. No code or migration changes.
- Corrected PROJECT_STATUS (Git state, test count), DATABASE.md (extent of function-grant tests) and OPERATIONS.md (legacy anon key; repository already pushed).

### Changed — 2026-11-29 (delivery arrangements finalised)

- **State classifications approved** for every state, including Delta, Kaduna and Nasarawa. The FCT stays in Standard.
- **Oil weight:** 1 kg per litre. Standalone oil and the Taste of Home and Complete bundles now get the normal interstate fees instead of a manual quote.
- **Approval flags removed** from all delivery categories. Checkout no longer shows an "arrangements to be confirmed" notice.
- `docs/DELIVERY_RATE_PROPOSAL.md` renamed to `docs/DELIVERY_RATES.md`. Delivery decisions are recorded as approved across the docs.

### Changed — 2026-11-29 (approved interstate rates; Abuja correction)

- **Interstate waybill fees approved and seeded:**
  - Standard ₦4,000 / ₦5,000 / ₦7,000;
  - Longer ₦5,000 / ₦6,000 / ₦8,000;
  - Longest ₦8,000 / ₦10,000 / ₦12,000;
  - for up to 2 kg, above 2 kg up to 5 kg, and above 5 kg up to 8 kg.

  Above 8 kg the order gets a manual quote, with no automatic fee or online checkout.

- **Abuja (FCT)** is now priced as Standard; the separate Abuja pricing category was removed. Abuja Pay on Delivery is a per-state switch (off), independent of fees, and its delivery methods use per-state overrides.
- **Admin:** the states table has a per-state Pay on Delivery control, and band labels now read "Over X kg, up to Y kg".
- **Tests:** exact band boundaries, fractional weights, all three categories, orders above 8 kg, Abuja as Standard, and Abuja's POD switch.

### Changed — 2026-11-29 (owner decisions review)

- **Delivery rate tables.** States are assigned to pricing categories. Each delivery method (doorstep or waybill) has its own versioned weight-band fees, maximum weight and transit time, and methods can be switched on or off per state or area. All of it is editable in Admin → Delivery. The fee comes from the table using the estimated shipment weight (bundles from their components; Kitchen Power about 1 kg per litre).
  - **Lagos:** flat ₦5,000. Mowe and Redemption Camp are priced as Lagos, with Pay on Delivery.
  - **Interstate:** proposed classification of all 36 states and the FCT. **No interstate fee is active** (quote only) until the owner approves (`docs/DELIVERY_RATE_PROPOSAL.md`, now `docs/DELIVERY_RATES.md`).
  - **Interstate doorstep:** supported but switched off.
  - **Checkout:** shows only enabled methods and asks the customer to choose when there are several.
- **Bundles use component stock.** Selling a bundle reserves and deducts its items. Stock is tracked for the 800g sauce, beans and oil. Admin shows calculated bundle availability.
- **Kitchen Power:** price confirmed at ₦15,650/L; online payment only, so POD is withheld for any order containing it.
- **Catalogue:**
  - bean type now required on the standalone beans;
  - the 3-jar bundle shows ₦37,590 crossed out and "Save ₦1,972";
  - sauce ingredients, a 3-month shelf life and the approved storage wording are published;
  - bundles show these facts per item.
- **Policies:** preliminary Privacy Policy and Terms & Conditions (clearly labelled drafts pending Nigerian legal review), plus a Returns & refunds page with the approved policy.
- **Email:**
  - a Resend-based `send-notifications` Edge Function for order, payment, dispatch, delivery, cancellation and refund emails (idempotent, with retries); not sending until the owner's domain and key are configured;
  - one-click marketing unsubscribe, and an email preference on the account page.
- **Contact details** published: +2349079517387 and agoyinsaucespecial@gmail.com. Social links are hidden until the owner confirms them.
- **Docs:**
  - new: `DELIVERY_RATE_PROPOSAL.md` and `LAUNCH_CHECKLIST.md` (with the product-photo reminder);
  - `OWNER_DECISIONS_REQUIRED.md` restructured with status labels and a resolved-decisions history;
  - DECISIONS D37–D51.

### Changed — 2026-11-28 (owner confirmations, assets, Selar research)

- **Kitchen Power:** merged with custom sauce by the litre into one product (minimum 4 litres, whole litres). The fixed 4-litre SKU was removed.
- **Pay on Delivery:** available to guests and signed-in customers in POD-enabled zones (Lagos by default). Restrictions are recorded but not enforced until the owner picks a matching policy (`pod_restriction_matching`).
- **Delivery:**
  - zones now carry a method (doorstep or waybill) and a typical transit time: Lagos 24–48 hours doorstep, other states 3–5 working days waybill;
  - checkout asks waybill customers for their terminal.
- **Bean type:** a new product-options system makes "Oloyin (Honey) Beans" or "Drum Beans" required on the two bean bundles. The choice carries through cart, quote, order, confirmation and admin.
- **Bundle contents** confirmed and published.
- **Product names and descriptions** updated from the owner's confirmations and Selar listings.
- **Images:** the owner's logo and 8 product photos moved unaltered into `public/` and linked to the catalogue. The logo is also the favicon.
- **Checkout:** shows a discounts line and delivery timing; error messages updated.
- **Admin:**
  - delivery method and timing editor;
  - "Pay on Delivery allowed" per product;
  - bean-type choice switches;
  - order detail shows options and terminal.
- **Accessibility:** focus rings on form fields and the quantity input, a darker brand red for contrast, and a heading-order fix on the shop page.
- **Docs:** added SELAR_PRODUCT_RESEARCH.md and OWNER_DECISIONS_REQUIRED.md; DECISIONS D27–D36.
- **Tests:** 163 (110 database/function, 53 frontend), plus a headless-Edge browser walkthrough.

### Added — 2026-11-28 (Phase 1: retail storefront and order foundation)

- **Database migrations:**
  - profiles and staff roles;
  - settings and audit log;
  - catalogue (standard, bundle and custom-litre products), images and bundle components;
  - inventory ledger and reservations;
  - delivery zones, versioned rates and area overrides;
  - POD restrictions with history;
  - orders, immutable item snapshots and status history;
  - payments and webhook events;
  - affiliate profiles, levels, referral codes, attribution events, first-touch attribution and immutable order attribution;
  - commission rules and ledger (structure only);
  - reviews, consent records, marketing subscriptions and notification outbox.
- **SQL business functions:** quotes, order creation, referral capture, attribution, payment attempts, idempotent Paystack verification, order status workflow, POD collection, stock adjustments, delivery rate changes and POD restrictions.
- **Initial business data** from the master plan: 9 products, delivery zones and rates, affiliate levels and commission rules. Unconfirmed values are flagged.
- **Edge Functions:** `checkout` (order creation and Paystack initialisation) and `paystack-webhook` (HMAC verification, deduplication and re-verification).
- **Storefront:** home, shop with categories, product pages (custom litre selector, unconfirmed bundle notice), persistent cart, guest checkout with live server quote and payment options, and an order confirmation page with payment polling and retry.
- **Pages:** About, Wholesale (information only), Contact, Delivery, and placeholder Privacy and Terms.
- **Accounts:** magic-link sign-in and order list.
- **Admin:** orders and detail with status changes and POD collection, products and images, inventory, delivery and POD zones, POD restrictions, settings and audit log.
- **Other:** referral capture from `?ref=` links, consent and analytics registry (no tracking active), and preview mode when no backend is configured.
- **Tests:** PGlite-based database and Edge Function tests (98), plus frontend tests (47).
- **Docs:** `DATABASE.md`, `TESTING.md` and `OPERATIONS.md`.

### Changed — 2026-11-28 (Phase 0 closeout)

- Renamed the master plan to `docs/MASTER_PLAN.md` (content unchanged) and updated references.
- Supabase local auth `site_url` and redirect URLs now point to `http://localhost:5173`. The webhook function is configured without JWT verification.
- Rewrote `ARCHITECTURE.md`, `DECISIONS.md` and `PROJECT_STATUS.md` for Phase 1. `.env.example` documents the function secrets.
- CI also type-checks the Edge Function entry points with Deno.

### Added — 2026-11-28 (Phase 0)

- Vite + React + TypeScript (strict) scaffold, React Router, Tailwind CSS v4, ESLint, Prettier, Vitest.
- `.env.example`, typed public environment config, Supabase CLI and `supabase/` directory, `netlify.toml`, GitHub Actions CI.
