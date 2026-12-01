# BIO-104: Android emulator smoke

All runs were local, on Fedora, with `npm run smoke:android`, `LFV_PORT=8103` and `LFV_EMU_PORT=5592`. The emulator was AVD `lf-api35` (API 35, x86_64, Google APIs). The APK was a release build on the fake account client. The GitHub workflow has not run yet.

## Files

- `smoke-pass.txt`: one full run, from `lfv build` to `down`, with the time of each step.
- `01` to `06` PNGs: the screenshots the smoke takes, from that run, at 50%.
  - `01-language-select`: the fresh install opens on the Language choice.
  - `03-activity2-correct`: Activity 2 answered with `Bonjour!`, showing `Correct!`.
  - `04-home-after-reopen`: after a force-stop and reopen, Home opens directly in Louisiana French.
  - `05-review-enabled`: Review opens Daily Review. On a fresh Day 1 it stays on Home.
  - `06-dictionary-strong`: the Dictionary shows `Hello!` / `Bonjour!` as `Strong`. Other Words show `New`.
- `crash-on-start.txt` and `07-crash-on-start.png`: the same command with a temporary throw in `App()`. `up` fails, the screen is the Android launcher, and the device log has the error.
- `repeat-10.txt`: ten runs in a row on one APK. All ten passed.

## Checks that the assertions can fail

On a fresh install with Louisiana French chosen and no Activity answered, `lfv wait id:daily-review-empty 8` after tapping Review timed out, and `lfv wait text:Strong 5` in the Dictionary timed out. So the smoke's Review and Dictionary steps pass only when Learner Progress was saved.

## Run times (measured, this machine: 24 cores)

| Part | Time |
| --- | --- |
| `lfv build`, cold (`android/` absent, warm `~/.gradle` dependency cache) | 361 s |
| `lfv build`, incremental | 110 to 118 s |
| `up` (boot, install, first render) | 22 to 28 s |
| 34 smoke steps | 57 to 60 s |
| One run without the build | 84 to 89 s |
