#!/usr/bin/env node
/**
 * Run jest on one test file and print each test's duration, slowest first.
 *
 * Usage: npm run test:timing -- <test-file> [--cold]
 * --cold adds --no-cache. Exit 1 when a test fails or takes over half of jest's default timeout.
 */

import { repoRoot, run, runReport, stripAnsi } from './lib/repo.mjs';

const TIMEOUT_MS = 5000; // jest's default testTimeout; this repository does not change it
const SLOW_MS = TIMEOUT_MS / 2;

/** results: the object jest prints with --json. */
export function timingReport(results, { cold = false } = {}) {
  const suites = results.testResults;
  const broken = suites.filter((s) => s.status === 'failed' && s.assertionResults.length === 0);
  const tests = suites
    .flatMap((s) => s.assertionResults)
    .filter((t) => t.status === 'passed' || t.status === 'failed')
    .map((t) => ({ name: [...t.ancestorTitles, t.title].join(' › '), ms: t.duration ?? 0, failed: t.status === 'failed' }))
    .sort((a, b) => b.ms - a.ms);
  const runtime = suites.reduce((sum, s) => sum + (s.endTime - s.startTime || 0), 0);
  const width = String(tests[0]?.ms ?? 0).length;
  const lines = [
    `${tests.length} tests in ${(runtime / 1000).toFixed(1)} s (${cold ? 'cold, --no-cache' : 'warm cache'}); SLOW = over ${SLOW_MS} ms, half the ${TIMEOUT_MS} ms timeout`,
    ...broken.map((s) => `suite failed to run: ${stripAnsi(s.message).split('\n').map((l) => l.trim()).find((l) => l && !l.startsWith('●'))}`),
    ...tests.map((t) => {
      const flags = [t.failed && 'FAIL', t.ms > SLOW_MS && 'SLOW'].filter(Boolean).join(',');
      return `  ${String(t.ms).padStart(width)} ms  ${flags.padEnd(9)} ${t.name}`;
    })
  ];
  const ok = tests.length > 0 && broken.length === 0 && tests.every((t) => !t.failed && t.ms <= SLOW_MS);
  return { ok, lines };
}

runReport(import.meta.url, (args) => {
  const cold = args.includes('--cold');
  const files = args.filter((a) => a !== '--cold');
  if (files.length !== 1) throw new Error('Usage: npm run test:timing -- <test-file> [--cold]');
  const jestArgs = ['jest', '--json', '--watchAll=false', ...(cold ? ['--no-cache'] : []), '--runTestsByPath', files[0]];
  // jest exits 1 when a test fails but still prints the JSON report on stdout.
  const out = run('npx', jestArgs, { cwd: repoRoot(), allowFail: true });
  if (!out) throw new Error(`jest printed no JSON report; run npx jest ${files[0]} to see why`);
  return timingReport(JSON.parse(out), { cold });
});
