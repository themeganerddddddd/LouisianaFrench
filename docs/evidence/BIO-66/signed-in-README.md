# Signed in parity (board-parity PR D)

Fourth PR in the series. Boards 6A, 6B, 16A, 16C, 18B and 18C (BIO-66, BIO-65). Board 16 wins where 6 and 16 disagree. The red logs are `signed-in-red.txt` and, for the review fixes, `signed-in-review-red.txt`.

Real `HomeScreen` on `emulator-5580` (`lf-api35`, Expo Go, `lfv`, Metro on this worktree). Android only. iOS was not driven.

Uncommitted harness, reverted before commit: `SHOW_ACCOUNT_MENU_ENTRY = true`, and the account connector's `consumeAuthUrl` replaced by a stub that answers a deep link such as `exp://127.0.0.1:8097/--/auth/callback?v=google-none` with `opened(identity)` for a fixed fake identity. No Dev or Prod account was touched, and no auth request was made for these screens. The flag is false in every commit.

Click path, per Language (Louisiana French first, then the Home flag for Kouri-Vini): fire the deep link with `v=email-named`, `google-none` or `google-named` through `adb shell am start -a VIEW` and read the Signed in sheet. In LF, tap **Change** on the Google-with-username sheet: the Change username step opens with the current name.

| Board | State | Files |
| --- | --- | --- |
| 6A | Email, username set (LF) | `signed-in-6A-email-username-lf` |
| 6B | Email, username set (KV) | `signed-in-6B-email-username-kv` |
| 16A | Google, no username (LF) | `signed-in-16A-google-no-username-lf` |
| 16C | Google, username set (LF) | `signed-in-16C-google-username-lf` |
| 18B | Google, no username (KV) | `signed-in-18B-google-no-username-kv` |
| 18C | Google, username set (KV) | `signed-in-18C-google-username-kv` |

The "Signed in with Email" line has the mail icon, as Logan decided.

## Regression

A fresh install with the harness reverted and the flag false: Home (`signed-in-reg-01-home`), a lesson opened from Today's plan (`02`) and the Hub (`03`). Metro logged no new errors. Mistakes, Daily Review and recording were not driven, because a fresh install has nothing due.

One harness-only red toast ("Cannot convert null value to object") appeared once on the first harness launch, from the stubbed connector with no `.env.local`. It is not in the shots that are committed and does not occur with the harness reverted.

## Differences from the boards that remain

- The avatar, name and Change link spacing is a little looser than the boards (Change has the 44 px link height).
- The prompt card is the same tint as the avatar circle (12%); the note callout is 8%. The boards use close to one tint for both.
- Apple (16B) is out of scope: there is no Apple provider yet.
- There is no divider above Delete account. Boards 16A, 16C, 18B and 18C draw none, and board 16 wins; board 6 had a faint one, so the divider was removed to follow board 16.
- The email line is small and grey like the provider line, as on boards 16 and 18.
- The icons are Feather's outlined `log-out` and `trash-2`, a little larger than the boards' glyphs.
- The Close row and the font are the shared shell and the Expo Go default font, not the boards' typeface.
