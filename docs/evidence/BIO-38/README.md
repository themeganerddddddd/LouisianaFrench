# BIO-38 evidence

The only learner-visible change is the web microphone hint in `SpeechPracticeScreen`. It now says `npm start -- --web --localhost` instead of `npm run prototype -- --web --localhost`.

## Click path

Expo web on port 8095, opened in headless Chromium by the machine's LAN address (an insecure origin, so the hint appears): Choose your language -> Louisiana French -> Hub -> Record.

## What is shown

`speech-practice-web-mic-hint.png`: the Advanced French Hub after tapping Record. Under the Record button it reads "Microphone access requires localhost or HTTPS. Run npm start -- --web --localhost and use the printed localhost URL."

## Not visible

The other changes are file deletions (stray save file, `.pyc` files, unused react logos, the duplicate `.opencode/opencode.json`), removal of the `prototype` npm script, and OpenCode config. They have no visible effect.
