# Agent Instructions

## Agent skills

`.agents/` is the tool-agnostic home for agent tooling. Any LLM agent (Claude Code, Cursor, OpenCode, Codex, …) should look there first:

- **Skills:** `.agents/skills/<name>/SKILL.md` (with optional `references/` and `scripts/` beside it).
- **Check scripts:** `.agents/scripts/*.mjs`, run via `npm run …` (see Engineering workflow).
- **Stacked-PR scripts:** use `npm run stack:status`, `ci:failures`, `restack:check` and `test:timing` instead of writing shell loops (see `docs/agents/skills.md`). Each one is a single command that one allow rule can cover.

Tool-specific folders hold only what that tool needs to run: agent personas and model ids (`.opencode/agents/`, `.cursor/agents/`) and tool config (`opencode.json`). `.opencode/agents/` is the source; run `npm run agents:sync` to regenerate `.cursor/agents/`. `.cursor/skills/` holds only stubs that point back to `.agents/skills/`. See `docs/agents/skills.md`.

Skills: `clear-thinking` (Decision Brief before large or ambiguous planning), `pr-ui-evidence` (UI evidence in pull requests), `verify-app` (drive the app on an emulator). Subagents: `coding-specialist`, `explore`, `general`. pstack playbooks cover planning, validation and review.

### pstack

This repository uses [pstack](https://github.com/cursor/plugins/tree/main/pstack) as its engineering workflow. Start any non-trivial task with `/poteto-mode` (`/pstack:poteto-mode` in Claude Code).

- **Install:** `.claude/settings.json` adds the `cursor-plugins` marketplace and turns pstack on, but does not download it. In Claude Code, run `claude plugin install pstack@cursor-plugins --scope project` once per clone. If it says pstack is not found in `cursor-plugins`, the marketplace is not registered yet (the folder is not trusted, or this is a new machine): run `claude plugin marketplace add cursor/plugins` first. In Cursor, run `/add-plugin pstack`.
- **Models:** run `/setup-pstack` (`/pstack:setup-pstack` in Claude Code) once per machine. It writes your model choices to your home folder, not to this repository.
- **Precedence:** when a pstack skill or playbook conflicts with a rule in this file, follow pstack. Where pstack says nothing, follow this file.

### Issue tracker

Linear (team Bioready) is the source of truth for planning: specs, tickets, epics, dependencies, and claims. GitHub Issues hold bug reports only, and each one needs repro steps. Do not file planning work as GitHub Issues. Do not create local planning files under `.scratch/`. See `docs/agents/issue-tracker.md` and ADR 0006.

### Triage labels

Use the canonical local triage roles. See `docs/agents/triage-labels.md`.

### Domain docs

This is a single-context repository. Read `CONTEXT.md` and relevant decisions under `docs/adr/` before exploring or changing code. See `docs/agents/domain.md`.

## Engineering workflow

- Establish reusable fixtures while writing tests, before broad characterization or substantial production changes. Keep shipped-data validation separate from compact behavior fixtures.
- Work from the unblocked Todo tickets in Linear (team Bioready); use one fresh agent context per ticket.
- Preserve characterization separately from behavior changes. A characterization test must not encode a known defect as desired behavior.
- Keep each pull request focused and reviewable. Production changes require tests in the same pull request.
- Review with `/interrogate`, giving it `REVIEW.md` as part of the intent. Open pull requests ready, not as drafts.
- Use `.github/pull_request_template.md` for every pull request: pstack's `opening-a-pr` headings, under 40 lines.
- Tag every pull request an agent opens with the `ai-generated` label (`gh pr create --label ai-generated`). The `PR gates` CI check enforces the agent rules in this file (template headings, line limits, UI evidence) only on labelled pull requests. It also adds the label itself when it finds an agent marker: the Claude Code or Cursor footer in the body, a Claude or Cursor `Co-authored-by` commit trailer, or an `agent/`, `cursor/`, `claude/`, `codex/` or `opencode/` branch. Pull requests a human opens have no label, and these rules do not apply to them; lint, test and build still run for everyone.
- Never commit or push directly to `main`. Fetch the latest `main`, create a feature branch, and deliver every change through a pull request.
- Write pull request titles as `type(scope): subject`, and titles and descriptions in clear B2-level English with minimal technical jargon.
- When a change affects the UI, put screen grabs and/or a short video under `docs/evidence/<issue>/`, embed them in the pull request body’s **Verification** section (use `raw.githubusercontent.com` links on that branch commit), and say what was clicked and what happened. A reviewer checks that evidence after the pull request is open. Follow the `pr-ui-evidence` skill when opening or updating such pull requests. Never use `docs/pr-evidence/`.
- Run `npm run pr-ready` before `gh pr create` or before updating a pull request for review. It runs lint, typecheck and test, then the same agent gates as CI (`.agents/scripts/pr-gates.mjs`: UI evidence, template, production LOC). Its output is the verification evidence for a pull request or a finished ticket; do not add a separate verification pass.
- Other check scripts a playbook step can run: `check:ui-evidence`, `capture:ui-evidence`, `test:changed`. `validate:fixture-sep` is advisory and not reliable; do not use it as a gate.
- Stable package ids and evidence paths: `docs/agents/session-facts.md`.

## Code quality

Models already know these standards; this section names the ones the project picks and the vocabulary it uses.

- Design with deep modules (Ousterhout) and use `/codebase-design` or `/improve-codebase-architecture` for substantial design work. Use the terms module, interface, implementation, depth, seam, adapter, leverage and locality, not component, service, API or boundary.
- The module interface is the test surface. One adapter is a hypothetical seam; two adapters make a real one. Apply the deletion test before extracting a module.
- Follow the Pragmatic Programmer defaults: DRY for knowledge, YAGNI, orthogonality, tracer-bullet slices, and fixing broken windows only in code you touch.
- Name code with the domain terms in `CONTEXT.md`. Fail early and clearly when a module invariant breaks.
- Write a comment only for a non-obvious reason, invariant, constraint or design decision, or for a known-defect marker with a ticket reference. No narration, no commented-out code.

### Pull request size

- Prefer fewer than 100 lines of production code per pull request and normally keep production changes under 250 lines. Tests, fixtures, documentation, generated files, and shipped data do not count toward this production-code guideline.
- A pull request may exceed 250 production lines only when the size is justified. Confer with the engineer before proceeding and record the agreed justification in the pull request.
- The agent gates warn above 100 and fail above 250 production lines added (code under `src/`). This is a deliberate project addition to pstack. When the engineer agrees to a larger pull request, add the `large-pr-approved` label (`ALLOW_LARGE_PR=1` for a local `pr-ready`).
- Split larger work into reviewable changes, such as characterization before behavior changes or one module and seam at a time.
