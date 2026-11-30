# Username saved (board 17D), parity PR F

Last PR in the series. Board 17D, BIO-66. The red log is `username-saved-red.txt`.

Real `AccountModal` on `emulator-5580` (`lf-api35`, Expo Go, `lfv`, Metro on this worktree). Android only; iOS was not driven.

Uncommitted harness, reverted before commit: `App.js` replaced by buttons (Google named and Google first run, in LF and KV) that mount the real `useAccountMachine` and `AccountModal` with a stub connector. The stub answers `checkUsername` with available and `setUsername` with ok. No Dev or Prod account was touched and no auth request was made. `SHOW_ACCOUNT_MENU_ENTRY` is false in every commit.

Click path: tap **named lf**, **Change username**, clear the field, type `Elise_B`, **Save username** (17D). Tap **Continue** (Signed in with the new name). Repeat with **named kv**.

| State | Files |
| --- | --- |
| 17D Username saved (LF blue, KV green) | `username-saved-17D-lf.png`, `username-saved-17D-kv.png` |
| Signed in after Continue (LF, KV) | `username-saved-signed-in-lf.png`, `username-saved-signed-in-kv.png` |

17D has no Close button. Jest checks that Close is absent, and that the backdrop and Android back return to Signed in with the new name, in both accents. They were not driven on the emulator.

## Regression

Real `App.js`, fresh install, harness reverted: Home (`username-saved-reg-01-home.png`), a lesson from Today's plan (`-02-lesson.png`) and the Speech Hub (`-03-speech.png`). Daily Review and Mistakes were not driven (nothing due on a fresh install).

## Differences from the board that remain

- No Close button on 17D, as drawn. The backdrop and Android back still return to Signed in, as requested.
- Font is the Expo Go default.
- LF and KV copy for the three strings is MISSING (TBD-copy) on the Page; English is used in both.
- First-run save still skips 17D (board 17 is the change flow).
- On the board the card fills the frame, with Continue pinned at the bottom. The app's card is compact.
- On the board the bubble text is left-aligned on one line. The app centers it and wraps it to two lines (the shared T-Boy bubble).
