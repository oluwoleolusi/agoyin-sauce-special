# Owner decisions required

**Last updated:** 2026-12-11 (affiliate qualifying sales, wholesale commission, business approval, Kitchen Power, VAT).

Earlier: 2026-11-29, after the owner's review of the 2026-11-28 list.

Engineering does not decide business policy. Each open item records the decision needed, why it matters, what the site does today, the options, and a recommendation (a suggestion only).

**Status labels:**

- ✅ **Approved:** decided by the owner and implemented.
- 🟡 **Provisional:** a proposal or placeholder, pending owner confirmation. Not treated as approved.
- 🔵 **Deferred:** belongs to a later phase; does not block the retail launch.
- 🔶 **Pre-launch action required:** must be done or decided before public launch.

**A current default is not an approval.** Anything that would publish an unapproved business policy stays off or unpublished.

---

## ⚠️ Pre-launch reminder: product photographs (R12) 🔶

**Decision (2026-11-29):** use the current photographs for now, but each must be **replaced or explicitly approved before public launch**:

1. 800g sauce jar: "50g EXTRA FREE" sticker.
2. Oil bottle: "50g EXTRA FREE" sticker.
3. Kitchen Power: Nutrition Facts panel.
4. Bundle photographs: show Drum Beans, although either bean type can be chosen.
5. Standalone beans: the photograph says Honey Beans, although both types are available.

Also at the top of LAUNCH_CHECKLIST.md. **Keep this item until every photograph is resolved.**

---

## Open decisions

### N3. Ingredients and shelf life for the oil and the beans 🔶

- **Why it matters:** the approved ingredient list, shelf life and storage wording cover the sauce. The oil and beans pages show none, and bundle pages show the sauce's details labelled "Ewa Agoyin Sauce — 800g" only.
- **Needed:** the oil's ingredient list, shelf life and storage; storage wording for the beans if wanted.

### N4. Shelf-life basis 🟡

- **Today:** "Shelf life: 3 months. Store in a cool place and refrigerate after opening."
- **Question:** is the 3 months from the production date, unopened? Is there a separate period after opening? Is a date printed on the jar? The wording should match how the product is actually stored and handled.

### N5. Damage claims: definition and reporting window 🔵

- **Today:** damaged products are replaced when the customer sends a photo or video (approved). There is no deadline and no definition of damage, as instructed.
- **For later:** whether to set a reporting window (for example 48 hours after delivery) and what counts as damage (broken seal, leakage, etc.).

### N6. Refund method and timing 🟡

- **Today:** the policy says online payments are refunded to the original method "where possible", and POD refunds are arranged with the customer. No timescale is promised.
- **Question:** a target refund timescale, and the method for POD refunds (bank transfer?).

### R2. Pay on Delivery misuse rules 🟡 (enforcement stays off)

- **Today:** staff can record restrictions and reinstatements, but they are **not enforced** (`pod_restriction_matching = "not_enforced"`). There is no automatic blacklisting.
- **Owner position (2026-11-29):** not yet approved. Still undecided:
  - how customers are identified (account, phone or both);
  - what counts as misuse;
  - automatic or manual restriction;
  - how customers ask for reinstatement.
- **Options when ready:** `account` (guests never matched) or `account_or_phone` (stronger; shared numbers can block innocent customers; no phone verification).

### P1 / P2. Privacy Policy and Terms: legal review 🔶

- **Approved approach:** automatic referral storage (random visitor ID + referral code; no IP or device data), disclosed in the Privacy Policy.
- **Today:** preliminary drafts are published at `/privacy`, `/terms` and `/returns`, clearly labelled "Preliminary draft, pending review under Nigerian law". They are not lawyer-approved.
- **Needed:**
  - review under the Nigeria Data Protection Act 2023, including the referral disclosure;
  - a data retention period;
  - whether a data-protection registration or audit applies;
  - the business's legal name and address for the policies.

### P6. Social media links 🟡

- **Today:** the four profiles linked from the Selar storefront (Instagram, TikTok, Facebook, YouTube for `ewa_agoyinspecialist`) are recorded in `src/config/business.ts` but **hidden**.
- **Needed:** confirm each link. Then set `socialConfirmed` to true.

### P7. Email sending: development now, domain at launch 🔶

- **Approved (2026-11-29):** `agoyinsaucespecial@gmail.com` is the official business address: contact, reply-to and new-order recipient. No paid email subscription; a domain may be bought at launch.
- **Chosen (EMAIL_SETUP.md):**
  - **Development:** Resend free plan with the `onboarding@resend.dev` test sender, which only delivers to the Resend account's own address. Supabase built-in Auth email, which reaches only organisation members. The first admin is the owner's existing Supabase account; the business Gmail is **not** added to the organisation.
  - **Launch:** a verified domain in Resend (free plan up to 100 a day) for order emails and for Supabase Auth SMTP.
  - Gmail SMTP was assessed and **not used**: Edge Functions cannot rely on its ports, and an app password would expose the whole business inbox.
- **Development: done (2026-11-29).** Auth URLs configured, free Resend account and API key, secrets set, test emails sent (EMAIL_SETUP.md §6 and §8).
- **Still open, at launch:** buy the business domain, verify it in Resend and choose the sender address. Until then customers cannot receive order emails.

### R14. Delivery area exceptions outside Lagos 🔵

- **Approved for Lagos:** none.
- **For later:** areas in other states that riders or waybill cannot reach, or that need a different fee. Each can be added as an area override.

---

## Affiliate (Phase 2) 🔵 Deferred

These are not part of the retail launch approval. Commission is estimated on order lines but never released; no payout exists. Affiliate applications, manual approval and referral codes exist from Phase 2 increment 1 (2026-12-06).

| #   | Decision                                      | Today                                                                                                                                                                                                                                                                                                                                                                                                          |
| --- | --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A1  | **Attribution window**                        | 30 days (`proposed`, not approved). The privacy policy says "a limited period".                                                                                                                                                                                                                                                                                                                                |
| A2  | **First-touch precedence**                    | First valid touch wins (`proposed`). There is no admin override.                                                                                                                                                                                                                                                                                                                                               |
| A3  | **Bundle commission rates**                   | ₦0 and disabled for all four bundles.                                                                                                                                                                                                                                                                                                                                                                          |
| A4  | **Qualifying-sales definition**               | ✅ **Decided 2026-12-11:** completed, fully paid product sales credited to the affiliate; no delivery, self-purchases, cancelled or refunded orders; refunds never demote; manual level changes by a super admin with a reason. Built (`20261211120000`). **Still open:** switching automatic progression on (off), and whether bundle lines and wholesale orders count (proposed: bundles yes, wholesale no). |
| A5  | **Withdrawals and payouts**                   | Not built: minimum, cadence, bank details, fees, approval.                                                                                                                                                                                                                                                                                                                                                     |
| A6  | **Other commission rules**                    | ✅ POD: only after cash collection (built). ✅ Self-referral by account, email or phone (built). ✅ **Wholesale, decided 2026-12-11:** ordinary fixed per-unit rate at the affiliate's level, not reduced by the wholesale discount, never on delivery. Built and **switched off** until the owner activates it (`wholesale_affiliate_commission_enabled`).                                                    |
| A7  | **Application and approval**                  | Manual approval by a super admin; no criteria are defined. Should any applicant be auto-approved, and what must they provide (social handle, phone)?                                                                                                                                                                                                                                                           |
| A8  | **Affiliate terms**                           | **Draft published at `/affiliate-terms`** (2026-12-08), stating only approved rules; every open provision is marked "Still to be decided". Applicants are not asked to accept it. Needs: owner answers to A1–A3, A5–A7, A9, grounds for suspension/termination, and legal review.                                                                                                                              |
| A9  | **Suspended affiliates' existing commission** | Commission already earned keeps moving through its lifecycle after a suspension (only new orders stop earning). Should it be frozen or forfeited instead? Termination policy likewise.                                                                                                                                                                                                                         |
| A10 | **Withdrawal switch and minimum**             | Built, but `affiliate_withdrawals_enabled` = false and no minimum set. Owner to set: minimum, payout schedule, bank-details collection, fees, approval time (A5).                                                                                                                                                                                                                                              |

## Administration 🔵 For confirmation

| #   | Decision                        | Today                                                                                                                                                                                     |
| --- | ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| S1  | **Allowed ranges for settings** | The database refuses values outside sanity ranges: referral duration 1–365 days, online-payment stock hold 5–1,440 minutes, withdrawal minimum at least ₦1. Tell us if any should differ. |
| S2  | **Saved addresses**             | Customers see addresses from their past orders; there is no address book for faster checkout. Build one?                                                                                  |

## Marketing email 🔶 Before marketing email is sent

| #   | Decision                             | Today                                                                                                                                                                                                                                                                                                                                                                     |
| --- | ------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| M1  | **Box at account creation**          | ✅ **Resolved 2026-12-08 (D60):** unticked by default; only an active tick subscribes. Records created while it was pre-ticked (dev only, none real) keep `prechecked: true`.                                                                                                                                                                                             |
| M2  | **Double opt-in**                    | Reviewed 2026-12-08, **not built**: it needs a confirmation email to the subscriber, and the current Resend sender reaches only the business inbox. Dependency: buy and verify the launch domain (LAUNCH_CHECKLIST "Launch email"). Then: a `pending_confirmation` status, a token email and a confirm page (about one increment). Owner to decide whether to require it. |
| M3  | **Marketing email itself**           | Not enabled. Needs: approval to send, content, an unsubscribe link in every message (token exists), and the sending domain.                                                                                                                                                                                                                                               |
| M4  | **Rate limiting the public sign-up** | ✅ Done 2026-12-08: 10 sign-ups per hour per IP and 5 per hour per address (IP hashed, never stored raw). Limits are in the migration; tell us if they should differ.                                                                                                                                                                                                     |

## Wholesale (Phase 3) — built on dev; W2, W3 and W6 open; W5 decided (future work)

| #   | Decision                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| W1  | ✅ **Decided 2026-12-11:** management reviews every application; CAC number optional, never an automatic rejection; optional supporting evidence (website, social page, storefront). Super admin approves, rejects with a reason, requests more information, suspends or reinstates.                                                                                                                                                                                                                                                                                                                                                                                                                  |
| W2  | **Open.** VAT treatment is not established. Today: no VAT is added, no rate is hard-coded, and prices are not described as VAT-inclusive or exclusive. Needs confirmation of the applicable Nigerian tax treatment (VAT registration, whether these foods are taxable, invoice requirements).                                                                                                                                                                                                                                                                                                                                                                                                         |
| W3  | **Partly open.** Built: request, priced quotation by a super admin, accept or decline, and ordering an accepted quotation at its agreed prices through the ordinary checkout. **Open:** deposits, credit, payment deadlines or any special payment arrangement; until decided, quotation orders use the ordinary payment options.                                                                                                                                                                                                                                                                                                                                                                     |
| W4  | ✅ **Decided 2026-12-11:** Kitchen Power _is_ the sauce sold by the litre (one product). Wholesale litre tiers apply from 10 litres; below that a business buys at retail (minimum 4 litres).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| W5  | ✅ **Decided 2026-12-11 (future requirement, not built):** interstate wholesale orders above 8 kg use an administrator-generated delivery quotation, never a hard-coded fee. Workflow: the business submits the wholesale order → the order waits for a delivery quotation → an administrator gets the actual cost from the logistics provider and adds the delivery charge → the business reviews and accepts the complete quotation → pays online → fulfilment. Delivery stays separate from product prices; product prices still come from the wholesale pricing tables. Until it is built, the existing restriction stands: outside the Lagos delivery area these orders cannot be placed online. |
| W6  | **Open.** Whether Pay on Delivery (today: the ordinary location rules) should apply to large wholesale orders in Lagos.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |

## Operations and permissions (2026-12-13) 🔵 For confirmation

| #   | Decision                                                                                                                                                                                                                                                                                                          |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P1  | **"Sales staff" role.** There is no such role: staff roles are super admin, order operator, catalogue manager and finance. Offline sales and orders are done by order operators. Should a narrower sales role exist (e.g. record offline sales but not cancel or refund website orders)? Not built until decided. |
| P2  | **Wholesale applications for order operators.** Order operators can open Wholesale and see applications and quotations, and close quotations; only a super admin can approve, reject, price quotations or change wholesale pricing. Kept as built (stricter); confirm or widen.                                   |
| P3  | **Finance and offline sales.** Finance can now view offline sales and payments read-only; recording payments stays with order operators. Should finance also record payments received?                                                                                                                            |
| P4  | **Beans lead time.** Beans are procured to order but show as "Available" with no sourcing time. Should the shop state a sourcing time, and should Beans ever be marked unavailable when supply is short?                                                                                                          |
| P5  | **Offline order delivery.** Offline orders record products, prices, payments and status but no delivery address or delivery charge (no fee is invented). Record these in the note for now, or add fields?                                                                                                         |

## Final operational improvements (2026-12-09) 🔵 For confirmation

| #   | Decision                                                                                                                                                                                                                                                                                                                                                                                                             |
| --- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1  | **Allocate the legacy Lagos stock** (18 × 800g sauce, 19 × beans on dev) to Mainland or Island with Move stock. Not done automatically. Beans are procured to order, so their legacy count can also be written off.                                                                                                                                                                                                  |
| F2  | **Shortfall policy.** When a paid sale takes stock from an unpaid Pay on Delivery order, should the POD customer be told, and after how long should a short order be cancelled? Nothing is automatic until decided.                                                                                                                                                                                                  |
| F3  | **Customer checkout overselling.** Online checkout still refuses what Lagos cannot supply. Overselling is staff-only (offline). Confirm.                                                                                                                                                                                                                                                                             |
| F4  | **Online partial returns.** Deferred (2026-12-09): website partial returns and refunds will be designed with the completed Paystack integration, using actual payment records and Paystack refund behaviour. Offline returns and refunds are unaffected. Original question: Website orders keep the existing cancel/refund only; partial returns and refund records are for offline orders. Extend to online orders? |
| F5  | **Staff invitation delivery.** Until the sending domain is verified, invitation emails reach only the business inbox; invite colleagues after the domain is set up, or tell them to sign in directly (the invitation still works when they sign in).                                                                                                                                                                 |

## Launch (2026-12-09, D74) 🔴 Needed for launch

| #   | Action                                                                                                                                                          |
| --- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| G1  | Set the Paystack **test** secret on dev from your own terminal and the test webhook URL (LAUNCH_CHECKLIST §0), then make one test-card payment.                 |
| G2  | Verify a sending domain in Resend and approve resuming email (without the backlog). Or decide to launch with email paused and confirm orders by phone/WhatsApp. |
| G3  | Approve production: create the project, migrations, functions, live Paystack key, Netlify variables, domain (LAUNCH_CHECKLIST §0 steps 1–9).                    |
| G4  | Count and enter real opening stock per location on production.                                                                                                  |
| G5  | Test one checkout on a real Android phone and an iPhone.                                                                                                        |

Everything else in this file can be decided after launch.

## Lost demand and email (2026-12-09) 🔵 For confirmation

| #   | Decision                                                                                                                                                                                                                                                      |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| L1  | **Abandonment time.** 60 minutes (proposed). Change in Settings.                                                                                                                                                                                              |
| L2  | **Retention.** Abandoned-cart and purchase-attempt records are kept indefinitely for now; emptied carts that were never abandoned are deleted after a day. Choose a retention period (e.g. 12 months) and whether anonymous records should be removed sooner. |
| L3  | **Follow-up.** Contact details are shown to order operators for manual follow-up. Automated reminders need a consent wording, the verified email domain and owner approval.                                                                                   |
| L4  | **Resuming email.** Email is paused on dev. Resume (without the backlog) once the sending domain is verified.                                                                                                                                                 |

## Loyalty and Ambassador (Phases 4–5) 🔵 Deferred

| #   | Decision                                                                                         |
| --- | ------------------------------------------------------------------------------------------------ |
| L1  | Ambassador period boundaries, and orders completed after a period ends                           |
| L2  | Reward approval and anti-fraud rules: review rewards, referral rewards, duplicate detection      |
| L3  | Ambassador bonus: refunds after the bonus is calculated, and the accounting and payment schedule |

---

## Resolved (history)

Decided by the owner on 2026-11-29 and implemented (DECISIONS.md D37–D54).

- **R1. Destination coverage** (✅):
  - Serve all 36 states and the FCT.
  - Fees come from an editable rate table by destination and estimated weight, with states classified by distance.
  - **Fees approved:** Standard ₦4,000 / ₦5,000 / ₦7,000, Longer ₦5,000 / ₦6,000 / ₦8,000, Longest ₦8,000 / ₦10,000 / ₦12,000, for up to 2 kg, above 2 kg up to 5 kg, and above 5 kg up to 8 kg. Above 8 kg is a manual quote.
  - **State classifications approved,** including the boundary states Delta, Kaduna and Nasarawa (all Longer). See DELIVERY_RATES.md.
- **N1. State classification** (✅): every state's category is approved, as configured.
- **N2. Oil shipping weight** (✅): 1 kg per litre. It applies to the standalone oil and to every bundle containing oil, so those orders use the normal weight bands.
- **R3. Mowe and Redemption Camp POD** (✅): the Lagos arrangement. ₦5,000, doorstep, POD for guests and customers.
- **R4. Abuja** (✅, corrected 2026-11-29):
  - Abuja (FCT) is priced as the **Standard** category; there is no separate Abuja pricing category.
  - For operational reasons it has its own Pay on Delivery switch, off until enough stock is held in Abuja, and its own delivery-method switches: waybill now, doorstep possibly later.
- **R5. Stock reservation and bundles** (✅):
  - Bundles draw on their components' stock.
  - Online payment: 60-minute hold, deducted on verified payment, released on expiry.
  - POD: reserved when the order is placed, deducted at dispatch.
  - Stock is released on cancellation before dispatch.
- **R6. Kitchen Power price** (✅): ₦15,650 per litre, confirmed.
- **R7. POD for Kitchen Power** (✅): online payment only. Any order containing it must be prepaid.
- **R8. Ingredients** (✅): "Chilli peppers, palm oil, onions, salt and seasoning." No allergen claims.
- **R9. Shelf life and storage** (✅):
  - 3 months; "Store in a cool place and refrigerate after opening."
  - "Freeze or refrigerate" is not used.
  - What the 3 months is measured from is still open (N4).
- **R10. Bean type on standalone beans** (✅): required, with the same two types.
- **R11. 3-jar "was" price** (✅): ₦37,590 crossed out, with "Save ₦1,972".
- **R12. Photos with printed claims** (🔶): used for now; replace or approve each before launch (reminder above).
- **R13. Refunds, damage and wrong orders** (✅):
  - Damaged: replaced, with photo or video evidence.
  - Wrong item: the business retrieves it and delivers the correct one at its own cost.
  - Cancelled before dispatch: refund.
  - After dispatch: keep it, or return it with the original and return delivery deducted from the refund.
  - POD: no quantity changes at the doorstep.
  - Cannot be fulfilled: give an expected date; the customer waits or gets a refund.
- **P3. Transactional email provider** (✅): Resend. The development arrangement and launch plan are in P7 and EMAIL_SETUP.md.
- **P4. Marketing consent** (✅):
  - Separate from transactional email; optional and unticked; email only.
  - Customers can unsubscribe.
  - No WhatsApp marketing without separate consent and approval.
- **P5. Contact details** (✅): phone and WhatsApp +2349079517387; agoyinsaucespecial@gmail.com.

Earlier confirmations (2026-11-28) remain in force:

- Lagos POD for guests and signed-in customers, by location.
- Bundle contents and retail prices.
- The two bean types.
- Kitchen Power as one product sold by the litre.
