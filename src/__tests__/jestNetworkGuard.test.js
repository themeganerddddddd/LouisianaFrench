/**
 * @jest-environment node
 */
// A test cannot watch itself fail, so the probe runs in a child Jest with the
// project's setup and Supabase variables exported, as a developer's shell might.
const { spawnSync } = require('node:child_process');
const { mkdtempSync, rmSync } = require('node:fs');
const { tmpdir } = require('node:os');
const path = require('node:path');

const PROBE = 'src/test/fixtures/network/networkProbe.js';

function runProbe(cacheDirectory) {
  const env = { ...process.env };
  for (const name of Object.keys(env)) {
    if (name === 'NODE_OPTIONS' || name === 'JEST_WORKER_ID' || name.startsWith('NODE_V8_COVERAGE')) delete env[name];
  }
  const run = spawnSync(
    process.execPath,
    [require.resolve('jest/bin/jest'), '--ci', '--json', '--coverage=false', `--cacheDirectory=${cacheDirectory}`, '--testMatch', `**/${PROBE}`, PROBE],
    {
      cwd: process.cwd(),
      encoding: 'utf8',
      env: { ...env, EXPO_PUBLIC_SUPABASE_URL: 'https://probe.invalid', EXPO_PUBLIC_SUPABASE_ANON_KEY: 'probe-key' }
    }
  );
  if (run.error || !run.stdout.trim().startsWith('{')) {
    throw new Error(`The probe Jest did not report (status ${run.status}): ${run.error ?? ''}\n${run.stderr}`);
  }
  const [file] = JSON.parse(run.stdout).testResults;
  return { file, byTitle: Object.fromEntries(file.assertionResults.map((test) => [test.title, test])) };
}

it('fails a test that reaches the network, even when it catches the error, and hides Supabase variables', () => {
  const cacheDirectory = mkdtempSync(path.join(tmpdir(), 'jest-network-guard-'));
  let probe;
  try {
    probe = runProbe(cacheDirectory);
  } finally {
    rmSync(cacheDirectory, { recursive: true, force: true });
  }
  const { file, byTitle } = probe;
  const message = (title) => byTitle[title].failureMessages.join('\n');

  expect(byTitle['catches a fetch error'].status).toBe('failed');
  expect(message('catches a fetch error')).toContain('This test tried to reach the network: fetch https://probe.invalid/rest/v1/profiles');
  expect(byTitle['catches an XMLHttpRequest error, calling the setup a client does first'].status).toBe('failed');
  expect(message('catches an XMLHttpRequest error, calling the setup a client does first')).toContain(
    'XMLHttpRequest GET https://probe.invalid/auth/v1/user'
  );
  expect(byTitle['catches a WebSocket error'].status).toBe('failed');
  expect(message('catches a WebSocket error')).toContain('WebSocket wss://probe.invalid/realtime');
  expect(byTitle['makes no request'].status).toBe('passed');
  expect(byTitle['sees no Supabase variables'].status).toBe('passed');
  expect(file.message).toContain('https://probe.invalid/late');
}, 60000);
