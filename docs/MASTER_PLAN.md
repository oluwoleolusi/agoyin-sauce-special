# Agoyin Sauce Special — Master Development Plan

**Status:** Development specification v1.1  
**Prepared:** 28 November 2026  
**Updated:** 30 November 2026 (Phase 1b, storefront refinement, added to §16)  
**Project approach:** Claude Code in VS Code, GitHub source control, Netlify frontend hosting, Supabase backend.

> This document is the project source of truth. Requirements marked **CONFIRMED** come from the supplied business brief or direct owner clarification. Requirements marked **PROPOSED** are implementation recommendations that should be reviewed. Anything marked **OPEN** must not be invented by the implementation agent.

---

## 1. Product vision and success criteria

Build a mobile-first direct-to-consumer e-commerce website for Agoyin Sauce Special that makes retail purchasing simple and trustworthy, while establishing the underlying platform for wholesale customers, affiliates, loyalty, Ambassador benefits and marketing automation.

The primary business outcome is **completed, fulfilled and profitable orders**, not merely attractive page views or orders initiated.

### Guiding principles

1. Retail purchase flow is the primary public journey. A customer should be able to buy without registering.
2. Affiliate, wholesale and loyalty capabilities are important business systems and must be represented in the initial data model and architecture. Affiliate attribution must work from the first retail release.
3. Keep the public navigation uncomplicated. Do not expose internal programme complexity to ordinary shoppers.
4. Business rules, prices, fees, thresholds and programme settings should be configurable by authorised administrators.
5. Financial records must be auditable. Do not represent wallet balances as editable numbers without underlying ledger transactions.
6. All payment, order, commission, inventory and reward calculations must be enforced server-side.
7. Build in tested vertical milestones. Do not ask Claude Code to generate the entire platform in one pass.

## 2. Brand and design direction

### 2.1 Brand identity

- Brand: **Agoyin Sauce Special**
- Brand archetype: Explorer.
- Positioning: premium African food brand celebrating authentic African cuisine and culinary heritage.
- Brand personality: authentic, culturally grounded, adventurous, confident, quality-focused.
- Mission language in the brief: bringing authentic African cuisine to customers' tables and helping preserve foods and culinary traditions.
- Working palette from brief (exact values were described as suggested, not finally approved):
  - Tomato red `#E53935`
  - White `#FFFFFF`
  - Black `#000000`
  - Supporting neutrals: stone, transparent glass and natural food textures.
- Use the original logo without alteration. The supplied ZIP contains `logo.jpeg`; verify resolution and transparent/vector alternatives before final production use.
- Photography direction: realistic premium food/product photography, natural light, appetising texture, uncluttered compositions, editorial quality, authentic cultural context.
- Avoid generic food-vendor graphics, excessive colours, cartoon food illustrations, clutter and unapproved logo changes.

### 2.2 Design reference

Reference website: https://nourisharkfoods.com/

Owner's direction: its aesthetic quality is very close to the desired standard. Treat it as general inspiration, not a template to copy. Preserve Agoyin Sauce Special's distinct brand identity and adapt only relevant interaction and presentation patterns.

Observed reference patterns worth considering:
- strong hero statement and direct Shop CTA;
- product categories and customer-favourite products;
- product cards with rating, concise benefit statement, price and Add action;
- wholesale discovery separate from ordinary retail shopping;
- quality/brand promise section;
- recipe/content area;
- social proof and WhatsApp support.

Do not copy Nourish Ark Foods' claims, product copy, reviews, prices, layout source code or brand assets.

### 2.3 Social accounts

Owner reports the handle `ewa_agoyinspecialist` on TikTok, YouTube, Instagram, Facebook and possibly X/Twitter. Verify each official profile before publishing outbound links. X/Twitter was not conclusively verified during initial research. Do not fabricate social URLs.

## 3. Product catalogue and confirmed commercial data

The original brief lists the following retail products and prices. These values should be seeded as editable catalogue data, not hard-coded into UI components.

| Product | Retail price |
|---|---:|
| Taste of Home Bundle | ₦20,380 |
| 10-Minute Survival Bundle | ₦21,940 |
| Complete Ewa Agoyin Bundle | ₦29,790 |
| Ewa Agoyin Sauce 800g | ₦12,530 |
| Ewa Agoyin Sauce 3-Jar Bundle | ₦35,618 |
| Kitchen Power — Agoyin sauce by the litre (minimum 4 L) | ₦15,650 per litre (4 L = ₦62,600) |
| Clean & Handpicked Beans 3kg | ₦9,410 |
| Spicy Agoyin Oil 1L | ₦7,850 |

### 3.1 Kitchen Power — Agoyin sauce by the litre (one product)

**Corrected 2026-12-11 (owner).** Earlier versions of this plan described the Kitchen Power Bundle and "custom sauce by litre" as two products. They are the **same product**: Kitchen Power is Agoyin sauce sold by the litre. One product record (`SAUCE-LITRE`), one price, one checkout path (DECISIONS D27).

- Retail minimum: 4 litres; whole-litre increments (4, 5, 6, 7 litres and up). The 4-litre option is the minimum order, not a separate fixed-quantity product.
- Retail price: ₦15,650 per litre (confirmed); 4 litres = ₦62,600.
- Price = litres × the current admin-configured per-litre price; minimum and price validated on the server.
- Production: normally 3–5 working days after payment; urgent orders only with management approval, immediate payment and available capacity.
- Online payment only: Pay on Delivery is never offered for an order containing it.
- Delivery charged separately.
- Affiliate commission per eligible litre at the affiliate's level.
- Wholesale: the "sauce by the litre" category (§7) is this product. Approved businesses need at least 10 litres for wholesale tiers; below 10 litres they buy at retail through the ordinary flow. The wholesale minimum does not change the 4-litre retail minimum.

### 3.2 Product information supplied directly by owner

For Ewa Agoyin Sauce:
- Ingredients: chilli peppers, palm oil, onions, salt and seasoning.
- Chicken is **not** an ingredient; the owner's mention of chicken was a joke/mistake.
- Owner stated there are no allergens. However, seasoning composition and supplier specifications should be checked before publishing a definitive allergen-free claim.
- Shelf life: 3 months (confirm whether this applies unopened and under specified storage conditions).
- Storage: freeze or refrigerate. Confirm exact packaging/storage wording and whether frozen/refrigerated shelf-life differs.
- Preparation: heat a pan and add palm oil or the brand's Spicy Ewa Agoyin Oil; reduce heat to low; add sauce, stir and heat for about one minute.
- Do not invent nutrition facts, health claims, preservative claims, NAFDAC registration details or manufacturing claims.

The Selar storefront is the additional source for product copy and bundle information:
https://selar.com/m/aganyinsaucespecial

Initial automated access to the Selar page was blocked (403). During implementation, inspect it manually in a normal browser and transcribe only verifiable details. Do not assume bundle contents from product names or image filenames.

### 3.3 Bundle contents — OPEN

The supplied ZIP includes images for:
- Taste of Home Bundle
- 10-Minute Survival Bundle
- Complete Ewa Agoyin Bundle
- Kitchen Power (sauce by the litre; image shows the 4-litre minimum)
- 3-Jar Sauce Bundle
- 800g Sauce
- Beans 3kg
- Spicy Ewa Agoyin Oil 1L
- Logo

Some visible asset imagery suggests product combinations, but images alone are not authoritative enough to define exact bundle contents, quantities or SKU inventory mappings. Confirm bundle contents against Selar or the owner before activating bundle inventory deduction and final product copy.

## 4. Delivery, fulfilment and Pay on Delivery

### 4.1 Delivery rates — owner clarification

Initial configurable delivery rules:
- Lagos: ₦5,000 throughout Lagos, including Mowe and Redemption Camp, where a direct dispatch-rider delivery can be arranged.
- Abuja: ₦4,000.
- Other states relatively close to Lagos: generally ₦4,000, subject to operational confirmation.
- Far northern destinations such as Kano: ₦8,000.
- These are starting rules; administrator must be able to edit rates and destination coverage.

Do not use a broad state-only assumption if actual serviceability is based on dispatch distance/route. Provide a delivery zone/rate configuration that can later support destination-specific overrides, quotes and unavailable locations.

Before order placement, show the delivery fee and explain that delivery is separate from product prices. Avoid promising an exact arrival date without confirmation. Show custom sauce production time separately from dispatch/transit time.

### 4.2 Pay on Delivery rules — owner clarification

- POD is generally available only in Lagos.
- First-time Lagos customers may use POD by default.
- A customer who misuses POD can be blacklisted/restricted from POD. They can still purchase using prepaid methods.
- An administrator can reinstate POD eligibility.
- Abuja POD may be enabled temporarily when the business has inventory physically available in Abuja. Administrators must be able to enable/disable Abuja POD independently.
- POD eligibility must be enforced server-side at checkout, not merely hidden in the browser.
- Record restriction/reinstatement actor, timestamp, reason and previous/new state.
- Do not assume all interstate destinations support POD.

**PROPOSED guest-customer implementation:** Because guest checkout is required and a first-time customer in Lagos should qualify, allow POD for a guest delivery address within an enabled POD zone. Capture and normalise the customer's phone number. Before accepting POD, check whether that phone number matches a customer with an active POD restriction. Use appropriate phone verification/rate limiting to reduce identity evasion. Define a privacy-conscious policy for phone-number matching. This proposal needs owner approval before production.

### 4.3 Returns, incorrect orders and damaged goods

Owner clarification:
- Damaged products may be replaced at management's discretion.
- If the business made an order-picking/fulfilment mistake, the business will correct it.
- If the customer made the mistake and the order has not been dispatched, the business can correct it if notified in time.
- If already handed to the rider, a change may be considered if the customer pays the extra rider cost for return and redelivery; otherwise the customer may need to accept the original order.
- There is no formal refund policy yet. Do not invent or publish one. Add an editable policy content area and mark policy publication as launch approval required.

## 5. Account types and permissions

Account concepts from the brief:
1. Customer
2. Affiliate (customer privileges plus affiliate features)
3. Business (approved wholesale access)
4. A Business account may also have affiliate privileges.
5. Ambassador is a status within the affiliate programme, not a separate account type.

Use composable roles/entitlements rather than mutually exclusive account types. A user can be a customer and also be an affiliate; an approved business can also have affiliate privileges.

Guest checkout must remain available.

### 5.1 Customer features
- Profile and addresses
- Order history and order status
- Loyalty balance and ledger history
- Referral information
- Submitted review status
- Account upgrade/application options

### 5.2 Affiliate features
- Referral URL and referral code
- Referral and qualifying sales metrics
- Affiliate level and progress
- Commission ledger: pending, locked, available, withdrawn, reversed
- Withdrawal requests and history
- Ambassador status, performance bonus and additional commission records

### 5.3 Business features
- Application and approval status
- Restricted wholesale catalogue/prices only after approval
- Category-specific minimum quantities and discount tiers
- Business order history and delivery status
- Optional affiliate privileges if approved

## 6. Affiliate programme — architecture is launch-critical

Affiliate functionality must not be treated as a late bolt-on. The initial architecture and first retail release must support referral capture and attribution, so retail orders can correctly record the originating affiliate.

### 6.1 Levels and thresholds

| Level | Qualification |
|---|---|
| Level 1 | Registration |
| Level 2 | ₦120,000 cumulative confirmed qualifying sales |
| Level 3 | ₦360,000 cumulative confirmed qualifying sales |

Thresholds configurable by admin. Confirm exact qualification calculation and reversal treatment in tests.

### 6.2 Fixed commissions per eligible unit

| Product | Level 1 | Level 2 | Level 3 |
|---|---:|---:|---:|
| Ewa Agoyin Sauce 800g | ₦1,000 | ₦1,300 | ₦1,500 |
| Custom sauce per litre | ₦750 | ₦1,250 | ₦1,750 |
| Spicy Agoyin Oil 1L | ₦800 | ₦1,000 | ₦1,200 |
| Beans 3kg | ₦0 | ₦0 | ₦0 |

Rules:
- Bundle commission is configured on the bundle itself; never derive it from component products.
- Bundle commission values are currently outstanding and must remain disabled/zero until approved.
- Delivery fees do not earn commission.
- Personal affiliate purchases do not earn affiliate commission.
- Personal qualifying purchases may still earn loyalty points.
- Wholesale orders may earn ordinary fixed affiliate commissions on eligible units, even when wholesale discounts apply, as specified in the brief.
- No commission on beans.
- Custom sauce commission is per litre; e.g. 10 litres at Level 3 = ₦17,500.
- Prevent duplicate attribution and duplicate commission records.
- Cancelled/refunded orders reverse associated commission records.

### 6.3 First-touch attribution

Owner specifically wants the original referring affiliate to receive credit when a visitor clicks their referral link, leaves, and later returns directly to the website to buy.

**PROPOSED default:** first valid affiliate touch wins, with a 30-day attribution window, configurable by admin.

Flow:
1. Affiliate shares a signed or opaque referral URL, e.g. `https://<domain>/?ref=<code>`.
2. On a valid referral landing, backend validates the affiliate and records the attribution event.
3. Store the attribution in a first-party cookie/local browser storage for continuity, with a server-side attribution record where possible.
4. On account registration or checkout, associate the referral attribution with the identified customer/order.
5. On later direct return within the attribution window, recover the stored attribution.
6. At order creation, persist the attributed affiliate ID and attribution snapshot on the order. Do not recalculate attribution later based on current cookie state.
7. If the user is already attributed to a valid first-touch affiliate, later affiliate links do not overwrite it by default.
8. Expired, invalid, self-referrals and restricted affiliates do not earn commission.
9. Respect applicable consent/privacy requirements for non-essential tracking. The referral mechanism should be documented transparently.
10. Provide attribution audit events to resolve disputes.

Limitations to explain in affiliate terms: cookie deletion, private browsing, blocked storage and switching devices without signing in may prevent attribution continuity. Do not claim cross-device tracking unless the customer is identified and the system can lawfully associate activity.

**OPEN owner decision:** Confirm 30 days and first-touch override policy before launch. The business brief does not specify an attribution window or multi-affiliate conflict policy.

### 6.4 Commission lifecycle and withdrawals

Commission state:
- Order placed: Pending
- Payment confirmed: Locked
- Processing / dispatch / delivered: Locked
- Entire order delivered and marked Completed: Available
- Cancelled/refunded: Reversed

For POD orders, payment state and order completion need separate handling. Commission should only become available once the entire order is delivered, administratively completed and any required payment collection is confirmed. Do not release commission merely because an order is marked delivered if payment was not collected.

Build:
- withdrawal request creation;
- admin review/approval/rejection;
- manual payout record initially;
- payout reference, amount, destination snapshot, actor and timestamp;
- wallet ledger transaction on withdrawal completion;
- audit log.

Automated payouts can be integrated later. Do not collect or expose bank information unnecessarily; use a secure, access-controlled payout-details flow.

**OPEN:** minimum withdrawal, payout cadence, bank details requirements, fees and approval SLA.

## 7. Wholesale pricing

Only approved Business Accounts may view wholesale prices.

Minimums apply independently by category; categories cannot be combined to meet another category's minimum.

| Category | Business minimum |
|---|---:|
| Sauce 800g | 12 jars |
| Sauce by litre | 10 litres |
| Beans 3kg | 10 bags |
| Spicy oil 1L | 10 bottles |

### Wholesale tiers

| Category / quantity | Discount per unit | Business unit price |
|---|---:|---:|
| Sauce 800g — 12–20 | ₦500 | ₦12,030 |
| Sauce 800g — 21–50 | ₦1,000 | ₦11,530 |
| Sauce 800g — 51–100 | ₦1,500 | ₦11,030 |
| Sauce 800g — 101–1,000 | ₦2,000 | ₦10,530 |
| Sauce 800g — above 1,000 | ₦2,500 | ₦10,030 |
| Sauce/litre — 10–19 | ₦500 | ₦15,150 |
| Sauce/litre — 20–49 | ₦750 | ₦14,900 |
| Sauce/litre — 50+ | ₦1,000 | ₦14,650 |
| Beans 3kg — 10–19 | ₦200 | ₦9,210 |
| Beans 3kg — 20–49 | ₦300 | ₦9,110 |
| Beans 3kg — 50+ | ₦400 | ₦9,010 |
| Oil 1L — 10–19 | ₦300 | ₦7,550 |
| Oil 1L — 20–49 | ₦500 | ₦7,350 |
| Oil 1L — 50+ | ₦700 | ₦7,150 |

Boundary rule: exactly 1,000 sauce jars receives ₦2,000 discount; ₦2,500 discount applies only above 1,000. Discounts calculated independently by category. Promotions cannot be combined unless admin approves. Delivery separate. Wholesale purchases do not earn loyalty points.

All rates/minimums/tiers must be database-configurable and server-calculated. Include admin quotation workflow for exceptional orders.

**Agreed interpretation (2026-12-11).** Wholesale is a discounted price arrangement for approved business customers buying larger quantities of the same products; it uses the same product records and checkout. "Sauce by the litre" is Kitchen Power (§3.1): retail from 4 litres, wholesale tiers from 10 litres; a business ordering fewer than the category minimum buys at retail through the ordinary flow. The two bean varieties count together towards the beans minimum and tier, each line keeping its variety. No VAT is added or assumed (see §18).

## 8. Loyalty and Ambassador programme

### 8.1 Loyalty earning rules

| Qualifying activity | Points |
|---|---:|
| Spend ₦10,000 | 100 |
| Successful customer referral | 1,000 |
| Approved Instagram tag | 20 |
| Approved social post/story share | 100 |
| Verified and approved product review | 200 |
| Approved business/store referral after first purchase | 1,000 |

- 100 points = ₦100 store credit.
- Minimum redemption: 500 points.
- Store credit only; no cash withdrawal, transfer, delivery-fee payment or conversion to affiliate commission.
- Wholesale purchases do not earn points.
- Qualifying affiliate personal purchases may earn points.
- Purchase points calculated on qualifying product spend excluding delivery and credited after order completion.
- Referrals require verified qualifying purchase; prevent duplicates/fraud.
- Instagram tags max 5 approved per day.
- Social shares max 1 approved per month.
- Review reward only after admin approval; one reward per qualifying purchase.
- Business referral reward only after approval and first qualifying purchase.
- Points expire after 12 months of account inactivity; send reminders and display expiry information.
- Keep loyalty ledger/store credit separate from affiliate commission ledger.

### 8.2 Ambassador programme

- Five Ambassador positions.
- Assessment every four months.
- Affiliates with at least ₦5,000,000 qualifying sales are eligible; five highest performers appointed.
- If fewer than five qualify, appoint only those meeting the threshold.
- One-time 2% performance bonus on qualifying product sales during completed four-month period, after discounts, excluding delivery, refunds and cancellations.
- During active four-month appointment, additional 1% commission on eligible sauce 800g and custom sauce per litre, on product value after discounts and excluding delivery.
- Additional 1% is on top of normal fixed commission.
- Beans and spicy oil excluded from additional 1%.
- Existing appointment benefits continue until expiry if affiliate does not requalify.
- Requalification creates a new appointment and new performance bonus.
- Admin controls optional benefits and recognition.

**OPEN:** Confirm precise period boundaries, treatment of order completion after period end, refunds posted after bonus calculation and the accounting/payment schedule.

## 9. Storefront information architecture and UX

### 9.1 Primary navigation

Recommended compact navigation:
- Home
- Shop
- About
- Wholesale
- Contact
- Account
- Cart

Affiliate and Loyalty programme information can have dedicated landing pages linked in the footer and account area. Do not make them compete with Shop in the primary navigation.

Blog can be launched only if content is ready and someone owns its maintenance. The original brief lists a blog but it is not a conversion prerequisite.

### 9.2 Sitemap

Public:
- Home
- Shop / product categories
- Product detail
- Cart
- Checkout
- Order confirmation
- About
- Wholesale information/application
- Affiliate programme information/application
- Loyalty programme information
- Contact / FAQ
- Privacy / cookie policy
- Terms
- Delivery and fulfilment policy
- Returns/damaged goods policy (only after owner approval)

Authenticated:
- Customer account
- Profile and addresses
- Orders and order detail/tracking
- Loyalty and store credit
- Review submissions/status
- Affiliate dashboard
- Referral performance
- Commission wallet
- Withdrawal requests
- Business dashboard
- Wholesale orders

Admin:
- Overview
- Products and categories
- Bundles and bundle components
- Inventory
- Orders
- Customers and POD restrictions
- Delivery zones/fees
- Business applications and wholesale tiers
- Affiliate applications and settings
- Attribution and referrals
- Commissions and withdrawals
- Loyalty and store credit
- Ambassador periods/rankings
- Reviews
- Marketing/consent/automations
- Content pages
- Reports
- Audit log
- Admin roles/settings

### 9.3 Homepage hierarchy

1. Brand header with Shop and cart.
2. High-quality food/product hero image, concise value proposition and clear Shop CTA.
3. Bestsellers / customer favourites.
4. Shop by need: everyday home cooking, bundles/stock-up, business/wholesale.
5. Product quality and brand story.
6. Serving suggestions / meal inspiration.
7. Genuine customer reviews/testimonials.
8. Delivery, payment and support reassurance.
9. Footer with secondary programme links and policies.

Do not invent review counts, star ratings, awards, customer numbers, claims or testimonials.

### 9.4 Product page

Above fold:
- clear product images, including packaging/scale and food-use imagery;
- name, price, size/quantity and availability;
- verified rating only when reviews exist;
- quantity control;
- prominent Add to Cart;
- production/delivery information where relevant;
- clear delivery estimate/fee estimator.

Below:
- concise product explanation;
- ingredients and allergen information verified from labels/supplier specifications;
- taste/spice description;
- usage/preparation instructions;
- storage and shelf-life details;
- bundle contents;
- nutrition information only if substantiated;
- FAQs;
- verified purchaser reviews.

For bundle product pages show every included item and quantity. Do not activate bundle inventory deduction until component mapping is confirmed.

### 9.5 Checkout principles

- Guest checkout is prominent and fully supported.
- Do not require account creation before purchase.
- Capture only necessary contact and delivery information.
- Explain why phone number is needed for dispatch coordination.
- Show product subtotal, delivery fee, discounts and total before payment.
- Payment options based on actual location and eligibility.
- Paystack payment confirmation must be verified server-side/webhook.
- Show a clear order confirmation and send transactional notification.
- Offer account creation after purchase using already supplied details.
- Marketing opt-in must be separate and optional.
- Provide a WhatsApp support route without forcing customers to leave the purchase flow.

## 10. Payment and order lifecycle

### 10.1 Paystack

Use Paystack as primary gateway for enabled methods (cards, bank transfer, USSD subject to actual merchant account configuration). Do not promise a method until confirmed in the live merchant account.

Security:
- Initialise transactions from trusted server-side code.
- Validate amount, currency, order reference and customer/order association.
- Verify transaction server-side and process signed webhooks.
- Handle duplicate webhooks idempotently.
- Never trust the browser success redirect as proof of payment.
- Never store raw card data.
- Record gateway references and payment state transitions.
- Handle failed, abandoned, pending and successful payment states.
- Reconcile payment status before fulfilment.

### 10.2 Order statuses

- Pending Payment
- Payment Confirmed
- Processing
- Ready for Dispatch
- Dispatched
- Delivered
- Completed
- Cancelled
- Refunded

Completed only when entire order delivered. Split deliveries cannot complete until all items are delivered. For POD, include payment-collection status or a linked payment collection record; delivered does not necessarily mean paid.

### 10.3 Inventory

- Track inventory movements in an auditable stock ledger.
- Reserve stock during checkout only with a defined expiry/cleanup process.
- Deduct or commit stock according to confirmed payment/order policy.
- Admin manual adjustments require reason and audit log.
- Bundle stock should deduct component quantities if bundle is virtual; if pre-assembled, track bundle SKU stock. Owner must confirm operational model.
- Custom sauce should support production capacity/availability controls rather than promise unlimited immediate production.
- Avoid overselling under concurrent orders using database transactions/atomic stock operations.

## 11. Technical architecture

### 11.1 Proposed stack

- Frontend: React, TypeScript, Vite.
- Styling: Tailwind CSS or a small, consistent component system. Choose one; avoid mixing multiple styling frameworks without a clear need.
- Routing: React Router.
- Backend: Supabase (PostgreSQL, Auth, Storage, Edge Functions).
- Database access: typed Supabase client; migrations committed to Git.
- Payments: Paystack through server-side Edge Functions and webhooks.
- Hosting: Netlify for frontend; connect GitHub repository.
- Email: choose a transactional email provider after checking cost, deliverability, domain authentication and regional support.
- Error monitoring: lightweight error tracking with privacy-conscious configuration.
- Analytics: GA4 and Meta tools only with consent where required.
- WhatsApp: initially a direct click-to-chat support link; automated WhatsApp Business messaging only after provider, templates and consent are confirmed.

### 11.2 Architecture caveats

Supabase free tier may be sufficient for development and an early low-volume launch, but review current limits, backup/restore options, inactivity policies and production requirements before launch. Do not assume free tier provides production-grade backup guarantees.

Netlify hosts the frontend; it is not the business database. Never put Supabase service-role keys or Paystack secret keys in frontend environment variables.

Use Supabase Row Level Security for user-owned records and role-based admin access. Sensitive operations (prices, order totals, stock, commissions, withdrawals, rewards, POD restrictions) must run in trusted server-side functions with explicit authorisation.

### 11.3 Environment variables

Create `.env.example` with names only and safe placeholders. Likely variables:
- VITE_SUPABASE_URL
- VITE_SUPABASE_ANON_KEY
- PAYSTACK_SECRET_KEY (server-side only)
- PAYSTACK_PUBLIC_KEY (only if required client-side)
- SUPABASE_SERVICE_ROLE_KEY (server-side only)
- APP_BASE_URL
- EMAIL_PROVIDER_API_KEY (server-side only)
- WEBHOOK_SECRET / verification configuration as appropriate

Do not commit `.env`, credentials, private keys, production secrets or real customer data. Configure secrets in Netlify/Supabase dashboards.

## 12. Initial database domain model

Design migrations and relationships before implementing business workflows. Names may be adjusted by the developer, but preserve domain separation.

Core:
- profiles
- user_roles / entitlements
- addresses
- products
- product_categories
- product_images
- product_variants or product_options (only if needed)
- bundles
- bundle_components
- inventory_locations
- inventory_movements
- stock_reservations
- delivery_zones
- delivery_rates
- delivery_overrides
- orders
- order_items
- order_status_history
- payments
- payment_events
- reviews
- review_moderation_events

Affiliate:
- affiliate_profiles
- affiliate_levels
- affiliate_level_history
- referral_codes
- referral_clicks / attribution_events
- customer_attributions
- order_attributions (immutable attribution snapshot)
- commission_rules
- commission_ledger
- withdrawal_requests
- withdrawal_payouts

Wholesale:
- business_profiles
- business_applications
- business_approvals
- wholesale_categories
- wholesale_tiers
- business_quotes

Loyalty:
- loyalty_rules
- loyalty_ledger
- store_credit_ledger
- loyalty_redemptions
- engagement_reward_submissions

Ambassador:
- ambassador_periods
- ambassador_rankings/snapshots
- ambassador_appointments
- ambassador_bonus_ledger

Administration and communications:
- admin_audit_log
- consent_records
- notification_templates
- notification_events
- marketing_subscriptions
- automation_definitions
- automation_runs

Important data rules:
- Use integer kobo for NGN monetary amounts where practical (₦1 = 100 kobo), and clearly distinguish displayed naira from stored minor units.
- Store timestamps in UTC; display in Africa/Lagos.
- Use immutable ledger rows for financial movements; corrections are compensating entries, not destructive edits.
- Add unique/idempotency constraints for payment event IDs, commission source order-item/rule combinations, reward source events and withdrawal references.
- Persist snapshots of product name, SKU, unit price, quantity, discounts and applicable commission rule on order items.
- Persist attribution on the order so later cookie changes cannot alter an existing order's affiliate.
- Apply database constraints and server validation to critical quantities and statuses.
- Keep admin audit logs with actor, timestamp, action, entity, before/after values and reason where applicable.

## 13. Security, privacy and compliance

- Supabase RLS enabled on all customer/business/affiliate data tables.
- Least-privilege access for admin staff.
- No secret keys in client bundles or Git.
- Validate every financial or permission-changing action server-side.
- Verify Paystack webhook signatures and process idempotently.
- Rate-limit authentication, referral, checkout and public forms.
- Protect against duplicate order submissions.
- Use secure password reset and email verification policies.
- Separate transactional messages from marketing.
- Provide privacy notice, terms and consent controls.
- Do not activate non-essential advertising tracking before required consent.
- Provide cookie accept/reject controls where required.
- Keep consent records and respect opt-outs.
- Avoid claiming a product is allergen-free until seasoning and supplier details are verified.
- Confirm applicable NAFDAC and food-label requirements with the business before publishing regulated product information.

## 14. Marketing, analytics and reviews

Track consent-permitted events:
- PageView
- ViewContent
- AddToCart
- InitiateCheckout
- Purchase

Use unique event IDs and deduplication where browser and server events are both sent. Purchase should correspond to verified payment/valid fulfilment event according to the selected reporting definition.

Abandoned cart:
- only for identifiable visitors with legitimate contact details and appropriate messaging permission;
- configurable reminder delay and count;
- include actual cart items and secure resume link;
- stop after purchase, opt-out, cart deletion or expiry;
- do not email anonymous visitors.

Reviews:
- verified purchasers only;
- review tied to purchased product/order item;
- pending approval by default;
- only approved reviews appear publicly;
- one review reward per qualifying purchase;
- review reward only after approval;
- admin moderation audit history.

## 15. Admin dashboard requirements

Admin must manage without code changes:
- products, descriptions, prices, images, availability;
- bundles and component mappings;
- inventory and stock adjustments;
- orders, payments and status transitions;
- delivery zones, fees, POD availability by zone and customer POD restrictions;
- business applications and wholesale pricing tiers;
- affiliate approvals, levels, commission rules, referrals and withdrawals;
- loyalty rules, reward approvals and store-credit adjustments;
- Ambassador periods, qualification and bonus settings;
- reviews and moderation;
- content pages and FAQ;
- consent and marketing settings;
- reports and audit logs.

Use separate admin permissions where practical (e.g. order operator, content editor, finance operator, super admin). Financial adjustments and permission changes require audit trails.

## 16. Phased implementation roadmap

> **2026-12-09 (D74): launch scope changed.** The existing retail store launches now; this roadmap's gating (Phase 1b sign-off before launch) no longer applies. Phases 4–6, affiliate payout automation and level progression, abandoned-cart emails and new wholesale features are post-launch work. See LAUNCH_CHECKLIST.md §0 for the remaining launch steps.

### Phase 0 — Repository, architecture and project foundation
Deliver:
- GitHub repo initialised with main branch and development workflow.
- Vite React TypeScript application.
- Supabase project connection and initial migration setup.
- Environment variable strategy and `.env.example`.
- linting, formatting, type checking and test runner.
- README and project documentation.
- Netlify preview deployment from GitHub.
- Initial design tokens and responsive shell.

Acceptance:
- app runs locally using documented steps;
- preview deploy works;
- no secrets committed;
- CI checks pass;
- Supabase schema migrations are version-controlled.

### Phase 1 — Retail storefront and order foundation
Phase 1 delivers a **functional** storefront. Visual refinement to launch standard is Phase 1b, which must be completed before retail launch.

Deliver:
- responsive homepage, shop/catalogue and product detail pages;
- catalogue seeded from confirmed data;
- cart with persistent session state;
- custom sauce per-litre selector (minimum 4, integer increments);
- guest checkout;
- address capture and delivery rate calculation;
- Lagos POD default and admin-controlled Abuja POD toggle;
- customer-level POD blacklist/reinstatement;
- Paystack server-side transaction initiation and webhook verification;
- orders, payment records and status history;
- basic admin product/order/delivery management;
- basic affiliate referral capture and immutable order attribution from first release;
- baseline consent and analytics architecture.

Acceptance:
- guest can place a valid order;
- product price and total cannot be manipulated from browser;
- custom sauce quantity under 4 rejected server-side;
- delivery fee is shown before payment;
- POD only offered in enabled zones and to eligible customer/guest identity;
- restricted phone/customer cannot use POD;
- Paystack webhook marks payment correctly;
- duplicate webhook cannot duplicate payment/order/stock/commission events;
- failed payment does not become paid;
- order confirmation works;
- affiliate click is captured and valid attribution persists through direct return within the window;
- order stores affiliate attribution snapshot;
- no commission is released merely because payment is confirmed;
- mobile layout and keyboard/accessibility basics tested.

### Phase 1b — Storefront refinement

**Added 2026-11-30 by owner decision (DECISIONS.md D56).** Sits after Phase 1 retail integration and **before the first retail launch**. Phases 2–7 keep their numbers.

**Why:** the Phase 1 storefront is **functional but not visually final**. It works end to end and meets the accessibility basics, but it falls short of the brand direction in §2. In particular:
- there is no hero or food photography;
- product photos don't match each other and some need replacing (R12);
- the About page is minimal;
- the homepage does not yet read as a premium brand.

The gap is mainly assets and content, not code.

**Scope rule:** this is a refinement exercise, **not a rebuild**. Keep:
- the technical architecture (React, Vite, Tailwind v4 tokens, Supabase, Edge Functions);
- the existing components, routes and data model;
- the cart, checkout, payment and Pay on Delivery behaviour, and all server-side business rules.

Visual changes go through the existing design tokens and components. No database, pricing or business-rule changes belong in this phase.

**Timing:**
- Implementation starts only after Phase 1 integration is complete: checkout and Paystack test-card testing, opening stock, Netlify preview, real-device testing and rate limiting.
- **Photography, brand decisions and content preparation by the owner can run in parallel with Phase 1 integration**, and should start early, because they take longest.

Objectives:
- Bring the storefront up to the premium, culturally grounded standard in §2 (Nourish Ark Foods as a quality reference, not a template).
- Make the mobile experience feel deliberate, not just responsive.
- Close the remaining §9.3–§9.4 content gaps.
- Make pages fast on Nigerian mobile networks.

Owner-supplied inputs (required before the matching work starts):
- **Photography:**
  - a hero image;
  - food and serving (lifestyle) images;
  - replaced or explicitly approved product photos (R12), ideally on consistent backgrounds, with packaging and scale shots where useful.
- **Visual identity:**
  - final brand colours (the working red is `#D32F2F`, D35);
  - approval or change of the fonts (Fraunces and Manrope, D2);
  - confirmation that the transparent PNG logo is the final asset.
- **Content:**
  - the brand story for the About page (founder, origin, process, as the owner wishes to share);
  - taste and spice descriptions per product;
  - FAQ answers;
  - oil and beans ingredients and storage (N3, N4).

Deliverables:
- **Visual identity:** final colours and fonts applied through the existing `@theme` tokens; consistent spacing, type scale, card and button styles across customer pages; a proper favicon set (small PNG sizes and an Apple touch icon).
- **Homepage:**
  - a reworked hero with real photography and the Shop CTA;
  - a clear §9.3 hierarchy without repeated sections;
  - featured products chosen by staff or by real sales, not the first six in the catalogue;
  - brand story and reassurance sections;
  - a reviews area only when genuine reviews exist.
- **Product presentation:**
  - a product image gallery (packaging, scale, food use);
  - consistent card imagery;
  - a mobile product grid that avoids very long single-column scrolling.
- **Product-page improvements:**
  - taste and spice description;
  - a delivery fee estimator using the existing server quote (`delivery_methods_for` / checkout quote), with no new pricing logic;
  - FAQs;
  - clearer layout of ingredients, storage and bundle contents.
- **FAQs:** a customer FAQ (ordering, delivery, Pay on Delivery, storage, returns), linked from Contact, the footer and product pages.
- **About page:** the owner's brand story with photography.
- **Mobile experience:**
  - navigation, product grid, product page and checkout reviewed on real phones;
  - touch targets and sticky add-to-cart where it helps.
- **Image and performance optimisation:**
  - responsive, compressed images (for example WebP alongside the untouched originals);
  - lazy loading below the fold;
  - code splitting to bring the main JavaScript chunk under the 500 kB build warning;
  - a measured performance check on a mid-range phone and a slow connection.
- Small functional gaps found in the Phase 1 review: offer account creation after purchase (§9.5).

Acceptance:
- the owner signs off each customer page (Home, Shop, product pages, About, Contact, Wholesale, FAQ, Cart, Checkout, Account) against §2;
- no unapproved product photo remains (R12 closed);
- no unverified claims, reviews, ratings or social links appear (§17 rules still apply);
- checkout, Pay on Delivery, pricing and payment behaviour are unchanged: all existing tests pass, and the Phase 1 end-to-end checks are re-run;
- the delivery estimator shows the same fee as checkout for the same address and cart;
- tested on real Android and iPhone devices and common browsers, with no horizontal scrolling and keyboard and screen-reader basics passing (axe clean);
- performance targets met: Lighthouse mobile performance and accessibility of at least 90 on Home and a product page, and the largest image under 300 kB as served;
- docs updated (PROJECT_STATUS, CHANGELOG, DECISIONS for any design decisions).

### Phase 2 — Affiliate accounts and commission operations
Deliver:
- affiliate registration/application and admin approval if required;
- affiliate link/code generation;
- levels and qualifying sales progression;
- commission rules for approved products;
- pending/locked/available/reversed wallet;
- withdrawal requests and manual payout records;
- affiliate dashboard and admin views;
- business referral attribution compatibility.

Acceptance:
- self-purchase generates no affiliate commission;
- bundle commission remains disabled until configured;
- 800g, oil and custom sauce commission calculations match approved rules;
- custom sauce commission uses litres;
- commission stays locked until full order completed and paid;
- cancellation/refund reverses commission;
- duplicate events cannot duplicate commission;
- withdrawal cannot exceed available balance;
- every wallet transaction is auditable.

Status (2026-12-08, development project only): onboarding, codes and links, commission lifecycle, balances, affiliate dashboard, admin views with auditable adjustments, and a draft terms page are built and verified. Level progression is built (2026-12-11) with the agreed qualifying-sales definition; automatic promotion, withdrawals/payouts and wholesale commission are built but switched off until the owner activates them. **Phase 2 engineering is closed** (PROJECT_STATUS.md, OWNER_DECISIONS_REQUIRED.md).

### Phase 3 — Wholesale
Deliver:
- business application and approval;
- wholesale-only pricing visibility;
- per-category minimums and quantity tiers;
- bulk cart/order flow;
- business dashboard and quote handling.

Acceptance:
- unapproved account cannot retrieve wholesale prices via API;
- category minimums are enforced independently;
- 1,000 sauce jars uses ₦2,000 discount and 1,001 uses ₦2,500;
- mixed category discounts calculate independently;
- wholesale orders do not earn loyalty points;
- affiliate commissions on eligible wholesale units follow approved rules.

Status (2026-12-11, development project only, not committed): built and tested. Database (`20261211130000_wholesale.sql`, applied to dev): business applications and approval (CAC optional, super-admin approve / reject / more information / suspend / reinstate, all audited), wholesale tiers visible only to approved businesses and staff, per-category minimums and tiers (the two bean types count together; Kitchen Power wholesale from 10 L, retail still from 4 L), server-side pricing through `price_line`, quotations (request → priced by a super admin → accept or decline → ordered once at the agreed prices, which later tier changes do not alter), wholesale orders marked `pricing_context = 'wholesale'` so Phase 4 loyalty can exclude them, and wholesale commission behind a locked setting that is **off**. Frontend: the Business account section (application and status, price list, bulk order with tier and minimum guidance, quotations, wholesale order history), a wholesale checkout reusing the ordinary checkout, the public Wholesale page, and the admin Wholesale page (applications, quotations, pricing) with “Wholesale” badges on orders. Not yet possible end to end: placing a wholesale order needs the updated `checkout` Edge Function deployed (it is not deployed yet, Phase 1 step 2). No loyalty system exists yet (Phase 4). Wholesale uses the ordinary delivery and payment rules unchanged, so outside the Lagos delivery area every wholesale order (all minimums exceed 8 kg) needs a manual delivery quote and cannot be placed online. **Approved future requirement (W5, not built):** such orders get an administrator-generated delivery quotation (order waits for a delivery quote → admin adds the actual logistics cost → business accepts the complete quotation → pays online → fulfilment), with delivery kept separate from product prices and no hard-coded fee. VAT (W2), quotation payment arrangements (W3) and Pay on Delivery for large Lagos wholesale orders (W6) remain owner decisions.

### Phase 4 — Loyalty
Deliver:
- loyalty ledger and earning rules;
- referrals and engagement submissions;
- store credit conversion and redemption;
- expiry and reminders.

Acceptance:
- points earned only for eligible events;
- duplicate rewards prevented;
- 100 points = ₦100 credit;
- minimum redemption 500 points;
- store credit cannot be withdrawn or transferred;
- wholesale purchases excluded;
- affiliate commission wallet remains separate.

### Phase 5 — Ambassador programme
Deliver:
- four-month periods;
- qualifying sales and top-five ranking;
- appointments and expiry;
- 2% period bonus and additional 1% eligible sauce commission;
- admin controls and reporting.

Acceptance:
- only eligible top five at or above threshold appointed;
- fewer than five qualifying affiliates handled correctly;
- 2% bonus and additional 1% commission calculated separately;
- benefits end at appointment expiry unless requalified;
- refunds and cancellations handled consistently.

### Phase 6 — Reviews and marketing automation
Deliver:
- post-delivery review requests;
- review moderation;
- abandoned-cart email;
- email segmentation and campaigns;
- Meta/Google consent-aware tracking;
- transactional and marketing notification templates.

Acceptance:
- review only from verified purchase;
- pending review is not public;
- only approved review affects rating/count;
- review reward once after approval;
- abandoned cart email only sent to eligible identified contact;
- reminders stop after purchase/opt-out;
- non-essential tracking respects consent.

### Phase 7 — Reports, hardening and launch
Deliver:
- sales/product/customer/wholesale/affiliate/loyalty/withdrawal/refund reports;
- audit trail review;
- performance and accessibility pass;
- backup/recovery verification;
- payment and order reconciliation;
- launch checklist and operational runbook.

## 17. Claude Code working protocol

Claude Code must treat this document as the project specification, but must not blindly implement ambiguous requirements.

### Mandatory workflow
1. Read `MASTER_PLAN.md` and `PROJECT_STATUS.md` before starting each session.
2. Inspect the repository and existing code before modifying anything.
3. Work only on the current approved milestone.
4. Before implementation, summarise the planned files, schema changes and risks.
5. Ask for clarification when a decision is marked OPEN and materially affects implementation. Do not invent business policy.
6. Implement in small, reviewable increments.
7. Run formatting, lint, type checks, unit/integration tests and build after changes.
8. Fix failures before reporting completion.
9. Update `PROJECT_STATUS.md`, `CHANGELOG.md` and relevant technical documentation.
10. Report what changed, tests run, results, outstanding issues and the next recommended task.
11. Do not proceed to the next major milestone without user approval.

### Non-negotiable engineering rules
- No secrets in source control.
- No client-side-only financial/business-rule enforcement.
- No direct editing of ledger balances.
- No destructive financial history edits.
- No skipping webhook verification.
- No silent changes to prices or business rules.
- No fake reviews, ratings, testimonials, product claims or social links.
- No publishing unconfirmed product bundle contents.
- No unapproved refund policy.
- No production deployment or database migration against production without explicit approval.
- Use database migrations; do not rely on undocumented manual schema edits.
- Keep dependencies minimal and explain any significant new dependency.

### Documentation files to maintain
- `MASTER_PLAN.md` — this specification.
- `PROJECT_STATUS.md` — current phase, completed work, blockers and next task.
- `DECISIONS.md` — dated decisions and rationale.
- `CHANGELOG.md` — meaningful implementation changes.
- `docs/ARCHITECTURE.md` — system boundaries, data flows and security.
- `docs/DATABASE.md` — schema, relationships and migration instructions.
- `docs/OPERATIONS.md` — admin workflows, payments, orders, backups and recovery.
- `docs/TESTING.md` — test strategy and acceptance cases.

## 18. Outstanding decisions and launch blockers

Do not block the project foundation on all of these. Resolve each before the related feature or public claim launches.

### Required before final retail launch
- Complete Phase 1b (storefront refinement) and obtain the owner's sign-off.
- Supply Phase 1b inputs: photography, final brand colours and fonts, brand story, taste descriptions and FAQ answers (can start now, in parallel with Phase 1 integration).
- Confirm all product descriptions and exact bundle contents from Selar/owner.
- ~~Confirm custom sauce per-litre current price.~~ Confirmed: Kitchen Power ₦15,650 per litre.
- Confirm packaging label ingredients, seasoning composition and allergen statement.
- Confirm whether 3-month shelf life applies unopened and under what storage conditions.
- Confirm storage wording (refrigerated/frozen) and any after-opening guidance.
- Confirm applicable NAFDAC registration/label details.
- Confirm delivery destination coverage and current fees, especially what “near Lagos” means operationally.
- Approve guest POD phone matching/verification policy.
- Approve damaged goods/incorrect order/refund policy wording.
- Confirm Paystack merchant account and enabled payment channels.
- Confirm sender email/domain and transactional email provider.
- Verify official social profile URLs.
- Obtain domain and configure DNS when ready.
- Confirm final brand colour values and logo asset quality.

### Required before affiliate launch
- Confirm first-touch attribution duration (proposed 30 days).
- Confirm first-touch precedence and whether any admin override is allowed.
- Confirm bundle commission rates.
- Confirm affiliate withdrawal minimum, payout schedule and bank payout process.
- ✅ Qualifying sales (2026-12-11): completed, fully paid product sales credited to the affiliate; no delivery, self-purchases, cancelled or refunded orders; refunds never demote; manual changes by a super admin with a reason. Automatic progression stays off until the owner switches it on.
- ✅ Wholesale commission (2026-12-11): ordinary fixed per-unit rate at the affiliate's level, not reduced by the wholesale discount; never on delivery; no self-purchases. Built and switched off until the owner activates it.

### Required before wholesale launch
- ✅ Business approval (2026-12-11): management review of every application; CAC number optional (never an automatic rejection); super admin approves, rejects with a reason, requests more information, suspends or reinstates.
- Tax (open): VAT treatment is not established. Do not add VAT, hard-code 7.5% or describe wholesale prices as VAT-inclusive or exclusive until the applicable Nigerian tax treatment is confirmed. The pricing engine must be able to take a tax configuration later.
- Quotation payment (open): how quotation-derived orders are paid (deposits, credit, deadlines). Until decided they use the ordinary checkout payment options.

### Required before loyalty/Ambassador launch
- Confirm period boundaries, reward moderation and anti-fraud procedures.
- Confirm handling of refunds after Ambassador period bonus calculation.

## 19. Launch acceptance checklist

- [ ] Customer can browse and buy without account creation.
- [ ] All product prices and availability are admin-controlled.
- [ ] Exact bundle contents are displayed correctly.
- [ ] Custom sauce accepts 4 litres and higher whole-litre quantities only.
- [ ] Delivery price is shown before order placement.
- [ ] Lagos POD available to eligible customers by default.
- [ ] Abuja POD can be independently enabled/disabled by admin.
- [ ] POD-restricted customer can still pay online.
- [ ] Paystack payments are verified server-side.
- [ ] Duplicate webhooks do not duplicate financial/order records.
- [ ] Order status and delivery completion work correctly.
- [ ] Affiliate referral attribution persists for the approved window.
- [ ] Order records retain the correct affiliate attribution.
- [ ] Commission is not released before full order completion and payment collection.
- [ ] Admin actions and financial changes are auditable.
- [ ] No unverified allergen, nutrition, shelf-life or regulatory claims appear.
- [ ] Consent and marketing opt-out controls work.
- [ ] Mobile checkout is tested on real devices and common browsers.
- [ ] Phase 1b storefront refinement completed and signed off by the owner.
- [ ] Backup, restore and operational support procedures are documented.

---

**End of specification.**
