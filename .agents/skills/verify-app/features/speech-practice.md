# Speech Practice

Speech Practice plays a Word's Audio and records the learner saying it. Free Speech Practice is the Hub opened from Home (`Advanced French Hub` or `Advanced Kouri-Vini Hub`). It walks every Word that has Audio. Daily Speech Practice is the plan step `Practice Speech` and is not verified by this recipe.

## Sub-features

- `speech-hub-free` — open the Hub from Home in Louisiana French and in Kouri-Vini.
- `speech-record-cycle` — allow the microphone once, record, Stop, Play my recording, and Sounds good, next phrase.
- `speech-mic-denied` — deny the microphone twice. Record stays pressable and the status says what to do.
- `speech-hub-leave` — return Home with `id:advanced-home-button`.
- `speech-daily-scored` — plan button `Practice Speech`. Not verified here. The precondition is heavier than this recipe.

## How to get to it (user POV)

- Home: tap Hub (`id:home-hub-control`) for Free Speech Practice.
- Home, day 2+: tap Practice Speech on Today's plan when that step is active.
- Dictionary: Practice on one Word. That single-Word path is not driven here.

## Driving it with lfv

Preconditions:

- Cold `$L up`. `$L doctor` exits 0.
- Louisiana French chosen, unless the step says Kouri-Vini.
- The emulator has no usable microphone (`lfv up` passes `-no-audio`). The record control still runs; playback may be silent. Proof is the on-screen status, not the sound.

- **Plan button is not Practice Speech.** On the fresh Day 1 Home, `$L dump` `id:home-plan-cta`. It reads `Start your new lesson`. Daily Speech Practice is not verified. See the last step.
- **Open the Hub.** Run `$L tap id:home-hub-control` and `$L wait id:speech-practice-hub`. The scroll is `id:advanced-practice-scroll`. The card is `id:speech-practice-screen`, with `id:speech-practice-record`, `has:Phrase 1/`, `text:Play Audio`, and `text:Play the speaker, then record yourself saying the same phrase.` The title is `text:Advanced French Hub`. Run `$L shot speech-hub-lf`.
- **Leave while idle.** Run `$L tap id:advanced-home-button` and `$L wait id:home-scroll`. Do not use `$L key BACK`. Back from this screen can leave Expo Go. Run `$L shot speech-hub-left`.
- **Kouri-Vini hub.** Run `$L tap id:home-language-flag`, `$L wait 'text:Kouri-Vini'`, `$L tap id:home-hub-control`, and `$L wait id:speech-practice-hub`. The title is `text:Advanced Kouri-Vini Hub`. `id:speech-practice-phrase` is a Kouri-Vini Word, not the Louisiana French phrase. Run `$L shot speech-hub-kv`. Leave with `$L tap id:advanced-home-button`.
- **Start a take.** Switch back to Louisiana French if needed (`id:home-language-flag`), open the Hub again (`$L tap id:home-hub-control`, `$L wait id:speech-practice-record`), and run `$L tap id:speech-practice-record`. Run `$L wait 'text:Allow Expo Go to record audio?'` and `$L tap 'text:Only this time'` (allow once). If that handle is absent, `$L tap 'text:While using the app'`. The same press starts the take when the dialog closes.
- **Stop.** Run `$L wait id:speech-practice-stop`. Its label is `text:Stop recording` and the status is `text:Recording. Say the phrase, then tap Stop recording.` Run `$L shot speech-recording` and `sleep 1`, so the take is longer than the 600 ms minimum, then `$L tap id:speech-practice-stop`.
- **Review and accept.** Run `$L wait 'text:Play my recording'` and `$L tap 'text:Play my recording'`. Then `$L wait 'text:If it sounds acceptable to you, move to the next phrase.'`, `$L tap id:speech-practice-sounds-good`, and `$L wait 'has:Phrase 2/'`. Run `$L shot speech-next-phrase`.
- **Microphone denied.** Needs a fresh `$L up`, because a granted microphone stays granted. Press `id:speech-practice-record` and tap `id:com.android.permissioncontroller:id/permission_deny_button`. The status is `text:Microphone permission was denied.` and `id:speech-practice-record` is back. Press it again and tap `id:com.android.permissioncontroller:id/permission_deny_and_dont_ask_again_button`. Android asks no more. The status is `has:The microphone is off for this app` and `id:speech-practice-open-settings` (`text:Open Settings`) appears. A third Record press shows the same status with no dialog. `$L tap id:speech-practice-open-settings` opens Android's App info for Expo Go (`text:App info`). Return with `$L key BACK`, then leave with `$L tap id:advanced-home-button`.
- **Daily Speech Practice (not verified).** The plan button checked above was `Start your new lesson`, not `Practice Speech`. Reaching that button needs a Lesson completed on an earlier day, today's Review finished or excluded, today's Lesson already complete, and no pending Mistakes. This recipe does not do that setup. Do not mark the scored path verified.

## Gotchas

- Idle Record is `id:speech-practice-record`. While recording the same control is `id:speech-practice-stop`, and its visible label is `Stop recording`. After a finished take it is `id:speech-practice-record-again`.
- From the Record press until the recorder reports the take, the control reads `Working...`, is disabled, and keeps `id:speech-practice-record`. Wait for `id:speech-practice-stop`, never tap twice.
- Expo Go keeps its own microphone grant for each app it runs. After the microphone is allowed in Android Settings, the screen still shows the blocked message, and the next Record shows Expo Go's `text:ALLOW` dialog. The re-check on return is covered in Jest only.
- Keep all text on this screen steady during a take. Text that changes keeps Android sending accessibility events, even when it is hidden from accessibility, so `uiautomator dump` fails with `could not get idle state` and no `$L` command can see the screen. A once-a-second timer is enough to block it. That is why Stop used to be out of reach.
- `text:Sounds good, next phrase` is present only after a long enough take, and it does nothing until `text:Play my recording` has been tapped.
- The header Home control is `id:advanced-home-button` (`desc:Back to Home`, visible `text:Home`). Single-Word practice would show `id:advanced-back-button` instead. This recipe does not open that mode.
- Free Speech Practice gives no XP. An accepted attempt still marks today's practice done.
- Do not change pronunciation rules (#439, #440). This recipe only checks that the Hub and one take can be driven.
