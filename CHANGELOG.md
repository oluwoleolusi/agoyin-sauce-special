# Changelog

All meaningful implementation changes. Dates in Africa/Lagos.

## [Unreleased]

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
