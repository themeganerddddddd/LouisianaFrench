#!/usr/bin/env node
/**
 * Read-only summary of the latest failed CI run for a PR or branch:
 * failing jobs, then each failing jest test with its first error line.
 *
 * Usage: npm run ci:failures -- <pr-number|branch>
 * Exit 1 when a failed run exists, 0 when there is none.
 */

import { OWNER_REPO, run, runReport, stripAnsi } from './lib/repo.mjs';

const FAILED = new Set(['failure', 'timed_out', 'cancelled', 'startup_failure']);
// gh --log-failed lines are "<job>\t<step>\t<timestamp> <text>".
const TIMESTAMP = /^﻿?\d{4}-\d\d-\d\dT[\d:.]+Z ?/;

function jestFailures(log) {
  const failures = new Map();
  let file = null;
  let open = null;
  for (const raw of log.split('\n')) {
    const [job, , ...rest] = raw.split('\t');
    const line = stripAnsi(rest.join('\t').replace(TIMESTAMP, ''));
    const suite = line.match(/^FAIL (\S+)/);
    const heading = line.match(/^\s*● (.+)$/);
    if (suite) file = suite[1];
    else if (heading) open = heading[1] === 'Console' ? null : { job, file, name: heading[1].trim() };
    else if (open && line.trim()) {
      // jest repeats every failure under "Summary of all failing tests"; the key folds the repeat.
      failures.set([open.job, open.file, open.name].join('\0'), { ...open, error: line.trim() });
      open = null;
    }
  }
  return [...failures.values()];
}

/** runView: gh run view --json databaseId,workflowName,headSha,attempt,url,jobs. log: gh run view --log-failed. */
export function ciFailureReport(runView, log) {
  const lines = [
    `run ${runView.databaseId} ${runView.workflowName} at ${runView.headSha.slice(0, 7)} (attempt ${runView.attempt}) ${runView.url}`,
    'failing jobs:'
  ];
  for (const job of runView.jobs.filter((j) => FAILED.has(j.conclusion))) {
    const steps = job.steps.filter((s) => FAILED.has(s.conclusion)).map((s) => s.name);
    lines.push(`  ${job.name}${steps.length ? ` (step: ${steps.join(', ')})` : ''}`);
  }
  const tests = jestFailures(log);
  lines.push(tests.length ? 'failing tests:' : 'failing tests: none found in the log');
  for (const t of tests) lines.push(`  [${t.job}] ${t.file}`, `    ${t.name}`, `      ${t.error}`);
  return { ok: false, lines };
}

const gh = (args) => JSON.parse(run('gh', [...args, '--repo', OWNER_REPO]));

runReport(import.meta.url, (args) => {
  if (args.length !== 1) throw new Error('Usage: npm run ci:failures -- <pr-number|branch>');
  const [target] = args;
  const branch = /^\d+$/.test(target) ? gh(['pr', 'view', target, '--json', 'headRefName']).headRefName : target;
  const [failed] = gh(['run', 'list', '--branch', branch, '--status', 'failure', '--limit', '1', '--json', 'databaseId']);
  if (!failed) return { ok: true, lines: [`no failed run for ${branch}`] };
  const id = String(failed.databaseId);
  const runView = gh(['run', 'view', id, '--json', 'databaseId,workflowName,headSha,attempt,url,jobs']);
  const log = run('gh', ['run', 'view', id, '--log-failed', '--repo', OWNER_REPO], { trim: false });
  return ciFailureReport(runView, log);
});
