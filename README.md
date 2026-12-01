# Louisiana Languages

Louisiana Languages is a mobile and web application for studying Louisiana languages through structured lessons and practice activities. It supports two Languages:

- Louisiana French
- Kouri-Vini

Learners pick a Language, work through Units and Lessons, practice Words with several Activity types, listen to Audio when it is available, and review their Learner Progress. The app also has Daily Review, Mistake Review, Speech Practice, and a Dictionary.

## Quickstart

```bash
npm ci
npm start
```

See [Development](docs/development.md) for prerequisites, simulators, and phone setup.

## Documentation

**Getting started**

- [Development](docs/development.md): prerequisites, install, and running the app
- [Architecture](docs/architecture.md): project structure and how the app starts
- [Testing](docs/testing.md): tests, lint, typecheck, and CI

**Working on the app**

- [Catalog](docs/catalog.md): updating lessons, the Audio manifest, and Word Audio
- [Releasing test builds](docs/releasing.md): EAS builds for TestFlight and Google Play
- [Backend](docs/backend.md): the Supabase projects, auth settings, migrations, and the delete-account function
- [Architecture decisions](docs/adr/): accepted decisions
- Feature notes: [Activity outcome](docs/activity-outcome.md), [Lesson Activity layout](docs/lesson-activity-layout.md), [Lesson Audio](docs/lesson-audio.md), [Identity connector](docs/identity-connector.md)

**Reference**

- [AGENTS.md](AGENTS.md): rules for coding agents
- [CLAUDE.md](CLAUDE.md): Claude Code entry point
- [CONTEXT.md](CONTEXT.md): project language (Language, Unit, Lesson, Word, Card, Catalog, and more)
- [DESIGN.md](DESIGN.md): visual design
- [PRODUCT.md](PRODUCT.md): product direction
- [REVIEW.md](REVIEW.md): review policy

Linear (team Bioready) holds current specifications and planned work. GitHub Issues hold bug reports.
