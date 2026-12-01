# Louisiana Languages

Louisiana Languages is a mobile and web application for studying Louisiana languages through structured lessons and practice activities. The application currently supports:

- Louisiana French
- Kouri-Vini

Learners can select a Language, work through Units and Lessons, practice Words with several Activity types, listen to Audio when it is available, and review their Learner Progress. The app also includes Daily Review, Mistake Review, and Dictionary screens.

## Local Setup

### Prerequisites

- Node.js and npm
- Expo Go for testing on a physical phone, or an installed iOS or Android simulator
- Xcode for the iOS simulator on macOS
- Android Studio and an Android emulator or connected device for Android development
- ffmpeg, when normalizing bundled Word Audio

### Install Dependencies

From the repository root, install the locked dependency versions:

```bash
npm ci
```

Use `npm install` only when you intentionally need to update dependencies or the lockfile.

### Start the Development Server

Start Expo with:

```bash
npm start
```

To clear the Expo and Metro caches while starting the app:

```bash
npx expo start --clear
```

When the server starts, Expo shows a QR code and keyboard shortcuts for opening the app. You can also use the platform-specific commands:

```bash
npm run ios
npm run android
npm run web
```

`npm run ios` requires macOS and Xcode. `npm run android` requires an Android emulator or a connected Android device. `npm run web` opens the web version in a browser.

If a phone cannot connect through the QR code, the local network may be blocking the connection. Try a personal hotspot or another trusted network. Expo's tunnel mode is another option:

```bash
npx expo start --tunnel
```

### Speech Practice Prototype

Open speech practice from Home -> Advanced / Review Hub. For Expo Go, start the normal development server and scan its QR code:

```bash
npm run prototype
```

For web microphone access, use the localhost script and open the localhost URL printed by Expo:

```bash
npm run prototype -- --web --localhost
```

Do not replace `localhost` with the computer's LAN IP. Browsers block microphone access on insecure LAN origins.

If microphone access was previously denied, allow it in the browser's site settings and reload the page before trying again.

On first launch, the app opens the Language selection screen. Learner Progress is stored locally on the device through AsyncStorage, so restarting the app should keep local progress for that device.

## Tests

Run the automated tests with:

```bash
npm test
```

For a single, non-interactive run:

```bash
npm test -- --runInBand
```

The current test foundation checks Catalog loading, Unit and Lesson ordering, Word handling, Learner Progress storage, Card review scheduling, Unit titles, and the rendered progress header. Tests are written against module interfaces and rendered behavior rather than private helpers.

## Project Structure

```text
index.js                  Expo entry point
App.js                    Navigation and application setup
src/screens/              Active application screens
src/components/           Reusable rendered components
src/data/                 Lesson JSON, Catalog loading, and Audio identities
src/utils/                Learner Progress storage and Card review logic
src/constants/            Shared labels and Unit titles
scripts/                  Lesson and Audio data generation scripts
assets/                   Images and Audio assets
docs/                     Architecture and agent workflow decisions
```

The active application path is `index.js` -> `App.js` -> the modules under `src/`. The root `cajun.csv` and `kreole.csv` files are source data for lesson generation. The generated lesson data used at runtime is stored in `src/data/cajunLessons.json` and `src/data/kreoleLessons.json`.

The initial commit also contained the unused `create-expo-app` Router template
under root-level `app/`, `components/`, `constants/`, and `hooks/` directories,
plus stale root-level screen copies and `scripts/reset-project.js`. Those files
were removed because the application entry graph never referenced them and
their undeclared template dependencies and stale imports caused lint and
TypeScript failures. The active `src/screens/` and `src/components/` modules
remain the application implementation.

## Updating Lesson Data

Run lesson generation from the repository root:

```bash
python scripts/generate_lessons.py
```

This reads `cajun.csv` and `kreole.csv` and replaces the generated JSON files in `src/data/`. Review the generated data before committing it.

The Audio manifest script is separate:

```bash
python scripts/generate_audio_manifest.py
```

This reads the root `cajun.csv` and `kreole.csv` files and replaces the committed Audio manifest. Review the generated manifest and Audio paths before committing it.

Word Audio files are recorded in different sessions, so their loudness can vary. After adding or replacing MP3 files, normalize them with ffmpeg (EBU R128, -16 LUFS):

```bash
python scripts/normalize_audio.py
```

Use `--dry-run` to measure first. The script leaves files already within 1 LU of -16 LUFS unchanged. Very short clips can be too brief for LUFS measurement; those are peak-normalized instead. A few peaky recordings cannot reach -16 LUFS without clipping and may stay a little quieter.

## Releasing Test Builds

Releases are built and submitted by EAS. Run them from a clean, up-to-date `main` with `npm run release`.

One-time setup: install the EAS CLI (`npm install -g eas-cli`), run `eas login`, and ask for access to the `louisiana-languages` Expo organization. Apple and Google credentials are stored in EAS, so nothing secret is needed on your machine.

```bash
npm run release -- --dry-run                       # show the plan, run nothing
npm run release                                    # production build, iOS + Android, to TestFlight + Play internal testing
npm run release -- --platform android --track closed
npm run release -- --build preview --platform android
```

| Flag | Values | Meaning |
|---|---|---|
| `--platform` | `ios`, `android`, `all` (default) | Which apps to build |
| `--build` | `production` (default), `preview` | Production uses the prod database and goes to the stores. Preview uses the dev database and gives install links only |
| `--track` | `internal` (default), `closed`, `open` | Play testing track. Android production builds only; iOS always goes to TestFlight |
| `--no-submit` | | Build only, skip the store upload |
| `--submit-only` | | Submit the latest production build without rebuilding |
| `--dry-run`, `--yes` | | Show the plan only, or skip the confirmation prompt |

`npm run release -- preflight` checks your setup, and `npm run release -- status` lists recent builds and submissions. The command stops if the branch, the working tree or the EAS database settings look wrong. See `docs/releasing.md` for the full runbook.

## Further Documentation

- `CONTEXT.md` defines the project language for Languages, Units, Lessons, Activities, Words, Cards, Audio, Catalog, and Learner Progress.
- `docs/adr/` records accepted architecture decisions.
- `docs/releasing.md` is the runbook for test builds on iOS and Android.
- Linear (team Bioready) holds current specifications and planned work. GitHub Issues hold bug reports.
