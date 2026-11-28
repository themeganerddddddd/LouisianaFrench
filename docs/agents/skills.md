# Shared agent skills and subagents

| Path | Who loads it |
| --- | --- |
| `.agents/skills/<name>/SKILL.md` | Every agent tool (canonical skills) |
| `.cursor/skills/<name>/SKILL.md` | Cursor only — stubs that point at `.agents/skills/` |
| `.cursor/agents/<name>.md` | Cursor subagents (Task / `/name`) |
| `.opencode/agents/*.md` | OpenCode agent personas (OpenCode models/permissions) |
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

## Cursor subagents (from OpenCode ports)

| Agent | Model | Role |
| --- | --- | --- |
| `coding-specialist` | `composer-2.5` | Test-first slice implementation |
| `explore` | `composer-2.5-fast` | Read-only reconnaissance |
| `general` | `composer-2.5-fast` | Bounded ops / leftover work |

Keep prompts aligned with `.opencode/agents/` when behavior changes; only frontmatter/models differ.

## Adding a skill

1. Create `.agents/skills/<name>/SKILL.md` with `name` + `description` frontmatter.
2. Optional: `references/`, `scripts/` beside `SKILL.md`.
3. Mention it in `AGENTS.md` if agents should know it exists.
4. Do not copy the full skill into tool-specific folders; a one-line stub under `.cursor/skills/` is enough.

## Adding a Cursor subagent

1. Add `.cursor/agents/<name>.md` with Cursor frontmatter: `name`, `description`, `model`, optional `readonly`.
2. Mirror the prompt body from `.opencode/agents/<name>.md` when the role is shared.
3. Prefer `grok-4.7-high` (or `grok-4.7-xhigh`) for judgment-heavy roles; `composer-2.5` for implementation; `composer-2.5-fast` for quick explore/ops.
