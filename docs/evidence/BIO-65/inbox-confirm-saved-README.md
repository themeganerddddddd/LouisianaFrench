# Check your inbox, Confirm your email and Password saved parity (board-parity PR C)

Third PR in the series. Boards 4B, 10A, 10B and 5B (BIO-65, BIO-66). Stacked on #509. The red log is `inbox-confirm-saved-red.txt`.

Real `HomeScreen` on `emulator-5580` (`lf-api35`, Expo Go, `lfv`, Metro on this worktree). Android only. iOS was not driven.

Uncommitted harness, reverted before commit: `SHOW_ACCOUNT_MENU_ENTRY = true` and local account stubs in `HomeScreen`. Sign-in with the password `hang` never answers (the loading state). Sign-up returns "confirm your email", Forgot returns the inbox reply, a recovery link opens Set new password, and Save password signs in. No Dev or Prod account was touched, and no auth request left the device. The flag is false in every commit.

Click path, per Language (Louisiana French first, then the flag on Home for Kouri-Vini): About menu → Account → type `ada@example.com` and the password `hang`, Sign in (2A, Show dimmed). Relaunch, About menu → Account → Forgot password → email, Email me a link (4B) → Back to sign in → Create an account → email and password, Create account (10) → Back to sign in → Close. Then a recovery link (`adb ... auth/callback?type=recovery`) → a new password, Save password (5B) → Continue.

| Board | View | Files |
| --- | --- | --- |
| 4B | Check your inbox | `inbox-4B-check-inbox-{lf,kv}` |
| 10A (LF), 10B (KV) | Confirm your email | `inbox-10-confirm-email-{lf,kv}` |
| 5B | Password saved | `inbox-5B-password-saved-{lf,kv}` |
| 2A | Sign in loading, Show dimmed | `inbox-2A-dimmed-show-{lf,kv}` |

## Regression

A fresh install with the harness reverted and the flag false: Home (`inbox-reg-01-home`), the About menu with no Account row (`02`), a lesson answered correctly (`03`) and the Speech Hub (`04`), left with Home. Metro logged no errors. Daily Review and Mistakes were not opened, because a fresh install has nothing due.

## Differences from the boards that remain

- Icons: the boards draw a filled envelope (and a filled envelope with a check). Feather and MaterialCommunityIcons only offer outlined envelopes, so the icons are outlined (no new library).
- The body line is dark ink here and grey on 4B and 10. The outlined "Back to sign in" label is dark ink (the shared SecondaryButton) and accent blue on the boards.
- The bubble text is centered here and left-aligned on the boards (the shared T-Boy block from PR A).
- The icon sits a little lower under Close than on the boards, because the shell draws Close on its own row for these views.
- 5B: the board was not re-opened for this PR; the grab follows the audit (check icon, centered title, T-Boy line, Continue).
- 2A: the boards keep Close and grey the password field. Here Show dims with the field, as the PR B README notes.
