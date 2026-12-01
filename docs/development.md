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
