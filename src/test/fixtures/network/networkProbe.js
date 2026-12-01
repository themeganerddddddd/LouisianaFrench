// Run only by src/__tests__/jestNetworkGuard.test.js, in a child Jest process.
import { expect, it } from '@jest/globals';

it('catches a fetch error', async () => {
  await fetch('https://probe.invalid/rest/v1/profiles').catch(() => undefined);
});

it('catches an XMLHttpRequest error', () => {
  try {
    const request = new XMLHttpRequest();
    request.open('GET', 'https://probe.invalid/auth/v1/user');
    request.send();
  } catch {}
});

it('makes no request', () => {});

it('sees no Supabase variables', () => {
  expect(process.env.EXPO_PUBLIC_SUPABASE_URL).toBeUndefined();
  expect(process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY).toBeUndefined();
});
