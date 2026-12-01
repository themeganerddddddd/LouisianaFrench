/**
 * @jest-environment node
 */
// A test cannot watch itself fail, so the probe runs in a child Jest with the
// project's setup and Supabase variables exported, as a developer's shell might.
const { spawnSync } = require('node:child_process');

const PROBE = 'src/test/fixtures/network/networkProbe.js';

function runProbe() {
  const run = spawnSync(
    process.execPath,
    [require.resolve('jest/bin/jest'), '--ci', '--json', '--testMatch', `**/${PROBE}`, PROBE],
    {
      cwd: process.cwd(),
      encoding: 'utf8',
      env: {
        ...process.env,
        EXPO_PUBLIC_SUPABASE_URL: 'https://probe.invalid',
        EXPO_PUBLIC_SUPABASE_ANON_KEY: 'probe-key'
      }
    }
  );
  const [file] = JSON.parse(run.stdout).testResults;
  return Object.fromEntries(
    file.assertionResults.map((test) => [test.title, { status: test.status, message: test.failureMessages.join('\n') }])
  );
}

it('fails a test that reaches the network, even when it catches the error, and hides Supabase variables', () => {
  const results = runProbe();

  expect(results['catches a fetch error']).toEqual({
    status: 'failed',
    message: expect.stringContaining('This test tried to reach the network: fetch https://probe.invalid/rest/v1/profiles')
  });
  expect(results['catches an XMLHttpRequest error']).toEqual({
    status: 'failed',
    message: expect.stringContaining('This test tried to reach the network: XMLHttpRequest')
  });
  expect(results['makes no request'].status).toBe('passed');
  expect(results['sees no Supabase variables'].status).toBe('passed');
}, 60000);
