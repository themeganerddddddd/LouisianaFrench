# Account

The Account modal: Sign in, Create account, Forgot password, Continue with Google, the signed-in view, sign out, and Delete account. Walkthroughs run on the fake account client (`src/test/fakeAccountClient.ts`), which keeps accounts in memory and calls no server. See [Accounts](../SKILL.md#accounts) for the Dev opt-in.

## Sub-features

- `account-sign-in` signs in with email and password, and shows the wrong-password error.
- `account-google` signs in with Google without opening a browser, then asks for a username.
- `account-create` creates an account and shows "Confirm your email", or "That email is already registered."
- `account-forgot` sends a reset and shows "Check your inbox".
- `account-sign-out` and `account-delete` leave the account, the second for good.

## How to get to it (user POV)

- Home: tap the pelican (`id:home-pelican`), then the Account row (`id:about-menu-account`). On `main` that row is hidden (`SHOW_ACCOUNT_MENU_ENTRY = false` in `src/screens/HomeScreen.js`). Set it to `true` locally before `$L up`, never commit that, and say so in the evidence README.

## Driving it with lfv

Preconditions:

- `$L up` without `LFV_SUPABASE`, so the line `lfv: account client = fake` was printed.
- Home with Louisiana French chosen, and the Account row visible (see above).
- To prove no call leaves the emulator, turn its network off after `up`: `adb -s emulator-5580 shell svc wifi disable` and `svc data disable`. Metro keeps working over `adb reverse`.

Fake accounts:

| Email | Password | What happens |
| --- | --- | --- |
| `learner@example.com` | `password1` | Seeded account with username `Ada_E2E`. Any other password is wrong. |
| any new email | any | Create account works; sign-in waits for the confirmation link. |
| `offline@<any>` | any | Sign in, Create account, and Forgot password fail with a network error. |
| Continue with Google | none | Signs in as `google.learner@example.com`, provider Google. |

- **Sign in.** `$L tap id:account-email`, `$L type 'learner@example.com'`, `$L tap id:account-password`, `$L type 'password1'`, `$L key BACK`, `$L tap id:account-submit`. The signed-in view shows `id:account-name` `Ada_E2E`.
- **Google.** `$L tap id:account-google`. "Choose a username" appears at once. Type into `id:account-username` and tap `id:account-username-save`, or tap `id:account-username-skip`.
- **Create account.** `$L tap id:account-create`, fill `id:account-email` and `id:account-password`, `$L tap id:account-submit`. "Confirm your email" appears.
- **Forgot password.** `$L tap id:account-forgot`, fill `id:account-email`, `$L tap id:account-send`. "Check your inbox" appears.
- **Sign out.** `$L tap id:account-sign-out`. Sign in returns.
- **Delete.** `$L tap id:account-delete`, `$L tap id:account-delete-input`, `$L type 'DELETE'`, `$L key BACK`, `$L tap id:account-delete-confirm`. "Account deleted" appears. Signing in to that account again fails, and Google asks for a username again.
- **Clear a field.** `lfv type` appends. Clear first with `adb -s emulator-5580 shell input keyevent KEYCODE_MOVE_END` followed by enough `KEYCODE_DEL`.

## Gotchas

- Fake accounts live in memory. `$L open` reloads the app and drops every account and session except the seeded one.
- Confirmation and recovery links (`type=signup`, `type=recovery`) do not reach the app in Expo Go: `adb shell am start` with an `exp://…/--/auth/callback` link only brings Expo Go to the front. Set new password and the `slow@` save timeout are covered by `src/identity/__tests__/e2eConnector.test.js`.
- A real Google or Supabase screen in a walkthrough means the fake is off. Stop, run `$L down`, and check the `lfv: account client` line.
