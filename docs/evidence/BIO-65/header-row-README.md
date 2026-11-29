# Account header row and T-Boy bubble (board-parity PR A)

This is the first PR in the series that makes the account screens match Cyprien's boards. Each view's title sits on the same row as Close. Signed in shows the ACCOUNT eyebrow there. Every view has T-Boy with the board's bubble line. The red log is `header-row-red.txt`.

Real `HomeScreen` on `emulator-5580` (`lf-api35`, Expo Go, `lfv`, Metro on this worktree). Android only. iOS was not driven.

Uncommitted harness, reverted before commit:

- `SHOW_ACCOUNT_MENU_ENTRY = true`, to open the modal from the About menu. The flag is false in every commit.
- In `HomeScreen`, the account methods were replaced with local stubs. Sign-in returns `ada@example.com` with no username, sign-up and reset return their pending states, `setUsername` and `checkUsername` succeed, delete succeeds, and any link containing `recovery` opens Set new password. No Dev or Prod account was touched, and no auth request left the device.

Click path, run once per Language: About menu (pelican), Account → Sign in → Forgot password? → type an email → Email me a link → Sign in → Create account → fill → Create account → Sign in → fill → Sign in → type `Elise` → Save username → Change username → Close. Then `adb` opens `exp://127.0.0.1:8097/--/auth/callback?type=recovery` → type a password → Save password → Continue.

`-lf` is Louisiana French (blue) and `-kv` is Kouri-Vini (green). Files are named after the board they match:

| Board | View | Files |
| --- | --- | --- |
| 1A | Sign in | `header-row-1A-{lf,kv}` |
| 3A | Create an account | `header-row-3A-{lf,kv}` |
| 4A | Reset your password | `header-row-4A-{lf,kv}` |
| 4B | Check your inbox | `header-row-4B-{lf,kv}` |
| 10A | Confirm your email | `header-row-10A-{lf,kv}` |
| 13C | Choose a username, first run | `header-row-13C-{lf,kv}` |
| 5A | Choose a new password (no Close) | `../BIO-66/header-row-5A-{lf,kv}` |
| 5B | Password saved | `../BIO-66/header-row-5B-{lf,kv}` |
| 16C | Signed in, ACCOUNT eyebrow | `../BIO-66/header-row-16C-{lf,kv}` |
| 17A | Change username | `../BIO-66/header-row-17A-{lf,kv}` |
| 7A, 8B | Delete and Account deleted, Kouri-Vini only | `header-row-7A-kv`, `header-row-8B-kv` |

7A and 8B check that the delete screens from #507 look the same: Back and Close share the row, and Account deleted now draws its T-Boy through the shared block.

Inbox, Confirm and Password saved keep their titles in the body, because the boards center those titles under an icon. PR C moves them.

## Regression

This ran on the real Home after the harness was reverted: a fresh install, the flag false and no stub. It covered Home (`header-row-reg-01`), the About menu with no Account row (`02`), a lesson answered correctly (`03`) and the Speech Hub (`04`), left with Home. Metro logged no errors. Daily Review and Mistakes were not opened, because a fresh install has nothing due.
