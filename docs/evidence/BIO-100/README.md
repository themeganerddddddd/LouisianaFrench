# Sign in says the new password was saved (BIO-100)

Red log: `red.txt` (13 of 16 tests failed before the fix).

Real `AccountModal` and `useAccountMachine` on `emulator-5580` (`lf-api35`, Expo Go, `lfv`, Metro on this worktree). Android only; iOS was not driven.

Uncommitted harness, reverted before commit: `App.js` replaced by four buttons (late LF, late KV, plain LF, plain KV) that mount the real hook and modal with a stub connector. "Late" dispatches `recoveryLinkOpened`, then `opened` with `passwordSaved`. No account was touched and no auth request was made. The late-save timing itself (the three paths) is covered by Jest with the real connector and a fake client.

Click path: tap **late lf**, read Sign in, tap **Close**. Repeat for **late kv**, **plain lf**, **plain kv**.

| State | Files |
| --- | --- |
| Sign in after a late save (LF blue, KV green) | `sign-in-saved-lf.png`, `sign-in-saved-kv.png` |
| Normal Sign in for contrast | `sign-in-plain-lf.png`, `sign-in-plain-kv.png` |

The notice is a tinted callout under the T-Boy bubble and above the Google button and fields. It has no red and no alert icon.

## Regression

Real `App.js`, fresh install, harness reverted: Home (`reg-01-home.png`), the first Lesson activity from Today's plan (`reg-02-lesson.png`) and the Advanced French Hub (`reg-03-speech.png`, file `reg-03-speech-hub.png`).

## Differences from the board

No board draws this state. The callout reuses the delete-account callout look. The copy is English in both Languages, approved by Logan.
