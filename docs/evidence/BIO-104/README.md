# BIO-104: Android emulator smoke

All runs were local, on Fedora, with `LFV_PORT=8103` and `LFV_EMU_PORT=5592`. The emulator was AVD `lf-api35` (API 35, x86_64, Google APIs). The APK was a release build on the fake account client. The GitHub workflow has not run yet.

## Files

- `smoke-pass.txt`: one full `npm run smoke:android`, from `lfv build` to `down`, with the time of each step.
- `01` to `06` PNGs: the screenshots the smoke takes, from that run, at 50%.
  - `01-language-select`: the fresh install opens on the Language choice.
  - `03-activity2-correct`: Activity 2 answered with `Bonjour!`, showing `Correct!`.
  - `04-home-after-reopen`: after a force-stop and reopen, Home opens directly in Louisiana French.
  - `05-review-enabled`: Review opens Daily Review. On a fresh Day 1 it stays on Home.
  - `06-dictionary-strong`: the `Hello!` / `Bonjour!` card shows `Strong`. The other Bonjour card shows `New`.
- `bundle-check.txt`: clean builds in both orders (dev, fake, dev). Each passed the bundle check. Next, the old defect: Gradle reused the dev bundle under the fake env. Last, `up` refused that APK and each wrong-mode APK before booting.
- `attach-and-dictionary.txt` and `08-dictionary-new.png`: `LFV_ATTACH=1` on an emulator started outside lfv, with a stale `emuPid` that named an unrelated `sleep`. `up` cleared it, and neither `down` stopped the emulator or the `sleep`. On a fresh install, the Bonjour card reads `New` and the scoped `Strong` wait fails. The file ends with `lfv logcat` on a port with no device: it fails after 30 s with a clear message, where it used to wait forever.
- `crash-on-start.txt` and `07-crash-on-start.png`: the same smoke with a temporary throw in `App()`. The build passes, `up` reports the crash and exits 1, and the device log has the error.
- `double-up.txt`: a second `up` while the first emulator is still booting starts no second emulator.
- `failure-path.txt`: one forced failing step. The smoke saves `failure.png`, `failure-dump.txt` and `logcat.txt` to the evidence dir.
- `build-fail-and-selector.txt`: a failed `lfv build` prints the FAIL line and summary; a three-part selector is refused; a stubbed `adb` whose `pidof` fails twice is not a crash, and the third answer (no process) is.
- `repeat-10.txt`: ten runs in a row on one APK. All ten passed.

## Run times (measured, this machine: 24 cores)

| Part | Time |
| --- | --- |
| `lfv build` with `prebuild --clean`, first build after a reboot (Gradle daemon cold) | 96 s |
| `lfv build` with `prebuild --clean`, daemon warm | 59 to 71 s |
| Earlier `lfv build` without `--clean`, with `--no-daemon` (previous commit) | 110 to 118 s |
| `up` (boot, bundle check, install, first render) | 22 to 27 s |
| 34 smoke steps | 57 to 59 s |
| One run without the build | 81 to 86 s |

`--clean` costs little because `~/.gradle` keeps the dependency and transform caches, and each clean build still ran 515 of 543 tasks. Dropping `--no-daemon` saves the Gradle start-up on every build after the first.
