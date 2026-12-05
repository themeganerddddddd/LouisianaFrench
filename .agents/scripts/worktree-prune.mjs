#!/usr/bin/env node
/**
 * Lists git worktrees whose work already landed, and removes them with --apply.
 *
 * Usage: npm run worktrees:prune [-- --apply]
 * Runs from the Claude Code SessionStart hook in .claude/settings.json.
 */

import { OWNER_REPO, repoRoot, run, runReport } from './lib/repo.mjs';

// HEAD must equal a merged PR's head, so a worktree with later local commits is kept.
/** worktrees: [{ path, head, clean }]; mergedHeads: SHAs of merged PR heads. */
export function prunePlan(worktrees, mergedHeads) {
  const merged = new Set(mergedHeads);
  return worktrees.map(({ path, head, clean }) => {
    if (!merged.has(head)) return { path, remove: false, reason: 'no merged PR at HEAD' };
    if (!clean) return { path, remove: false, reason: 'uncommitted changes' };
    return { path, remove: true, reason: 'merged and clean' };
  });
}

function listWorktrees(root) {
  return run('git', ['worktree', 'list', '--porcelain'], { cwd: root })
    .split('\n\n')
    .map((block) => ({
      path: /^worktree (.+)$/m.exec(block)?.[1],
      head: /^HEAD (\w+)$/m.exec(block)?.[1],
      bare: /^bare$/m.test(block)
    }))
    .filter((wt) => wt.path && wt.head && !wt.bare);
}

runReport(import.meta.url, (args) => {
  const apply = args.includes('--apply');
  const root = repoRoot();
  const [main, ...others] = listWorktrees(root);
  const candidates = others
    .filter((wt) => wt.path !== root && wt.path !== main.path)
    .map((wt) => ({ ...wt, clean: run('git', ['status', '--porcelain'], { cwd: wt.path }) === '' }));
  if (!candidates.length) return { ok: true, lines: [] };
  const mergedHeads = JSON.parse(run('gh', [
    'pr', 'list', '--repo', OWNER_REPO, '--state', 'merged', '--limit', '500', '--json', 'headRefOid'
  ])).map((pr) => pr.headRefOid);
  const plan = prunePlan(candidates, mergedHeads);
  if (!apply) return { ok: true, lines: plan.map((p) => `${p.remove ? 'remove' : 'keep  '} ${p.path} (${p.reason})`) };
  const lines = [];
  for (const { path } of plan.filter((p) => p.remove)) {
    run('git', ['worktree', 'remove', path], { cwd: root });
    lines.push(`removed worktree ${path} (merged and clean)`);
  }
  return { ok: true, lines };
});
