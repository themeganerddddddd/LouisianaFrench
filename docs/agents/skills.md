# Shared agent skills and subagents

| Path | Who loads it |
| --- | --- |
| `.agents/skills/<name>/SKILL.md` | Every agent tool (canonical skills) |
| `.cursor/skills/<name>/SKILL.md` | Cursor only — stubs that point at `.agents/skills/` |
| `.cursor/agents/<name>.md` | Cursor subagents (Task / `/name`), generated from `.opencode/agents/` |
| `.opencode/agents/*.md` | Agent personas: the source for both tools |
| `.agents/scripts/*.mjs` | Every agent tool — via `npm run` / `node` |
| `.claude/settings.json` | Claude Code — adds the `cursor-plugins` marketplace and turns pstack on (install once per clone) |

pstack itself is not copied into this repository. Claude Code installs it from the `cursor-plugins` marketplace, and Cursor users run `/add-plugin pstack`. See the pstack section in `AGENTS.md`.

## Stacked pull request scripts

Use these instead of writing shell loops over branches, runs or logs. Each one only reads: it never pushes, merges, edits a pull request or writes to git. Each exits 1 when the condition it checks fails, and 2 on a usage or tool error.

| Command | Prints |
| --- | --- |
| `npm run stack:status -- <branch>...` | One row per branch: local and remote tip, pull request, base, whether CI can run (base is `main`), head, checks and the latest review verdict. Fails on failing checks, or on a local tip that is not on origin while its pull request is open. |
| `npm run ci:failures -- <pr-number\|branch>` | The latest failed run: failing jobs, then each failing jest test with its first error line. |
| `npm run restack:check -- <oldBase> <oldHead> <newBase> <newHead>` | `IDENTICAL` when `git range-diff` pairs every commit with `=`, otherwise the changed, added and dropped commits. Also compares `git patch-id --stable` of both ranges. |
| `npm run test:timing -- <test-file> [--cold]` | Each test's duration, slowest first. Flags tests over 2500 ms, half of jest's 5000 ms timeout. `--cold` runs without the jest cache. |

Because each is one fixed command, one allow rule per script covers it, such as `Bash(npm run stack:status:*)` in Claude Code.

## Subagents

`.opencode/agents/` holds the `coding-specialist`, `explore` and `general` prompts. `npm run agents:sync` writes the Cursor copies to `.cursor/agents/` with Cursor frontmatter from `.agents/scripts/sync-agents.mjs`. A jest test fails when the copies are out of date.

## Worktree cleanup

`npm run worktrees:prune` lists linked worktrees; `-- --apply` removes each one that is clean and whose HEAD is the head of a merged pull request. It never touches the main checkout or the worktree it runs from. The Claude Code `SessionStart` hook in `.claude/settings.json` runs it with `--apply` at the start of every session.

## Adding a skill

1. Create `.agents/skills/<name>/SKILL.md` with `name` + `description` frontmatter.
2. Optional: `references/`, `scripts/` beside `SKILL.md`.
3. Mention it in `AGENTS.md` if agents should know it exists.
4. Do not copy the full skill into tool-specific folders; a one-line stub under `.cursor/skills/` is enough.

## Adding a subagent

1. Add `.opencode/agents/<name>.md` with OpenCode frontmatter and the prompt body.
2. Add its Cursor frontmatter to `CURSOR` in `.agents/scripts/sync-agents.mjs`, then run `npm run agents:sync`.
