# Customer sign-in and email: remaining setup and testing plan

**Updated:** 2026-12-12. **Status:** live since 2026-12-12 (commits `164ca46`, `38772e6`). Migration `20261214120000` applied, `send-notifications` deployed, email delivery resumed at 01:09 UTC without the backlog (13 old events skipped).

Never paste a secret (client secret, API key, password) into chat. Type secrets only into the Google, Supabase, Resend or Netlify dashboards.

Production Supabase project: `wvuhqfafhytcdixvjzwy`. Auth callback URL: `https://wvuhqfafhytcdixvjzwy.supabase.co/auth/v1/callback`.

## How sign-in works

Owner decisions (2026-12-11 and 2026-12-12): **Google and email/password only, no Apple**; email accounts confirm their address before their first sign-in; guest checkout stays; passwords need at least 8 characters.

| Method             | Behaviour                                                                                                                                                                       |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Email and password | **Create account**: email, password and confirmation. Supabase emails a verification link; the account can sign in once confirmed. Shopping and checkout never need an account. |
| Forgot password    | Emails a link to `/account/reset-password`. The reply never reveals whether an email has an account.                                                                            |
| Email sign-in link | Still offered ("Email me a sign-in link"), so existing customers and staff sign in exactly as before.                                                                           |
| Google             | "Continue with Google". The button appears only when Netlify's `VITE_AUTH_PROVIDERS` is `google`.                                                                               |
| Linking            | Account → Profile → **Sign-in methods**: a verified customer can link Google to the same account (needs "Allow manual linking", below) and set or change a password.            |

**Existing customers** keep their user IDs, profiles and orders. Sign-in-link customers can keep using links, set a first password through **Forgot password?**, or set one under **Sign-in methods**. Registering again with the same email creates no second account. Supabase joins a Google sign-in to an existing account automatically only when both emails are verified, and link customers are verified.

## Already done

Checked from outside on 2026-12-12 where possible; the rest confirmed by the owner the same day.

- Resend: `agoyinsaucespecial.com` verified. Public DNS shows the DKIM record (`resend._domainkey`), the `send` records and DMARC (`v=DMARC1; p=none;`); the Namecheap forwarding MX, the root SPF and the Google site verification are intact.
- Resend API key (`RESEND_API_KEY`): Sending access, restricted to `agoyinsaucespecial.com` (owner).
- Supabase Auth emails: custom SMTP through Resend; the four branded templates and subjects saved (from `supabase/templates/`).
- Supabase providers (public settings): Google **on**, Apple off, email on, sign-ups open, **Confirm email on**.
- Supabase URL Configuration: Site URL `https://agoyinsaucespecial.com`; redirect URLs `https://agoyinsaucespecial.com/**` and `http://localhost:5173/**` (owner).
- Supabase Email provider: minimum password length 8 (owner).
- Supabase **Allow manual linking: on** (owner), so **Link Google** under Sign-in methods works.
- Edge Function secrets: `EMAIL_FROM` = `Agoyin Sauce Special <orders@agoyinsaucespecial.com>` (updated 2026-12-12) and `APP_BASE_URL` = `https://agoyinsaucespecial.com`, both compared by hash, values not shown. `EMAIL_REPLY_TO` unchanged.
- Google Cloud: OAuth client, branding, publishing, Search Console verification, JavaScript origins and callback URL. A test start from Supabase sends people to Google with the right callback.
- Netlify: `VITE_AUTH_PROVIDERS` = `google` in the **Production** context (owner). It takes effect at the next production deploy.
- Business recipient (`agoyinsaucespecial@gmail.com`, Admin → Settings) and reply-to: already set.

No dashboard action is left for production. Optional: **Supabase → Authentication → Rate Limits → emails per hour** (30 by default with custom SMTP).

## Go-live (done 2026-12-12)

1. Deploy the site and the `send-notifications` function.
2. Apply `supabase/migrations/20261214120000_auth_welcome_and_order_alerts.sql`.
3. Admin → Settings → **Email delivery → Resume**, with "send the queued emails" **unticked** so the backlog does not go out.

## Testing plan

Already covered locally without a backend: the form, errors, linking message, welcome/attention/gift email logic and rendering (`src/pages/AccountPage.test.tsx`, `src/features/account/AccountSecurity.test.tsx`, `supabase/tests/notifications.test.ts`).

Real Google sign-in and real Auth emails need a real backend. There is no local Supabase, so choose one option. **Neither has been run.** Use only test inboxes you control; never a customer's address.

### Option A: Netlify deploy preview (recommended)

The Netlify site is `gleaming-kheer-dee294` (from the domain's DNS). Preview addresses look like:

- pull request: `https://deploy-preview-<N>--gleaming-kheer-dee294.netlify.app`
- branch deploy: `https://<branch>--gleaming-kheer-dee294.netlify.app`

Before the first preview (owner, dashboards):

1. **Netlify → Site configuration → Environment variables:**
   - `VITE_AUTH_PROVIDERS`: add the value `google` for **Deploy Previews** (and Branch deploys, if used). Production alone does not reach previews.
   - `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`: check they apply to **All deploy contexts** (or also Deploy Previews). If they are Production-only, the preview has no backend and shows "sign-in isn't available".
2. **Supabase → Authentication → URL Configuration → Redirect URLs → Add URL:** `https://*--gleaming-kheer-dee294.netlify.app/**`. The `*` matches `deploy-preview-12` or a branch name (no dots). Without it, Google sign-in and email links send people to the live site instead of the preview.
3. Nothing to add in Google Cloud: the browser goes Preview → Supabase → Google → Supabase callback → Preview, and Google only sees the Supabase callback, which is already registered.

Then, only after approval (Claude):

4. Create a branch, commit only this work (never `vite.config.ts` or any `.env` file), push the branch (not `main`).
5. Open a **draft** pull request on GitHub, base `main`. Netlify builds `deploy-preview-<N>`. **Never merge it until go-live is approved**: merging deploys production.
6. Run checks 1 to 8 below on the preview URL.
7. Afterwards: close the PR or keep it for go-live; optionally remove the preview redirect URL.

What a preview can and cannot test:

- The preview uses the **production** Supabase project: accounts created there are real (test inboxes only). Auth emails (verification, reset, sign-in link) are real and work now.
- **Checkout does not work from a preview**: the `checkout` function accepts only the origins in its `ALLOWED_ORIGINS` secret, so the preview can open the checkout page but not place an order. Checkout code is unchanged by this work; leave the secret alone.
- Welcome and order emails are not sent: the migration and new function are not deployed and delivery is paused. They are checked at go-live (check 10).

### Option B: local dev against production, temporarily

No push. Local dev normally refuses the production backend (it would create real orders).

1. Create `.env.development.local` (gitignored) with the production `VITE_SUPABASE_URL` and public `VITE_SUPABASE_ANON_KEY`, `VITE_ALLOW_PRODUCTION_BACKEND=true` and `VITE_AUTH_PROVIDERS=google`.
2. Restart `npm run dev`, test at `http://localhost:5173/account`.
3. Delete that file afterwards and restart, so dev is back in preview mode.

Pro: fastest. Con: local, unreleased code talks to production; easy to forget the file.

### Checks (either option)

Auth emails go through Supabase SMTP and work now; order emails stay queued until go-live, because delivery is paused and the new function and migration are not deployed.

| #   | Check                           | Steps and expected result                                                                                                                                                                                             |
| --- | ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | New email/password registration | Create account with a fresh test inbox, password ≥ 8. "Check your inbox" shows; a short password or a mismatch is refused in plain words.                                                                             |
| 2   | Verification email delivery     | Branded email from `orders@agoyinsaucespecial.com` arrives, passes SPF/DKIM ("show original" in Gmail), logo shows; link opens `/account` signed in.                                                                  |
| 3   | Unverified sign-in rejection    | Before clicking the link, sign in: "Please confirm your email address…" with "Send a new activation link"; no session.                                                                                                |
| 4   | Verified sign-in                | After confirming, sign out and sign in with the password: lands on the account page.                                                                                                                                  |
| 5   | Google sign-in                  | "Continue with Google" with a test Google account: returns to `/account` signed in. Cancel on Google's screen: friendly notice, clean address bar.                                                                    |
| 6   | Password reset                  | Forgot password for the test inbox: neutral reply, branded email, `/account/reset-password` saves a new password, old one refused. An unknown email shows the same reply.                                             |
| 7   | Magic-link customer transition  | With a test account that only ever used links: link sign-in still works; Forgot password sets a first password; Google with the same Gmail joins the same account (same orders).                                      |
| 8   | Linking                         | Signed in as a verified email account: Profile → Link Google. Manual linking off: polite message. On: Google shows "Linked".                                                                                          |
| 9   | Guest checkout                  | Signed out, the cart and checkout pages open with no account prompt. Do not place an order from the preview (it is refused, see above); a real order only on the live site in an owner-approved test, then cancelled. |
| 10  | Transactional emails            | After go-live: one owner-approved test order to a test inbox; customer gets order received (and gift details for a gift set), business inbox gets the new-order email; each once.                                     |

Duplicates, payment-only-after-verification, status emails, attention alerts and retries are covered by the database tests; check the first real ones in Admin and the inbox after go-live.

## Not done, by design

- No Apple, Facebook, phone or SMS sign-in, and no two-factor authentication.
- No "change my email" feature.
