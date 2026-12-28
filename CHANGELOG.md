# Changelog

All meaningful implementation changes. Dates in Africa/Lagos.

## [Unreleased]

### Team permissions and product cost editing — 2026-12-28

- **Finance role** opens Financial reports, product costs, expenses and receipts, view only. Recording, editing and archiving stay with super admins.
- **Permissions** are per action (`role_permissions`, `has_permission()`), enforced in table and storage policies and in functions, and replace the all-or-nothing `has_finance_access()`.
- **Product costs can be edited** (product, variant, amount, date, estimate, note). Past sales keep their cost snapshots; old and new values are in the audit log. A second cost for the same product, variant and date is refused instead of overwriting the first.
- Role changes reach an open admin screen on the next section opened, without signing out.
- **Affiliate withdrawals and payouts:** approving or rejecting a withdrawal and recording a payout are now super admin only, as two separate permissions. Finance can still see them.
- **Database:** `20261228120000_role_permissions`, `20261228130000_affiliate_payout_permissions`.

### Production conversion — 2026-12-09

- The Agoyin Supabase project becomes production (D75). Test and operational records removed by `supabase/scripts/2026-12-09_production_cleanup.sql` after a verified, restore-tested backup; catalogue, prices, bundles, options, wholesale tiers, delivery, inventory locations, commission rules and settings kept. Order numbers restart at AGY-100001.
- `.github/workflows/backup-keepalive.yml`: daily encrypted database backup and keep-alive (needs repository secrets; runs once pushed).
- Development-only scripts marked retired.

### Launch readiness sprint — 2026-12-09

- `checkout` and `paystack-webhook` Edge Functions deployed to the **development** project (first deployment); live checks recorded in LAUNCH_CHECKLIST §0.
- Development test stock (`supabase/scripts/2026-12-09_dev_test_stock.sql`, labelled `DEV TEST STOCK`): sauce 20 and oil 10 at Lagos Mainland.
- Docs: 24-hour launch path, production deployment checklist (LAUNCH_CHECKLIST §0), D74 scope freeze, owner launch actions G1–G5.

### Final operational adjustments — 2026-12-09

- **Development inventory reset to zero** at Lagos Mainland, Lagos Island, Lagos (unassigned) and Abuja: four correcting movements ("Pre-launch testing: inventory reset") with audit entries; history kept (`supabase/scripts/2026-12-09_dev_inventory_reset.sql`).
- **Out-of-stock purchase attempts:** when online checkout (the live quote or "Place order") is refused for stock, the wanted products and quantities, what was short, the time and any contact details are recorded, grouped per person, purchase and day (quick retries and live re-quotes count once). No order, no stock hold, no payment. Admin → Sales → **Out-of-stock attempts**, with "new" flags and "Mark all as seen". The refusal itself is unchanged; a recording failure cannot let a purchase through.
- **Abandoned carts:** the shop reports each browser's cart and checkout progress (write-only, by a random cart id). A cart idle longer than **Abandoned cart after** (Settings → Orders and checkout, default 60 minutes) is classified once; coming back marks it "came back"; an order made from it marks it "later ordered" and removes it from the abandoned count. Empty carts are never stored. Admin → Sales → **Abandoned carts** (list and detail) shows products, varieties, quantities, estimated value, stage reached and the customer: registered, guest with contact details, or anonymous. No email is sent.
- **Dashboard:** "Lost demand (last 30 days)" shows abandoned carts and out-of-stock attempts as separate metrics (counts, estimated cart value, later-ordered rate, contactable carts, most wanted / most abandoned products).
- **Email delivery paused** on the development project (sender job deactivated; nothing is claimed while paused). Settings → **Email delivery** shows the state and resumes it with a reason; resuming skips the queued backlog unless "also send" is ticked.
- **Checkout function code** forwards `cart_id` (not deployed; the database also links carts through the order token).
- **Database:** `20261213180000_lost_demand_email_pause`, applied to the development project only.
- **Tests:** 489 (was 472, none removed or weakened).

### Final operational improvements — 2026-12-09

- **Two Lagos places:** Lagos Mainland and Lagos Island are new stock places. The old Lagos balance is kept, unchanged, as **"Lagos (unassigned)"** until an admin moves it with Inventory → **Move stock**; nothing is split automatically. Abuja is unchanged. Checkout still checks all of Lagos; staff choose where each order is supplied from on the order page ("Supplied from"), never from the address. Paid orders take their stock there at once, others when dispatched; changing the place moves the stock already taken (audited, reason required), so nothing is deducted twice.
- **Overselling and priority:** stock on hand never goes below zero. An offline sale beyond what is available is refused unless staff tick "record although stock is short" and give a reason: what is on the shelf is taken, the rest is owed. Orders whose stock was taken by a paid sale keep their allocation, show as **short** in Inventory ("Waiting for stock or a place", paid first) and cannot be dispatched (or, offline, marked ready) until restocked. Nothing is cancelled or notified automatically.
- **Offline payments:** each payment is its own record (amount, method, optional reference, who, when); unpaid sales have no payment method; instalments can use different methods; a mistaken payment can be cancelled with a reason (kept on record). Existing sales were backfilled from their audit trail; totals match exactly. Overpayment messages name the excess ("The customer has paid ₦2,000 more than the outstanding balance of ₦20,000…").
- **Offline statuses:** one derived status shows what needs to happen: Awaiting payment, Part-paid (balance shown), Awaiting processing, Preparing / Ready, Dispatched, Delivered — payment outstanding, Delivered (ready to complete), Completed, Partially returned / Returned, with flags for refunds due, partial/full refunds and stock still to come. An order can only be completed when fully paid (also enforced by a database constraint). The Dashboard counts outstanding offline orders by these states.
- **Returns and refunds:** the refund owed defaults to what the customer actually paid for the returned items (quantity, price, part payment and earlier refunds), editable, never above what remains refundable. Refunds are recorded separately (now or later, partial or full, with method and reference). Returns while stock is still owed, and voiding sales with returns, stay refused.
- **Stock adjustments:** the note field is gone; reason, quantity, place, who and when remain. Earlier notes are still shown.
- **Dashboard:** "Wholesale applications to review" tile linking to Wholesale (counted live).
- **Team & Permissions** (Settings → Team & Permissions, super admins only): team list with roles, last sign-in and suspension; invite by email (the person signs in with the normal email link; no passwords); change roles; suspend and reinstate with reasons; open invitations; role descriptions; change history. The last active super admin cannot be removed, demoted or suspended (enforced by triggers), nobody can suspend themselves, and suspended staff lose all access at once.
- **Emails:** new staff invitation email. `send-notifications` deployed to the development project; real sends verified (see PROJECT_STATUS).
- **Database:** `20261213140000`–`20261213170000`, applied to the development project only after a clean dry run.
- **Tests:** 472 (was 435, none removed or weakened): stock places, shortfalls and priority (12), offline statuses, payments, returns and refunds (9), team and permissions (7), wholesale count (1), invitation email (1), offline form status and payment helpers, attention labels.

### Availability models, offline orders, applications and emails — 2026-12-13

- **Availability models:** each product is _stock tracked_, _procured to order_ or _made to order_ (Products → "How it is supplied"). Sauce jars and oil stay stock tracked; **Beans become procured to order** (orderable with no finished-stock balance, online and offline, and bundles containing them no longer wait for beans stock); Kitchen Power stays made to order. Beans' earlier stock movements stay in the ledger.
- **Beans varieties:** offline sales now require Honey (Oloyin) or Drum Beans on every Beans line (and on bundles containing beans) and keep each variety on its own line, in the sale, its audit entry and the order lists. Older lines without a variety show "Variety not recorded"; nothing is guessed. Website orders already stored the variety.
- **Offline orders:** customer name is now required (phone and email optional). Each sale has an order status independent of payment (recorded → preparing → ready for dispatch → dispatched → delivered → completed; forward only, stages may be skipped; walk-in sales can be recorded as completed). Staff record money received towards the balance (part paid → paid, never more than the total). The Dashboard lists outstanding offline orders (not completed or not fully paid). Existing sales count as completed.
- **Zero-stock investigation:** no oversell on dev. Every stock-tracked line has its movement; the only sale without one (OFS-100007) is made-to-order Kitchen Power, by design. The sale form now shows each stock-tracked product's available quantity and refreshes it after a refusal.
- **Inventory adjustments:** reason required, note optional (kept in the audit record when given).
- **Affiliate applications:** main platform, its profile link (required for YouTube, Instagram, TikTok, Facebook and websites), optional audience size, a short promotion plan and up to five other platforms; all shown to admins. Approval stays manual.
- **Application emails:** through the existing notification queue: new affiliate and wholesale applications to the business inbox (`business_notification_email`); approval, rejection (with the reason the applicant already sees) and wholesale "more information" emails to applicants. Queued in the same transaction as the change, one per event (unique keys), retried up to five times.
- **Admin dialogs:** Enter confirms from a text field or select (the dialog's own checks still run), adds a new line in a textarea, never confirms destructive dialogs (void, reject, suspend, cancel, refund, delete, unsubscribe, restrict, close quotation, decline quotation), and a second press while saving is ignored. The wholesale quotation and pricing editors are now forms (Enter sends or reviews). The Offline Sales form uses the admin card headings.
- **Permissions:** six staff functions no longer accept anonymous calls (they always refused them in their role checks); stock adjustments likewise. Finance staff can now open Offline Sales read-only (the database already allowed it).
- **Database:** `20261213120000_availability_offline_orders_applications` and `20261213130000_staff_functions_signed_in_only`, applied to the development project (`wvuhqfafhytcdixvjzwy`) after clean dry runs; not applied to production.
- **Tests:** 434 (was 408): applications and emails (9 + 2), offline orders, varieties and zero stock (8), procure-to-order checkout (1), anonymous admin calls (1), dialog Enter key (4), offline and product forms (3).

### Offline sales and stock thresholds — 2026-12-12

- **Offline sales:** new Admin → Sales → Offline sales. Record a sale made outside the website with several products, actual selling prices, channel, payment method and status, optional customer and note, and the real sale date (past dates allowed). Stock is deducted through the same ledger, lock and availability rule as online orders, in one transaction; bundles take their items and Kitchen Power takes none. Each sale has an `OFS-` reference, who recorded it and when. Returns (restocked or written off, with refund), detail corrections and voids are recorded with reasons; nothing is deleted.
- **Stock thresholds:** "Low at" and "Restock up to" per product and place on the Inventory page, with a status column (healthy, low, out of stock). The Dashboard shows a short **Stock alerts** list with available stock, threshold and suggested restock. Physical (on hand) and available (minus held for orders) stock are shown separately; thresholds use available.
- **Fix:** typing in a confirmation dialog's note field (e.g. Orders → Start preparing) no longer moves focus to Cancel.
- **Database:** migration `20261212140000_offline_sales_stock_thresholds`, applied to the development project (`wvuhqfafhytcdixvjzwy`) only after a clean dry run; not applied to any production project.
- **Tests:** offline sales, returns, voids, corrections, thresholds and access (26); offline sale form (4); confirm dialog (5).

### Phase 3 wholesale — 2026-12-11 (uncommitted)

- **Business accounts:** application form (CAC optional), status (pending, more information, rejected with reason, suspended); super-admin approve, reject, request information, suspend and reinstate, audited.
- **Wholesale pricing:** prices for approved businesses only; per-category minimums and tiers (bean types count together; Kitchen Power from 10 L, retail still from 4 L); bulk order form with tier, minimum and next-tier guidance; wholesale checkout through the ordinary checkout; no VAT added.
- **Quotations:** request, admin pricing, accept or decline, order once at the agreed prices; expired quotations cannot be accepted or ordered.
- **Admin:** Wholesale page (applications, quotations, pricing with a reason and audit); “Wholesale” badges on orders.
- **Dev database:** `20261211130000_wholesale` applied. Wholesale commission setting added, locked and off.
- **Delivery and payment:** wholesale orders and quotations follow the ordinary delivery, stock and payment rules (no bypass). Outside the Lagos delivery area, orders above 8 kg need a manual delivery quote; the business and admin screens now say so. Administrator delivery quotations for these orders are an approved future requirement (W5), not built.
- **Tests:** wholesale (51) and the checkout function (1); test workers capped at 2 (PGlite memory on this machine).

### Phase 2 closure — 2026-12-11

- **Affiliate levels:** qualifying sales (completed, fully paid product sales credited to the affiliate; no delivery, self-purchases, cancelled or refunded orders) and automatic promotion at ₦120,000 and ₦360,000, built and **switched off**. Refunds never demote. Super admins can change a level with a reason; changes are recorded in the level history and audit log. Affiliates see their level and progress on their dashboard; admins see sales and history on the Affiliates page. Two new locked settings.
- **Documentation:** Kitchen Power recorded consistently as the one product sold by the litre (retail from 4 L; wholesale tiers from 10 L); VAT treatment recorded as open; business approval policy, qualifying sales and wholesale commission recorded as owner decisions.
- **Dev database:** `20261211120000_affiliate_level_progression` applied.
- **Tests:** level progression (9).

### Task-oriented admin — 2026-12-10

- **Products:** new list with photo, category, status, stock and price; filters (all, in the shop, hidden, not for sale) and search; a prominent **Add product** button. Adding a product starts by choosing its kind, then a sectioned page: basic information, photos (upload several, describe, reorder, remove), pricing in naira, product information, customer choices, bundle contents, visibility and sales, stock and delivery, made-to-order days, and an advanced section for the product code and web address (filled in from the name). New products are saved hidden and not for sale; showing one in the shop needs a photo and a short description. Editing opens a dedicated page with Save changes, Cancel, an unsaved-changes warning, field-level validation and a confirmation message. Products are retired by hiding them; delete works only for products never ordered or stocked.
- **Orders:** search by order number, name, phone or email; the order page leads with the next step (e.g. "Mark as dispatched") and keeps corrections, cancellation and refunds separate, each confirmed. Payment, delivery, history and referral are shown in words, not codes.
- **Inventory:** on hand, held for orders and available explained; "Adjust" per row; adjustments are entered as added or removed, show before → after, cannot go below zero and are confirmed; recent stock changes listed.
- **Delivery & Pay on Delivery:** tabs for Check a destination, Fees by category, States and Exceptions. Check a destination shows exactly what checkout offers. Every switch that changes checkout asks for confirmation; internal codes and file paths removed.
- **Settings:** section headings clearly larger, with a brand accent band; setting titles subordinate.
- **Affiliates:** opens on applications to review; filters by status; reject, suspend and end membership need a reason and confirmation. **Commissions:** "Available" renamed "Cleared", with a plain explanation of every state and a "payouts are not open" notice. **Subscribers:** confirmation before unsubscribing. **Audit log:** category tag on each entry; settings and staff roles named in words.
- **Dev database:** `20261210120000_admin_delivery_preview` applied to the development project only.
- **Tests:** product form (naira/kobo, validation, publish checklist), order next-step rules, delivery preview permissions.

### Admin application, customer account and settings — 2026-12-09

- **Staff access reviewed:** the owner's account is `super_admin` by an explicit grant in `user_roles` (2026-11-29, audited); no other staff, seed accounts or metadata roles. No roles were changed.
- **Admin** is now its own application: no storefront header, footer, cart or newsletter; dark sidebar with grouped navigation (Overview, Sales, Catalogue, Fulfilment, Growth, Administration) filtered by role; utility bar with the page, signed-in admin and role; mobile top bar and navigation drawer; route guards with a clear "no access" message. New **Dashboard** with live counts per role and recent activity. Shared page headings, status badges, and a data table that becomes a labelled list on phones (Orders, Commissions).
- **My Account** has its own layout (compact store header, account navigation, short footer) and sections: Overview, Orders (with order details), Profile (name and phone), Addresses (from past orders), Email preferences, Affiliate programme. The staff link is a small "Staff admin" link in the header, shown only to staff.
- **Fix:** the account's order list is filtered to the signed-in customer; staff accounts previously listed every customer's orders there.
- **Settings** rewritten in plain language by section, with statuses, explanations, fitting inputs, confirmation for unapproved rules, and naira entry for the withdrawal minimum (stored in kobo). Withdrawals, POD restriction enforcement and the attribution model are read-only. A database guard enforces the same rules.
- **Audit log** rewritten: readable event descriptions, person and time, filters (category, person, dates), search, 50 per page with "load older", expandable changes (money in naira), raw data only under "Technical details".
- **Affiliate dashboard:** status balances (pending, locked, available, reversed) are separated from "Paid out to you"; payouts stated as not open.
- **Dev database:** `20261209120000_admin_settings_audit` applied to the development project only.
- **Tests:** settings guard and audit feed (5 database tests), settings naira/kobo conversion, audit formatting, account layout staff link and navigation.

### Phase 2, increment 3: affiliate operations — 2026-12-08

- **Marketing consent:** the account-creation "news and offers" box now starts unticked; only an active tick subscribes. Guest sign-ups, preferences, unsubscribe and history are unchanged. Privacy Policy draft updated to match. Double opt-in reviewed and documented as blocked on the launch email domain (not built).
- **Affiliate dashboard** (account page): referral code and copyable link (active only), commission balances, recorded referral visits and credited orders, per-order commission with status and dates, adjustments with reasons, and an explanation of each status. Suspended and closed affiliates still see their figures. No customer information is shown; failed loads say "unavailable" rather than showing zeros. Withdrawals stay closed.
- **Admin Commissions** (finance and super admin): balances by affiliate, ledger with search and bucket/affiliate filters, order commission detail, recent affiliate and commission audit actions. Super admins can record credit or debit adjustments (reason required, audited, write-once); no edit or delete.
- **Affiliate terms (draft)** at `/affiliate-terms`, linked from the application form and dashboard: approved rules only, every open provision marked "Still to be decided"; no acceptance required.
- **Kitchen Power:** production time and the 4-litre minimum removed from the product description and short description; they remain in More information. Pricing and rules unchanged.
- **Security:** affiliates can no longer read `order_attributions` directly; rate limits on newsletter sign-up, referral capture and quotes (hashed IPs).
- **Dev database:** `20261208120000_affiliate_operations` and `20261208130000_rate_limit_grants` applied to the development project only.
- **Tests:** 13 new database tests (`affiliate-operations.test.ts`) and an affiliate-terms route test; two existing tests adjusted for the new audit row and table grants.

### Phase 2, increment 2: commission lifecycle; marketing subscriptions; product-page hierarchy — 2026-12-07

- **Dev database:** `20261206120000_affiliate_onboarding`, `20261207120000_commission_lifecycle` and `20261207130000_marketing_subscriptions` applied to the development project only, and verified there with checks that roll back (no test data left; AGY-100001 untouched).
- **Commission lifecycle:** ledger rows written by triggers from the order-time snapshots:
  - pending on order, locked on payment (Paystack verified or POD collected), available only when the order is completed and paid, reversed on cancellation or refund;
  - idempotent and append-only; nothing for self-referrals, inactive or expired attribution, beans or (disabled) bundles.
- **Balances and withdrawals:** `my_commission_summary()` and balances in `admin_list_affiliates()`. Withdrawal requests and manual payout records are built (finance approves, records reference and destination; the ledger moves available → withdrawn once) but **switched off** until the owner sets the policy.
- **Account page:** affiliates see their commission by bucket; the email preference now reads only the signed-in customer's own row (super admins previously saw the first row of all).
- **Marketing subscriptions:**
  - **homepage** "News and offers" section before the footer; **compact footer form** on other pages with the dark footer (not on checkout);
  - visitors subscribe without an account; signed-in customers subscribe in one click; subscribers see a subscribed state; unsubscribed people can subscribe again;
  - **account creation** offers a news-and-offers box, pre-ticked as the owner asked (legal confirmation pending, M1);
  - guest subscriptions are linked to the account with the same email; earlier opt-outs are never overridden;
  - append-only consent history (source, time, wording version, pre-ticked flag, actor);
  - **admin "Email subscribers"** screen (super admin): filter, search, history, unsubscribe on request;
  - queued marketing email to non-subscribers is skipped by the database; no marketing email is sent.
- **Privacy Policy draft:** the marketing paragraph now lists every way to subscribe.
- **Product pages:** the purchase area holds only the gallery, name, price, short description, options, quantity and Add to cart. Production time, online-payment-only, minimum order and the urgent/larger-order WhatsApp line move to a new **More information** section after Shelf life and storage, shown only when something applies (Kitchen Power). The "Made to order" badge and minimum line beside the price are gone from the product page (the unavailable badge stays); the gallery is no longer sticky and the purchase column is vertically centred on desktop.
- **Tests:** 31 new database tests (18 in `commission.test.ts`, 13 in `marketing.test.ts`) plus one notification test; the test stand-in's `auth.users` gains `raw_user_meta_data`.

### Phase 2, increment 1: affiliate onboarding and referral identity — 2026-12-06

Owner decision: Phase 2 (Affiliate accounts and commission operations) starts now; the remaining Phase 1b launch tasks stay documented for later.

- **New migration `20261206120000_affiliate_onboarding.sql`** (not yet applied to any Supabase project):
  - `affiliate_status` gains `rejected`; `affiliate_profiles` gains application and review columns (`applied_at`, `application_note`, `requested_code`, `reviewed_at`, `reviewed_by`, `review_note`);
  - `apply_as_affiliate(code, note)`: a signed-in customer applies (pending); a rejected applicant may apply again;
  - `admin_review_affiliate(id, approve, code, reason)`: super admin approves (issuing the requested, admin-chosen or a generated 8-character code, and recording Level 1) or rejects with a reason;
  - `admin_set_affiliate_status(id, status, reason)`: suspend, reinstate or terminate (final), with a reason;
  - `admin_list_affiliates()`: applications and affiliates with contact details, codes and attributed-order counts (super admin and finance);
  - internal `generate_referral_code()` (no 0/O/1/I/L), not callable through the API. Every review and status change is audit-logged.
- **Account page:** an "Affiliate programme" section to apply, see review status, or copy the referral link (`/?ref=CODE`).
- **Admin:** new **Affiliates** screen (finance can view; super admin approves, rejects, suspends, reinstates, terminates).
- **Unchanged:** referral capture, order attribution, commission snapshots, checkout, payments, inventory and delivery. Pending, rejected and suspended affiliates already earn nothing, because capture and attribution accept only active affiliates.
- **Tests:** 13 new database tests (`supabase/tests/affiliate-onboarding.test.ts`).

### Product pages: repeated delivery lines removed — 2026-12-06

- The product-page information list no longer repeats the three general delivery lines (Lagos, Mowe and Redemption Camp timing; interstate waybill timing; delivery charged separately). They remain on the FAQ and Delivery pages, and checkout still shows the fee for the customer's destination.
- Kitchen Power keeps its production time, online-payment-only and four-litre minimum lines.

### Phase 1b owner-review refinements and copy inventory corrections — 2026-12-06

- **Homepage:**
  - **Desktop hero:** header and hero fill the first screen (`min-height`, `100svh` with a `100vh` fallback, minus the header). It still grows with its content; phones are unchanged.
  - **Phone hero:** closer on the food (CSS scale on the same 800/1200/1536 files; `sizes` still matches the preload).
  - **Shop by need:** an all-round shadow on each image, not on the text card; the sentence now sits under the heading.
- **iPhone yellow tint on tapped or held images:** fixed. Long-press selects a linked image, and WebKit paints it with the `::selection` colour (gold). Images now have no selection tint, linked images are not selectable, links have no tap flash, and cards scale slightly when pressed.
- **Wordmark:** one `Wordmark` component (Agoyin; _Sauce_ in the italic accent; Special in red) in the header and both dark footers. The oversized footer wordmark is gone.
- **Videos:**
  - both are credited "Grace Adepoju — CEO of Velvety Foodies — @velvetyfoodies", with one shared style;
  - the "1 min" pill over the posters is removed (the videos and posters are untouched).
- **Kitchen Power gallery:** the catering photo is removed; only the product's own photo remains.
- **FAQ:** a compact red banner ("FAQ" / "Questions answered") and more space between topics and questions on phones.
- **Contact:** a compact red band on desktop only.
- **`vite.config.ts`:** formatted. Whitespace only; the Cloudflare `allowedHosts` entry is unchanged.
- **COPY_REQUIREMENTS_INVENTORY.md:**
  - video credits corrected;
  - items sorted into four categories (settled, copywriting, facts to confirm, policy decisions);
  - an answer sheet for the policy questions;
  - D13 now asks for the seasoning's composition.
- **Tests:** both video credits and no duration badge; the Kitchen Power gallery; the FAQ heading. 231 tests pass, and `npm run check` passes.
- No checkout, payment, delivery, stock, Pay on Delivery, pricing or authentication logic changed.

### Phase 1b design refinement and copy requirements audit — 2026-12-06

- **Announcements:** the moving announcement bar and its pause control are removed (and `src/config/brand.ts`). No replacement banner.
- **Header:** the "Agoyin Sauce Special" wordmark sits beside the unchanged logo (two lines on phones). The mobile menu has smaller, lighter items, no arrows, and a gold active item.
- **Type:** a more restrained heading scale. Section and product-detail headings are smaller; the product title keeps its own larger size.
- **Footers:** full on Home and About; compact elsewhere (no contact promotion; no WhatsApp line where the page already ends with one); minimal at checkout. The copyright reads "© {year} Agoyin Sauce Special. All rights reserved."
- **Homepage:**
  - the hero disc and outline frame are removed, the sticker has a soft contact shadow, and the photo is cropped closer on phones;
  - the need cards have a subtle shadow;
  - "Hot and ready" credits Grace Adepoju, CEO of Velvety Foodies (@velvetyfoodies), and "Get the 800g jar" is a gold outline button;
  - "From pot to plate" is a compact three-step row on desktop.
- **Buttons:** "View all products" is a red outline button on Home and product pages. New button variants: `outline-brand`, `outline-gold`.
- **Grids:** one column only below 360 px; two from 360 px. Product cards have smaller badges and aligned buttons.
- **Product pages:** smaller detail headings, and the video is full width on phones.
- **About:** the rejected cooking image is removed, the lead image is shorter on desktop, and the copy follows four parts using only published facts.
- **FAQ:** the red header is replaced by a plain "FAQ" heading, with quieter category headings.
- **New document:** `docs/COPY_REQUIREMENTS_INVENTORY.md`, a copy and policy brief for the owner and a copywriter.
- **Tests:** a no-marquee check, the footer variants by page, and the new FAQ heading. 230 tests pass.
- No checkout, payment, delivery, stock, Pay on Delivery or pricing logic changed.

### Phase 1b redesign refinement pass — 2026-12-06

- Owner-review refinements across the site (PHASE_1B_REDESIGN_PLAN.md, "Refinement pass"):
  - a single pausable announcement bar above the navigation;
  - fewer sparkles;
  - page headers matched to page purpose;
  - a reworked homepage story, video and hero depth;
  - product-led About copy;
  - the ingredients photo withheld pending the ginger question;
  - bundle contents shown with real product photos;
  - the Kitchen Power photo on Wholesale;
  - a restrained Contact page;
  - FAQ answers tightened to the published policy;
  - the staff link isolated and tested.
- No checkout, payment, delivery, Pay on Delivery or pricing logic changed.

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
