# Use GitHub Issues for work tracking

Status: Superseded by ADR 0006

GitHub Issues are the source of truth for engineering specs, decisions, dependencies, and implementation tickets. Pull requests link to Issues but do not carry a duplicate planning record in the repository. This prevents planning-only Markdown from cluttering pull requests while preserving a shared work graph and discussion history.

Historical local planning remains available through Git history and merged pull requests. New planning must not recreate a `.scratch/` tracker.
