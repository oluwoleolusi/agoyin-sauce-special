# Operations

How to connect the services, and how staff run the store day to day. Steps marked **(owner)** need someone with access to the business's accounts.

## 1. Connecting Supabase (owner + developer)

A real Supabase project is needed for checkout, accounts, admin and any end-to-end payment test. Until then the site runs in preview mode.

1. **(owner)** In the Supabase dashboard, create a project for this site. Choose the region closest to Nigeria that is offered (for example `eu-west-2`, London), and save the database password in a password manager.
2. **(owner)** Send the developer these, from Project Settings → API:
   - **Project ref** (the `xxxx` in `https://xxxx.supabase.co`)
   - **Project URL**
   - **anon public key**

   Do **not** send the `service_role` key or the database password in chat or email.

3. **(developer)** Link the project and apply the migrations (requires approval):
   ```bash
   npx supabase login
   npx supabase link --project-ref <ref>
   npx supabase db push
   ```
4. **(developer)** Deploy the Edge Functions:
   ```bash
   npx supabase functions deploy checkout
   npx supabase functions deploy paystack-webhook --no-verify-jwt
   npx supabase functions deploy send-notifications --no-verify-jwt
   ```
5. **(owner or developer)** Set the function secrets:
   ```bash
   npx supabase secrets set PAYSTACK_SECRET_KEY=sk_test_... APP_BASE_URL=https://<site> ALLOWED_ORIGINS=https://<site>,http://localhost:5173
   ```
6. In Authentication → URL configuration, set the Site URL and redirect URLs to the Netlify URL (and `http://localhost:5173` for development).
7. Locally, create `.env.local` from `.env.example` with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.

### First administrator

1. Sign in once on `/account` with the administrator's email (magic link).
2. In the Supabase SQL editor, run:
   ```sql
   insert into public.user_roles (user_id, role)
   select id, 'super_admin' from auth.users where email = 'owner@example.com';
   ```
3. From then on, a super admin can grant roles (`catalogue_manager`, `order_operator`, `finance_operator`). These changes are audited.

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

1. Push the repository to GitHub (needs approval).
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
| Process orders, change status                                                                                                                                                               | Orders                                                                        | order_operator                   |
| Record POD cash collected / failed                                                                                                                                                          | Order detail                                                                  | order_operator, finance_operator |
| Delivery rate tables: weight-band fees (with reason), maximum weight, methods on/off, timing, state categories, per-state/area method overrides, POD per category or per state (e.g. Abuja) | Delivery                                                                      | order_operator                   |
| Restrict / reinstate POD for a phone number (with reason)                                                                                                                                   | POD restrictions                                                              | order_operator                   |
| Business settings (attribution window, POD restriction matching, reservation time)                                                                                                          | Settings                                                                      | super_admin                      |
| Review changes                                                                                                                                                                              | Audit log                                                                     | super_admin, finance_operator    |
| Create an affiliate and referral code                                                                                                                                                       | SQL: `select public.admin_create_affiliate('email', 'CODE');` (UI in Phase 2) | super_admin                      |

### Stock and bundles

- Before launch, record an **opening balance** for the 800g sauce, beans and oil in Admin → Inventory. Until then they, and every bundle containing them, show as out of stock.
- Bundles have no stock of their own. Selling a 3-jar bundle reserves and deducts three 800g jars. The "Bundles (calculated from their items)" table shows how many of each bundle can be sold and which item limits it.
- Kitchen Power is made to order and is not stock-limited.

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

- The original photos are in `public/products/<folder>/` and the logo is in `public/brand/logo.jpeg`. Keep them unaltered.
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

Order, payment, dispatch, delivery, cancellation and refund events are queued in `notification_events` and sent by the `send-notifications` function through Resend once it is configured (§6). Until then they stay queued; contact customers by phone or WhatsApp.

## 6. Transactional email with Resend (owner + developer)

Nothing is sent until these steps are complete. Do not invent a sender domain or identity: the owner supplies them.

1. **(owner)** Create a Resend account. Add and **verify the sending domain** by adding the SPF and DKIM DNS records Resend shows, at the domain's DNS host. A Gmail address cannot be a verified sender, but it can be the reply-to address.
2. **(owner)** Choose the sender name and address, e.g. `Agoyin Sauce Special <orders@yourdomain>`.
3. **(owner)** Create an API key, with "sending access" only.
4. **(owner or developer)** Set the secrets (never commit them):
   ```bash
   npx supabase secrets set RESEND_API_KEY=re_... EMAIL_FROM="Agoyin Sauce Special <orders@yourdomain>" \
     EMAIL_REPLY_TO=agoyinsaucespecial@gmail.com SUPPORT_PHONE="+234 907 951 7387" \
     NOTIFICATIONS_CRON_SECRET=<long random string>
   ```
5. **(developer)** Schedule the sender every minute with `pg_cron` + `pg_net` (enable both extensions). Keep the secret in Supabase Vault rather than in the SQL text:
   ```sql
   select vault.create_secret('<same long random string>', 'notifications_cron_secret');
   select cron.schedule('send-notifications', '* * * * *', $$
     select net.http_post(
       url := 'https://<project-ref>.supabase.co/functions/v1/send-notifications',
       headers := jsonb_build_object('x-cron-secret',
         (select decrypted_secret from vault.decrypted_secrets where name = 'notifications_cron_secret'))
     );
   $$);
   ```
6. **(developer)** **Sign-in emails** (magic links) come from Supabase Auth, not this function. In Authentication → Emails → SMTP, enter Resend's SMTP details: host `smtp.resend.com`, port 465, user `resend`, password = an API key, with the same sender.
7. Place a test order and confirm the email arrives. Failed sends are visible in `notification_events` (`status`, `last_error`).

Marketing email is not sent by this function, even if an event is queued. It needs separate approval and must include the `/unsubscribe?token=…` link.

## 5. Backups and recovery

To confirm before launch: the Supabase plan's backup frequency and retention, and a tested restore. The free tier should not be relied on for production backups (master plan §11.2).
