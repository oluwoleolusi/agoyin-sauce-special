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

This reminder is also tracked as item R12 in OWNER_DECISIONS_REQUIRED.md. **Do not remove it until every box above is ticked.**

---

## 1. Owner decisions still needed before launch

See OWNER_DECISIONS_REQUIRED.md for details.

- [ ] **R12** Product photographs (above).
- [ ] **N3** Ingredients and shelf-life wording for the oil and the beans (their pages currently show none).
- [ ] **P2** Legal review of the preliminary Privacy Policy and Terms & Conditions under Nigerian law (NDPA 2023), including P1 (referral storage disclosure) and data retention.
- [ ] **P6** Confirm the social media links (hidden until confirmed).

## 2. External services and credentials (owner)

- [ ] Supabase project created; project ref, URL and anon key supplied (OPERATIONS.md §1). Never send the service-role key.
- [ ] Migrations applied with approval (`supabase db push`); Edge Functions deployed (`checkout`, `paystack-webhook`, `send-notifications`).
- [ ] First super admin created.
- [ ] Paystack **test** secret key set as a Supabase secret; webhook URL set in Paystack.
- [ ] Netlify site connected to the repository, with the three public `VITE_` variables.
- [ ] **Resend:** sending domain verified (SPF and DKIM records added at the domain's DNS); API key created; sender name and address chosen. Set `RESEND_API_KEY`, `EMAIL_FROM`, `EMAIL_REPLY_TO`, `SUPPORT_PHONE`, `NOTIFICATIONS_CRON_SECRET` as Supabase secrets (OPERATIONS.md §6).
- [ ] Email schedule created (pg_cron + pg_net calling `send-notifications`).
- [ ] Supabase Auth email (sign-in links) sent through Resend SMTP, with the same verified domain.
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
- [ ] Each transactional email received and checked: order, payment, dispatch, delivery, cancellation, refund.
- [ ] Unsubscribe link and account email preference work.
- [ ] Real phones (Android and iPhone), slow network, and a screen-reader pass.
- [ ] Rate limiting on the checkout function.

## 5. Go-live (owner approval required)

- [ ] Paystack live keys (separate approval).
- [ ] Production deploy approved by the owner.
- [ ] Privacy Policy and Terms: reviewed versions published, "Preliminary draft" banner removed.
