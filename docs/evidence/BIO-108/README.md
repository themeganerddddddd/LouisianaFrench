# Evidence: Speech Practice Stop on the emulator, and microphone denied (BIO-108)

Android emulator `lf-api35` (`emulator-5596`) through Expo Go, driven with `.agents/skills/verify-app/scripts/lfv.mjs` and the steps in `features/speech-practice.md`. Each run was a fresh install on the default fake account client, on the final code (the take is one state, and every way a take ends goes through one path). Screens and video are resized to 50%.

## Why Stop could not be pressed

On `main`, the Stop control's label was `Stop recording (N.Ns)` and changed every tenth of a second. Each change sends an Android accessibility event, so the screen never goes idle. During a take, a plain `adb exec-out uiautomator dump` waited 10 seconds and printed `ERROR: could not get idle state.` (`before-recording-ticking-label.png` is the screen right after, at 15.1s). The microphone was not the cause: a tap by coordinates stopped the take, and the next dump worked.

A timer hidden from accessibility does not help. `prototype-hidden-timer.png` and `hidden-timer-dump.txt` show a once-a-second `M:SS` timer in a child marked `accessibilityElementsHidden` and `importantForAccessibility="no-hide-descendants"`: the dump failed the same way once the timer started to change. So the shipped label is a steady `Stop recording`, with no timer.

## Record, Stop and review (`02-record-stop-review.mp4`)

| File | Tapped | Result |
| --- | --- | --- |
| `03-mic-prompt.png` | Louisiana French, Hub, Record | Android asks "Allow Expo Go to record audio?" |
| `04-recording.png` | Only this time | Red `Stop recording`. A dump during the take found `id:speech-practice-stop desc:"Stop recording"` and the status `Recording. Say the phrase, then tap Stop recording.` |
| `05-stopped.png` | Waited 1 s, `id:speech-practice-stop` | Record again, Play my recording, Sounds good, next phrase. The take length came from the recorder at Stop and passed the 600 ms minimum. |
| `06-reviewed.png` | Play my recording | "If it sounds acceptable to you, move to the next phrase." |
| `07-next-phrase.png` | Sounds good, next phrase | Phrase 2/212, Comment ça va?, Record. |

## Microphone denied

| File | Tapped | Result |
| --- | --- | --- |
| `08-denied-once.png` | Record, Don't allow | "Microphone permission was denied." Record is back. |
| `09-denied-settings.png` | Record, Don't allow (Android's last ask), Record again | No dialog. "The microphone is off for this app. Tap Record to ask again. If no prompt appears, turn it on in this device's Settings." Record stays enabled, with an Open Settings button below it. |
| `10-open-settings.png` | Open Settings | Android's App info for Expo Go, "Permissions: No permissions granted". |
| `11-denied-left-home.png` | Back, then Home | Back on the Hub with the same message (the check on return still says no), then Home. |
| `before-denied-forever.png` | Same steps on `main` | "Microphone permission was denied." with no way forward shown. |

## Microphone allowed in Settings (`12-allowed-in-settings.mp4`)

Blocked as above, then Open Settings, Permissions, Microphone, "Allow only while using the app", and Back to the app. `dumpsys package` then showed `RECORD_AUDIO: granted=true`, but the blocked message stayed. Expo Go keeps its own grant for each app it runs, so its permission check still said no.

| File | Tapped | Result |
| --- | --- | --- |
| `13-expo-go-scoped-permission.png` | Record | Expo Go's own dialog: "You've already granted permission to another Expo experience. Allow Louisiana Languages to also use it?" Behind it the button reads `Working...`. |
| `14-recording-after-allow.png` | ALLOW | Red `Stop recording`, and Open Settings is gone. Stop then gave Record again, Sounds good, next phrase, and "Listen to your recording before deciding whether to move on." |

## Not driven

- The blocked message clearing as soon as the learner returns from Settings. Expo Go's own grant layer (above) stops it here. Jest covers it, with a take kept or not, and a check that comes back after the learner has already started a take. A development or store build would show it on a device.
- A Stop that fails because a call or the system ended the take, a take that ends on its own (stopped to finish its file, and kept when long enough), a take that never starts (the recorder is stopped, even if that fails), Stop pressed twice, a second tap while a take starts, a Stop before the next status poll, a Stop that leaves no file, a take of unknown length, a recorder status that cannot be read, a phrase change during a take, a permission request that fails, and a denial that omits `canAskAgain`. Jest covers each in `SpeechPracticeScreen.test.js`, including that recording mode is switched off after each ending.
- A denied "Record again" after a finished take. Android only re-asks after a fresh install or a revoke, and a revoke kills the app. Jest covers it.
- iOS, and the sound of the recording (the emulator runs with `-no-audio`).
