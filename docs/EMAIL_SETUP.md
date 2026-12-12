# Email setup

**Updated:** 2026-11-29.
**Business address:** `agoyinsaucespecial@gmail.com`. It is the business's contact, the reply-to on every email, and the recipient of new-order notifications.
**Goal:** no recurring email cost. The only expected cost is a domain, bought when the site launches.

## 1. What the application sends

| Email                                                        | Sent by                       | Recipient                                            | When                                                                                                                                         |
| ------------------------------------------------------------ | ----------------------------- | ---------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Order received (`order_placed`)                              | `send-notifications` → Resend | Customer                                             | Order placed. POD orders: "pay on delivery". Online orders: "complete payment"                                                               |
| Payment received (`payment_confirmed`)                       | `send-notifications` → Resend | Customer                                             | Paystack payment verified                                                                                                                    |
| Order dispatched / delivered / cancelled / refunded          | `send-notifications` → Resend | Customer                                             | Staff change the order status                                                                                                                |
| **New order (`business_new_order`)**                         | `send-notifications` → Resend | **Business** (`business_notification_email` setting) | A POD order is placed, or an online payment is verified. Includes the customer contact, delivery details, items and a link to Admin → Orders |
| Sign-in link (magic link), which also confirms a new account | Supabase Auth                 | The person signing in                                | `/account` sign-in                                                                                                                           |
| Marketing                                                    | Nothing                       | —                                                    | Not sent; it needs separate approval and an unsubscribe link                                                                                 |

- **Update 2026-12-11 (local, not deployed; see AUTH_SETUP.md):**
  - Customers can also sign in with a password or Google (no Apple, owner decision 2026-12-12). Supabase Auth now sends verification, password-reset, sign-in-link and email-change emails, from branded templates in `supabase/templates/`.
  - The queue adds three emails:
    - `welcome`: to the customer, once, when Supabase confirms a new account;
    - `order_processing`: to the customer;
    - `business_order_attention`: to the business inbox when an order gains a **Needs attention** flag (payment mismatch, duplicate payment, paid while cancelled, stock shortfall or location needed).
  - Order emails now show the order date, payment status and Christmas gift details.
  - All emails share one branded layout.

All order emails go through one queue (`notification_events`): one row per email, each with its own idempotency key, so the customer email and the business email succeed or fail independently.

- A send counts as `sent` **only** when Resend accepts it.
- Temporary failures are retried, up to 5 attempts.
- Permanent failures are marked `failed`, with the error stored.
- Email addresses and phone numbers are removed from logged or stored errors.

## 2. Provider architecture

```
order / status functions ──► notification_events (queue, in the database)
                                   │  claimed by send-notifications (Edge Function, every minute)
                                   ▼
        email-templates.ts (content) ──► SendEmail interface ──► resend.ts (provider)
```

- **Templates** (`supabase/functions/_shared/email-templates.ts`) know nothing about the provider.
- **The provider** sits behind one function type, `SendEmail(message, idempotencyKey) → { ok } | { ok:false, retryable, error }`.
- **Changing provider** means writing one new file that implements `SendEmail` and choosing it in `send-notifications/index.ts`. Templates, the queue and business logic stay unchanged.

## 3. Is Gmail SMTP suitable? Assessment

| Question                              | Finding                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Works with Supabase Auth custom SMTP? | **Technically yes.** Supabase Auth can use any SMTP server (`smtp.gmail.com`, port 465 or 587).                                                                                                                                                                                                                                                                                   |
| Works with our Edge Functions?        | **Not reliably.** Supabase blocks outbound ports 25 and 587 from Edge Functions. Port 465 is not documented as supported; it is reported to work only in a community issue. It would also need an SMTP library added and the Gmail credential stored as a function secret.                                                                                                        |
| Credential                            | A **Google App Password** is required, and it needs 2-Step Verification. Google says app passwords are "not recommended", revokes them when the account password changes, and blocks them under Advanced Protection. An app password gives SMTP and IMAP access to the **whole business mailbox**, so storing it in a hosted service puts the business inbox at risk if it leaks. |
| Sender address                        | It must be `agoyinsaucespecial@gmail.com` (the authenticated account) or a verified "Send mail as" alias.                                                                                                                                                                                                                                                                         |
| Limits                                | Google's personal-account limit is about **500 emails a day**; community reports suggest lower limits for SMTP clients. Going over pauses **all** sending from the business inbox for up to 24 hours.                                                                                                                                                                             |
| Deliverability                        | Mail sent through Gmail's own servers as `@gmail.com` authenticates correctly. However, automated sending from a personal account can trigger Google's abuse controls and lock the account the business relies on.                                                                                                                                                                |
| **Verdict**                           | **Not suitable for customer-facing transactional email from the Edge Function.** It is acceptable at most as a stop-gap for **Supabase Auth sign-in emails**, and only if the owner accepts the app-password risk. **Not implemented in code.**                                                                                                                                   |

## 4. Chosen arrangement (no subscription)

### Development (now)

| Need                         | Arrangement                                                                                                                                                                                                                                                                                                                                                                                                   | Cost                            |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------- |
| Order and business emails    | **Resend free plan** using Resend's test sender `onboarding@resend.dev`. Resend only lets the test sender deliver to the Resend account's own address, so the account is created with `agoyinsaucespecial@gmail.com`. Development test orders use that address as the customer email, and the business email goes there too. Any other recipient is refused (403) and the email is correctly marked `failed`. | Free (100 a day, 3,000 a month) |
| Sign-in emails (first admin) | **Supabase built-in email.** It only delivers to members of the Supabase organisation's team, at 2 emails an hour. The first admin is the owner's own Supabase account, already a team member; the business Gmail is not added to the organisation. Email confirmation stays **on**.                                                                                                                          | Free                            |

### Launch (after the domain is bought)

1. Verify the domain in Resend (SPF and DKIM records) and send from it, for example `orders@<domain>`. Customers can then receive email. Resend's free plan (100 a day, 3,000 a month) covers early volume.
2. Point Supabase Auth's custom SMTP at Resend: host `smtp.resend.com`, port 465, user `resend`, password = a Resend API key. This removes the team-only and 2-per-hour limits.
3. Raise Auth's email rate limit in Supabase if needed (it starts at 30 an hour with custom SMTP).

**Cost: the domain only.** Paid Resend plans are needed only above 100 emails a day.

## 5. Supabase development settings (first read 2026-11-29; corrected by the owner the same day)

| Setting          | Value now                                                         | Status                          |
| ---------------- | ----------------------------------------------------------------- | ------------------------------- |
| Email sign-in    | on                                                                | ✅                              |
| Confirm email    | **on**                                                            | ✅ kept on                      |
| Site URL         | `http://localhost:5173` (was `http://localhost:3000`)             | ✅ configured by the owner      |
| Redirect URLs    | `http://localhost:5173/**` (was empty)                            | ✅ configured by the owner      |
| Custom SMTP      | not set (built-in service)                                        | not needed for development (§4) |
| Function secrets | `RESEND_API_KEY` and the other email secrets (§6), values private | ✅ set                          |

Do **not** use `supabase config push` to change these: it would also push local-only values such as `enable_confirmations: false`.

## 6. Owner actions

Never paste a password, API key or app password into chat. Type secrets only into the Supabase dashboard, the Resend dashboard, or your own terminal.

**Development: all done (2026-11-29).**

1. ✅ **Supabase Auth URLs** (Dashboard → Authentication → URL Configuration):
   - Site URL: `http://localhost:5173`;
   - Redirect URLs: `http://localhost:5173/**`.
2. ✅ **First admin:** the owner's **existing Supabase account**, which is already a member of the Supabase organisation, so the built-in Auth email can reach it. It was made `super_admin` (OPERATIONS.md §5). The business Gmail `agoyinsaucespecial@gmail.com` is **not** added to the Supabase organisation. It is the business contact and email recipient, not a Supabase team member.
3. ✅ **Resend (free):**
   - account at resend.com owned by `agoyinsaucespecial@gmail.com`;
   - an API key with **Sending access**, stored only as the `RESEND_API_KEY` function secret;
   - no domain yet.
4. ✅ **Secrets.** For reference, set in your own terminal, from the project folder:
   ```bash
   npx supabase secrets set RESEND_API_KEY=<paste here, in your terminal only> \
     EMAIL_FROM="Agoyin Sauce Special <onboarding@resend.dev>" \
     EMAIL_REPLY_TO=agoyinsaucespecial@gmail.com SUPPORT_PHONE="+234 907 951 7387" \
     APP_BASE_URL=http://localhost:5173 NOTIFICATIONS_CRON_SECRET=<a long random string>
   ```
   Or use Dashboard → Edge Functions → Secrets.
5. ✅ **`send-notifications` deployed and scheduled** every minute (OPERATIONS.md §6), and tested with test order AGY-100001 (§8).

**Launch: still to do.** Development email works only because Resend's test sender delivers to its own account's inbox (the business Gmail). **Customers cannot receive order emails until a business domain is bought and verified in Resend** (§4 "Launch"). The same domain is needed for Supabase Auth custom SMTP, so customers outside the Supabase team can receive sign-in links.

## 7. Known limits

| Service                                             | Limit                                                                                                                     |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| Resend free plan                                    | 100 emails a day and 3,000 a month (each recipient counts). The test sender only delivers to the account owner's address. |
| Supabase built-in Auth email                        | Team members only, 2 an hour, best effort; for testing only.                                                              |
| Supabase Auth with custom SMTP                      | 30 an hour to start; adjustable.                                                                                          |
| Gmail personal account (if ever used for Auth SMTP) | About 500 a day; an app password is required.                                                                             |

## 8. Testing

**Automated** (`supabase/tests/notifications.test.ts`, mocked Resend):

- every customer email and the business email;
- the business email for POD orders at placement and for online orders only after verified payment, once, with an editable or blank recipient;
- separate customer and business emails;
- a refused send (Resend 403 test-sender case) is marked `failed`, never `sent`, and logs contain no customer email or phone;
- retries up to 5 attempts;
- the shared-secret check;
- marketing never sent.

**Live on the development project (2026-11-29):**

- `send-notifications` is deployed (`--no-verify-jwt`, built with `--use-api`) and called every minute by `cron.job 'send-notifications'`. The shared secret is in Vault and the function secrets.
- Without the secret: 401. Before the Resend key was set: 503 `email_not_configured`, nothing claimed. All cron runs succeeded.
- **Test order AGY-100001** (simulated; Kitchen Power 4 L, Lagos; customer email = business inbox; payment simulated, reference `AGY-DEVTEST-EMAIL-1`, channel `simulated`, no money taken) queued `order_placed`, `payment_confirmed` and `business_new_order`. All three were **accepted by Resend** on the first attempt, each as its own event with its own Resend message ID. Inbox delivery is confirmed by the owner, not by the system.
- **Auth:** the owner signed in with a magic link from Supabase's built-in email; the owner's account is a team member. The business Gmail was **not** invited to the organisation (owner instruction); it only needs to sign in if it becomes a website user.

## Sources (checked 2026-11-29)

- Supabase: [Edge Functions limits](https://supabase.com/docs/guides/functions/limits) (ports 25 and 587 blocked); [custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp); [rate limits](https://supabase.com/docs/guides/auth/rate-limits); community report on port 465: [supabase/supabase#21977](https://github.com/supabase/supabase/issues/21977).
- Google: [sign in with app passwords](https://support.google.com/accounts/answer/185833); [Gmail sending limits](https://support.google.com/mail/answer/22839); [send from a different address](https://support.google.com/mail/answer/22370); [email sender guidelines](https://support.google.com/mail/answer/81126).
- Resend: [quotas and limits](https://resend.com/docs/knowledge-base/account-quotas-and-limits); [testing domain 403](https://resend.com/docs/knowledge-base/403-error-resend-dev-domain); [pricing](https://resend.com/docs/knowledge-base/what-is-resend-pricing).
