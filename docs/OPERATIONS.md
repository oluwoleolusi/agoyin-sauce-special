# Operations

How to connect the services, and how staff run the store day to day. Steps marked **(owner)** need someone with access to the business's accounts.

## 1. Connecting Supabase (owner + developer)

A real Supabase project is needed for checkout, accounts, admin and any end-to-end payment test. Until then the site runs in preview mode.

1. **(owner)** In the Supabase dashboard, create a project for this site. Choose the region closest to Nigeria that is offered (for example `eu-west-2`, London), and save the database password in a password manager.
2. **(owner)** Send the developer these, from Project Settings → API:
   - **Project ref** (the `xxxx` in `https://xxxx.supabase.co`)
   - **Project URL**
   - **anon public key**: use the **legacy anon (JWT) key**, not a `sb_publishable_…` key. The `checkout` function verifies JWTs, so a publishable key would block guest checkout (SUPABASE_READINESS_AUDIT.md §4.1).

   Do **not** send the `service_role` key or the database password in chat or email.

3. **(developer)** Link the project and apply the migrations (requires approval):
   ```bash
   npx supabase login
   npx supabase link --project-ref <ref>
   npx supabase db push --remote --dry-run   # lists pending migrations
   npx supabase db push --remote             # applies them (the CLI asks for confirmation)
   ```
   CLI 3.x targets the **local** stack unless `--remote` is given. Linking uses a temporary login role, so no database password was needed. The development project `wvuhqfafhytcdixvjzwy` was migrated this way on 2026-11-29. Read-only checks can be run with `npx supabase db query --remote --read-only "<sql>"`.
4. **(developer)** Deploy the Edge Functions:
   ```bash
   npx supabase functions deploy checkout
   npx supabase functions deploy paystack-webhook --no-verify-jwt
   npx supabase functions deploy send-notifications --no-verify-jwt   # add --use-api when Docker is not installed
   ```
5. **(owner or developer)** Set the function secrets:
   ```bash
   npx supabase secrets set PAYSTACK_SECRET_KEY=sk_test_... APP_BASE_URL=https://<site> ALLOWED_ORIGINS=https://<site>,http://localhost:5173
   ```
6. In Authentication → URL configuration, set the Site URL and redirect URLs to the Netlify URL (and `http://localhost:5173` for development).
7. Locally, create `.env.local` from `.env.example` with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.

### Email delivery (paused since 2026-12-09)

External email is paused on the development project. Settings → **Email delivery** shows the state. To resume (super admin): press **Resume email delivery**, give a reason, and leave "Also send the queued emails" unticked unless the backlog should really go out. Equivalent SQL from the CLI (dev only): `select public.resume_email_delivery('reason', false);` — this re-activates the `send-notifications` cron job. Pause again with `select public.pause_email_delivery('reason');`.

### Lost demand

- **Abandoned carts** (Sales → Abandoned carts): carts left without an order. Follow up by hand only with a lawful basis; send marketing only to customers who ticked the marketing box. Nothing is sent automatically.
- **Out-of-stock attempts** (Sales → Out-of-stock attempts): checkouts refused for stock. Use it to decide what to restock; "Mark all as seen" clears the dashboard's "new" count.
- The abandonment time is Settings → Orders and checkout → **Abandoned cart after**.

### Development inventory reset (2026-12-09)

All dev balances were set to zero with `supabase/scripts/2026-12-09_dev_inventory_reset.sql` (correcting movements + audit entries). Record real opening balances at Lagos Mainland / Lagos Island / Abuja before launch.

### Team & Permissions

Admin → Settings → **Team & Permissions** (super admins only). Invite by email with one or more roles; the person signs in at `/account` with that address (email link) and gets the roles. Invitations last 7 days. Change roles, suspend or reinstate with a reason. The last active super admin cannot be removed, demoted or suspended.

What each role can do with money records (enforced by the database):

| Action                                                        | Super admin | Finance | Orders | Catalogue |
| ------------------------------------------------------------- | ----------- | ------- | ------ | --------- |
| See financial reports, product costs, expenses                | Yes         | Yes     | No     | No        |
| Open expense receipts                                         | Yes         | Yes     | No     | No        |
| Record or edit product costs; fill older sales with estimates | Yes         | No      | No     | No        |
| Record, edit or archive expenses                              | Yes         | No      | No     | No        |
| Approve or reject affiliate withdrawals                       | Yes         | No      | No     | No        |
| Record affiliate payouts                                      | Yes         | No      | No     | No        |
| See the team, invite, change roles, suspend                   | Yes         | No      | No     | No        |

Finance also reads Offline Sales and the Audit log, and can see Affiliates and Commissions. Role changes apply in the database at once and on the person's screen when they next open a section.

**Correcting a product cost:** Finance → Product costs → **Edit**. Sales already recorded keep the cost they were saved with; new sales use the corrected cost from its date. The old and new values, who and when are in the Audit log.

### First administrator

1. Sign in once on `/account` with the administrator's email (magic link).
2. In the Supabase SQL editor, run:
   ```sql
   insert into public.user_roles (user_id, role)
   select id, 'super_admin' from auth.users where email = 'owner@example.com';
   ```
3. From then on, a super admin can grant roles (`catalogue_manager`, `order_operator`, `finance_operator`). These changes are audited.
4. The user must reload the site (or sign out and in) to see Admin.

Development project: done on 2026-11-29 for the owner's Supabase account, with `npx supabase db query --remote`; the grant is in `admin_audit_log`.

### Scheduled cleanup

Expired checkout reservations are released automatically during checkout. For tidiness, schedule a sweep with `pg_cron` (Database → Extensions → enable `pg_cron`):

```sql
select cron.schedule('release-expired-reservations', '*/15 * * * *', 'select public.release_expired_reservations()');
```

## 2. Connecting Paystack (owner)

1. **(owner)** In the Paystack dashboard (Settings → API Keys & Webhooks), copy the **test secret key** and set it as a Supabase secret (step 5 above). Live keys come later, with approval.
2. **(owner)** Set the webhook URL to:
   `https://<project-ref>.supabase.co/functions/v1/paystack-webhook`
3. **(owner)** Confirm which payment channels are enabled on the merchant account. The site does not promise specific channels.

The browser never sees a Paystack key. Payment is initialised by the `checkout` function and confirmed only by the signed webhook plus a server-side verify call.

## 3. Connecting Netlify (owner)

1. The repository is already on GitHub (`main`).
2. **(owner)** In Netlify: Add new site → Import from GitHub → choose `oluwoleolusi/agoyin-sauce-special`. The build settings come from `netlify.toml`.
3. **(owner)** In Site configuration → Environment variables, add `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY` and `VITE_APP_BASE_URL`. **Nothing secret goes here.**
4. Deploy previews for pull requests are on by default.

Without these variables the deployed site runs in preview mode, which is safe: checkout is disabled.

## 4. Day-to-day admin (`/admin`)

| Task                                                                                                                                                                                        | Where                                                                         | Role                             |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | -------------------------------- |
| Change price, comparison price, shipping weight, copy, shelf life, "Pay on Delivery allowed", bean-type choices                                                                             | Products                                                                      | catalogue_manager                |
| Upload product photos (with alt text)                                                                                                                                                       | Products                                                                      | catalogue_manager                |
| Record stock (opening balance, restock, damage); see calculated bundle availability                                                                                                         | Inventory                                                                     | catalogue_manager                |
| Record an offline sale (WhatsApp, Instagram, walk-in…); record returns, correct details, void a mistaken sale                                                                               | Offline sales                                                                 | order_operator                   |
| Set low-stock thresholds per product and place; see stock alerts                                                                                                                            | Inventory, Dashboard                                                          | catalogue_manager                |
| Process orders, change status                                                                                                                                                               | Orders                                                                        | order_operator                   |
| Record POD cash collected / failed                                                                                                                                                          | Order detail                                                                  | order_operator, finance_operator |
| Delivery rate tables: weight-band fees (with reason), maximum weight, methods on/off, timing, state categories, per-state/area method overrides, POD per category or per state (e.g. Abuja) | Delivery                                                                      | order_operator                   |
| Restrict / reinstate POD for a phone number (with reason)                                                                                                                                   | POD restrictions                                                              | order_operator                   |
| Business settings (attribution window, POD restriction matching, reservation time)                                                                                                          | Settings                                                                      | super_admin                      |
| Review changes                                                                                                                                                                              | Audit log                                                                     | super_admin, finance_operator    |
| Create an affiliate and referral code                                                                                                                                                       | SQL: `select public.admin_create_affiliate('email', 'CODE');` (UI in Phase 2) | super_admin                      |

### Stock and bundles

- **Lagos places (from 2026-12-09):** stock is kept at **Lagos Mainland** or **Lagos Island**. The old Lagos balance shows as **Lagos (unassigned)**. To allocate it: Inventory → **Move stock**, choose the product, From "Lagos (unassigned)", To the place it is really kept, and the quantity. Repeat per product and place. New deliveries are added at the real place (adding to "unassigned" is refused).
- **Supplying an order:** on each Lagos order choose **Supplied from**. Paid orders take stock there at once; Pay on Delivery orders when dispatched. If the place is short, the order waits under Inventory → "Waiting for stock or a place" and cannot be dispatched until restocked or moved.
- **Selling beyond stock (offline):** if a sale is refused for stock, tick "Record this sale although stock is short" and give the reason (e.g. the customer has paid and a Pay on Delivery order can wait). The missing quantity becomes a visible shortfall.

- Before launch, record an **opening balance** for the 800g sauce, beans and oil in Admin → Inventory. Until then they, and every bundle containing them, show as out of stock.
- Bundles have no stock of their own. Selling a 3-jar bundle reserves and deducts three 800g jars. The "Bundles (calculated from their items)" table shows how many of each bundle can be sold and which item limits it.
- Kitchen Power is made to order and is not stock-limited.
- **Offline sales** take stock out exactly as an online order does (bundles take their items). Choose the place the stock came from; a sale is refused if there is not enough available. Enter the real date of the sale; the system also keeps when it was entered and by whom. To fix a mistake, correct the details (payment, customer, date, channel, note), record a return (restocked or written off), or void the sale; nothing is deleted. To change products or prices, void and record again.
- **Thresholds:** set "Low at" and "Restock up to" per product and place under Inventory → Low-stock thresholds. Stock alerts on the Dashboard list what is low or out of stock with a suggested order. Thresholds compare _available_ stock (on hand minus stock held for orders not yet sent).

### Delivery rate tables

- **Lagos** is a flat ₦5,000 (doorstep). **Mowe and Redemption Camp** are area exceptions priced as Lagos.
- **Interstate waybill fees (approved):**

  | Category | Up to 2 kg | Over 2 kg, up to 5 kg | Over 5 kg, up to 8 kg | Over 8 kg    |
  | -------- | ---------- | --------------------- | --------------------- | ------------ |
  | Standard | ₦4,000     | ₦5,000                | ₦7,000                | manual quote |
  | Longer   | ₦5,000     | ₦6,000                | ₦8,000                | manual quote |
  | Longest  | ₦8,000     | ₦10,000               | ₦12,000               | manual quote |

  Abuja (FCT) is in Standard. To change a fee, use "Set band fee" in the category's waybill panel, with a reason.

- **Orders over 8 kg** get no automatic fee. The customer is asked to request a quote; quote them manually.
- **State classifications** are all approved (DELIVERY_RATES.md). A state can be moved to another category in the states table if the owner changes it.
- **Weights** used for pricing: 800g sauce 0.8 kg, beans 3 kg, oil and Kitchen Power 1 kg per litre; bundles are the sum of their items. They are editable in Admin → Products.
- **To offer doorstep delivery in one state** (e.g. Abuja, once stock is held there):
  1. Give the Standard category's doorstep panel a fee.
  2. Add a method override for that state, set to "on". Other Standard states are unaffected.

  Checkout then lets those customers choose.

- **Abuja Pay on Delivery:** set the FCT's "Pay on Delivery" to On in the states table, and only when enough stock is held in Abuja. It does not change Abuja's fees or any other state, and it never switches on automatically.

### Waybill orders

Orders outside Lagos go by waybill. The customer's chosen terminal or motor park is shown on the order detail page ("Waybill terminal"). Bean-type choices appear under each order line.

### Product photos

- The original photos are in `public/products/<folder>/` and the logo is in `public/brand/logo.png` (transparent PNG, replaced the original JPEG on 2026-11-30). Keep them unaltered.
- New photos can be uploaded in Admin → Products (with alt text), or added under `public/products/` together with a migration.

### Order lifecycle

- **Online payment:** Pending payment → (Paystack confirms) Payment confirmed → Processing → Ready for dispatch → Dispatched → Delivered → Completed.
- **Pay on Delivery:** Processing → Ready for dispatch → Dispatched → Delivered → record "Payment collected" → Completed.
- **Unpaid orders that are abandoned:** cancel them from Pending payment.
- **Refunds:** process the refund in the Paystack dashboard first, then set the order to Refunded with the Paystack reference as the reason. The site does not issue refunds automatically. The customer-facing policy is at `/returns`:
  - **Cancel before dispatch:** full refund. For an unpaid order, set it to Cancelled. For a paid one, refund and set it to Refunded.
  - **Returned after dispatch:** refund the products minus the original delivery fee and the return delivery cost.
  - **Damaged item:** ask for a photo or video, then send a replacement.
  - **Wrong item sent:** collect it and deliver the correct item at the business's cost.
  - **Item unavailable:** tell the customer the expected availability date. If they wait, keep the order open with a note. If not, cancel or refund.
  - **POD at the door:** the customer pays for the order as placed. Quantities are not reduced or exchanged at the doorstep.
- Orders flagged **Needs attention** (amount mismatch, duplicate payment, stock shortfall, paid after cancellation) must be reconciled manually against Paystack.

### Notifications

Order, payment, dispatch, delivery, cancellation and refund events are queued in `notification_events` and sent by the `send-notifications` function through Resend once it is configured (§6). The business inbox (`business_notification_email` setting) also gets a **new order** email for each POD order and each verified online payment. Until email is configured, events stay queued; watch Admin → Orders and contact customers by phone or WhatsApp.

## 6. Transactional email with Resend (owner + developer)

The full arrangement, its limits and the owner steps are in **EMAIL_SETUP.md**. In short:

- **Development:** a free Resend account owned by `agoyinsaucespecial@gmail.com`, using the test sender `onboarding@resend.dev` (it only delivers to that inbox).
- **Launch:** a domain verified in Resend. Nothing is sent until the secrets are set.

1. **(owner)** Create a free Resend account with `agoyinsaucespecial@gmail.com` and an API key with **Sending access**. At launch, add and verify the domain (SPF and DKIM records) and choose the sender, e.g. `Agoyin Sauce Special <orders@<domain>>`.
2. **(owner)** Set the secrets in your own terminal or the dashboard; never in chat, and never commit them. In development, `EMAIL_FROM` is `Agoyin Sauce Special <onboarding@resend.dev>`:
   ```bash
   npx supabase secrets set RESEND_API_KEY=re_... EMAIL_FROM="Agoyin Sauce Special <onboarding@resend.dev>" \
     EMAIL_REPLY_TO=agoyinsaucespecial@gmail.com SUPPORT_PHONE="+234 907 951 7387" \
     APP_BASE_URL=http://localhost:5173 NOTIFICATIONS_CRON_SECRET=<long random string>
   ```
3. **(developer)** Schedule the sender every minute with `pg_cron` + `pg_net`. Keep the secret in Supabase Vault rather than in the SQL text. Done on the development project, 2026-11-29.
   ```sql
   create extension if not exists pg_cron;
   create extension if not exists pg_net with schema extensions;
   select vault.create_secret('<same long random string>', 'notifications_cron_secret');
   select cron.schedule('send-notifications', '* * * * *', $$
     select net.http_post(
       url := 'https://<project-ref>.supabase.co/functions/v1/send-notifications',
       headers := jsonb_build_object('x-cron-secret',
         (select decrypted_secret from vault.decrypted_secrets where name = 'notifications_cron_secret'))
     );
   $$);
   ```
4. **Sign-in emails** (magic links) come from Supabase Auth, not this function.
   - **Development:** the built-in service, which only reaches members of the Supabase organisation. The first admin is the owner's existing Supabase account, already a member. The business Gmail is **not** added to the organisation.
   - **Launch:** Authentication → Emails → SMTP with Resend: host `smtp.resend.com`, port 465, user `resend`, password = an API key, and the verified domain as sender.
5. In development, place a test order **using `agoyinsaucespecial@gmail.com` as the customer email** and confirm both the customer and business emails arrive. Failed sends are visible in `notification_events` (`status`, `last_error`).

Marketing email is not sent by this function, even if an event is queued. It needs separate approval and must include the `/unsubscribe?token=…` link.

## 5. Backups and recovery

To confirm before launch: the Supabase plan's backup frequency and retention, and a tested restore. The free tier should not be relied on for production backups (master plan §11.2).
