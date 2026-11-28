# Owner decisions required

**Last updated:** 2026-11-28.

Engineering does not decide business policy. Each item below records:

- the decision needed;
- why it matters;
- what the site does today;
- the options and their consequences;
- a technical recommendation (a suggestion only, not a decision);
- whether it blocks launch.

**A current default is not an approval.** Every default here is configurable, and anything that would publish a business policy stays switched off or unpublished until approved.

**Already confirmed by the owner (2026-11-28). Not asked again:**

- Lagos Pay on Delivery is available to guests and signed-in customers, based on location.
- Delivery: Lagos is doorstep, 24–48 hours, ₦5,000. Other states go by waybill to the customer's chosen terminal in 3–5 working days, generally ₦4,000 near Lagos and ₦8,000 for the far north (e.g. Kano).
- Kitchen Power and custom sauce by the litre are one product: minimum 4 litres, whole litres, ₦15,650/L reference price, production 3–5 working days after payment.
- Bean types are exactly "Oloyin (Honey) Beans" and "Drum Beans", required on the two bean bundles.
- All bundle contents and retail prices.

**Blocks launch?**

- 🔴 Yes, before retail launch.
- 🟠 Before a specific feature goes live.
- 🟢 Later milestone.

---

## Retail and fulfilment

### R1. Destination coverage beyond Lagos, Abuja and Kano 🔴

- **Why it matters:** customers can only order online to destinations that have a configured zone. Everywhere else they are asked to contact the business for a delivery quote.
- **Today:**
  - Lagos (₦5,000, doorstep) is configured.
  - Abuja/FCT (₦4,000, waybill) is configured.
  - Kano (₦8,000, waybill) is configured.
  - Mowe and Redemption Camp (Ogun) are set to the Lagos rate, flagged "subject to confirmation".
  - A "States near Lagos" zone (₦4,000) exists but is **inactive with no states**.
- **Options:**
  - **(a)** List the near-Lagos states (e.g. Ogun, Oyo, Osun, Ondo, Ekiti?) and the far-north states at ₦8,000. Each listed state becomes orderable online at that fee.
  - **(b)** Keep quote-only for everything except the configured destinations. This is the safest choice, but customers in other states cannot check out online.
  - **(c)** Add an "order now, delivery fee confirmed later" flow. This needs a new payment step and is more complex.
- **Recommendation:** (a). Supply a state list for each fee, and staff can add more states in Admin → Delivery without code changes.

### R2. Pay on Delivery misuse: restriction criteria and matching 🟠 (before restrictions are enforced)

- **Why it matters:** the master plan allows restricting customers who misuse POD. How a customer is identified (account, phone number) and what counts as misuse are policy questions.
- **Today:**
  - Staff can record restrictions and reinstatements, with reason and history.
  - Restrictions are **not enforced**: setting `pod_restriction_matching = "not_enforced"`.
  - There are no automatic blacklist rules.
- **Options for matching:**
  - **`account`:** blocks only the restricted signed-in account. Guests are never matched, so a restricted customer can still use POD by checking out as a guest.
  - **`account_or_phone`:** also blocks any order using the restricted phone number. This is stronger, but a shared or reassigned number could block an innocent customer. There is no phone verification (OTP), so a different number gets around it.
  - **Stay `not_enforced`:** restrictions are only a staff record.
- **Also decide:**
  - what counts as misuse (e.g. refusing delivery N times);
  - whether restriction is always manual (recommended) or automatic;
  - how reinstatement is requested.
- **Recommendation:** `account_or_phone`, with manual restrictions only, plus a privacy-policy line explaining that phone numbers are used for this.

### R3. Mowe and Redemption Camp: Pay on Delivery? 🔴

- **Today:** Lagos rate and doorstep delivery, "subject to confirmation", with **POD off**.
- **Options:** (a) turn POD on (same as Lagos); (b) keep it off.
- **Consequence:** with (a), riders collect cash outside Lagos State.
- **Not blocking:** this is one switch in Admin → Delivery.

### R4. Abuja delivery method 🟠

- **Today:** waybill to a terminal, 3–5 working days, ₦4,000, POD off (the admin can switch POD on when stock is in Abuja).
- **Question:** when stock is held in Abuja, should Abuja orders be doorstep deliveries instead? Changing the method is one switch in Admin → Delivery.

### R5. Stock reservation, deduction and release timing 🟠 (before stock tracking is switched on)

- **Today (proposed):**
  - Online-payment orders hold stock for 60 minutes and deduct it when payment is verified.
  - POD orders hold stock and deduct it at dispatch.
  - Cancelling before dispatch returns stock.
  - Bundles do not deduct their components.
  - No product tracks stock yet.
- **Options:** shorten or lengthen the hold; deduct at order creation; choose whether bundles deduct components (virtual bundles) or are packed in advance (their own stock).
- **Recommendation:** keep the current timings. Confirm whether bundles are packed in advance.

### R6. Final Kitchen Power (custom sauce) price 🔴

- **Today:** ₦15,650 per litre, marked "price unconfirmed" in admin.
- **Action:** confirm or change it in Admin → Products, then tick "Price confirmed".

### R7. Pay on Delivery for made-to-order Kitchen Power sauce 🔴

- **Why it matters:** production starts "after payment confirmation", but a POD order is paid only on delivery, after the sauce has been made.
- **Today:** POD is allowed (the per-product "Pay on Delivery allowed" switch is on for every product).
- **Options:**
  - **(a)** Require online payment for Kitchen Power: switch it off for that product, and orders containing it must be prepaid.
  - **(b)** Allow POD, accepting the risk of making sauce for orders that are never paid for.
- **Recommendation:** (a).

### R8. Ingredient and allergen wording 🔴

- **Today:** ingredients "Chilli peppers, palm oil, onions, salt and seasoning." are shown on the 800g sauce. No allergen statement is shown.
- **Needed:**
  - Check the wording against the printed label.
  - Confirm the seasoning composition before any "no allergens" claim.
  - Confirm whether Kitchen Power uses the same recipe (its ingredients are hidden until then).

### R9. Shelf life and storage wording 🔴

- **Conflict:**
  - The master plan says "Shelf life 3 months; freeze or refrigerate".
  - Selar says "Store in a cool place and refrigerate after opening".
  - Selar's store banner says "long shelf life".
- **Today:** nothing about storage or shelf life is published.
- **Needed:** one approved storage statement and shelf life (unopened and opened).

### R10. Bean type on standalone 3kg beans 🔴

- **Why it matters:** Selar requires a bean type on standalone beans as well. Without it, staff do not know which beans to send.
- **Today:** only the two bundles ask for a bean type, as instructed.
- **Options:** (a) require it on standalone beans too, using the same two options (a data-only change); (b) keep standalone beans as one unspecified type.
- **Recommendation:** (a).

### R11. "Was" price on the 3-jar bundle 🟢

- **Today:** only ₦35,618 is shown. Selar also shows ₦37,590 struck through (the price of three separate jars).
- **Options:** show a "save ₦1,972" message, or don't. A comparison price is a pricing claim, so it is off by default.

### R12. Product photos with printed claims 🔴

- **The photos show:**
  - "50g EXTRA FREE" stickers on the 800g jar and the oil bottle;
  - a "Nutrition Facts" panel on the Kitchen Power tub;
  - "Drum Beans" on the bundle photos, while the customer chooses the bean type;
  - "Honey Beans" on the standalone beans photo.
- **Needed:** confirm the photos can be published as they are, or supply replacements.

### R13. Refund, damaged goods and incorrect-order policy 🔴

- **Today:** placeholder policy pages. The master plan records informal rules, such as discretionary replacement for damage, and correcting the business's own mistakes.
- **Needed:** approved wording for refunds, damaged goods, incorrect orders and redelivery costs.

### R14. Delivery zone exceptions 🟠

- **Needed:** areas inside covered states that riders cannot reach, or that cost more (e.g. far Lagos outskirts).
- **How:** each is added as an area override, which can be serviceable at its own fee, quote-only, or unavailable.

---

## Affiliate (Phase 2)

| #   | Decision                        | Today                                                                                               | Blocks     |
| --- | ------------------------------- | --------------------------------------------------------------------------------------------------- | ---------- |
| A1  | **Attribution window**          | 30 days (`proposed`).                                                                               | 🟠 Phase 2 |
| A2  | **First-touch precedence**      | First valid touch wins. Later links and checkout codes do not replace it. No admin override exists. | 🟠 Phase 2 |
| A3  | **Bundle commission rates**     | ₦0 and disabled for all four bundles.                                                               | 🟠 Phase 2 |
| A4  | **Qualifying-sales definition** | Not yet calculated.                                                                                 | 🟠 Phase 2 |
| A5  | **Withdrawals**                 | Not built.                                                                                          | 🟢 Phase 2 |
| A6  | **Other commission rules**      | The ledger structure exists. Commission is only estimated on order lines, never released.           | 🟢 Phase 2 |

- **A1. Attribution window:**
  - Options: 7, 14, 30 or 60 days.
  - Longer windows credit more affiliates for later direct visits, but risk crediting sales the affiliate did not influence.
- **A2. First-touch precedence:**
  - Options: (a) keep first touch; (b) last touch; (c) a code typed at checkout overrides the stored link.
  - Also decide whether staff can reassign attribution.
- **A3. Bundle commission:** set the ₦ per bundle for each level, or confirm that bundles earn no commission.
- **A4. Qualifying sales:** which values count towards level thresholds (₦120k / ₦360k):
  - after discounts?
  - excluding delivery?
  - only completed orders?
  - how refunds reverse progress.
- **A5. Withdrawals:** the minimum withdrawal, payout cadence, bank-details collection, fees and approval timescale.
- **A6. Other commission rules:**
  - commission on POD orders before cash is collected;
  - commission on wholesale orders;
  - self-referral detection beyond the same email or phone.

---

## Wholesale (Phase 3)

| #   | Decision                                                                                     | Blocks     |
| --- | -------------------------------------------------------------------------------------------- | ---------- |
| W1  | Business account approval criteria: CAC number? trading proof? manual review only?           | 🟢 Phase 3 |
| W2  | Tax treatment: are prices VAT-inclusive? VAT registration? invoice requirements?             | 🟢 Phase 3 |
| W3  | Process for exceptional quotations, payment terms and credit (e.g. above 1,000 jars, events) | 🟢 Phase 3 |
| W4  | Whether the wholesale "sauce by litre" tiers (from 10 L) also apply to Kitchen Power         | 🟢 Phase 3 |

---

## Loyalty and Ambassador (Phases 4–5)

| #   | Decision                                                                                                             | Blocks     |
| --- | -------------------------------------------------------------------------------------------------------------------- | ---------- |
| L1  | Four-month Ambassador period boundaries (calendar-aligned? from launch?), and orders completed after the period ends | 🟢 Phase 5 |
| L2  | Reward approval and anti-fraud rules: review rewards, referral rewards, duplicate detection                          | 🟢 Phase 4 |
| L3  | Ambassador bonus: refunds after the bonus is calculated, and the accounting and payment schedule                     | 🟢 Phase 5 |

---

## Privacy and marketing

### P1. Consent for referral storage 🔴

- **Today:** the browser stores a random visitor ID and the referral code (no IP address or device data) without asking for consent.
- **Options:**
  - **(a)** Treat it as functional storage and disclose it in the privacy policy.
  - **(b)** Ask for consent first. Fewer referrals would be attributed.
- **Needs:** a legal view under the Nigeria Data Protection Act (NDPA).

### P2. Privacy policy and terms 🔴

- **Today:** placeholder pages.
- **Needed:** approved text, including the data the site keeps:
  - orders;
  - phone numbers used for POD;
  - referral storage;
  - email.

### P3. Transactional email 🔴

- **Today:** order emails are queued, but **nothing is sent**.
- **Needed:**
  - an email provider (e.g. Resend, Postmark, SendGrid);
  - the sender name and address;
  - a domain for email authentication (SPF/DKIM).

### P4. Marketing consent and opt-out 🟠

- **Today:** checkout has an unticked, optional email opt-in, and consent is recorded. There is no unsubscribe mechanism yet.
- **Needed:** confirm the wording, which channels are covered (email only, or WhatsApp too), and how customers opt out.

### P5. Contact details 🔴

- **Today:** WhatsApp number, phone and support email are hidden because they have not been supplied.
- **Social links:** taken from the Selar storefront and shown in the footer. Please confirm they are correct.
