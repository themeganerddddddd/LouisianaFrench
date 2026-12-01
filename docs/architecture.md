# Architecture

Domain terms in this file (Catalog, Learner Progress, Identity, Speech Practice, and others) are defined in [CONTEXT.md](../CONTEXT.md). Accepted decisions are in [docs/adr/](adr/).

## Project structure

```text
index.js                  Expo entry point
App.js                    Navigation and application setup
src/screens/              Active application screens
src/components/           Reusable rendered components
src/data/                 Catalog JSON, Catalog loading, and Audio identities
src/utils/                Learner Progress storage and Card review logic
src/constants/            Shared labels and Unit titles
src/identity/             Identity sign-in, session storage, and usernames
src/account/              Account state machine and sign-in links
src/speechPractice/       Word selection for Speech Practice
src/theme/                Per-Language accent colors
src/test/                 Shared test helpers and fixtures
scripts/                  Catalog and Audio generation scripts, release tool
assets/                   Images and Audio assets
supabase/                 Database migrations and edge functions
tests/                    Database tests and shared fixtures
docs/                     Developer docs and architecture decisions
docs/evidence/            UI evidence for pull requests
.agents/                  Agent skills and check scripts
```

## How the app starts

The active application path is `index.js` -> `App.js` -> the modules under `src/`.

On first launch, the app opens the Language selection screen. Learner Progress is stored locally on the device through AsyncStorage, so restarting the app keeps local progress for that device.

## Catalog data

The root `cajun.csv` and `kreole.csv` files are the source data for the Catalog. The generated Catalog used at runtime is stored in `src/data/cajunLessons.json` and `src/data/kreoleLessons.json`. See [Catalog](catalog.md) to regenerate it.
