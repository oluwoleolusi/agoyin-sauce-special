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

| Task                                                                                                     | Where                                                                         | Role                             |
| -------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | -------------------------------- |
| Change price, availability, visibility, copy, "Pay on Delivery allowed", bean-type choices               | Products                                                                      | catalogue_manager                |
| Upload product photos (with alt text)                                                                    | Products                                                                      | catalogue_manager                |
| Turn on stock tracking, record stock                                                                     | Products, then Inventory                                                      | catalogue_manager                |
| Process orders, change status                                                                            | Orders                                                                        | order_operator                   |
| Record POD cash collected / failed                                                                       | Order detail                                                                  | order_operator, finance_operator |
| Change delivery fees (with reason), zone coverage, delivery method and timing, POD per zone (e.g. Abuja) | Delivery & POD                                                                | order_operator                   |
| Restrict / reinstate POD for a phone number (with reason)                                                | POD restrictions                                                              | order_operator                   |
| Business settings (attribution window, POD restriction matching, reservation time)                       | Settings                                                                      | super_admin                      |
| Review changes                                                                                           | Audit log                                                                     | super_admin, finance_operator    |
| Create an affiliate and referral code                                                                    | SQL: `select public.admin_create_affiliate('email', 'CODE');` (UI in Phase 2) | super_admin                      |

### Waybill orders

Orders outside Lagos go by waybill. The customer's chosen terminal or motor park is shown on the order detail page ("Waybill terminal"). Bean-type choices appear under each order line.

### Product photos

- The original photos are in `public/products/<folder>/` and the logo is in `public/brand/logo.jpeg`. Keep them unaltered.
- New photos can be uploaded in Admin → Products (with alt text), or added under `public/products/` together with a migration.

### Order lifecycle

- **Online payment:** Pending payment → (Paystack confirms) Payment confirmed → Processing → Ready for dispatch → Dispatched → Delivered → Completed.
- **Pay on Delivery:** Processing → Ready for dispatch → Dispatched → Delivered → record "Payment collected" → Completed.
- **Unpaid orders that are abandoned:** cancel them from Pending payment.
- **Refunds:** process the refund in the Paystack dashboard first, then set the order to Refunded with the Paystack reference as the reason. The site does not issue refunds automatically, and no refund policy is published.
- Orders flagged **Needs attention** (amount mismatch, duplicate payment, stock shortfall, paid after cancellation) must be reconciled manually against Paystack.

### Notifications

Order and payment events are queued in `notification_events`, but **nothing is sent yet**: no email provider has been chosen. Contact customers by phone or WhatsApp until one is connected.

## 5. Backups and recovery

To confirm before launch: the Supabase plan's backup frequency and retention, and a tested restore. The free tier should not be relied on for production backups (master plan §11.2).
