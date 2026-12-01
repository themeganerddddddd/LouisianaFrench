// Run only by src/__tests__/jestNetworkGuard.test.js, in a child Jest process.
import { afterEach, expect, it } from '@jest/globals';

it('catches a fetch error', async () => {
  await fetch('https://probe.invalid/rest/v1/profiles').catch(() => undefined);
});

it('catches an XMLHttpRequest error, calling the setup a client does first', () => {
  try {
    const request = new XMLHttpRequest();
    request.addEventListener('load', () => {});
    request.open('GET', 'https://probe.invalid/auth/v1/user');
    request.setRequestHeader('apikey', 'probe');
    request.send();
  } catch {}
});

it('catches a WebSocket error', () => {
  try {
    new WebSocket('wss://probe.invalid/realtime');
  } catch {}
});

it('makes no request', () => {});

it('sees no Supabase variables', () => {
  expect(process.env.EXPO_PUBLIC_SUPABASE_URL).toBeUndefined();
  expect(process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY).toBeUndefined();
});

// Registered after the setup file's afterEach, so after the last test this call
// lands once that hook has run and only the setup file's afterAll can catch it.
let finished = 0;
afterEach(() => {
  finished += 1;
  if (finished === 5) fetch('https://probe.invalid/late').catch(() => undefined);
});
