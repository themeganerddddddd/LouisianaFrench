/**
 * @jest-environment node
 */
// Jest here cannot load .mjs, so each exported function runs in a child Node process.
const { spawnSync } = require('node:child_process');
const { pathToFileURL } = require('node:url');

function callExport(script, name, ...args) {
  const url = pathToFileURL(require.resolve(`../${script}`)).href;
  const code = `import { readFileSync } from 'node:fs';
const mod = await import(${JSON.stringify(url)});
process.stdout.write(JSON.stringify(mod[${JSON.stringify(name)}](...JSON.parse(readFileSync(0, 'utf8')))));`;
  const result = spawnSync(process.execPath, ['--input-type=module', '-e', code], {
    input: JSON.stringify(args),
    encoding: 'utf8'
  });
  if (result.status !== 0) throw new Error(result.stderr);
  return JSON.parse(result.stdout);
}


describe('stack-status', () => {
  const check = (name, conclusion, startedAt, workflowName = 'CI') => ({
    __typename: 'CheckRun', name, workflowName, status: 'COMPLETED', conclusion, startedAt
  });
  const pr = (overrides) => ({
    number: 498,
    state: 'OPEN',
    baseRefName: 'main',
    headRefOid: 'e40071072d24352b3c3a82ac9e4b0f834cbd09ea',
    statusCheckRollup: [],
    reviews: [],
    comments: [],
    ...overrides
  });
  const entry = (overrides) => ({
    branch: 'fix/c5a',
    local: 'e40071072d24352b3c3a82ac9e4b0f834cbd09ea',
    remote: 'e40071072d24352b3c3a82ac9e4b0f834cbd09ea',
    pr: pr({}),
    ...overrides
  });
  const status = (...entries) => callExport('stack-status.mjs', 'stackStatus', entries);

  it('counts only the newest run of a rerun check and names the failures', () => {
    const report = status(entry({
      pr: pr({
        statusCheckRollup: [
          check('pr-gates', 'SUCCESS', '2026-11-28T03:23:06Z', 'PR gates'),
          check('pr-gates', 'CANCELLED', '2026-11-28T03:23:04Z', 'PR gates'),
          check('test', 'FAILURE', '2026-11-28T13:15:33Z'),
          check('lint', 'SUCCESS', '2026-11-28T03:23:05Z'),
          { __typename: 'StatusContext', context: 'vercel', state: 'SUCCESS', startedAt: '2026-11-28T03:23:00Z' }
        ]
      })
    }));

    expect(report.ok).toBe(false);
    expect(report.lines[1]).toMatch(/fix\/c5a\s+e400710\s+e400710\s+#498 OPEN\s+main\s+yes\s+e400710\s+fail: test\s+none$/);
    expect(report.lines).toContain('! fix/c5a: checks fail: test');
  });

  it('reports pending and pass without failing the stack', () => {
    const report = status(
      entry({ pr: pr({ statusCheckRollup: [check('lint', 'SUCCESS', 'a'), { ...check('build', '', 'b'), status: 'IN_PROGRESS' }] }) }),
      entry({ branch: 'feat/c5b', pr: pr({ statusCheckRollup: [check('lint', 'SKIPPED', 'a')] }) })
    );

    expect(report.ok).toBe(true);
    expect(report.lines[1]).toContain('pending: build');
    expect(report.lines[2]).toMatch(/\s+pass\s+none$/);
  });

  it('shows the latest review state and the first line of the latest Review by note', () => {
    const report = status(entry({
      pr: pr({
        reviews: [{ state: 'APPROVED', body: '', submittedAt: '2026-11-28T01:00:00Z' }],
        comments: [
          { body: 'Review by Étienne (architect): APPROVE at 05a0cb5', createdAt: '2026-11-28T02:40:04Z' },
          { body: 'Review by Étienne (architect): REQUEST CHANGES at e400710\nSee the timeout.', createdAt: '2026-11-28T04:00:00Z' },
          { body: 'Restacked onto main. Please re-approve.', createdAt: '2026-11-28T05:00:00Z' }
        ]
      })
    }));

    expect(report.lines[1]).toMatch(/APPROVED; Review by Étienne \(architect\): REQUEST CHANGES at e400710$/);
  });

  it('fails a branch whose local tip is not on origin, and says when CI cannot run', () => {
    const report = status(
      entry({ branch: 'feat/c5b', remote: null, pr: pr({ baseRefName: 'fix/c5a' }) }),
      entry({ branch: 'feat/c5c', local: 'aaaaaaa1', remote: 'bbbbbbb2', pr: null })
    );

    expect(report.ok).toBe(false);
    expect(report.lines[1]).toMatch(/feat\/c5b\s+e400710\s+not pushed\s+#498 OPEN\s+fix\/c5a\s+no \(base not main\)/);
    expect(report.lines[2]).toMatch(/feat\/c5c\s+aaaaaaa\s+bbbbbbb\s+no PR/);
    expect(report.lines).toEqual(expect.arrayContaining([
      '! feat/c5b: local e400710 differs from origin (not pushed)',
      '! feat/c5c: local aaaaaaa differs from origin bbbbbbb'
    ]));
  });
});
