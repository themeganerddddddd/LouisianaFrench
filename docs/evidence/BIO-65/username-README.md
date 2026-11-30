# Username step and Change username parity (board-parity PR E)

Fifth PR in the series. Boards 13A, 13C, 14C, 17A, 18A and 19A (BIO-65, BIO-66). Board 17D is not here; it is PR F. The red logs are `username-red.txt` and, for the review round, `username-review-red.txt`. 13A, 18A and 19A were retaken after review.

Real `AccountModal` on `emulator-5580` (`lf-api35`, Expo Go, `lfv`, Metro on this worktree). Android only; iOS was not driven.

Uncommitted harness, reverted before commit: `App.js` replaced by a Language switch plus three buttons (Google first run, Email first run, Google named) that dispatch the real `opened(identity)` event into `useAccountMachine` with a stub connector. The stub answers `checkUsername` with available (and `current` for "elise"), and `setUsername("late_name")` with `too_soon` and a retry date 24 days out. No Dev or Prod account was touched and no auth request was made. `SHOW_ACCOUNT_MENU_ENTRY` is false in every commit.

Click path: pick the Language, tap a button, read the sheet. For 14C tap the field and type `Elise_B`. For 17A tap **Google named**, then **Change username**. For 19A clear the field, type `late_name`, tap **Save username**, then type one more letter: Save stays disabled and the notice stays.

| Board | State | Files |
| --- | --- | --- |
| 13A | Google first run, provider line centered (LF) | `username-13A-google-empty-lf` |
| 13C | Email first run, no provider line (LF) | `username-13C-email-empty-lf` |
| 14C | Available, check inside the field (LF, KV) | `username-14C-available-lf`, `-kv` |
| 17A | Change mode, helper under the field, no Cancel (LF, KV) | `username-17A-change-no-cancel-lf`, `-kv` |
| 18A | Google first run, provider line centered (KV) | `username-18A-google-empty-kv` |
| 19A | Too soon, no year, after one more typed letter: Save disabled, notice kept (LF, KV) | `username-19A-too-soon-lf`, `-kv` |

## Regression

Real `App.js`, fresh install, harness reverted: Home (`username-reg-01-home`), a lesson opened from Today's plan (`02`) and the Speech Hub (`03`). Metro logged no errors. Mistakes and Daily Review were not driven (nothing due on a fresh install).

## Differences from the boards that remain

- Save and Skip are not pinned to the bottom; they follow the content. A layout change, left out on purpose.
- The too_soon date follows the device locale ("23 décembre" on a French phone), as before.
- The Close row and the font are the shared shell and the Expo Go default font.
- Error rows still use an outlined alert-circle, not the boards' filled "!".
