# Development

Run these commands from the repository root.

## Prerequisites

- Node.js 22 and npm. CI uses Node 22.
- Python 3, for the Catalog scripts under `scripts/` (see [Catalog](catalog.md)). CI uses Python 3.12.
- Expo Go for testing on a physical phone, or an installed iOS or Android simulator.
- Xcode for the iOS simulator on macOS.
- Android Studio and an Android emulator or connected device for Android development.
- ffmpeg, when normalizing bundled Word Audio.

## Install dependencies

Install the locked dependency versions:

```bash
npm ci
```

Use `npm install` only when you intentionally need to update dependencies or the lockfile.

## Environment variables

The app runs without any environment file, but sign-in needs one. Without it, the sign-in screen has no provider.

Copy the example file and fill in the two values:

```bash
cp .env.example .env.local
```

| Variable | What it does | Read by |
| --- | --- | --- |
| `EXPO_PUBLIC_SUPABASE_URL` | The Supabase project the app signs in to. | `src/identity/connector.js` |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | The project's publishable key. | `src/identity/connector.js` |
| `EXPO_PUBLIC_E2E` | `1` swaps Supabase for the in-memory fake account client, for emulator walkthroughs. Never set it in `.env.local` or a store build; CI checks the export. | `src/identity/connector.js` |

Use the dev Supabase project on your machine, never production. There are two ways to get its values:

- Ask a maintainer for access, then run `npx eas-cli env:pull --environment preview`. It writes the `preview` EAS environment, which points to the dev project, into `.env.local`. It replaces that file.
- Or copy the project URL and the publishable key from the dev project's Supabase dashboard, under Project Settings, API.

Restart Expo after you change `.env.local`: `npx expo start --clear`.

The `EXPO_PUBLIC_` prefix means the value is built into the app, so anyone with the app can read it. The publishable key is public in that sense. Still, never commit `.env.local`. Git ignores it through `.env*.local`.

### Where the real values live

- Expo loads `.env.local` into development builds only. `metro.config.js` keeps every other root `.env.*` file, such as `.env.example`, out of the bundle.
- Release builds take their values from the EAS `production` and `preview` environments, not from local files. Before it builds, `npm run release` checks that the environment points to the Supabase host listed in `scripts/release/config.js`.
- The secret Supabase keys never go in the app. The `delete-account` Edge Function reads `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY`, which Supabase provides on its servers.
- Database migrations read `SUPABASE_DB_URL_DEV` and `SUPABASE_DB_URL_PROD` from `.env.db.local`. These hold the database password, so they stay on your machine. See [scripts/db/README.md](../scripts/db/README.md).
- Git also ignores the store signing and upload secrets: `*.p8`, `*.p12`, `*.jks` and `eas-googleplay.json`.

## Start the development server

Start Expo with:

```bash
npm start
```

To clear the Expo and Metro caches while starting the app:

```bash
npx expo start --clear
```

When the server starts, Expo shows a QR code and keyboard shortcuts for opening the app. For Expo Go on a phone, scan the QR code. You can also use the platform-specific commands:

```bash
npm run ios
npm run android
npm run web
```

`npm run ios` requires macOS and Xcode. `npm run android` requires an Android emulator or a connected Android device. `npm run web` opens the web version in a browser.

## Phone cannot connect

If a phone cannot connect through the QR code, the local network may be blocking the connection. Try a personal hotspot or another trusted network. Expo's tunnel mode is another option:

```bash
npx expo start --tunnel
```

## Web microphone on localhost

Speech Practice records the learner, so the web version needs microphone access. Start the web version on localhost and open the localhost URL printed by Expo:

```bash
npm start -- --web --localhost
```

Do not replace `localhost` with the computer's LAN IP. Browsers block microphone access on insecure LAN origins.

If microphone access was previously denied, allow it in the browser's site settings and reload the page before trying again.
