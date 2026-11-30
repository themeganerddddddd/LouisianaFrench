# Sign in and Create account parity (board-parity PR B)

Second PR in the series that makes the account screens match Cyprien's boards. It adds the "or" divider, a Show/Hide toggle in every password field, the four-color Google mark and the board copy on Sign in and Create. Built on main, after #508 merged. The red logs are `signin-create-red.txt` and `signin-create-review-red.txt` (review fixes).

Real `HomeScreen` on `emulator-5580` (`lf-api35`, Expo Go, `lfv`, Metro on this worktree). Android only. iOS was not driven.

Uncommitted harness, reverted before commit: `SHOW_ACCOUNT_MENU_ENTRY = true` and local account stubs in `HomeScreen`. Sign-in with the password `hang` never answers (the loading state), any other password is "wrong". Sign-up with fewer than 8 characters returns the weak-password failure, otherwise "confirm your email". Google never answers. No Dev or Prod account was touched, and no auth request left the device. The flag is false in every commit.

Click path, per Language (Louisiana French first, then the flag on Home for Kouri-Vini): About menu (pelican) → Account → Sign in (1A) → type an email, type `hang`, Sign in (2A, email loading). Relaunch, About menu → Account → Create an account → default view (20A) → type a username (`abxyz` in Louisiana French, `logan` in Kouri-Vini), then `logan@exa` in Email (3A, focused, the password already typed and masked) → type `abc123` in Password, Create account (3C). In Louisiana French I also typed `secret12` and tapped Show to check the toggle on the device.

| Board | View | Files |
| --- | --- | --- |
| 1A | Sign in | `parity-1A-sign-in-{lf,kv}` |
| 2A | Sign in, email loading | `parity-2A-sign-in-email-loading-{lf,kv}` |
| 3A | Create, Email focused | `parity-3A-create-focused-{lf,kv}` |
| 3C | Create, password too short | `parity-3C-create-short-password-{lf,kv}` |
| 20A | Create, default | `parity-20A-create-default-{lf,kv}` |
| n/a | Show tapped on Create (button reads Hide) | `parity-show-password-lf` |
| n/a | Create, username error (helper hidden) | `parity-create-username-error-lf` |

## Regression

A fresh install with the harness reverted and the flag false: Home (`parity-reg-01-home`), the About menu with no Account row (`02`), a lesson answered correctly (`03`) and the Speech Hub (`04`), left with Home. Metro logged no errors. Daily Review and Mistakes were not opened, because a fresh install has nothing due.

## Evidence renamed

`c4a-2a-google-loading-{lf,kv}.png` is now `c4a-google-loading-{lf,kv}.png`: it shows Google loading, which is not board 2A (2A is the email sign-in loading). `c4d-20A-create-google-{lf,kv}.png` is now `c4d-create-google-loading-{lf,kv}.png`: it is not board 20A (20A is the default Create view). `c4a-README.md` and `c4d-README.md` say so.

## Differences from the boards that remain

- Create's boards (3A to 3C, 20A) draw a bare "or" with no rules. Create here matches that. Sign in keeps its rules, as on board 1A.
- No Create board shows Show. It stays on every password field (approved in scope), so Create differs from its boards there.
- Boards 3A to 3C have no username helper (only 20A does). The helper stays (approved in scope), and hides while the username shows an error.
- Sign in links: Forgot and Create are left-aligned, but the gap between them is wider than on the board (a 44pt tap row plus the stack gap).
- T-Boy bubble text is centered here and left-aligned on the boards. This comes from PR A's shared block, not this PR.
- Google button is 48pt with a bold label. The boards draw it a little shorter (about 40pt on 3A and 20A) with a regular-weight label.
- 2A, loading: the boards keep Close visible and grey out the password field. Here Close is hidden and the Google button fades too, because the ticket locks Close, fields and links while loading.
- Error icon is the outlined alert-circle. The boards draw a filled red "!" (cosmetic, not in this PR).
- Show/Hide is dark ink and 13pt like the board, but it is a little larger than the board's grey "Show".
- Helpers ("At least 8 characters.", the username helper) are 13pt grey, the boards' are slightly smaller. The username helper sits 12pt above the Email label, where the boards pack it tighter.
- 3B (email taken) was not recaptured. This PR does not change that state.
