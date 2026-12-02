# Evidence: fake account client for emulator walkthroughs (BIO-102)

Android emulator `lf-api35` (`emulator-5580`) through Expo Go, driven with `.agents/skills/verify-app/scripts/lfv.mjs` on this branch. Screens are resized to 50%.

## Setup

- `$L up` with no `LFV_SUPABASE`, so Metro ran with `EXPO_NO_DOTENV=1`, `EXPO_PUBLIC_E2E=1`, and `EXPO_PUBLIC_SUPABASE_URL=https://supabase.e2e.invalid`. `.env.local` was never read.
- The served bundle had 0 copies of the production or Dev Supabase host from `scripts/release/config.js`, 1 copy of `supabase.e2e.invalid`, and 1 copy of the fake's marker.
- After the app opened, Wi-Fi and mobile data were turned off on the emulator. `network-off.txt` shows `8.8.8.8` unreachable and `accounts.google.com` and `supabase.co` unresolvable. Metro still reached the app over `adb reverse`. The status bar shows no Wi-Fi in every screen.
- Account is hidden from the About menu on `main` (`SHOW_ACCOUNT_MENU_ENTRY = false` in `src/screens/HomeScreen.js`). For this run only, that line was set to `true` locally to reach sign-in from Home. It is not part of the commit.

## What was tapped and what happened

| File | Tapped | Result |
| --- | --- | --- |
| `01-sign-in-open.png` | Louisiana French, pelican, Account row | Sign in opens with Continue with Google, Email, and Password. |
| `02-sign-in-wrong-password.png` | `learner@example.com` with `wrong-pass`, Sign in | "That email or password is not right." |
| `03-signed-in-email.png` | Password `password1`, Sign in | Signed in as `Ada_E2E`, "Signed in with Email". |
| `04-signed-out.png` | Sign out | Back on Sign in. |
| `05-google-choose-username.png` | Continue with Google | No browser opened (Expo Go's experience stayed the top activity). "Choose a username", "Signed in with Google". |
| `06-signed-in-google.png` | Typed `Gumbo_Fan`, Save username | Account shows `Gumbo_Fan`, `google.learner@example.com`, "Signed in with Google". |
| `07-delete-confirm.png` | Delete account, typed `DELETE` | Confirm step names the Google email. |
| `08-account-deleted.png` | Delete account | "Account deleted. You're learning as a guest now." |
| `09-menu-guest-after-delete.png` | Back to lessons, pelican | The Account row says "Sign in or create one". |
| `10-create-email-taken.png` | Create an account with `learner@example.com` | "That email is already registered." |
| `11-create-check-inbox.png` | Email changed to `new.learner@example.com`, Create account | "Confirm your email" inbox screen. |
| `12-forgot-check-inbox.png` | Back to sign in, Forgot password?, `learner@example.com`, Send | "Check your inbox". |
| `13-sign-in-offline-outcome.png` | Sign in as `offline@example.com` | "The network failed. Try again." (named outcome). |
| `14-google-after-delete-is-new.png` | Continue with Google again | "Choose a username" again: the deleted Google account and its username are gone. |

## Not driven on the emulator

- Confirmation and recovery links (Set new password, and the `slow@` save timeout). `adb shell am start` with an `exp://127.0.0.1:8097/--/auth/callback?...` link only brought Expo Go to the front; the app never received the URL. These flows are covered by `src/identity/__tests__/e2eConnector.test.js`.
- iOS. The driver is Android-only.
