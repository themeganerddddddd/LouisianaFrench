# Backend

The app's backend is Supabase. It holds Identity (Supabase Auth), one `profiles` table for usernames, and one Edge Function, `delete-account`. Lessons, the Catalog and Learner Progress do not use it. They stay on the device.

This page answers two questions without opening the dashboard. Which Supabase project does this build talk to? How do I change its auth settings? Words such as Identity, Guest and Learner Progress are defined in [CONTEXT.md](../CONTEXT.md). How the app talks to Supabase is in [Identity connector](identity-connector.md). The decision to use Supabase Auth is [ADR 0005](adr/0005-supabase-auth-for-identity.md).

No key, password, database URL or other secret belongs on this page. A fact marked **(Confirm: Logan or Westley)** comes from the dashboard and is not proven by a file in this repository or a Linear ticket.

## Projects

There are two Supabase projects.

| Project | Used by | Release command |
| --- | --- | --- |
| Prod | EAS `production` builds (TestFlight and Google Play) | `npm run release` |
| Dev | EAS `preview` builds (install links, never uploaded to a store) | `npm run release -- --build preview` |

The public hosts of both projects are in `scripts/release/config.js` (`supabaseHosts`). Use that file as the one source for the project refs.

Logan owns the dashboard (confirmed Dec 2, 2026). Who else has access: **(Confirm: Logan or Westley)**.

### Which project a build talks to

`EXPO_PUBLIC_SUPABASE_URL` picks the project. `EXPO_PUBLIC_SUPABASE_ANON_KEY` is that project's public key. `src/identity/connector.js` reads both when the app starts. If either is missing, the app still runs, but sign-in reports that Account is unavailable.

- A release build takes both values from its EAS environment (`production` or `preview`). The release tool reads `EXPO_PUBLIC_SUPABASE_URL` from that environment and stops if the host does not match `scripts/release/config.js`. See [Releasing test builds](releasing.md#rules-the-tool-enforces).
- A local build takes them from your local environment. Use Dev for local work. See [Environment variables](development.md#environment-variables).

To check an EAS environment before you build, run `npm run release -- preflight`. Add `--build preview` to check Dev.

## Auth settings

Auth settings live only in the Supabase dashboard. The repository has no `supabase/config.toml`, so no file records them and no pull request reviews them. When you change a setting, change it on Dev first, check it with a preview build, then change Prod. Update this page in the same week.

In the dashboard, sign-in methods are under Authentication → Sign In / Providers. Redirect URLs and the Site URL are under Authentication → URL Configuration.

### Sign-in methods

| Method | Status in the app | Decided in |
| --- | --- | --- |
| Email and password | Built | BIO-61 |
| Google | Built (Supabase OAuth with PKCE) | BIO-61 |
| Apple | Planned, iOS only. Not built yet | BIO-61, BIO-71, BIO-72, BIO-73 |
| Facebook | Removed | BIO-61 |

The Account row in the Home menu is still hidden (`SHOW_ACCOUNT_MENU_ENTRY = false` in `src/screens/HomeScreen.js`). Turning it on is BIO-75, the release decision for Identity.

On Prod, checked on Nov 30, 2026: email and Google are on, Apple and anonymous sign-in are off, and sign-up is open. Dev is the same: Google and email confirmation are on (Logan, Dec 2, 2026). Which Google OAuth client each project uses: **(Confirm: Logan or Westley)**.

To check a project's providers and email confirmation without the dashboard, call its public settings endpoint with the publishable key:

```bash
curl -s "$EXPO_PUBLIC_SUPABASE_URL/auth/v1/settings" -H "apikey: $EXPO_PUBLIC_SUPABASE_ANON_KEY"
```

`external` lists each provider as on or off. `mailer_autoconfirm: false` means email confirmation is on.

Apple is not enabled yet. When BIO-71 is done, the Apple provider runs native only. Its Client IDs field holds only the bundle ID `com.westleysturhan.louisianafrench`, and its OAuth secret key stays empty. That means there is no six-month secret rotation. BIO-71 has the full setup checklist.

### Email and password rules

These rules were decided in BIO-61 (Nov 21, 2026).

- **Minimum password length is 8.** The app shows "At least 8 characters." under the field. Supabase must enforce the same minimum, or a shorter password passes on the server. **Not set yet** (Logan, Dec 2, 2026), so Supabase's default applies. Set it to 8 on Dev and Prod under Authentication → Sign In / Providers → Email.
- **Email confirmation is on.** Create account sends a confirmation email and shows "Check your inbox". The learner stays a Guest until they open the link. It is on in both projects (Prod checked on Nov 30, 2026; Dev confirmed by Logan, Dec 2, 2026).
- Other password rules (required character types, leaked password check): **(Confirm: Logan or Westley)**.
- Email sender: Supabase's default sender (Logan, Dec 2, 2026). Supabase limits its default sender for anything beyond testing, so set up custom SMTP before launch and check Supabase's current limits when you do. Email templates: **(Confirm: Logan or Westley)**.

### Redirect URLs

The app's URL scheme is `com.westleysturhan.louisianafrench` (`scheme` in `app.json`). Every auth link returns to this URL:

```
com.westleysturhan.louisianafrench://auth/callback
```

`src/account/authLink.ts` builds and reads it. The app uses the PKCE flow, so the link carries a `code` that the app exchanges for a session.

| Link | What the app adds |
| --- | --- |
| Google sign-in return | nothing |
| Confirm email | Create account passes no redirect, so this link goes to the project's Site URL |
| Forgot password | `?type=recovery`. The app then opens Set new password |

In Expo Go the redirect is `exp://<dev server host>/--/auth/callback` instead.

Each project's Redirect URLs allow-list must accept the native callback. On Dev this was checked on Nov 27, 2026 ([evidence](evidence/BIO-66/c5a-dev-recovery.md)). Prod has the same entry (Logan, Dec 2, 2026). Dev also allows the `exp://` redirect for Expo Go; Prod does not. Site URL on each project: **(Confirm: Logan or Westley)**.

### What the app calls

All calls go through `src/account/accountConnector.ts`. Only the public key is in the app.

- Sign in: `signInWithPassword`.
- Create account: `signUp`, then `set_username` if the learner chose a username.
- Forgot password: `resetPasswordForEmail` with the recovery redirect. Set new password: `updateUser`.
- Google: `signInWithOAuth`, then `exchangeCodeForSession`.
- Sign out: `signOut({ scope: 'local' })`. It ends the session on this device only.
- Delete account: `functions.invoke('delete-account')`, then a local sign-out.

## The `supabase/` folder

```
supabase/
  migrations/                 SQL migrations, applied in filename order
  functions/delete-account/   Edge Function (Deno)
```

### Migrations

| File | What it adds |
| --- | --- |
| `20261124032500_profiles_username.sql` | `public.profiles` (one row per user, created by a trigger on `auth.users`), the username rules and blocklist, and row level security |
| `20261124120000_username_rpcs.sql` | `check_username` and `set_username`, the only write path for a username |

Apply migrations with `scripts/db/migrate.mjs`. Its [README](../scripts/db/README.md) covers setup, the `status`, `plan`, `apply` and `verify` commands, and the extra confirmation Prod needs. Run the migration tests against a local Postgres container with `npm run db:test`. Never run them against a hosted project.

Which migrations are applied on Dev and on Prod today: run `node scripts/db/migrate.mjs status --env dev` (or `--env prod`).

### The `delete-account` function

A signed-in learner calls it to delete their own account. It works the same for every sign-in method.

1. It accepts `POST` only, with `Authorization: Bearer <access token>`.
2. It checks the token with Supabase Auth. The user id comes only from that check.
3. It deletes the user with the Auth admin API. The `profiles` row and the identities go with it by cascade.
4. A second call for a user who is already gone returns `{ ok: true }`.

It returns `{ ok: true }` or `{ ok: false, failure: 'notSignedIn' | 'unknown' }`. The app keeps local lessons and Learner Progress, and the learner becomes a Guest. Revoking Apple tokens on delete is BIO-72 and is not built yet.

The function reads `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`. Supabase injects both into every Edge Function, so you do not set them.

CI runs `deno check` and `deno test` on every pull request (`.github/workflows/deno.yml`). To run them locally:

```
deno check --node-modules-dir=none supabase/functions/delete-account/index.ts
deno test --node-modules-dir=none supabase/functions/
```

CI does not deploy. To deploy, sign in to the Supabase CLI with an account that can reach the project, then run from the repository root:

```
npx supabase@3.3.0 functions deploy delete-account --project-ref <project ref>
```

Deploy to Dev first and check delete on a preview build. Deploy to Prod only after that. Without `supabase/config.toml`, the deploy keeps Supabase's default JWT check at the gateway. The function checks the token again itself. Which version is deployed on Dev and on Prod today: **(Confirm: Logan or Westley)**.

## Where secrets live

| Secret | Where it lives |
| --- | --- |
| `EXPO_PUBLIC_SUPABASE_URL`, `EXPO_PUBLIC_SUPABASE_ANON_KEY` | EAS environments `production` and `preview`. They are public and end up in the app bundle |
| Service role key | Injected by Supabase into Edge Functions. Never in the app or the repository |
| Database password | The dashboard. Locally only in `.env.db.local`, which git ignores (see [scripts/db/README.md](../scripts/db/README.md#password-reset)) |
| Apple `.p8` key, Key ID, Team ID, Client ID | Edge Function secrets `APPLE_PRIVATE_KEY`, `APPLE_KEY_ID`, `APPLE_TEAM_ID`, `APPLE_CLIENT_ID`. Set with `supabase secrets set` or in the dashboard once BIO-71 is done |
| Google OAuth client secret | The Google provider settings in the dashboard |

Never put a secret value in chat, Linear, GitHub or email.

## Free plan pausing

A Supabase project on the free plan pauses after about 7 days without activity. While a project is paused, its API does not answer. Sign-in, Create account, password reset and delete account then fail for every build that uses it. Lessons and Learner Progress still work, because they stay on the device.

This has happened. GitHub issues #404 and #406 were notices that the Prod project paused. #399 and #403 were the same for Dev. Both projects were active again on Nov 23, 2026 (BIO-69).

A project pauses on its own after a stretch without use. To unpause it, open it in the dashboard and restore it. A restore takes about 10 to 15 minutes (Logan, Dec 2, 2026).

Both projects are on the free plan, which is why they pause (inferred from the automatic pausing; Logan, Dec 2, 2026). BIO-69 is still open. Logan will choose a paid plan or a keepalive job before launch. That decision blocks BIO-75 (turning the Account row on). Record the decision here when it is made.
