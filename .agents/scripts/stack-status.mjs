#!/usr/bin/env node
/**
 * Read-only status of a PR stack, one row per branch.
 *
 * Usage: npm run stack:status -- <branch>...
 * Exit 1 when a branch has failing checks or its local tip differs from origin.
 */

import { OWNER_REPO, run, runReport } from './lib/repo.mjs';

const PASSED = new Set(['SUCCESS', 'NEUTRAL', 'SKIPPED']);
const WAITING = new Set(['PENDING', 'EXPECTED']);
const HEADER = ['BRANCH', 'LOCAL', 'REMOTE', 'PR', 'BASE', 'CI RUNS', 'HEAD', 'CHECKS', 'VERDICT'];

const short = (sha) => (sha ? sha.slice(0, 7) : '-');
const byTime = (a, b) => a.at.localeCompare(b.at);

// A rerun leaves the superseded check in the rollup; only the newest run of each check counts.
function summarizeChecks(rollup = []) {
  const latest = new Map();
  for (const check of rollup) {
    const name = check.name ?? check.context;
    const key = `${check.workflowName ?? ''}/${name}`;
    const at = check.startedAt ?? '';
    if (!latest.has(key) || latest.get(key).at <= at) {
      const result = check.__typename === 'StatusContext'
        ? check.state
        : check.status === 'COMPLETED' ? check.conclusion : 'PENDING';
      latest.set(key, { name, at, result });
    }
  }
  const checks = [...latest.values()];
  const failed = checks.filter((c) => !PASSED.has(c.result) && !WAITING.has(c.result));
  const waiting = checks.filter((c) => WAITING.has(c.result));
  if (failed.length) return `fail: ${failed.map((c) => c.name).join(', ')}`;
  if (waiting.length) return `pending: ${waiting.map((c) => c.name).join(', ')}`;
  return checks.length ? 'pass' : 'none';
}

function reviewVerdict({ reviews = [], comments = [] }) {
  const notes = [
    ...reviews.map((r) => ({ at: r.submittedAt ?? '', body: r.body ?? '', state: r.state })),
    ...comments.map((c) => ({ at: c.createdAt ?? '', body: c.body ?? '' }))
  ].sort(byTime);
  const state = notes.filter((n) => n.state).at(-1)?.state;
  const reviewBy = notes.filter((n) => /^\s*Review by/.test(n.body)).at(-1)?.body.trim().split('\n')[0];
  return [state, reviewBy].filter(Boolean).join('; ') || 'none';
}

/** entries: [{ branch, local, remote, pr }] with SHAs (or null) and the gh pr JSON (or null). */
export function stackStatus(entries) {
  const problems = [];
  const rows = entries.map(({ branch, local, remote, pr }) => {
    const checks = pr ? summarizeChecks(pr.statusCheckRollup) : 'none';
    if (checks.startsWith('fail')) problems.push(`${branch}: checks ${checks}`);
    // A merged or closed PR's branch is settled; GitHub may have deleted it from origin.
    const settled = pr && pr.state !== 'OPEN';
    if (local && local !== remote && !settled) {
      problems.push(`${branch}: local ${short(local)} differs from origin ${remote ? short(remote) : '(not pushed)'}`);
    }
    const tips = [branch, local ? short(local) : 'none', remote ? short(remote) : settled ? 'deleted' : 'not pushed'];
    if (!pr) return [...tips, 'no PR', '-', '-', '-', checks, '-'];
    return [
      ...tips,
      `#${pr.number} ${pr.state}`,
      pr.baseRefName,
      pr.baseRefName === 'main' ? 'yes' : 'no (base not main)',
      short(pr.headRefOid),
      checks,
      reviewVerdict(pr)
    ];
  });
  const table = [HEADER, ...rows];
  const widths = HEADER.map((_, i) => Math.max(...table.map((row) => row[i].length)));
  const lines = table.map((row) => row.map((cell, i) => (i < row.length - 1 ? cell.padEnd(widths[i]) : cell)).join('  '));
  return { ok: problems.length === 0, lines: [...lines, ...problems.map((p) => `! ${p}`)] };
}

function gather(branches) {
  const refs = branches.map((b) => `refs/heads/${b}`);
  const remote = new Map(
    run('git', ['ls-remote', 'origin', ...refs])
      .split('\n')
      .filter(Boolean)
      .map((line) => {
        const [sha, ref] = line.split('\t');
        return [ref.replace(/^refs\/heads\//, ''), sha];
      })
  );
  return branches.map((branch) => {
    const fields = 'number,state,baseRefName,headRefOid,statusCheckRollup,reviews,comments';
    const prs = JSON.parse(
      run('gh', ['pr', 'list', '--repo', OWNER_REPO, '--head', branch, '--state', 'all', '--limit', '1', '--json', fields])
    );
    return {
      branch,
      local: run('git', ['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`], { allowFail: true }) || null,
      remote: remote.get(branch) ?? null,
      pr: prs[0] ?? null
    };
  });
}

runReport(import.meta.url, (branches) => {
  if (branches.length === 0) throw new Error('Usage: npm run stack:status -- <branch>...');
  return stackStatus(gather(branches));
});
