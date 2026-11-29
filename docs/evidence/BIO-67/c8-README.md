# BIO-67 C8: delete account in the app

Real `HomeScreen` on `emulator-5580` (`lf-api35`, Expo Go, `lfv`, Metro on this worktree). Android only; iOS was not driven.

Uncommitted harness, all reverted before commit:

- `SHOW_ACCOUNT_MENU_ENTRY = true` to open the modal from the About menu (the flag is false in every commit).
- A stub identity connector in `HomeScreen` (signed in as `ada@example.com`, username Ada) whose `deleteAccount` waits 8 s, announces a guest and returns `{ ok: true }`. No Dev or Prod account was touched and the real `delete-account` function was never called.

Click path: About menu (pelican) → Account, Ada → Delete account → type `DELETE` → Delete account → wait → Back to lessons → About menu now shows "Sign in or create one".

Shots match Cyprien's boards 7A, 7B, 8A and 8B on this ticket (Nov 28 board-parity pass). `-lf` is Louisiana French (blue), `-kv` is Kouri-Vini (green). Board 8A is Account deleted in Louisiana French and board 8B is the same view in Kouri-Vini, so the files are named after their board:

- `c8-<lf|kv>-7A-empty`: Confirm with Back and Close, the signed-in email, the two bullets and the tinted callout. Delete is disabled.
- `c8-<lf|kv>-7A-armed`: `DELETE` typed, Delete enabled.
- `c8-<lf|kv>-7B`: Deleting, with a spinner and "Deleting account…". Back and Close are gone, and the input and Keep my account are locked.
- `c8-lf-8A`, `c8-kv-8B`: Account deleted, with T-Boy saying "Your account is gone. Your lessons are still here." and centered text.
- `c8-<lf|kv>-home-guest`: after Back to lessons, the About menu on Home shows "Sign in or create one" (guest). This replaces the old `c8-<lf|kv>-8B-home-guest` files, which were mislabeled: board 8B is not Home.

Also checked on the device: Back on Confirm returns to Signed in (Louisiana French run).

Copy deviation from the board, approved by Logan: bullet 1 says "Your sign-in and username", not "display name". Since C12 there is no display name.

## Regression

Real Home, fresh install, flag false, no stub, after the board-parity change: Home (`c8-reg-01`), a lesson answered correctly (`02`), the Unit 6 lesson preface (`03`, the other T-Boy bubble, whose look must not change; it keeps its default fill), and the Speech Hub, left with Home (`04`). No error lines in Metro logs. Review, Mistakes, Daily Review and Mistake Review were not opened in this run.

## Dev row-count check

Run on Nov 28, 2026 with Logan's approval, against the Dev project (`isezzedrbdomyhfuqjak`), never Prod. A throwaway account was made for the run (email `c8-delete-check-<random>@example.com`, redacted), signed in with a password, and given a username with `set_username`. The real `delete-account` function was then called with that user's own access token. `public.profiles` and `auth.identities` cascade from `auth.users`, and no other table references a user.

```
test user created                  id 8ee42f14…, email <redacted>
signed in as test user             ok (token not printed)
set_username                       HTTP 200
BEFORE auth.users                  1 row
BEFORE public.profiles             1 row(s), username set
POST /functions/v1/delete-account  HTTP 200 {"ok":true}
AFTER auth.users                   0 rows (404)
AFTER public.profiles              0 row(s)
retry with the same token          HTTP 200 {"ok":true}

RESULT: PASS
```

The retry returning `{ ok: true }` is the #490 behavior: a deleted user's retry counts as already gone.
