# Supabase readiness audit

**Date:** 2026-11-29
**Commit audited:** `365c13af373a753c888028ff9377b812af4f2664` (`main`, identical to `origin/main`, clean working tree)
**Method:** static review of the migrations, Edge Functions, configuration and frontend, plus the local checks. **No Supabase project, remote database, Paystack, Resend or Netlify service was contacted.**

**Labels used:**

- ✅ **Verified working:** checked locally (tests, PGlite, build or code reading).
- ❌ **Verified issue:** confirmed problem in the repository.
- ⚠️ **Not yet tested against real Supabase:** looks correct but depends on behaviour only a real project can confirm.
- 💡 **Recommendation.**

---

> **Update (2026-11-29):** the development project has been linked and migrated. See §11 for what was applied, the issue found (B5 confirmed, plus two functions signed-in users could not call) and the fix.

## 1. Overall readiness assessment

**Ready to connect to a development Supabase project**, with no code changes, provided the owner:

- uses the **legacy anon (JWT) key** for the frontend (§4.1);
- configures Auth email delivery before the first sign-in (§6.2).

**Not ready for production** until the following are in place:

- rate limiting;
- real Paystack and Resend testing;
- the CORS origins for deploy previews;
- the open launch items in LAUNCH_CHECKLIST.md.

| Area                                                                         | State                                                          |
| ---------------------------------------------------------------------------- | -------------------------------------------------------------- |
| Migrations apply to an empty PostgreSQL                                      | ✅ on PGlite (PostgreSQL 19.0). ⚠️ Supabase runs PostgreSQL 17 |
| RLS on every public table                                                    | ✅ 41 tables, 41 with RLS (test-enforced)                      |
| Business logic (checkout, stock, POD, delivery, attribution, email queue)    | ✅ 207 tests pass                                              |
| Edge Functions type-check under Deno                                         | ✅                                                             |
| Behaviour on real Supabase (Auth, PostgREST, Storage, Edge runtime, secrets) | ⚠️ never tested                                                |
| Local Supabase stack (`supabase start`)                                      | ⚠️ not possible here: Docker is not installed                  |

## 2. Migration audit

Ten files in `supabase/migrations`, applied in filename order (`20261128120000` → `20261128120900`). They have never been applied to any database (DECISIONS.md D51).

| Finding                                                                                                                                                                                                                                                                                                                                  | Status          |
| ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------- |
| **Order and dependencies:** each file only references objects created earlier. The test "apply cleanly to an empty database" runs all ten in sequence.                                                                                                                                                                                   | ✅              |
| **Extensions:** none are required. `gen_random_uuid()` and `sha256()` are core PostgreSQL; `pgcrypto`, `pg_cron` and `pg_net` are not used by the migrations. pg_cron and pg_net are only needed for the optional schedules in OPERATIONS.md.                                                                                            | ✅              |
| **Supabase-provided objects:** the migrations use `auth.users`, `auth.uid()`, the roles `anon`, `authenticated` and `service_role`, `storage.buckets` and `storage.objects`. In tests these come from a stand-in (`supabase/tests/helpers/supabase-shim.sql`), not from Supabase.                                                        | ⚠️              |
| **Trigger on `auth.users`** (`on_auth_user_created` creates a profile). This is a standard Supabase pattern, and the trigger function is `SECURITY DEFINER` with `search_path = ''`.                                                                                                                                                     | ⚠️              |
| **Storage:** inserts the `product-images` bucket (`on conflict do nothing`) and creates insert, update and delete policies on `storage.objects`. Supabase normally allows the `postgres` role to do this.                                                                                                                                | ⚠️              |
| **PostgreSQL version:** the tests run PG 19 (PGlite 0.6.1). Supabase is PG 17 (`config.jsonc` `major_version: 17`). A search for PG 18+ syntax (`nulls not distinct`, virtual columns, `returning old`, `uuidv7`, JSON_TABLE and similar) found none. `security_invoker` views need PG 15+, `hashtextextended` PG 11+.                   | ⚠️              |
| **Foreign keys and indexes:** FKs to `auth.users` use `cascade`, `set null` or `restrict` deliberately. For example, affiliate profiles `restrict`, so a user with an affiliate profile cannot be deleted. Partial unique indexes enforce one current rate band, one successful payment per order, and one commit per order and product. | ✅              |
| **Triggers:** `set_updated_at`, the append-only `prevent_mutation` on ledgers and history, `audit_row_change` on configuration tables, and the bundle check.                                                                                                                                                                             | ✅              |
| **Initial business data** (`120800`): runs once through the migration history. It is **not** idempotent if pasted again by hand (plain inserts), but `db push` never re-runs it. It needs no pre-existing records or manually created objects; the inventory locations are created in the same file.                                     | ✅              |
| **Business data content:** 8 products; bundles; bean options; approved delivery categories, bands and all 37 states; FCT POD off; Mowe and Redemption Camp; commission rules (bundles disabled).                                                                                                                                         | ✅ test-checked |
| **Opening stock:** none is seeded, by design. Tracked products show as out of stock until staff record stock.                                                                                                                                                                                                                            | ✅ (by design)  |
| **`supabase/seed.sql`:** referenced by `config.jsonc` but does not exist. This only affects local `supabase db reset`, which will warn.                                                                                                                                                                                                  | ❌ minor        |
| **PGlite-only assumptions:** tests run migrations as a superuser. On Supabase they run as `postgres`, which is not a superuser but owns the tables it creates (so `SECURITY DEFINER` functions bypass RLS as intended). This is the standard Supabase arrangement but has not been exercised.                                            | ⚠️              |

💡 Before the first `db push`, read the "dry run" output (`supabase db push --dry-run`) and confirm the ten files are listed in order.

## 3. RLS and security audit

| Finding                                                                                                                                                                                                                                                                                                                                                                                                               | Status                                                         |
| --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------- |
| **RLS** is enabled on all 41 `public` tables (test fails otherwise).                                                                                                                                                                                                                                                                                                                                                  | ✅                                                             |
| **Table grants:** the migrations contain **no explicit `GRANT … ON TABLE`**. They rely on Supabase's default privileges, which give `anon`, `authenticated` and `service_role` table access in `public`, leaving RLS to restrict it. If the project is created with automatic Data API exposure of new tables turned off (`auto_expose_new_tables`), the storefront and admin reads will fail with permission errors. | ⚠️ 💡 verify after `db push` (query in §7)                     |
| **Function access:** 27 `revoke execute` statements remove internal or service-only functions from `public`, `anon` and `authenticated`. Service-only ones are granted to `service_role`. Only `create_order` has an explicit "not callable by clients" test; DATABASE.md previously said "tests assert this" for all of them.                                                                                        | ✅ revocations present. ❌ coverage overstated (doc corrected) |
| **`SECURITY DEFINER` functions** all pin `search_path = ''` and use fully qualified names.                                                                                                                                                                                                                                                                                                                            | ✅                                                             |
| **Admin permissions:** every admin RPC checks `has_role(...)` (super_admin implies all roles). Table writes are limited by role-based RLS. `user_roles` can only be changed by a super_admin. Changes are written to `admin_audit_log` (append-only).                                                                                                                                                                 | ✅ test-checked                                                |
| **Guest checkout:** `create_order` is callable only by `service_role` (through the `checkout` function). Prices, delivery, POD eligibility and attribution are computed in SQL; client prices are ignored.                                                                                                                                                                                                            | ✅                                                             |
| **Guest order access:** the checkout key (UUID v4) doubles as the guest token. Only its SHA-256 is stored. `get_order_summary` needs the order number plus the token. The token travels in the confirmation URL (`?token=`) and the Paystack callback URL. Netlify's `Referrer-Policy: strict-origin-when-cross-origin` stops the path being sent to other sites.                                                     | ✅ 💡 later: move the token out of the URL                     |
| **Inventory reservations:** advisory locks per product and location, re-checked inside `create_order`; bundles reserve their components.                                                                                                                                                                                                                                                                              | ✅                                                             |
| **Payments:** the amount comes from the database; the webhook re-verifies with Paystack; the event is recorded once; at most one successful payment per order.                                                                                                                                                                                                                                                        | ✅ (mocked Paystack)                                           |
| **Delivery:** the fee is computed only from the rate tables; above 8 kg there is no fee and no order.                                                                                                                                                                                                                                                                                                                 | ✅                                                             |
| **Referral attribution:** `capture_referral` is public and throttled to one event per visitor and code per hour. Self-referral and expiry checks are in SQL.                                                                                                                                                                                                                                                          | ✅                                                             |
| **Rate limiting** on public RPCs (`quote_order`, `capture_referral`, `get_order_summary`, `unsubscribe_marketing`, `record_consent`) and on the `checkout` function: **none**.                                                                                                                                                                                                                                        | ❌ production blocker, not a dev blocker                       |

## 4. Edge Function audit

All three functions put their logic in `supabase/functions/_shared/*-handler.ts`, unit-tested against PGlite with mocked external APIs. The entry points create a service-role Supabase client at start-up and fail if `SUPABASE_URL` or `SUPABASE_SERVICE_ROLE_KEY` is missing.

### 4.1 `checkout` (`verify_jwt: true`)

| Item                         | Detail                                                                                                                                                                                                                                                                                                           |
| ---------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Secrets**                  | `PAYSTACK_SECRET_KEY` (if missing, POD still works and online payment returns 503 `payments_unavailable`); `APP_BASE_URL` (Paystack callback); `ALLOWED_ORIGINS` (comma-separated, exact match; defaults to `APP_BASE_URL`). Auto-injected: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`.                         |
| **Authentication**           | The Supabase gateway checks that a JWT is present. The browser sends the user's access token, or the **anon key** for guests. The function resolves the user with `auth.getUser(jwt)`; the anon key resolves to a guest.                                                                                         |
| **Request**                  | `POST {action:"create", idempotency_key, items, contact, delivery, payment_method, visitor_id, referral_code, marketing_opt_in}` or `{action:"retry_payment", order_number, token}`. Bodies over 32 kB are rejected; only whitelisted fields are forwarded.                                                      |
| **Response**                 | 200 `{order_number, token, payment_method, next:"redirect"                                                                                                                                                                                                                                                       | "confirmation", authorization_url?}`; 422 `{error:"validation_failed", errors}`; 400, 404, 409, 413, 502, 503 and 500 for the listed cases. |
| **Idempotency**              | The same `idempotency_key` returns the same order. A resubmitted online-payment order opens a new Paystack attempt for the same order, and only one success can apply.                                                                                                                                           |
| ⚠️ **New Supabase API keys** | Projects now offer _publishable_ keys (`sb_publishable_…`), which are **not JWTs**. With `verify_jwt: true`, guest checkout would be rejected by the gateway if the frontend uses a publishable key. **Use the legacy anon (JWT) key**, or later change checkout to `verify_jwt: false` with its own validation. |
| ⚠️ **Service key injection** | It is assumed that `SUPABASE_SERVICE_ROLE_KEY` is injected into functions. If legacy JWT keys are disabled on the project, this needs re-checking.                                                                                                                                                               |
| ❌ **CORS for previews**     | Origins must match exactly. Netlify deploy-preview URLs (`deploy-preview-N--site.netlify.app`) will be refused unless listed. Production and localhost work if listed.                                                                                                                                           |

### 4.2 `paystack-webhook` (`verify_jwt: false`)

| Item               | Detail                                                                                                                                                                                                                                                                                     |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Secrets**        | `PAYSTACK_SECRET_KEY` (signature and verify API); without it the function returns 500 `not_configured`.                                                                                                                                                                                    |
| **Authentication** | HMAC-SHA512 of the raw body (`x-paystack-signature`), compared in constant time. Unsigned or bad requests get 401.                                                                                                                                                                         |
| **Processing**     | Records the event (`paystack:<event>:<id>`); `duplicate` is acknowledged without action. `charge.*` events are re-verified through `GET /transaction/verify/:ref`, and only verified amounts are applied. A failure returns 500, so Paystack retries; an unprocessed event is reprocessed. |
| ✅                 | Signature, duplicate and amount-mismatch cases are tested with mocked Paystack.                                                                                                                                                                                                            |
| ⚠️                 | Not tested with real Paystack webhooks or real IP and delivery behaviour. The Paystack fetch has no explicit timeout (relies on platform limits).                                                                                                                                          |
| ⚠️ **Deploy flag** | Must be deployed with `--no-verify-jwt` (also set in `config.jsonc`). Otherwise Paystack's unauthenticated calls are rejected.                                                                                                                                                             |

### 4.3 `send-notifications` (`verify_jwt: false`)

| Item               | Detail                                                                                                                                                                                                 |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Secrets**        | `RESEND_API_KEY`, `EMAIL_FROM` (if either is missing it returns 503 and claims nothing); `EMAIL_REPLY_TO`, `SUPPORT_PHONE`, `APP_BASE_URL` (optional content); `NOTIFICATIONS_CRON_SECRET` (required). |
| **Authentication** | Header `x-cron-secret`, compared in constant time. Missing or wrong gets 401.                                                                                                                          |
| **Processing**     | Claims up to 20 queued events (`skip locked`); sends through `POST https://api.resend.com/emails` with `Idempotency-Key`; retries transient failures up to 5 attempts. Marketing events are skipped.   |
| ⚠️                 | Needs a scheduler (pg_cron + pg_net + Vault, OPERATIONS.md §6). Nothing sends until then. Never tested against real Resend.                                                                            |

## 5. Environment variables and secrets checklist

| Variable                                        | Public or secret                        | Where                                                                                                     | Needed for dev integration?                |
| ----------------------------------------------- | --------------------------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------ |
| `VITE_SUPABASE_URL`                             | Public                                  | `.env.local`; Netlify env                                                                                 | Yes                                        |
| `VITE_SUPABASE_ANON_KEY`                        | Public (legacy **anon JWT** key, §4.1)  | `.env.local`; Netlify env                                                                                 | Yes                                        |
| `VITE_APP_BASE_URL`                             | Public                                  | `.env.example` lists it, but **the frontend never reads it** (sign-in links use `window.location.origin`) | No ❌ doc noise                            |
| `PAYSTACK_SECRET_KEY`                           | **Secret** (test key `sk_test_…` first) | `supabase secrets set` only                                                                               | For online payment                         |
| `APP_BASE_URL`                                  | Server config                           | `supabase secrets set`                                                                                    | Yes (Paystack callback)                    |
| `ALLOWED_ORIGINS`                               | Server config                           | `supabase secrets set`                                                                                    | Yes (`http://localhost:5173`, Netlify URL) |
| `RESEND_API_KEY`                                | **Secret**                              | `supabase secrets set`                                                                                    | For email                                  |
| `EMAIL_FROM`, `EMAIL_REPLY_TO`, `SUPPORT_PHONE` | Server config                           | `supabase secrets set`                                                                                    | For email                                  |
| `NOTIFICATIONS_CRON_SECRET`                     | **Secret** (random)                     | `supabase secrets set` **and** Supabase Vault (for the cron job)                                          | For email                                  |
| `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`     | **Secret** (service key)                | Injected by Supabase; never copy anywhere                                                                 | Automatic                                  |
| Database password, service-role key             | **Secret**                              | Owner's password manager only                                                                             | Never shared                               |

✅ No secret is read by frontend code: only `VITE_*` values reach the bundle, and the repository contains placeholders only.

## 6. Authentication and first-admin setup

### 6.1 Supabase Auth URLs

- **Site URL:** the Netlify production URL, or `http://localhost:5173` while there is none.
- **Redirect URLs** must include every origin used for sign-in links, followed by `/**`:
  - `http://localhost:5173/**`
  - the Netlify URL
  - deploy previews, if used (`https://deploy-preview-*--<site>.netlify.app/**`)

  The app sends `emailRedirectTo = window.location.origin + path`.

- ⚠️ **Do not run `supabase config push`.** The local `config.jsonc` contains local-only Auth settings (site URL `localhost`, low email rate limits) that would overwrite the project's settings. Set Auth in the dashboard.

### 6.2 Email for sign-in links (blocking for the first admin)

Sign-in is by magic link. Supabase's built-in email service is meant for testing only: it sends very few emails per hour and may only deliver to the project's team members.

So, either:

- **(a)** use an email address belonging to a member of the Supabase project team for the first admin, or
- **(b)** configure custom SMTP (Resend SMTP) first, which needs the verified sending domain (owner input).

⚠️ Not tested.

### 6.3 First administrator (secure procedure)

1. The owner signs in once at `/account` with their email; the profile is created by trigger.
2. In the Supabase dashboard SQL editor (as `postgres`), run:
   ```sql
   insert into public.user_roles (user_id, role)
   select id, 'super_admin' from auth.users where email = '<owner email>';
   ```
3. Sign out and in again; `/admin` should now load.
4. Further staff roles are granted by the super admin, and every grant is audited.

Never create roles through the frontend or by sharing the service key.

## 7. Supabase setup and deployment commands

Risk labels: 🟢 **local only** · 🟡 **reads a remote project** · 🔴 **modifies a remote project** (owner approval required).

| #   | Command                                                                           | Risk           | Purpose                                                               |
| --- | --------------------------------------------------------------------------------- | -------------- | --------------------------------------------------------------------- |
| 1   | `npm ci && npm run check && npm run check:functions`                              | 🟢             | Full local verification (as CI)                                       |
| 2   | `npx supabase --version` (3.4.0 here)                                             | 🟢             | CLI present                                                           |
| 3   | `npx supabase login`                                                              | 🟢 local token | Authenticate the CLI (opens a browser)                                |
| 4   | `npx supabase link --project-ref <ref>`                                           | 🟡             | Links the folder and asks for the DB password; changes nothing remote |
| 5   | `npx supabase db push --dry-run`                                                  | 🟡             | Lists the migrations that would run                                   |
| 6   | `npx supabase db push`                                                            | 🔴             | Applies the 10 migrations                                             |
| 7   | `npx supabase functions deploy checkout`                                          | 🔴             |                                                                       |
| 8   | `npx supabase functions deploy paystack-webhook --no-verify-jwt`                  | 🔴             |                                                                       |
| 9   | `npx supabase functions deploy send-notifications --no-verify-jwt`                | 🔴             |                                                                       |
| 10  | `npx supabase secrets set PAYSTACK_SECRET_KEY=… APP_BASE_URL=… ALLOWED_ORIGINS=…` | 🔴             | The owner types the secret; never paste it in chat                    |
| 11  | `npx supabase secrets list`                                                       | 🟡             | Shows names only                                                      |
| 12  | First admin SQL (§6.3)                                                            | 🔴             |                                                                       |
| 13  | `npx supabase gen types typescript --linked > src/types/database.ts`              | 🟡             | Optional; the hand-written types work                                 |
| —   | `npx supabase config push`                                                        | 🔴 **avoid**   | Would overwrite dashboard Auth settings                               |

**Post-deployment verification** (read-only SQL in the dashboard):

```sql
-- every public table has RLS
select relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity;          -- expect 0 rows
-- the storefront can read the catalogue
select has_table_privilege('anon', 'public.products', 'select');                    -- expect true
-- clients cannot create orders directly
select has_function_privilege('anon', 'public.create_order(jsonb, uuid)', 'execute'); -- expect false
-- seed data
select count(*) from public.products;              -- 8
select count(*) from public.delivery_destinations; -- 37
```

Then, in the browser on `localhost` (`.env.local` pointing at the project):

- the shop loads;
- a Lagos POD order works;
- a Paystack **test** order works;
- the webhook is received (Paystack dashboard: test events);
- `/admin` works for the super admin.

## 8. Known incompatibilities or blockers

| #   | Item                                                                                                                                                        | Severity                                       |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------- |
| B1  | The frontend must use the **legacy anon JWT key**; a publishable key breaks guest checkout (`verify_jwt`).                                                  | Blocks guest checkout if the wrong key is used |
| B2  | Built-in Auth email limits and restrictions: the first admin must be a project team member, or custom SMTP must be set up.                                  | Blocks first sign-in                           |
| B3  | No rate limiting on public RPCs or `checkout`.                                                                                                              | Production blocker                             |
| B4  | `ALLOWED_ORIGINS` is exact-match: Netlify deploy previews cannot check out.                                                                                 | Blocks preview testing only                    |
| B5  | Default table privileges are assumed, not granted in migrations. **Confirmed on the dev project and fixed by `20261129120000_api_table_grants.sql` (§11).** | Resolved                                       |
| B6  | Supabase-specific objects (auth trigger, storage policies, PG 17) are untested on Supabase.                                                                 | Unknown until `db push`                        |
| —   | `seed.sql` missing; `VITE_APP_BASE_URL` unused; only `create_order`'s revocation is test-asserted.                                                          | Minor                                          |

Already in place: duplicate-order prevention (idempotency key), webhook signature checks and idempotency, guest-token hashing, append-only audit, RLS and role checks.

**Backups:** confirm the plan. Free-tier projects have limited backups and no point-in-time recovery. A paid plan with daily backups, and a tested restore, are needed before launch.

## 9. Recommended sequence for real Supabase integration

1. **Owner:** create a **development** Supabase project, in a nearby region such as `eu-west-2`.
   - Choose a plan.
   - Keep legacy JWT keys enabled.
   - Store the DB password in a password manager.
   - Send the project ref, URL and **legacy anon key** only.
2. **Owner:** in Auth settings, set the Site URL and Redirect URLs (§6.1). Make sure the first admin's email can receive sign-in links (§6.2).
3. **Developer, with approval:** steps 4–6 of §7 (link, dry-run, push). Run the verification SQL.
4. **Developer, with approval:** deploy the three functions (steps 7–9). Set `APP_BASE_URL` and `ALLOWED_ORIGINS`.
5. **Owner:** sign in once, then create the first admin (§6.3). Enter opening stock in Admin → Inventory.
6. **Test:** a Lagos POD order, a bundle order and cancellation (stock released).
7. **Owner:** set the Paystack **test** secret and the webhook URL. Then test a card order, a duplicate webhook and an abandoned payment.
8. **Later, with owner input:** Resend domain, SMTP and the email schedule; Netlify; rate limiting; backups.

## 10. Items that require owner input

1. Create the development Supabase project, choose region and plan, and share the ref, URL and legacy anon key. Never share the service key or DB password.
2. Decide how sign-in emails are sent for the first admin: a team-member email, or custom SMTP through Resend once the domain is verified.
3. The first admin's email address.
4. Paystack test secret key, entered by the owner with `supabase secrets set` or in the dashboard.
5. The Netlify site URL, plus whether deploy previews should be able to check out (B4).
6. The backup and plan choice before launch.
7. Approval for each 🔴 step in §7.

## 11. Development project setup (2026-11-29)

**Project:** `agoyin-sauce-special-dev` (`wvuhqfafhytcdixvjzwy`, eu-west-2, PostgreSQL 17.12). The owner approved this setup. No production project exists.

| Step                                                  | Result                                                                                                                                                                                                                                                                       |
| ----------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Local connection                                      | `.env.local` (Git-ignored) holds `VITE_SUPABASE_URL` and the legacy anon key. The key's claims were checked locally (role `anon`, matching ref) and never printed. ✅                                                                                                        |
| Link                                                  | `supabase link --project-ref wvuhqfafhytcdixvjzwy`: no database password needed (temporary login role). ✅                                                                                                                                                                   |
| Destructive-operation check                           | No `drop`, `truncate` or `delete` statements in the migrations. The only `on conflict … do update` statements are inside function bodies, used at checkout time. ✅                                                                                                          |
| Dry run, then apply                                   | All ten migrations listed in order, then applied without errors; no seed files run. ✅                                                                                                                                                                                       |
| Schema compared with a PGlite build of the same files | Identical: 41 tables, 1 view, 52 functions, 60 policies, 44 triggers, 87 indexes, 17 enum types; the same 20 functions callable by `anon`. ✅                                                                                                                                |
| Data from the data migration                          | 8 products, 8 bundle components, 3 options and 6 values, 8 images, 4 delivery categories, 7 services, 10 current rate bands, 37 approved states, 2 area exceptions, 4 settings, 2 locations, 3 affiliate levels, 24 commission rules; no orders or users. ✅                 |
| Supabase-specific objects                             | `on_auth_user_created` trigger on `auth.users`; `product-images` bucket (public) and its three `storage.objects` policies; `service_role` bypasses RLS. ✅                                                                                                                   |
| RLS                                                   | Every public table has RLS. Security-definer functions all pin `search_path`. ✅                                                                                                                                                                                             |
| **Table grants (B5)**                                 | ❌ **Confirmed:** `anon`, `authenticated` and `service_role` had no SELECT/INSERT/UPDATE/DELETE on any table; the API returned 42501 for `products`.                                                                                                                         |
| **Function grants (new finding)**                     | ❌ `set_my_marketing_email` (account email preference) and `admin_bundle_availability` (admin bundle stock) were revoked from `PUBLIC` and `anon` only, which also left `authenticated` without access. Hidden in tests because the old stand-in granted default privileges. |
| **Fix**                                               | New migration `20261129120000_api_table_grants.sql`: `select, insert, update, delete` on all public tables (no `truncate`) and sequence use for the three API roles; `execute` for `authenticated` on the two functions. Dry-run, then applied. ✅                           |
| **Test stand-in**                                     | `supabase-shim.sql` now reproduces the hosted defaults (no table privileges for the API roles), and a new test fails if any table lacks the grants. ✅                                                                                                                       |
| After the fix                                         | No table is missing grants for any role. 11 migrations recorded (the 12th, `20261129130000_business_order_notifications`, was applied later that day). ✅                                                                                                                    |
| API reads with the anon key                           | Storefront reads return data: products 8, categories 3, images 8, bundle components 8, options 3, values 6, area exceptions 2; `public_stock_status`, `list_delivery_options` and `quote_order` (Taste of Home to Kano: 1.8 kg, ₦8,000) all work. ✅                         |
| RLS through the API                                   | Private tables return no rows to visitors, including tables that hold data (`app_settings`, `delivery_rate_bands`, `admin_audit_log`). `create_order` gets 42501 for `anon`. ✅                                                                                              |
| Local site against the dev project                    | Headless Edge: live catalogue, Kitchen Power server quote (4 L plus ₦5,000 Lagos = ₦67,600), delivery page; 0 console errors. ✅                                                                                                                                             |

**Later on 2026-11-29:**

- `send-notifications` was deployed and scheduled, and test emails were accepted by Resend (EMAIL_SETUP.md §8).
- The owner's account was made `super_admin`.
- `SUPABASE_SERVICE_ROLE_KEY` is confirmed injected into functions.

**Not done yet:**

- `checkout` and `paystack-webhook` are not deployed, so checkout returns 404 until they are.
- No opening stock. Stock-tracked products and bundles therefore show as out of stock, and quotes for them report `insufficient_stock`.
- No Auth custom SMTP (B2). Development uses the built-in Auth email, which reaches only organisation members. The first admin is the owner's existing Supabase account, and the business Gmail is not added to the organisation. The owner configured the Site URL and Redirect URLs on 2026-11-29 (EMAIL_SETUP.md §5). Customer sign-in emails at launch need Resend SMTP with a verified domain.
- No Paystack secrets. The Resend development key and the email secrets are set.
