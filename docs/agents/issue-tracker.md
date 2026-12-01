# Issue Tracker: Linear for planning, GitHub Issues for bugs

Planning lives in Linear (team Bioready). Bug reports live in GitHub Issues. See [ADR 0006](../adr/0006-linear-for-planning-github-for-bugs.md).

Do not create a local `.scratch/` tracker. Do not file specs or tickets as GitHub Issues.

## Planning (Linear)

- Use one Linear issue for each spec or independently deliverable ticket. Group them under an epic (parent issue) or a project.
- Put acceptance criteria and required checks in the issue description.
- Record dependencies with Linear relations ("blocked by"), not text in the description.
- Use comments for investigation notes, decisions, and verification evidence.
- Statuses: Backlog, Todo, In Progress, In Review, Done, Canceled, Duplicate. See `docs/agents/triage-labels.md`.
- A pull request must link the Linear ticket it delivers (for example `Fixes BIO-39`).
- Move a ticket to Done only after its acceptance criteria and required checks pass.

## Claims

Pick one unassigned Todo ticket in Bioready that has no open blockers. Claim it by assigning yourself and moving it to In Progress. Use one fresh agent context per ticket.

## Bugs (GitHub Issues)

- File a bug as a GitHub Issue with the bug report template. It must have repro steps.
- A bug without repro steps gets the `needs-info` label.
- To plan the fix, create a Linear ticket (label Bug) and link the GitHub Issue in it. The pull request that fixes the bug closes the GitHub Issue.

## Skill Operations

When a skill says "publish to the issue tracker," create or update a Linear issue with the Linear tools.

When a skill says "fetch the relevant ticket," read the Linear issue and its parent before exploring implementation. For a bug, also read the linked GitHub Issue with `gh issue view`.

## Wayfinding

For `/wayfinder`, create one parent Linear issue for the map and one child issue per decision. Record blocking relationships as Linear relations.
