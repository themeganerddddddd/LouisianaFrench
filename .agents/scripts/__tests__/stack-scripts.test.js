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

const ESC = '\u001b';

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

  it('does not fail a merged pull request whose branch was deleted from origin', () => {
    const report = status(entry({ remote: null, pr: pr({ state: 'MERGED' }) }));

    expect(report.ok).toBe(true);
    expect(report.lines[1]).toMatch(/fix\/c5a\s+e400710\s+deleted\s+#498 MERGED/);
  });
});

describe('ci-failures', () => {
  const runView = {
    databaseId: 46102589392,
    workflowName: 'CI',
    headSha: 'e40071072d24352b3c3a82ac9e4b0f834cbd09ea',
    attempt: 2,
    url: 'https://github.com/o/r/actions/runs/46102589392',
    jobs: [
      { name: 'lint', conclusion: 'success', steps: [{ name: 'Run npm run lint', conclusion: 'success' }] },
      {
        name: 'test',
        conclusion: 'failure',
        steps: [{ name: 'Run npm ci', conclusion: 'success' }, { name: 'Run npm test', conclusion: 'failure' }]
      }
    ]
  };
  const logLine = (text) => `test\tRun npm test\t2026-11-28T13:16:49.1040110Z ${text}`;
  const failure = [
    'FAIL src/components/account/__tests__/AccountModal.test.tsx (8.614 s)',
    '  ● AccountModal › clears the password when the password is wrong',
    '',
    '    thrown: "Exceeded timeout of 5000 ms for a test.',
    '    Add a timeout value to this test to increase the timeout.',
    `        ${ESC}[31m${ESC}[1m>${ESC}[22m${ESC}[39m${ESC}[90m 71 |${ESC}[39m   it(`
  ];
  const log = [
    'test\tRun npm test\t﻿2026-11-28T13:16:35.6228048Z FAIL src/first.test.js',
    logLine('  ● first › breaks'),
    logLine('    boom'),
    ...failure.map(logLine),
    logLine('PASS src/screens/__tests__/sessionTestIDs.test.js'),
    logLine('  ● Console'),
    logLine('    console.error'),
    logLine(`FAIL src/utils/${ESC}[1m__tests__/storage.test.js${ESC}[22m`),
    logLine('  ● storage › keeps the streak'),
    logLine(`    ${ESC}[2mexpect(${ESC}[22mreceived${ESC}[2m).toBe(${ESC}[22mexpected${ESC}[2m)${ESC}[22m`),
    logLine('Summary of all failing tests'),
    ...failure.map(logLine)
  ].join('\n');

  it('lists failing jobs, then each failing jest test once with its first error line', () => {
    const report = callExport('ci-failures.mjs', 'ciFailureReport', runView, log);

    expect(report.ok).toBe(false);
    expect(report.lines).toEqual([
      'run 46102589392 CI at e400710 (attempt 2) https://github.com/o/r/actions/runs/46102589392',
      'failing jobs:',
      '  test (step: Run npm test)',
      'failing tests:',
      '  [test] src/first.test.js',
      '    first › breaks',
      '      boom',
      '  [test] src/components/account/__tests__/AccountModal.test.tsx',
      '    AccountModal › clears the password when the password is wrong',
      '      thrown: "Exceeded timeout of 5000 ms for a test.',
      '  [test] src/utils/__tests__/storage.test.js',
      '    storage › keeps the streak',
      '      expect(received).toBe(expected)'
    ]);
  });

  it('says so when the failed log holds no jest failure', () => {
    const report = callExport('ci-failures.mjs', 'ciFailureReport', runView, logLine('npm ERR! code ELIFECYCLE'));

    expect(report.lines.at(-1)).toBe('failing tests: none found in the log');
  });
});

describe('restack-check', () => {
  const restack = (rangeDiff, oldId, newId) => callExport('restack-check.mjs', 'restackReport', rangeDiff, oldId, newId);

  it('is IDENTICAL when every commit pair is =', () => {
    const report = restack(
      [
        '1:  742cac4 = 1:  a226822 test(account): red tests for auth links',
        '2:  17e1f72 = 2:  af7581c fix(account): auth links notify the modal'
      ].join('\n'),
      'b35a61e46d60aaaa',
      'b35a61e46d60aaaa'
    );

    expect(report).toEqual({
      ok: true,
      lines: ['IDENTICAL: 2 commits', 'patch-id: same (old b35a61e46d60, new b35a61e46d60)']
    });
  });

  it('lists changed, dropped and added commits and ignores the inner diff', () => {
    const report = restack(
      [
        '1:  742cac4 = 1:  a226822 test(account): red tests',
        '2:  17e1f72 ! 2:  af7581c fix(account): settle recovery',
        '    @@ src/account/authLink.ts',
        '    -1:  old = 1:  new not a pair line',
        '3:  a2cdc9d < -:  ------- docs(account): pending note',
        '-:  ------- > 3:  5191915 docs(account): evidence'
      ].join('\n'),
      'b35a61e46d60aaaa',
      'e7e92cefb022bbbb'
    );

    expect(report).toEqual({
      ok: false,
      lines: [
        'DIFFERENT: 3 of 4 commits',
        '  changed 17e1f72 -> af7581c fix(account): settle recovery',
        '  dropped a2cdc9d docs(account): pending note',
        '  added 5191915 docs(account): evidence',
        'patch-id: differs (old b35a61e46d60, new e7e92cefb022)'
      ]
    });
  });

  it('fails when neither range has a commit', () => {
    expect(restack('', '', '')).toEqual({
      ok: false,
      lines: ['DIFFERENT: no commits in either range', 'patch-id: same (old empty, new empty)']
    });
  });
});

describe('test-timing', () => {
  const assertion = (title, duration, status = 'passed') => ({ ancestorTitles: ['AccountModal'], title, duration, status });
  const results = (assertionResults, suite = {}) => ({
    testResults: [{ status: 'passed', message: '', startTime: 1000, endTime: 9600, assertionResults, ...suite }]
  });
  const timing = (json, opts = {}) => callExport('test-timing.mjs', 'timingReport', json, opts);

  it('lists tests slowest first and leaves out skipped ones', () => {
    const report = timing(results([assertion('fast', 12), assertion('skipped', null, 'pending'), assertion('medium', 2500)]));

    expect(report).toEqual({
      ok: true,
      lines: [
        '2 tests in 8.6 s (warm cache); SLOW = over 2500 ms, half the 5000 ms timeout',
        '  2500 ms            AccountModal › medium',
        '    12 ms            AccountModal › fast'
      ]
    });
  });

  it('flags a test over half the timeout and a failed test, and fails the run', () => {
    const report = timing(results([assertion('fast', 40, 'failed'), assertion('slow', 2501)]), { cold: true });

    expect(report.ok).toBe(false);
    expect(report.lines).toEqual([
      '2 tests in 8.6 s (cold, --no-cache); SLOW = over 2500 ms, half the 5000 ms timeout',
      '  2501 ms  SLOW      AccountModal › slow',
      '    40 ms  FAIL      AccountModal › fast'
    ]);
  });

  it('reports a suite that failed to run', () => {
    const message = `  ${ESC}[1m● ${ESC}[22mTest suite failed to run\n\n    Cannot find module './nope' from 'x.test.js'\n`;
    const report = timing(results([], { status: 'failed', message, startTime: 0, endTime: 0 }));

    expect(report).toEqual({
      ok: false,
      lines: [
        '0 tests in 0.0 s (warm cache); SLOW = over 2500 ms, half the 5000 ms timeout',
        "suite failed to run: Cannot find module './nope' from 'x.test.js'"
      ]
    });
  });
});
