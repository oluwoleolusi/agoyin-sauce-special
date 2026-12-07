# Copy requirements inventory

**Prepared:** 2026-12-06, during the Phase 1b design refinement; **revised** the same day after the owner's review (creator credit corrected, categories and an answer sheet added). **Status:** a brief for the owner and a copywriter. Nothing in this document is approved copy, and none of it has been published to the site.

**Sources checked:**

- product data: `supabase/migrations/20261128120800_initial_business_data.sql` and `src/features/catalogue/preview-catalogue.ts`, which mirrors it;
- decisions already made: OWNER_DECISIONS_REQUIRED.md, DECISIONS.md and MASTER_PLAN.md;
- the owner's earlier Selar listings: SELAR_PRODUCT_RESEARCH.md;
- videos and their credits: IMAGE_ASSET_MANIFEST.md §4;
- the site's current wording: the pages under `src/pages`, the email templates in `supabase/functions/_shared/email-templates.ts`, and the delivery facts in `src/config/business.ts`.

**Rules for anyone using it:**

- Do not invent facts.
- Do not copy Selar wording where it conflicts with the owner's decisions. Claims that were deliberately left out include "export-safe", "long shelf life", "hygienically packaged", "tracked door-to-door shipping" and "smoky".
- Proposed copy only goes live after the owner approves it.

---

## A. Executive overview

**What the site has:** the facts needed to sell and deliver are in place. These are:

- prices;
- bundle contents;
- bean types;
- the minimum order for Kitchen Power;
- delivery areas, fees and times;
- Pay on Delivery rules;
- the sauce's ingredients, shelf life and storage.

The current copy repeats only these facts. It was written by engineering and is plain on purpose. **No marketing line on the site has been approved by the owner yet.**

**What is missing:**

1. **Product character:** taste, spice level, texture and serving ideas. No product says how it tastes or how hot it is.
2. **Oil and beans details:** ingredients, shelf life and storage (N3), plus cooking guidance for the beans.
3. **The brand story:** who makes the sauce, where and since when, and why. The About page is limited to product facts for this reason.
4. **Open policy wording:**
   - the shelf-life basis (N4);
   - the damage reporting window (N5);
   - refund timing and the Pay on Delivery refund method (N6);
   - cancelling Kitchen Power once production has started;
   - support hours.
5. **Claims to confirm:**
   - confirmation of the social media links (P6);
   - whether ginger is an ingredient.

**Blocking launch:** the eight questions in category 4 below (D7, D8, D9, D12, D13, D14, D15, D19), plus the legal review of the policies. Everything else improves conversion but does not block launch.

---

## How to read this document: four kinds of item

Every item below falls into one of four categories. The page and product tables (sections B and C) use the same labels.

| Category                | Meaning                                                                             | Who acts                                 | Examples                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| ----------------------- | ----------------------------------------------------------------------------------- | ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1. Settled**          | Already supplied and confirmed by the owner. Published as is. **Do not ask again.** | Nobody                                   | Prices; bundle contents; bean types; Kitchen Power: ₦15,650 per litre, minimum 4 litres, whole litres, made to order in 3–5 working days, online payment only; delivery categories and fees; Lagos, Mowe and Redemption Camp at ₦5,000 doorstep with Pay on Delivery; sauce ingredients "Chilli peppers, palm oil, onions, salt and seasoning" (approved, but see D13 and D14); sauce shelf life "3 months" (what it counts from is D12) and storage "Store in a cool place and refrigerate after opening"; 800g net weight and "approximately 20–25 standard portions"; refund, damage and wrong-item rules (R13); contact details; video credit (section F) |
| **2. Copywriting**      | The facts exist; the words need a copywriter.                                       | Copywriter, then owner approves          | Homepage lines, product descriptions, bundle descriptions, the About page from the owner's story answers, email wording, badge and button style                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| **3. Facts to confirm** | Information only the business owner knows. A copywriter must not fill these in.     | Owner                                    | Taste and spice level; oil ingredients, shelf life and storage; beans storage and cooking guidance; the difference between Oloyin and Drum beans; the brand story (section E); support hours; delivery cut-off times; Kitchen Power portions per litre and containers; social links                                                                                                                                                                                                                                                                                                                                                                           |
| **4. Policy decisions** | Rules that need the owner's explicit approval before they are published.            | Owner (and a lawyer for the legal pages) | Section D. Launch blockers: D7, D8, D9, D12, D13, D14, D15, D19                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |

---

## B. Page-by-page inventory

Priority key:

- **Blocker:** must be resolved before public launch.
- **High:** strongly affects sales or trust.
- **Medium:** improves quality.
- **Low:** polish.

| Location                             | Existing copy / current state                                                                                                                                                                                                          | What is missing or problematic                                                                                                                                    | Information needed from owner                                                                | Copywriter deliverable                                                                                 | Priority                            |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ | ----------------------------------- |
| **Home: hero**                       | "The taste of Ewa Agoyin, ready when you are." Intro: ready-to-eat sauce in an 800g jar or by the litre. Sticker: "Ready in about a minute".                                                                                           | Factual, but there is no brand voice and nothing that sets the sauce apart.                                                                                       | What makes this sauce different (recipe, origin, taste); the tone of voice the owner wants.  | A headline with 2–3 alternatives, a one-sentence intro, and the sticker line.                          | High                                |
| **Home: Shop the kitchen**           | Eyebrow "Our range", "Shop the kitchen", "Sauce, beans and spicy oil…". Shows the first four products by `sort_order`.                                                                                                                 | Which products to feature is not confirmed.                                                                                                                       | Which four products to feature, and in what order.                                           | Section intro (one line).                                                                              | Medium                              |
| **Home: Shop by need**               | Three cards: Everyday home cooking, Bundles & stock-up, Business & wholesale.                                                                                                                                                          | Card copy is generic.                                                                                                                                             | Who buys each kind of product, in the owner's words.                                         | Three card titles and one-line descriptions.                                                           | Medium                              |
| **Home: The dish (beans and bread)** | "Beans, bread and a generous spoon of sauce"; a short description of the dish. Design approved.                                                                                                                                        | None for the design. The copy restates a general description of the dish.                                                                                         | Optional: the owner's own way of describing the dish.                                        | A light edit only, if any.                                                                             | Low                                 |
| **Home: Hot and ready**              | Credit (category 1, settled): "Grace Adepoju — CEO of Velvety Foodies — @velvetyfoodies". The three steps come from the approved preparation text.                                                                                     | None for the credit. The handle is plain text, because no verified profile URL is on file.                                                                        | Optional: the profile URL, if the owner wants the handle linked.                             | One supporting sentence (currently: "It comes ready to eat. All it needs is a minute in a warm pan."). | Low                                 |
| **Home: From pot to plate**          | Three captions: cook and mash the beans, warm the sauce, serve.                                                                                                                                                                        | Engineering wording. No bean-cooking guidance from the owner.                                                                                                     | How the owner recommends cooking the beans (soaking, time, mashing).                         | Three captions, up to 15 words each.                                                                   | Medium                              |
| **Shop**                             | "All products"; "Prices are per item unless shown per litre. Delivery is calculated at checkout."                                                                                                                                      | None for function.                                                                                                                                                | None.                                                                                        | An optional intro line.                                                                                | Low                                 |
| **Product cards**                    | Category, name, short description cut to 2 lines, price, and a badge ("Made to order", "Currently unavailable").                                                                                                                       | Short descriptions are adapted from Selar and some are cut mid-phrase on phones.                                                                                  | Approval of the short descriptions.                                                          | A card line of up to 70 characters per product.                                                        | Medium                              |
| **800g product page**                | Description (the "companion for beans, bread…" wording), net weight, portions, ingredients, preparation, shelf life and storage. Video "See it in use", credited "Grace Adepoju — CEO of Velvety Foodies — @velvetyfoodies" (settled). | No taste or spice description (MASTER_PLAN §16). Shelf-life basis is open (D12).                                                                                  | Taste, heat level and texture (category 3); what the 3 months counts from (category 4, D12). | Description (80–120 words) and a taste/heat line.                                                      | High                                |
| **Kitchen Power product page**       | Who it is for, the 4-litre minimum, whole litres, made to order, 3–5 working days of production, and that delivery is separate. Online payment only.                                                                                   | No guidance on how to use it in a kitchen (yield per litre, how many plates it serves). No container or packaging description. Wholesale tiers (W4) undecided.    | Portions per litre; container sizes; whether larger orders need advance notice.              | Description for business buyers (100–150 words).                                                       | High                                |
| **Beans 3kg**                        | "Clean, handpicked beans in a 3kg pack, in your choice of bean type…". Bean type required.                                                                                                                                             | No description, cooking guidance, storage or shelf life (N3). No explanation of the difference between Oloyin and Drum beans. The photo says "Honey Beans" (R12). | Storage and shelf life; the difference between the two types; cooking time (all category 3). | Description, a bean-type helper line and storage text.                                                 | High                                |
| **Spicy Ewa Agoyin Oil**             | "The flavour base that gives Ewa Agoyin its signature deep, rich and spicy aroma."                                                                                                                                                     | No ingredients, shelf life or storage (N3). No description of how to use it. The photo has a "50g EXTRA FREE" sticker (R12).                                      | Ingredients; shelf life and storage; how to use it.                                          | Description and how-to-use text.                                                                       | **Blocker** (ingredients)           |
| **Bundles (all four)**               | A short description each; contents shown with product photos; ingredients and storage shown only for the sauce.                                                                                                                        | No full description. Oil and beans details are missing (N3).                                                                                                      | Who each bundle is for, in the owner's words.                                                | A 40–60 word description for each bundle.                                                              | High                                |
| **Wholesale**                        | "Buying for your business?". Business accounts are not open yet. Four planned steps are marked "planned". A Kitchen Power card.                                                                                                        | The four steps are not confirmed. There is no information about who qualifies (W1).                                                                               | The process, the qualifying criteria and the expected opening date (if any).                 | The page intro and the step text, once confirmed.                                                      | Medium                              |
| **About**                            | Four parts in order: what we make, Ewa Agoyin, the sauce and the range, who it is for. Product facts only. The rejected cooking image has been removed.                                                                                | There is no brand story: founder, origin, where it is made, how long it has been made.                                                                            | See section E.                                                                               | About page copy (300–500 words) from the owner's answers.                                              | High                                |
| **FAQ**                              | A red banner: "FAQ" / "Questions answered". Five groups: ordering, delivery, payment, cancellations and returns, products. Answers restate the published policy.                                                                       | Answers for open policy points (D7–D12) are absent, not guessed.                                                                                                  | Section D answers.                                                                           | New answers once the policy is decided.                                                                | **Blocker** (where policy is open)  |
| **Contact**                          | WhatsApp is the main action, with phone and email. On desktop, a red band: "Contact" / "We're here to help". Design approved.                                                                                                          | No hours of availability or response time.                                                                                                                        | Support hours and the expected reply time (D18, category 3).                                 | One line under the contact options.                                                                    | Medium                              |
| **Cart**                             | Functional labels: quantities, subtotal, "Checkout".                                                                                                                                                                                   | None.                                                                                                                                                             | None.                                                                                        | Optional: empty-cart line.                                                                             | Low                                 |
| **Checkout**                         | "No account needed…", delivery quote, payment options, the Kitchen Power online-only note, the marketing-consent line.                                                                                                                 | The note about payment failure and retrying is functional only.                                                                                                   | See D6.                                                                                      | Microcopy review for the payment-failure and abandoned-payment states.                                 | Medium                              |
| **Order confirmation page**          | Order number shown on a sticker, the status and the next steps.                                                                                                                                                                        | The next steps do not say when to expect contact.                                                                                                                 | How and when the business contacts the customer after an order.                              | A "What happens next" block of three lines.                                                            | Medium                              |
| **Transactional emails**             | Seven templates: received, payment received, on its way, delivered, cancelled, refund, and the business new-order email.                                                                                                               | Functional tone; no sign-off, brand voice or support hours. Refund timing is not stated (N6).                                                                     | The sign-off name; support hours; refund timing.                                             | Email body copy for the six customer emails.                                                           | Medium (refund timing: **Blocker**) |
| **Delivery & payment page**          | Lagos, Mowe and Redemption Camp: doorstep, usually 24–48 hours. Other states: waybill, usually 3–5 working days. Fees are calculated at checkout. POD rules.                                                                           | No cut-off times, no weekend or holiday handling, and no international delivery stance (Selar mentions the UK, USA and Canada).                                   | D1–D3 answers.                                                                               | A delivery FAQ block.                                                                                  | Medium                              |
| **Returns, Privacy, Terms**          | Preliminary drafts, labelled as such.                                                                                                                                                                                                  | Legal review (P1/P2). N5 and N6.                                                                                                                                  | Legal name and address; lawyer review.                                                       | None: this is legal text, not marketing copy.                                                          | **Blocker**                         |
| **Labels, badges, CTAs**             | "Made to order", "Currently unavailable", "Save ₦1,972", "View", "Choose litres", "Choose bean type", "Add to cart", "Shop now", "Order sauce by the litre", "View all products", "Get the 800g jar".                                  | Consistent and plain. "Currently unavailable" shows when stock is zero, before opening stock is entered.                                                          | Whether to say "Out of stock" or "Back soon" instead.                                        | A CTA and badge style sheet (one page).                                                                | Low                                 |
| **Footer**                           | One wordmark style shared with the header. Full (Home and About): "Questions about an order, or cooking for a crowd? We're here." Compact elsewhere; minimal at checkout. "© 2026 Agoyin Sauce Special. All rights reserved."          | Social links hidden (P6).                                                                                                                                         | Confirm the social links (category 3).                                                       | Approve the footer line.                                                                               | Low                                 |

---

## C. Product-specific requirements

Key:

- ✅ confirmed in the product data or by an owner decision;
- ❌ missing;
- 🟡 partly confirmed, or a question is still open.

### C1. Ewa Agoyin Sauce — 800g (SAUCE-800G, ₦12,530)

| Item                            | State                                                                                                                                                  |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Description                     | ✅ Owner's Selar wording, adapted. ❌ No taste or spice description.                                                                                   |
| Ingredients                     | ✅ "Chilli peppers, palm oil, onions, salt and seasoning." (R8). 🟡 Ginger appears in the ingredients photo, which is withheld until this is answered. |
| Allergens / cross-contamination | ❌ No allergen claims, by decision (R8). There is no statement either way.                                                                             |
| Net weight                      | ✅ 800g.                                                                                                                                               |
| Portions                        | ✅ "approximately 20–25 standard portions, depending on appetite and portion size".                                                                    |
| Taste and spice level           | ❌                                                                                                                                                     |
| Preparation                     | ✅ Heat a pan with palm oil or Spicy Ewa Agoyin Oil, reduce to low, add the sauce, heat about one minute.                                              |
| Shelf life                      | 🟡 3 months (R9); what it counts from is open (N4).                                                                                                    |
| Storage before / after opening  | ✅ "Store in a cool place and refrigerate after opening." 🟡 How long it keeps after opening is open (N4).                                             |
| Price, stock                    | ✅ Price confirmed; stock is tracked (opening stock not yet entered).                                                                                  |

### C2. Kitchen Power — sauce by the litre (SAUCE-LITRE, ₦15,650 per litre)

| Item                 | State                                                                                             |
| -------------------- | ------------------------------------------------------------------------------------------------- |
| Description          | ✅ Audience, made to order, minimum and lead time. ❌ Packaging and containers.                   |
| Ingredients          | ✅ Same as the 800g sauce. 🟡 Same ginger question.                                               |
| Allergens            | ❌ As C1.                                                                                         |
| Quantity             | ✅ Minimum 4 litres, whole litres. 🟡 No stated maximum; above 8 kg, delivery is quoted manually. |
| Portions per litre   | ❌                                                                                                |
| Made to order        | ✅ 3–5 working days after payment; delivery after production.                                     |
| Payment              | ✅ Online only; Pay on Delivery is never offered (R7, enforced by the server for every location). |
| Shelf life / storage | ✅ 3 months; cool place, refrigerate after opening. 🟡 N4 applies.                                |
| Wholesale tiers      | 🔵 W4 deferred.                                                                                   |

### C3. Beans (Clean & Handpicked) — 3kg (BEANS-3KG, ₦9,410)

| Item                 | State                                                                       |
| -------------------- | --------------------------------------------------------------------------- |
| Description          | ✅ Short description only. ❌ Full description.                             |
| Bean options         | ✅ Oloyin (Honey) Beans and Drum Beans; required (R10). ❌ How they differ. |
| Net weight           | ✅ 3kg.                                                                     |
| Ingredients          | Beans only; ❌ not stated on the site.                                      |
| Allergens            | ❌                                                                          |
| Cooking guidance     | ❌ Soaking, cooking time, mashing.                                          |
| Shelf life / storage | ❌ (N3).                                                                    |
| Photo                | 🔶 The label says "Honey Beans" (R12).                                      |

### C4. Spicy Ewa Agoyin Oil — 1 litre (OIL-1L, ₦7,850)

| Item                 | State                                                                 |
| -------------------- | --------------------------------------------------------------------- |
| Description          | ✅ One line. ❌ How to use it, and its heat level.                    |
| Ingredients          | ❌ (N3). **Blocker:** this is a food product with no ingredient list. |
| Allergens            | ❌                                                                    |
| Volume               | ✅ 1 litre (shipping weight 1 kg).                                    |
| Shelf life / storage | ❌ (N3).                                                              |
| Photo                | 🔶 "50g EXTRA FREE" sticker (R12).                                    |

### C5. Bundles (contents confirmed 2026-11-28; prices confirmed)

| Bundle                | Contents                                         | Price                              | Missing                                 |
| --------------------- | ------------------------------------------------ | ---------------------------------- | --------------------------------------- |
| Taste of Home         | 800g sauce + 1 L oil                             | ₦20,380                            | Full description; oil details (N3)      |
| 10-Minute Survival    | 800g sauce + 3kg beans (choose a type)           | ₦21,940                            | Full description; beans storage (N3)    |
| Complete Ewa Agoyin   | 800g sauce + 3kg beans (choose a type) + 1 L oil | ₦29,790                            | Full description; oil and beans details |
| Sauce Bundle (3 jars) | 3 × 800g sauce                                   | ₦35,618 (was ₦37,590, save ₦1,972) | Full description                        |

**Stock for every bundle** comes from its components (R5). Bundle photos show Drum Beans, although either type can be chosen (R12).

---

## D. Policy questions

Questions already settled are not asked again. Settled facts that are listed only for completeness are marked "settled".

### Delivery

1. **D1. Delivery coverage abroad.** Selar mentions UK, USA and Canada shipping by WhatsApp quote. The site serves Nigeria only. Do you want to offer international orders? If so, by quote only?
   - Why it is needed: avoids promising what Selar promised.
   - Where it appears: Delivery page, FAQ.
   - Blocks launch: no.
2. **D2. Fees and bands.** Settled (R1). Lagos, Mowe and Redemption Camp are ₦5,000 doorstep (R3). No question.
3. **D3. Order cut-off and working days.** Is there a daily cut-off for next-day Lagos delivery? Do you deliver on Saturdays, Sundays and public holidays?
   - Why it is needed: the "24–48 hours" promise needs this context.
   - Where it appears: Delivery page, FAQ, emails.
   - Blocks launch: no, but strongly recommended.
4. **D4. Failed delivery.** If the customer is unreachable or the waybill sits uncollected at the terminal, what happens? Is there a redelivery fee, and how long is it held?
   - Where it appears: FAQ, Terms.
   - Blocks launch: no.

### Payment

5. **D5. Pay on Delivery eligibility.** Settled: Lagos, Mowe and Redemption Camp; Abuja off until stock is held there; Kitchen Power never. Misuse rules (R2) are still deferred. No new question.
6. **D6. Payment failure.** When a Paystack payment fails or is abandoned, the stock hold lasts 60 minutes (settled). What should customers be told?
   - Options: retry the same order, contact you, or wait. Do you follow up abandoned orders by WhatsApp?
   - Where it appears: checkout messages, FAQ.
   - Blocks launch: no.

### Cancellations and returns

7. **D7. Cancelling made-to-order Kitchen Power.** The published policy refunds any cancellation before dispatch. Does that still hold once production has started? Is part of the payment kept?
   - Where it appears: Returns policy, FAQ, Kitchen Power page.
   - Blocks launch: **yes** (the money promise).
8. **D8. Refund amount.** Does "full refund of anything you have paid" include the delivery fee when an order is cancelled before dispatch?
   - Where it appears: Returns policy.
   - Blocks launch: **yes**.
9. **D9. Refund timing and the Pay on Delivery refund method** (N6).
   - Where it appears: Returns policy, refund email.
   - Blocks launch: **yes**.
10. **D10. Damage reporting window and what counts as damage** (N5).
    - Where it appears: Returns policy, FAQ.
    - Blocks launch: no (deferred), but recommended.
11. **D11. Order changes after placing.** For online-paid orders, can customers change the address, quantity or bean type before dispatch? Through whom? (For Pay on Delivery, it is settled that quantities cannot change at the doorstep.)
    - Where it appears: FAQ.
    - Blocks launch: no.

### Product information

12. **D12. Shelf-life basis** (N4). Does the 3 months count from production or from purchase? How long does the sauce keep once opened? Is a date printed on the jar?
    - Where it appears: every sauce page, bundles, FAQ.
    - Blocks launch: **yes**.
13. **D13. Allergens and cross-contamination.** R8 says the site makes no allergen claims. Please confirm the allergen disclosure position. First, verify what the listed "seasoning" actually contains: which products or blends are used, and whether any contain fish, crayfish, shellfish, wheat (gluten), soy, milk, peanuts or other nuts. Then confirm whether the kitchen also handles any of these.
    - Why it is needed: food safety.
    - Where it appears: product pages, FAQ.
    - Blocks launch: **yes**, until confirmed either way.
14. **D14. Ginger.** Is ginger an ingredient? The ingredients photo shows ginger, and the published list does not include it.
    - Where it appears: product pages; the ingredients photo.
    - Blocks launch: **yes** (ingredient accuracy).
15. **D15. Oil and beans details** (N3): ingredients, shelf life and storage.
    - Blocks launch: **yes** (oil ingredients).

### Wholesale and custom orders

16. **D16. Wholesale.** W1–W4 are deferred to Phase 3. For now, confirm only that the four "planned" steps on the Wholesale page describe what you intend.
    - Blocks launch: no.
17. **D17. Kitchen Power quantities.** The minimum is 4 litres (settled). Is there a maximum per order, or a lead time longer than 3–5 working days for large volumes?
    - Where it appears: Kitchen Power page.
    - Blocks launch: no.

### Support

18. **D18. Support hours and response time.** When do you answer WhatsApp, phone and email, and how quickly?
    - Where it appears: Contact, footer, emails.
    - Blocks launch: no, but recommended.

### Other

19. **D19. Business identity.** For the policies (P1/P2), give the legal business name and address.
    - Blocks launch: **yes**.

---

### Answer sheet

Fill in the last column. "Settled" rows need no answer and are listed so nobody asks again.

| #   | Question (short)                                                                         | Blocks launch             | Owner's answer |
| --- | ---------------------------------------------------------------------------------------- | ------------------------- | -------------- |
| D1  | International orders: offer them? By quote only?                                         | No                        |                |
| D2  | Delivery fees and bands                                                                  | Settled (R1, R3)          | —              |
| D3  | Daily cut-off for Lagos; weekends and public holidays                                    | No (recommended)          |                |
| D4  | Failed delivery or uncollected waybill: what happens, any fee, how long held             | No                        |                |
| D5  | Pay on Delivery eligibility                                                              | Settled (R3, R4, R7)      | —              |
| D6  | What to tell customers when an online payment fails; follow-up by WhatsApp?              | No                        |                |
| D7  | Kitchen Power cancelled after production starts: refund in full, in part, or not at all? | **Yes**                   |                |
| D8  | Does a refund before dispatch include the delivery fee?                                  | **Yes**                   |                |
| D9  | Refund timescale; how Pay on Delivery refunds are paid                                   | **Yes**                   |                |
| D10 | Damage reporting window; what counts as damage                                           | No (recommended)          |                |
| D11 | Changes to online-paid orders before dispatch: allowed? Through whom?                    | No                        |                |
| D12 | What the 3-month shelf life counts from; how long once opened; date on jar?              | **Yes**                   |                |
| D13 | Seasoning composition, allergens, cross-contamination                                    | **Yes**                   |                |
| D14 | Is ginger an ingredient?                                                                 | **Yes**                   |                |
| D15 | Oil ingredients (and oil and beans shelf life and storage)                               | **Yes** (oil ingredients) |                |
| D16 | Are the four planned wholesale steps right?                                              | No                        |                |
| D17 | Kitchen Power maximum order; longer lead time for large volumes?                         | No                        |                |
| D18 | Support hours and reply time                                                             | No (recommended)          |                |
| D19 | Legal business name and address                                                          | **Yes**                   |                |

---

## E. Brand and story prompts

Answer in your own words. A copywriter will shape them, and the About page will only say what you confirm.

1. Who makes the sauce? Is there a founder or a cook you want named?
2. When and where did Agoyin Sauce Special start, and why?
3. Where is the sauce made now? A home kitchen, a production kitchen, a city? Say only what you are happy to publish.
4. What makes your sauce different from other Agoyin sauce? Recipe, peppers, cooking time, oil, texture?
5. How hot is it, on a scale you would use with customers?
6. Is there a family, regional or Lagos street-food connection you want to tell?
7. Who are your customers today? Homes, people abroad, students, bukas, caterers?
8. Three words you want people to feel about the brand.
9. Any words or claims you never want used (for example "authentic", "smoky", "export-safe")?
10. Do you have certifications or registrations (NAFDAC, CAC) that may be stated? Give the numbers only if they may be published.

---

## F. Creator credits

| Asset                                   | Where it appears                   | Credit                                                       | Status                                                                                                            |
| --------------------------------------- | ---------------------------------- | ------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| `ewa-agoyin-preparation-guide.mp4`      | Home, "Hot and ready"              | **Grace Adepoju — CEO of Velvety Foodies — @velvetyfoodies** | ✅ Settled (supplied by the owner). Published. The handle is plain text until a verified profile URL is supplied. |
| `agoyin-sauce-special-product-demo.mp4` | 800g product page, "See it in use" | **Grace Adepoju — CEO of Velvety Foodies — @velvetyfoodies** | ✅ Settled (supplied by the owner). Published. Same style as the homepage.                                        |

Both videos are by the same creator, and both use the same attribution style on the site. IMAGE_ASSET_MANIFEST.md §4 describes them as vertical influencer videos, used with the owner's permission.

---

## G. Content approval tracker

| Content item                                       | Responsible        | Status               | Notes                               |
| -------------------------------------------------- | ------------------ | -------------------- | ----------------------------------- |
| Policy answers D7, D8, D9, D12, D13, D14, D15, D19 | Owner              | Open                 | Launch blockers                     |
| Legal review of Privacy, Terms and Returns         | Owner + lawyer     | Open                 | P1/P2                               |
| Oil and beans ingredients, shelf life, storage     | Owner              | Open                 | N3                                  |
| Brand story answers (section E)                    | Owner              | Open                 | Feeds the About page                |
| Taste and spice descriptions (all products)        | Owner → copywriter | Open                 | MASTER_PLAN §16                     |
| Product descriptions (8 products)                  | Copywriter → owner | Not started          | Section C                           |
| Homepage copy (hero, sections)                     | Copywriter → owner | Not started          | Section B                           |
| About page copy                                    | Copywriter → owner | Not started          | Depends on section E                |
| FAQ additions                                      | Copywriter → owner | Waiting on section D |                                     |
| Transactional email copy                           | Copywriter → owner | Not started          | Refund timing depends on D9         |
| Video credits (both videos)                        | Owner              | ✅ Settled           | Published on Home and the 800g page |
| Social links                                       | Owner              | Open                 | P6                                  |
| Support hours                                      | Owner              | Open                 | D18                                 |
| Product photographs (R12)                          | Owner              | Open                 | Pre-launch                          |
