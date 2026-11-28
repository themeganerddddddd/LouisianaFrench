#!/usr/bin/env node
/**
 * Read-only check that a restack kept every commit: git range-diff of the old and new ranges,
 * plus git patch-id --stable of each whole range as a second signal.
 *
 * Usage: npm run restack:check -- <oldBase> <oldHead> <newBase> <newHead>
 * Exit 0 when every commit pair is "=", 1 otherwise.
 */

import { run, runReport } from './lib/repo.mjs';

// "1:  742cac4 = 1:  a226822 subject"; added and dropped commits show "-:  -------" on one side.
const PAIR = /^\s*(?:\d+|-):\s+(\S+)\s+([=!<>])\s+(?:\d+|-):\s+(\S+)\s+(.*)$/;
const CHANGES = {
  '!': (p) => `changed ${p.oldSha} -> ${p.newSha} ${p.subject}`,
  '<': (p) => `dropped ${p.oldSha} ${p.subject}`,
  '>': (p) => `added ${p.newSha} ${p.subject}`
};

/** rangeDiff: git range-diff --no-color output. Patch ids: first field of git patch-id --stable, '' for an empty diff. */
export function restackReport(rangeDiff, oldPatchId, newPatchId) {
  const pairs = rangeDiff
    .split('\n')
    .map((line) => line.match(PAIR))
    .filter(Boolean)
    .map(([, oldSha, mark, newSha, subject]) => ({ oldSha, mark, newSha, subject }));
  const changed = pairs.filter((p) => p.mark !== '=');
  const identical = pairs.length > 0 && changed.length === 0;
  const verdict = identical
    ? `IDENTICAL: ${pairs.length} commits`
    : pairs.length ? `DIFFERENT: ${changed.length} of ${pairs.length} commits` : 'DIFFERENT: no commits in either range';
  const patchIds = `patch-id: ${oldPatchId === newPatchId ? 'same' : 'differs'} (old ${oldPatchId.slice(0, 12) || 'empty'}, new ${newPatchId.slice(0, 12) || 'empty'})`;
  return { ok: identical, lines: [verdict, ...changed.map((p) => `  ${CHANGES[p.mark](p)}`), patchIds] };
}

const patchId = (base, head) =>
  run('git', ['patch-id', '--stable'], { input: run('git', ['diff', '--no-ext-diff', base, head], { trim: false }) }).split(' ')[0];

runReport(import.meta.url, (args) => {
  if (args.length !== 4) throw new Error('Usage: npm run restack:check -- <oldBase> <oldHead> <newBase> <newHead>');
  const [oldBase, oldHead, newBase, newHead] = args;
  const rangeDiff = run('git', ['range-diff', '--no-color', `${oldBase}..${oldHead}`, `${newBase}..${newHead}`]);
  return restackReport(rangeDiff, patchId(oldBase, oldHead), patchId(newBase, newHead));
});
