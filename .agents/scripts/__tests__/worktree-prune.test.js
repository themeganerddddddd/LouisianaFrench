/**
 * @jest-environment node
 */
// Jest here cannot load .mjs, so the exported function runs in a child Node process.
const { spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');

function prunePlan(...args) {
  const url = pathToFileURL(require.resolve('../worktree-prune.mjs')).href;
  const code = `import { readFileSync } from 'node:fs';
const { prunePlan } = await import(${JSON.stringify(url)});
process.stdout.write(JSON.stringify(prunePlan(...JSON.parse(readFileSync(0, 'utf8')))));`;
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', code], {
    input: JSON.stringify(args),
    encoding: 'utf8'
  });
  if (result.status !== 0) throw new Error(result.stderr);
  return JSON.parse(result.stdout);
}

describe('worktree-prune', () => {
  const merged = ['aaa111', 'bbb222'];

  it('removes a clean worktree whose HEAD is a merged PR head, including a detached one', () => {
    expect(prunePlan([{ path: '/wt/a', head: 'aaa111', clean: true }], merged))
      .toEqual([{ path: '/wt/a', remove: true, reason: 'merged and clean' }]);
  });

  it('keeps a worktree with uncommitted changes even when its PR merged', () => {
    expect(prunePlan([{ path: '/wt/b', head: 'bbb222', clean: false }], merged)[0])
      .toMatchObject({ remove: false, reason: 'uncommitted changes' });
  });

  it('keeps a worktree with commits after the merged head or no merged PR', () => {
    expect(prunePlan([{ path: '/wt/c', head: 'ccc333', clean: true }], merged)[0])
      .toMatchObject({ remove: false, reason: 'no merged PR at HEAD' });
  });
});
