# Phase 1b: frontend redesign

**Status (2026-12-06):** implemented across every customer-facing page as one cohesive project; **awaiting owner review**. Phase 1b is not complete until the owner inputs below are resolved and the owner signs off.

**How it was run:** one redesign, delivered whole. The nine stages below are an internal checklist for coverage, not approval gates. There were no per-stage owner approvals or per-stage commits.

**Starting point:** checkpoint `98f8db8` (assets prepared and first placed, IMAGE_ASSET_MANIFEST.md §7). Sources: MASTER_PLAN §2, §9.3–§9.5, §16, and PHASE_1B_IMAGE_ASSET_BRIEF.md.

## Creative direction

**Contemporary Nigerian food culture meets premium editorial design.** Warm, confident, photography-led, with an editorial hierarchy rather than a template.

- **Colour fields:** whole sections in charcoal, tomato red, Agoyin gold, cocoa, stone and ivory, alternated for rhythm. Not every section is loud: shop grids, checkout and policies sit on calm grounds.
- **Type:**
  - Bricolage Grotesque (variable, optical sizes 12–96) for display and text;
  - Instrument Serif italic for short editorial accents ("_ready when you are._", "_the kitchen_").
  - Both are self-hosted under the SIL Open Font License (`public/fonts`, licence files included).
  - Bricolage was chosen partly because it has the naira sign (₦); Instrument Sans, Instrument Serif and Young Serif do not.
- **Recurring devices:**
  - a ticker of the approved delivery and payment facts;
  - a tilted gold sticker ("Ready in about a minute");
  - a four-point star separator;
  - leaf-shaped and arch-topped image frames;
  - large step numerals;
  - a giant footer wordmark set in type (the logo itself is never altered).
- **Photography:**
  - approved images only, cropped with `object-cover` into frames matched to their proportions (arch frames only on 4:5 sources); nothing stretched.
  - Posters, originals and product photos are unchanged.
  - The stock-up image (inaccurate generated labels) is not used.
  - The two deferred product photographs are still outstanding. Serving shots appear only as _extra_ gallery images after the real product photo, never as a substitute.

## Palette

| Token     | Hex       | Use                                                         |
| --------- | --------- | ----------------------------------------------------------- |
| brand     | `#D32F2F` | Primary actions, accents, red sections                      |
| brand-dk  | `#B3261E` | Hover                                                       |
| cream     | `#FAF6F0` | Page ground                                                 |
| ink       | `#1A1714` | Headings, dark sections, header bar, footer                 |
| ink-soft  | `#2B2724` | Body text                                                   |
| ink-muted | `#615A53` | Secondary text                                              |
| gold      | `#E9B22A` | Gold sections, sticker, accents on charcoal                 |
| cocoa     | `#6B4532` | Story sections (eyebrows on cocoa are cream: gold is 4.3:1) |
| stone     | `#EDE5DA` | Calm sections, panels                                       |
| sand      | `#D8CCBC` | Borders, unavailable badge                                  |

## Checklist (all done)

1. **Design system:**
   - tokens, a fluid type scale, the `container-page` width;
   - pill buttons in seven variants (`buttonClasses.ts`);
   - `PageHeader` with six tones;
   - `Notice`, `Spinner`, `Price`, `AvailabilityBadge`, `QuantityStepper`;
   - `Brand.tsx` (Spark, Ticker, Sticker, SectionHeading);
   - gold focus rings on dark grounds.
2. **Header, navigation, mobile menu, footer:**
   - charcoal information bar and a sticky header;
   - desktop navigation (Shop, Our story, Wholesale, FAQ, Contact), with a red cart pill showing the count;
   - full-height mobile menu: Escape closes it, focus moves in and returns to the toggle, and the page behind it doesn't scroll;
   - charcoal footer with a contact prompt, link columns and the wordmark.
3. **Homepage:**
   - charcoal hero, then the fact ticker;
   - the range (first four products by staff `sort_order`);
   - gold "Shop by need", cocoa story, how to serve with the video, stone pot-to-plate strip, red promises.
4. **Shop:** header with an image, a ticker, scrollable category chips, and a 2/3/4-column grid of redesigned product cards (quick add, or "Choose bean type" / "Choose litres").
5. **Product pages:**
   - gallery with labelled thumbnails;
   - purchase panel and a sticky add-to-cart bar on phones;
   - delivery facts with an FAQ link;
   - a two-column detail layout, the ingredients image, the video panel;
   - "More from the kitchen".
6. **Cart, checkout, confirmation (presentation only):**
   - numbered checkout steps in white cards; radio cards; charcoal or stone summaries;
   - the confirmation shows the order number as a sticker.
   - No logic changed.
7. **About and Wholesale:**
   - editorial About (mission quote, slow-fried section, Lagos street-food classic);
   - Wholesale with steps, a gold Kitchen Power card and the "applications opening soon" band.
8. **Contact, FAQ, Delivery, policies, account, 404:**
   - colour-block contact cards;
   - **new `/faq`** that only restates published policy wording and links to its source;
   - policies with a sticky side navigation;
   - restyled sign-in and orders, and a new 404.
9. **Mobile, accessibility, performance:**
   - checked at 390 and 1440 px;
   - axe scan clean;
   - route-level code splitting and vendor chunks (no chunk over 500 kB);
   - self-hosted fonts with long cache headers.

## Verification (2026-12-06)

- **`npm run check`:** format, lint, TypeScript, 226 tests (18 files, including PGlite database tests) and the build all pass. `npm run check:functions` passes.
- **New tests:** keyboard mobile menu (focus in, Escape, focus back, scroll lock), and the FAQ structure and footer link.
- **Customer journey (production build, development store, Playwright, 390 and 1440 px):**
  - menu → shop → Kitchen Power → add to cart → the cart count updates;
  - cart total ₦62,600 → +1 L gives ₦78,250 → checkout → Lagos doorstep quote ₦5,000, total ₦83,250;
  - Pay on Delivery is disabled for the made-to-order product;
  - the payment button is ready but was **not** pressed, and no Paystack or checkout-function request was made;
  - no console errors.
- **axe-core (WCAG 2.1 A/AA and best practice):** 17 routes at both widths, no violations, after fixing gold-on-cocoa eyebrows, the saving pill contrast and the information-bar landmark.
- **Screenshots:** all routes at 390 and 1440 px, with no horizontal overflow. Two phone bugs found this way are fixed:
  - the mobile menu was trapped inside the header (`backdrop-filter` makes it the containing block);
  - mid-word wrapping on the contact cards.
- **Lighthouse:** see LAUNCH_CHECKLIST.md §5.

## Refinement pass (2026-12-06, after owner review of screenshots)

- **Announcements:** the black strip is gone. One red announcement bar sits above the navigation, with five delivery and payment facts (`src/config/brand.ts`). It moves slowly (110 s loop), pauses on hover or focus, has a pause button, stays still under reduced motion, and scrolls away while the navigation stays. The repeat bars below the hero and on the shop page are removed, and so is the homepage "promises" band.
- **Decoration:** the sparkle stays only in the announcement bar and the empty-image placeholder. It is gone from the footer wordmark, hero eyebrow, contact notes, product notes and delivery list. The About-page sticker is removed.
- **Page headers by purpose:**
  - `lg` for marketing pages, `md` for information pages (FAQ, Delivery, policies), and a new slim `sm` for Shop, Cart, Checkout and Account;
  - Contact has no header band, and About opens on ivory.
- **Homepage:**
  - **Hero:** depth from a tomato disc behind the photo, a gold offset frame and a dashed-ring sticker.
  - **"The dish":** replaces the cocoa story section with a clean 3:2 image and text.
  - **"Hot and ready":** video and steps side by side on charcoal, with less height.
  - **"From pot to plate":** reframed as preparing the whole plate.
- **Product pages:**
  - the ingredients photo is withheld (see the ginger question);
  - the generic serving shots are removed from the galleries;
  - bundles show each item's own product photo, linked;
  - lighter rules and tighter spacing.
- **Wholesale:** the Kitchen Power card shows the product's own catalogue photo. The wording now says business accounts are not open yet.
- **Contact:** WhatsApp is the primary action, with phone and email in one quiet panel.
- **FAQ:** a shorter header, and the answers tightened against the published policies.
- **Copy:**
  - the About page and hero are rewritten as product-led copy, from published facts only;
  - "authentic African cuisine", "our mission", "slow-fried" and repeated "A Lagos street-food classic" headings are removed.
- **Account:** the staff link is a small separate line, shown only for server-reported roles. Component tests cover customers and staff.

## Design refinement and copy audit (2026-12-06, second owner review)

This supersedes the announcement bar, hero depth and footer described in the refinement pass above.

- **Removed:** the moving announcement bar and pause control; the hero disc and outline frame; the rejected About cooking image (`aboutCraft`, still listed in `siteImages.ts` and kept on disk, but not used).
- **Header:** a wordmark beside the logo; a restrained mobile menu.
- **Footers:** full (Home, About), compact (everything else), minimal (checkout).
- **Restraint:** smaller section, detail and FAQ headings. The beans-and-bread section is the reference and is unchanged.
- **Buttons:** outline buttons replace underlined navigation links. On the dark "Hot and ready" ground the gold outline button uses cream text rather than charcoal, for contrast.
- **Copy:** the Grace Adepoju credit is published. Every other gap is listed in COPY_REQUIREMENTS_INVENTORY.md, not filled in.
- **QA:** screenshots at 320, 360, 390, 768 and 1440 px with no horizontal overflow and no console errors; axe clean on 17 routes; the customer journey passes; Lighthouse in LAUNCH_CHECKLIST §5.

## Owner-review refinements (2026-12-06, third review)

- **Homepage:**
  - the desktop hero fills the first screen with the header (`.hero-fill` in `index.css`);
  - the phone hero is cropped closer with CSS on the same image file;
  - Shop by need has image-only shadows and the sentence under the heading.
- **Fixes and shared pieces:**
  - the iPhone image tint is fixed (`img::selection` and non-selectable linked images);
  - the header and footer share `Wordmark`; both videos share `VideoCredit`, and the credit lives on each video in `siteImages.ts`.
- **Removed:** the duration pills and the Kitchen Power catering gallery photo.
- **FAQ:** a compact red banner. **Contact:** a compact red band on desktop only. Shop, Wholesale, Account, Cart and Checkout are unchanged (approved).

## Owner questions from the refinement pass

| Question                                                                                                                                                                                                      | Where it shows      |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| **Ginger:** the ingredients photo shows ginger, but the published list is "chilli peppers, palm oil, onions, salt and seasoning". Is ginger an ingredient? The photo stays off product pages until confirmed. | Product pages       |
| **Cancelling made-to-order Kitchen Power:** the policy refunds any cancellation before dispatch. Does that hold once production has started?                                                                  | Returns policy, FAQ |
| **Refund wording:** R13 says "refund"; the published policy says "full refund of anything you have paid", which includes delivery. Confirm.                                                                   | Returns policy, FAQ |
| **Damage reporting window** (N5) and refund timescale and POD refund method (N6): still undefined.                                                                                                            | Returns policy, FAQ |
| **Brand story:** About is now product-led only. Supply any founding story, process or sourcing facts you want published (no process claim such as "slow-fried" is made).                                      | About               |
| **Wholesale application process:** the four planned steps are labelled "planned, not yet available". Confirm they are the intended process.                                                                   | Wholesale           |

## Owner inputs still open

| Input                                                                                                                                                                | Affects                                                                          |
| -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Review of new marketing copy (homepage, About, Wholesale, FAQ, footer)                                                                                               | Before launch; all copy restates existing approved facts, but the wording is new |
| Taste and spice descriptions                                                                                                                                         | Product pages                                                                    |
| Ingredient wording including ginger; N3 oil and beans                                                                                                                | Product pages                                                                    |
| Updated product photographs (R12), including the two deferred photos                                                                                                 | Shop, product pages; before deployment                                           |
| Phone number in the preparation video (+234 903 476 9746)                                                                                                            | Before launch                                                                    |
| Delivery estimator (not built: functional scope, not visual)                                                                                                         | Product page or Delivery page                                                    |
| Homepage "Our range" shows the first four products by `products.sort_order`, which the admin screens cannot edit yet. Confirm the order, or ask for an admin control | Homepage                                                                         |
| `need-stock-up` retouch, social-share tagline, `VITE_APP_BASE_URL`, `robots.txt`                                                                                     | Optional or deploy-time                                                          |
