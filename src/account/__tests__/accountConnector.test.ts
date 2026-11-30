import { describe, expect, it, jest } from '@jest/globals';
import { act, render, renderHook } from '@testing-library/react-native';
import { createElement } from 'react';

import { createIdentityConnector } from '../../identity/connector';
import { createAccountConnector, type AccountClient } from '../accountConnector';
import { canDismiss } from '../accountMachine';
import { runAccountEffect } from '../runAccountEffects';
import { useAccountMachine } from '../useAccountMachine';

function openConnector(options: Omit<Parameters<typeof createAccountConnector>[0], 'redirectTo'> & { redirectTo?: string }) {
  return createAccountConnector({ redirectTo: REDIRECT, ...options });
}

const REDIRECT = 'com.westleysturhan.louisianafrench://auth/callback';
const GOOGLE = {
  id: 'learner-1',
  email: 'ada@example.com',
  username: null,
  provider: 'google' as const
};

describe('account connector', () => {
  it('requires the redirect address', () => {
    const options = { client: null };
    // @ts-expect-error omitting redirectTo must not compile
    const connector = createAccountConnector(options);
    expect(typeof connector.signIn).toBe('function');
  });

  it('uses error.code before the message regex', async () => {
    const connector = openConnector({
      client: client({
        signInWithPassword: async () => ({
          data: { session: null },
          error: { code: 'invalid_credentials', message: 'User already registered' }
        })
      })
    });
    expect(await connector.signIn('ada@example.com', 'nope')).toEqual({
      ok: false,
      failure: 'wrongCredentials'
    });
  });

  it('falls back to the message regex and scrubs a url', async () => {
    const taken = openConnector({
      client: client({
        signInWithPassword: async () => ({
          data: { session: null },
          error: { message: 'User already registered' }
        })
      })
    });
    expect(await taken.signIn('ada@example.com', 'nope')).toEqual({ ok: false, failure: 'emailTaken' });

    const leaked = openConnector({
      client: client({
        signInWithPassword: async () => ({
          data: { session: null },
          error: { message: `bad ${REDIRECT}?code=secret-code` }
        })
      })
    });
    const result = await leaked.signIn('ada@example.com', 'nope');
    expect(result).toEqual({ ok: false, failure: 'unknown' });
    expect(JSON.stringify(result)).not.toContain('secret-code');
    expect(JSON.stringify(result)).not.toContain(REDIRECT);
  });

  it('reads the profile username on sign-in', async () => {
    const base = client({
      signInWithPassword: async () => ({
        data: { session: { user: { id: 'learner-1', email: 'ada@example.com' } } },
        error: null
      })
    });
    const connector = openConnector({
      client: {
        ...base,
        from: () => ({
          select: () => ({
            eq: () => ({
              maybeSingle: async () => ({ data: { username: 'Céline' }, error: null })
            })
          })
        })
      }
    });
    expect(await connector.signIn('ada@example.com', 'secret')).toEqual({
      ok: true,
      profileRead: true,
      identity: { id: 'learner-1', email: 'ada@example.com', username: 'Céline', provider: 'email' }
    });
  });

  it('returns confirmSignUp when sign-up has no session and does not write a display name', async () => {
    const calls: unknown[] = [];
    const connector = openConnector({
      client: client({
        signUp: async (input: { email: string; password: string }) => {
          calls.push(input);
          return { data: { session: null, user: { id: 'learner-1' } }, error: null };
        }
      })
    });
    expect(await connector.signUp('ada@example.com', 'secret', 'Élise_1')).toEqual({
      ok: true,
      pending: 'confirmSignUp'
    });
    expect(JSON.stringify(calls)).not.toContain('display_name');
    expect(JSON.stringify(calls)).not.toContain('Élise_1');
  });

  describe('sign-up with a session', () => {
    const session = { data: { session: { user: { id: 'learner-1', email: 'ada@example.com' } } }, error: null };
    function withRpc(reply: unknown) {
      const rpc = jest.fn(async (_fn: string, _args: Record<string, unknown>) => ({ data: reply, error: null }));
      const account = client({ signUp: async () => session });
      return { rpc, connector: openConnector({ client: { ...account, rpc } }) };
    }

    it('calls set_username once and returns the saved name', async () => {
      const { rpc, connector } = withRpc({ ok: true, username: 'Élise_1' });
      const result = await connector.signUp('ada@example.com', 'secret12', 'Élise_1');
      expect(rpc).toHaveBeenCalledTimes(1);
      expect(rpc).toHaveBeenCalledWith('set_username', { proposed: 'Élise_1' });
      expect(result).toMatchObject({ ok: true, identity: { username: 'Élise_1' } });
    });

    it('reports a failed set_username on the result', async () => {
      const { connector } = withRpc({ ok: false, reason: 'taken' });
      expect(await connector.signUp('ada@example.com', 'secret12', 'Élise_1')).toMatchObject({
        ok: true, identity: { username: null }, usernameFailed: { ok: false, reason: 'taken' }
      });
    });

    it('does not call set_username without a typed name or without a session', async () => {
      const { rpc, connector } = withRpc({ ok: true, username: 'x' });
      await connector.signUp('ada@example.com', 'secret12', null);
      expect(rpc).not.toHaveBeenCalled();
      const pending = openConnector({ client: { ...client({}), rpc } });
      expect(await pending.signUp('ada@example.com', 'secret12', 'Élise_1')).toEqual({ ok: true, pending: 'confirmSignUp' });
      expect(rpc).not.toHaveBeenCalled();
    });
  });

  it('returns oauthFailed for a provider other than google and does not call Supabase', async () => {
    const calls: unknown[] = [];
    const connector = openConnector({
      client: client({
        signInWithOAuth: async (input: unknown) => {
          calls.push(input);
          return { data: { url: 'https://accounts.example' }, error: null };
        }
      }),
      openBrowser: async () => ({ url: `${REDIRECT}?code=nope` })
    });
    expect(await connector.signInWithProvider('facebook')).toEqual({ ok: false, failure: 'oauthFailed' });
    expect(calls).toEqual([]);
  });

  it('exchanges a Google return that also says recovery', async () => {
    const calls: { method: string; code?: string }[] = [];
    const connector = openConnector({
      client: client({
        signInWithOAuth: async () => {
          calls.push({ method: 'oauth' });
          return { data: { url: 'https://accounts.example' }, error: null };
        },
        exchangeCodeForSession: async (code: string) => {
          calls.push({ method: 'exchange', code });
          return {
            data: { session: { user: { id: 'learner-1', email: 'ada@example.com' } } },
            error: null
          };
        }
      }),
      openBrowser: async () => ({ url: `${REDIRECT}?code=google-code&type=recovery` })
    });
    expect(await connector.signInWithProvider('google')).toEqual({
      ok: true,
      profileRead: false,
      identity: {
        id: 'learner-1',
        email: 'ada@example.com',
        username: null,
        provider: 'google'
      }
    });
    expect(calls).toEqual([
      { method: 'oauth' },
      { method: 'exchange', code: 'google-code' }
    ]);
  });

  it('returns a Google identity and cancels a closed or failed browser', async () => {
    const calls: { method: string; provider?: string; code?: string }[] = [];
    const connector = openConnector({
      client: client({
        signInWithOAuth: async (input: { provider: string; options: { redirectTo: string; skipBrowserRedirect: boolean } }) => {
          calls.push({ method: 'oauth', provider: input.provider });
          expect(input.options).toEqual({ redirectTo: REDIRECT, skipBrowserRedirect: true });
          return { data: { url: 'https://accounts.example' }, error: null };
        },
        exchangeCodeForSession: async (code: string) => {
          calls.push({ method: 'exchange', code });
          return {
            data: { session: { user: { id: 'learner-1', email: 'ada@example.com' } } },
            error: null
          };
        }
      }),
      openBrowser: async () => ({ url: `${REDIRECT}?code=good-code` })
    });
    expect(await connector.signInWithProvider('google')).toEqual({ ok: true, profileRead: false, identity: GOOGLE });
    expect(JSON.stringify(calls)).not.toContain('displayName');

    const closed = openConnector({
      client: client({
        signInWithOAuth: async () => ({ data: { url: 'https://accounts.example' }, error: null })
      }),
      openBrowser: async () => null
    });
    expect(await closed.signInWithProvider('google')).toEqual({ ok: false, failure: 'oauthCancelled' });

    const denied = openConnector({
      client: client({
        signInWithOAuth: async () => ({ data: { url: 'https://accounts.example' }, error: null })
      }),
      openBrowser: async () => ({ url: `${REDIRECT}?error=access_denied&error_description=secret-code` })
    });
    const failed = await denied.signInWithProvider('google');
    expect(failed).toEqual({ ok: false, failure: 'oauthFailed' });
    expect(JSON.stringify(failed)).not.toContain('secret-code');
    expect(JSON.stringify(failed)).not.toContain(REDIRECT);
  });

  it('exchanges only the newer Google attempt', async () => {
    let finishFirst: (value: { url: string }) => void = () => {};
    const calls: { method: string; code?: string }[] = [];
    const browsers = [
      () => new Promise<{ url: string }>((resolve) => {
        finishFirst = resolve;
      }),
      async () => ({ url: `${REDIRECT}?code=second-code` })
    ];
    const connector = openConnector({
      client: client({
        signInWithOAuth: async () => {
          calls.push({ method: 'oauth' });
          return { data: { url: 'https://accounts.example' }, error: null };
        },
        exchangeCodeForSession: async (code: string) => {
          calls.push({ method: 'exchange', code });
          return {
            data: { session: { user: { id: 'learner-1', email: 'ada@example.com' } } },
            error: null
          };
        }
      }),
      openBrowser: () => {
        const next = browsers.shift();
        if (!next) return Promise.resolve(null);
        return next();
      }
    });
    const first = connector.signInWithProvider('google');
    await new Promise((resolve) => setTimeout(resolve, 0));
    const second = await connector.signInWithProvider('google');
    finishFirst({ url: `${REDIRECT}?code=first-code` });
    await first;
    expect(second).toEqual({ ok: true, profileRead: false, identity: GOOGLE });
    expect(calls.filter((call) => call.method === 'exchange')).toEqual([
      { method: 'exchange', code: 'second-code' }
    ]);
  });

  it('maps a Google invalid_grant to oauthFailed and keeps a network error', async () => {
    const expired = openConnector({
      client: client({
        signInWithOAuth: async () => ({ data: { url: 'https://accounts.example' }, error: null }),
        exchangeCodeForSession: async () => ({
          data: { session: null },
          error: { code: 'invalid_grant', message: 'code expired' }
        })
      }),
      openBrowser: async () => ({ url: `${REDIRECT}?code=expired` })
    });
    expect(await expired.signInWithProvider('google')).toEqual({ ok: false, failure: 'oauthFailed' });

    const offline = openConnector({
      client: client({
        signInWithOAuth: async () => ({ data: { url: 'https://accounts.example' }, error: null }),
        exchangeCodeForSession: async () => ({
          data: { session: null },
          error: { message: 'Network request failed' }
        })
      }),
      openBrowser: async () => ({ url: `${REDIRECT}?code=offline` })
    });
    expect(await offline.signInWithProvider('google')).toEqual({ ok: false, failure: 'network' });
  });

  it('times out a slow Google sign-in request as network', async () => {
    const connector = openConnector({
      client: client({
        signInWithOAuth: () => new Promise(() => {})
      }),
      openBrowser: () => new Promise(() => {}),
      timeoutMs: 20
    });
    const result = await Promise.race([
      connector.signInWithProvider('google'),
      new Promise((resolve) => setTimeout(() => resolve('waiting'), 80))
    ]);
    expect(result).toEqual({ ok: false, failure: 'network' });
  });

  it('does not time the learner out while Google is open in the browser', async () => {
    const connector = openConnector({
      client: client({
        signInWithOAuth: async () => ({ data: { url: 'https://accounts.example' }, error: null }),
        exchangeCodeForSession: async () => ({
          data: { session: { user: { id: 'learner-1', email: 'ada@example.com' } } },
          error: null
        })
      }),
      openBrowser: () => new Promise((resolve) => {
        setTimeout(() => resolve({ url: `${REDIRECT}?code=slow` }), 60);
      }),
      timeoutMs: 20
    });
    const events: unknown[] = [];
    await runAccountEffect(
      { run: 'signInWithProvider', provider: 'google' },
      connector,
      (event) => events.push(event),
      20
    );
    expect(events).toEqual([{ type: 'authSettled', result: { ok: true, profileRead: false, identity: GOOGLE } }]);
  });

  it('times out the code exchange and signs out if that exchange later succeeds', async () => {
    let release: (value: { data: { session: { user: { id: string; email: string } } }; error: null }) => void = () => {};
    const signOuts: unknown[] = [];
    const connector = openConnector({
      client: client({
        signInWithOAuth: async () => ({ data: { url: 'https://accounts.example' }, error: null }),
        exchangeCodeForSession: () => new Promise((resolve) => {
          release = resolve;
        }),
        signOut: async (input: { scope: string }) => {
          signOuts.push(input);
          return { error: null };
        }
      }),
      openBrowser: async () => ({ url: `${REDIRECT}?code=late` }),
      timeoutMs: 20
    });
    const pending = connector.signInWithProvider('google');
    const result = await Promise.race([
      pending,
      new Promise((resolve) => setTimeout(() => resolve('waiting'), 80))
    ]);
    release({ data: { session: { user: { id: 'learner-1', email: 'ada@example.com' } } }, error: null });
    expect(result).toEqual({ ok: false, failure: 'network' });
    await pending;
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(signOuts).toEqual([{ scope: 'local' }]);
  });

  it('does not sign out a late Google exchange after a newer attempt succeeds', async () => {
    let releaseFirst: (value: { data: { session: { user: { id: string; email: string } } }; error: null }) => void = () => {};
    let exchanges = 0;
    const signOuts: unknown[] = [];
    const session = { data: { session: { user: { id: 'learner-1', email: 'ada@example.com' } } }, error: null };
    const connector = openConnector({
      client: client({
        signInWithOAuth: async () => ({ data: { url: 'https://accounts.example' }, error: null }),
        exchangeCodeForSession: () => {
          exchanges += 1;
          if (exchanges === 1) return new Promise((resolve) => { releaseFirst = resolve; });
          return Promise.resolve(session);
        },
        signOut: async (input: { scope: string }) => {
          signOuts.push(input);
          return { error: null };
        }
      }),
      openBrowser: async () => ({ url: `${REDIRECT}?code=retry` }),
      timeoutMs: 20
    });
    const first = connector.signInWithProvider('google');
    const firstResult = await Promise.race([
      first,
      new Promise((resolve) => setTimeout(() => resolve('waiting'), 80))
    ]);
    const second = await connector.signInWithProvider('google');
    releaseFirst(session);
    await first;
    expect(firstResult).toEqual({ ok: false, failure: 'network' });
    expect(second).toEqual({ ok: true, profileRead: false, identity: GOOGLE });
    expect(signOuts).toEqual([]);
  });

  it('opens a recovery link only after the code exchange succeeds', async () => {
    const calls: string[] = [];
    const failed = openConnector({
      client: client({
        exchangeCodeForSession: async (code: string) => {
          calls.push(code);
          return { data: { session: null }, error: { message: 'bad code' } };
        }
      })
    });
    expect(await failed.consumeAuthUrl(`${REDIRECT}?code=crafted&type=recovery`)).toEqual({
      type: 'linkFailed',
      failure: 'unknown'
    });
    expect(calls).toEqual(['crafted']);

    const recovered = openConnector({
      client: client({
        exchangeCodeForSession: async (code: string) => {
          calls.push(code);
          return {
            data: { session: { user: { id: 'learner-1', email: 'ada@example.com' } } },
            error: null
          };
        }
      })
    });
    expect(await recovered.consumeAuthUrl(`${REDIRECT}#code=frag&type=recovery`)).toEqual({
      type: 'recoveryLinkOpened'
    });
  });

  const SESSION_USER = { id: 'learner-1', email: 'ada@example.com' };
  const exchangeOk = async () => ({ data: { session: { user: SESSION_USER } }, error: null });

  it('opens the modal for a confirmed link after the exchange succeeds', async () => {
    const connector = openConnector({ client: client({ exchangeCodeForSession: exchangeOk }) });
    expect(await connector.consumeAuthUrl(`${REDIRECT}?code=abc&type=signup`)).toEqual({
      type: 'opened',
      profileRead: false,
      identity: { id: 'learner-1', email: 'ada@example.com', username: null, provider: 'email' }
    });
  });

  it('opens the modal for an oauth link when no oauth attempt is in flight', async () => {
    const connector = openConnector({ client: client({ exchangeCodeForSession: exchangeOk }) });
    expect(await connector.consumeAuthUrl(`${REDIRECT}?code=abc`)).toEqual({
      type: 'opened',
      profileRead: false,
      identity: { id: 'learner-1', email: 'ada@example.com', username: null, provider: 'google' }
    });
  });

  it('ignores an oauth link while an oauth attempt is in flight', async () => {
    const exchanged: string[] = [];
    let consume: (url: string) => Promise<unknown> = async () => 'unset';
    const connector = openConnector({
      client: client({
        signInWithOAuth: async () => ({ data: { url: 'https://accounts.example' }, error: null }),
        exchangeCodeForSession: async (code: string) => {
          exchanged.push(code);
          return exchangeOk();
        }
      }),
      openBrowser: async () => {
        expect(await consume(`${REDIRECT}?code=bare`)).toBeNull();
        return { url: `${REDIRECT}?code=from-google` };
      }
    });
    consume = (url) => connector.consumeAuthUrl(url);
    await connector.signInWithProvider('google');
    expect(exchanged).toEqual(['from-google']);
  });

  it('reports linkFailed when a confirmed or oauth exchange fails', async () => {
    const connector = openConnector({
      client: client({
        exchangeCodeForSession: async () => ({ data: { session: null }, error: { message: 'bad code' } })
      })
    });
    for (const url of [`${REDIRECT}?code=a&type=signup`, `${REDIRECT}?code=a`]) {
      expect(await connector.consumeAuthUrl(url)).toEqual({ type: 'linkFailed', failure: 'unknown' });
    }
  });

  it('announces the session identity when a recovery link opens', async () => {
    const heard: unknown[] = [];
    const connector = openConnector({ client: client({ exchangeCodeForSession: exchangeOk }), onIdentity: (next) => heard.push(next) });
    expect(await connector.consumeAuthUrl(`${REDIRECT}?code=abc&type=recovery`)).toEqual({ type: 'recoveryLinkOpened' });
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(heard).toEqual([{ id: 'learner-1', email: 'ada@example.com', username: null, provider: 'email' }]);
  });

  it('opens a recovery link without waiting for a stalled profile read', async () => {
    const heard: unknown[] = [];
    const connector = openConnector({
      client: profileClient(() => new Promise(() => {}), { exchangeCodeForSession: exchangeOk }),
      onIdentity: (next) => heard.push(next)
    });
    const opened = connector.consumeAuthUrl(`${REDIRECT}?code=abc&type=recovery`);
    const first = await Promise.race([opened, new Promise((resolve) => setTimeout(() => resolve('stalled'), 50))]);
    expect(first).toEqual({ type: 'recoveryLinkOpened' });
    expect(heard).toEqual([]);
  });

  describe('email link late success', () => {
    function lateLink() {
      const signOuts: unknown[] = [];
      const heard: unknown[] = [];
      let releaseFirst: (value: unknown) => void = () => {};
      let calls = 0;
      const connector = openConnector({
        timeoutMs: 20,
        onIdentity: (next) => heard.push(next),
        client: client({
          exchangeCodeForSession: () => {
            calls += 1;
            if (calls === 1) return new Promise((resolve) => { releaseFirst = resolve; });
            return exchangeOk();
          },
          signOut: async (input: unknown) => {
            signOuts.push(input);
            return { error: null };
          }
        })
      });
      return { connector, signOuts, heard, release: () => releaseFirst({ data: { session: { user: SESSION_USER } }, error: null }) };
    }
    const URL = `${REDIRECT}?code=abc&type=signup`;

    it('signs out locally and announces a guest when the exchange succeeds late', async () => {
      const { connector, signOuts, heard, release } = lateLink();
      expect(await connector.consumeAuthUrl(URL)).toEqual({ type: 'linkFailed', failure: 'network' });
      release();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(signOuts).toEqual([{ scope: 'local' }]);
      expect(heard).toEqual([null]);
    });

    it('keeps the session when a newer link succeeded first', async () => {
      const { connector, signOuts, release } = lateLink();
      expect(await connector.consumeAuthUrl(URL)).toEqual({ type: 'linkFailed', failure: 'network' });
      expect(await connector.consumeAuthUrl(URL)).toMatchObject({ type: 'opened' });
      release();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(signOuts).toEqual([]);
    });
  });

  it('signOut announces a guest even when the local sign-out rejects', async () => {
    const heard: unknown[] = [];
    const connector = openConnector({
      client: client({ signOut: async () => { throw new Error('offline'); } }),
      onIdentity: (next) => heard.push(next)
    });
    await expect(connector.signOut()).resolves.toBeUndefined();
    expect(heard).toEqual([null]);
  });

  describe('updatePassword settling', () => {
    function lateUpdate() {
      const signOuts: unknown[] = [];
      let releaseFirst: (value: unknown) => void = () => {};
      let calls = 0;
      const connector = openConnector({
        timeoutMs: 20,
        client: client({
          updateUser: () => {
            calls += 1;
            if (calls === 1) return new Promise((resolve) => { releaseFirst = resolve; });
            return Promise.resolve({ data: { user: SESSION_USER }, error: null });
          },
          signOut: async (input: unknown) => {
            signOuts.push(input);
            return { error: null };
          }
        })
      });
      return { connector, signOuts, release: () => releaseFirst({ data: { user: SESSION_USER }, error: null }) };
    }

    it('signs out locally when a late success follows a timeout', async () => {
      const { connector, signOuts, release } = lateUpdate();
      expect(await connector.updatePassword('new-password')).toEqual({ ok: false, failure: 'network' });
      release();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(signOuts).toEqual([{ scope: 'local' }]);
    });

    it('keeps the session when a newer attempt succeeded before the late success', async () => {
      const { connector, signOuts, release } = lateUpdate();
      expect(await connector.updatePassword('new-password')).toEqual({ ok: false, failure: 'network' });
      expect(await connector.updatePassword('new-password')).toMatchObject({ ok: true });
      release();
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(signOuts).toEqual([]);
    });
  });

  it('leaves set-new-password when a late recovery save signs the session out', async () => {
    const signOuts: unknown[] = [];
    let releaseFirst: (value: unknown) => void = () => {};
    let calls = 0;
    const connector = openConnector({
      timeoutMs: 20,
      client: client({
        updateUser: () => {
          calls += 1;
          if (calls === 1) return new Promise((resolve) => { releaseFirst = resolve; });
          return Promise.resolve({ data: { user: null }, error: { message: 'Auth session missing!' } });
        },
        signOut: async (input: unknown) => {
          signOuts.push(input);
          return { error: null };
        }
      })
    });
    const slot: {
      view?: ReturnType<typeof useAccountMachine>['view'];
      dispatch?: ReturnType<typeof useAccountMachine>['dispatch'];
    } = {};
    function Screen() {
      const machine = useAccountMachine(connector, null);
      slot.view = machine.view;
      slot.dispatch = machine.dispatch;
      return null;
    }
    render(createElement(Screen));
    const dispatch = slot.dispatch;
    if (!dispatch) throw new Error('the screen did not render');
    await act(async () => {
      dispatch({ type: 'recoveryLinkOpened' });
      dispatch({ type: 'edited', field: 'password', value: 'new-password' });
      dispatch({ type: 'submitted' });
      await new Promise((resolve) => setTimeout(resolve, 40));
    });
    const timedOut = slot.view;
    if (!timedOut || timedOut.kind !== 'setNewPassword') throw new Error('recovery did not reach set-new-password');
    expect(timedOut.submit).toEqual({ status: 'failed', failure: 'network' });
    expect(canDismiss(timedOut)).toBe(false);

    await act(async () => {
      releaseFirst({ data: { user: SESSION_USER }, error: null });
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    const retry = await connector.updatePassword('new-password');
    const settled = slot.view;
    if (!settled) throw new Error('the screen disappeared');
    expect(signOuts).toEqual([{ scope: 'local' }]);
    expect({
      kind: settled.kind,
      dismiss: canDismiss(settled),
      retryOk: retry.ok
    }).toEqual({ kind: 'signIn', dismiss: true, retryOk: false });
  });

  // Stores sessions as supabase-js does: a save copies the stored session when it starts and writes
  // that copy back when it succeeds, an exchange stores a new session, and a sign-out clears it.
  function storedSession(token: string | null, { holdSignOuts = false } = {}) {
    type Stored = { access_token: string; user: typeof SESSION_USER } | null;
    let stored: Stored = token ? { access_token: token, user: SESSION_USER } : null;
    const writes: (string | null)[] = [];
    const store = (next: Stored) => {
      stored = next;
      writes.push(next?.access_token ?? null);
    };
    const saves: (() => void)[] = [];
    const exchanges: (() => void)[] = [];
    const signOuts: (() => void)[] = [];
    const fake = client({
      getSession: async () => ({ data: { session: stored } }),
      updateUser: () => {
        const read = stored;
        return new Promise((resolve) => saves.push(() => {
          store(read);
          resolve({ data: { user: SESSION_USER }, error: null });
        }));
      },
      exchangeCodeForSession: (code: string) => new Promise((resolve) => exchanges.push(() => {
        store({ access_token: code, user: SESSION_USER });
        resolve({ data: { session: { user: SESSION_USER } }, error: null });
      })),
      signOut: () => new Promise((resolve) => {
        const end = () => {
          store(null);
          resolve({ error: null });
        };
        if (holdSignOuts) signOuts.push(end);
        else end();
      })
    });
    return { client: fake, saves, exchanges, signOuts, writes, stored: () => stored?.access_token ?? null };
  }

  describe('a late sign-out while a set-new-password retry is saving', () => {
    // The retry read the session before the sign-out, so the server answers it, not supabase-js.
    const SAME_PASSWORD = {
      data: { user: null },
      error: { code: 'same_password', message: 'New password should be different from the old password.' }
    };

    async function lateSignOutDuringRetry() {
      const signOuts: unknown[] = [];
      const signIns: unknown[] = [];
      const saves: ((value: unknown) => void)[] = [];
      const connector = openConnector({
        timeoutMs: 20,
        client: client({
          updateUser: () => new Promise((resolve) => { saves.push(resolve); }),
          signInWithPassword: async (input: unknown) => {
            signIns.push(input);
            return { data: { session: { user: SESSION_USER } }, error: null };
          },
          signOut: async (input: unknown) => {
            signOuts.push(input);
            return { error: null };
          }
        })
      });
      const slot: { view?: ReturnType<typeof useAccountMachine>['view']; dispatch?: ReturnType<typeof useAccountMachine>['dispatch'] } = {};
      function Screen() {
        const machine = useAccountMachine(connector, null);
        slot.view = machine.view;
        slot.dispatch = machine.dispatch;
        return null;
      }
      render(createElement(Screen));
      const dispatch = slot.dispatch;
      if (!dispatch) throw new Error('the screen did not render');
      async function step(run: () => void, waitMs = 0) {
        await act(async () => {
          run();
          await new Promise((resolve) => setTimeout(resolve, waitMs));
        });
      }
      function view() {
        if (!slot.view) throw new Error('the screen disappeared');
        return slot.view;
      }
      await step(() => {
        dispatch({ type: 'recoveryLinkOpened' });
        dispatch({ type: 'edited', field: 'password', value: 'new-password' });
        dispatch({ type: 'submitted' });
      }, 40);
      await step(() => dispatch({ type: 'submitted' }));
      await step(() => saves[0]({ data: { user: SESSION_USER }, error: null }));
      expect(signOuts).toEqual([{ scope: 'local' }]);
      return { dispatch, step, view, settleRetry: saves[1], signIns };
    }

    it('keeps the spinner, then opens a dismissible sign in when the retry fails', async () => {
      const { step, view, settleRetry } = await lateSignOutDuringRetry();
      expect(view()).toMatchObject({ kind: 'setNewPassword', submit: { status: 'submitting' } });

      await step(() => settleRetry(SAME_PASSWORD));
      expect({ kind: view().kind, dismiss: canDismiss(view()) }).toEqual({ kind: 'signIn', dismiss: true });
    });

    it('keeps the spinner, then opens a dismissible sign in when the retry succeeds', async () => {
      const { step, view, settleRetry } = await lateSignOutDuringRetry();
      expect(view()).toMatchObject({ kind: 'setNewPassword', submit: { status: 'submitting' } });

      await step(() => settleRetry({ data: { user: SESSION_USER }, error: null }));
      expect({ kind: view().kind, dismiss: canDismiss(view()) }).toEqual({ kind: 'signIn', dismiss: true });
    });

    it('lets a new sign in start only after the retry settles, so the retry cannot fail it', async () => {
      const { dispatch, step, view, settleRetry, signIns } = await lateSignOutDuringRetry();
      const signIn = () => {
        dispatch({ type: 'navigated', to: 'signIn' });
        dispatch({ type: 'edited', field: 'email', value: 'ada@example.com' });
        dispatch({ type: 'edited', field: 'password', value: 'new-password' });
        dispatch({ type: 'submitted' });
      };
      await step(signIn);
      expect(signIns).toEqual([]);
      expect(view()).toMatchObject({ kind: 'setNewPassword', submit: { status: 'submitting' } });

      await step(() => settleRetry(SAME_PASSWORD));
      await step(signIn);
      expect(signIns).toEqual([{ email: 'ada@example.com', password: 'new-password' }]);
      expect(view()).toMatchObject({ kind: 'signedIn', identity: { id: 'learner-1' } });
    });

    it('signs out again and announces no one when the retry succeeds after the sign-out', async () => {
      jest.useFakeTimers();
      try {
        const session = storedSession('recovery');
        const identity = createIdentityConnector({ client: session.client });
        const heard: unknown[] = [];
        identity.subscribe((next: unknown) => heard.push(next));
        const { result } = renderHook(() => useAccountMachine(identity.account, null));
        const step = (run: () => void, ms = 0) => act(async () => {
          run();
          await jest.advanceTimersByTimeAsync(ms);
        });

        await step(() => {
          result.current.dispatch({ type: 'recoveryLinkOpened' });
          result.current.dispatch({ type: 'edited', field: 'password', value: 'new-password' });
          result.current.dispatch({ type: 'submitted' });
        }, 15000);
        await step(() => result.current.dispatch({ type: 'submitted' }));
        await step(() => session.saves[0]());
        await step(() => session.saves[1]());

        expect({
          announced: heard.filter((next) => next !== null),
          identity: await identity.getIdentity(),
          writes: session.writes,
          stored: session.stored(),
          view: { kind: result.current.view.kind, dismiss: canDismiss(result.current.view) }
        }).toEqual({
          announced: [],
          identity: null,
          // The late save, its sign-out, the retry saving the session it read, and the second sign-out.
          writes: ['recovery', null, 'recovery', null],
          stored: null,
          view: { kind: 'signIn', dismiss: true }
        });
      } finally {
        jest.useRealTimers();
      }
    });
  });

  it('announces a save that succeeds after a late email link signs out its own session', async () => {
    jest.useFakeTimers();
    try {
      const session = storedSession(null);
      const heard: unknown[] = [];
      const connector = openConnector({ client: session.client, onIdentity: (next) => heard.push(next) });
      const learner = { id: 'learner-1', email: 'ada@example.com', username: null, provider: 'email' };

      const recovery = connector.consumeAuthUrl(`${REDIRECT}?code=recovery&type=recovery`);
      session.exchanges[0]();
      expect(await recovery).toEqual({ type: 'recoveryLinkOpened' });
      const second = connector.consumeAuthUrl(`${REDIRECT}?code=second&type=signup`);
      await jest.advanceTimersByTimeAsync(15000);
      expect(await second).toEqual({ type: 'linkFailed', failure: 'network' });
      const save = connector.updatePassword('new-password');
      session.exchanges[1]();
      await jest.advanceTimersByTimeAsync(0);
      session.saves[0]();

      expect({ save: await save, heard, writes: session.writes, stored: session.stored() }).toEqual({
        save: { ok: true, profileRead: false, identity: learner },
        heard: [learner, null, learner],
        // The second link's late sign-out ends its own session, not the recovery session the save read.
        writes: ['recovery', 'second', null, 'recovery'],
        stored: 'recovery'
      });
    } finally {
      jest.useRealTimers();
    }
  });

  it('signs out a retry that started while a late save was still signing out', async () => {
    jest.useFakeTimers();
    try {
      const session = storedSession('recovery', { holdSignOuts: true });
      const endSignOuts = () => session.signOuts.splice(0).forEach((end) => end());
      const heard: unknown[] = [];
      const connector = openConnector({ client: session.client, onIdentity: (next) => heard.push(next) });

      const first = connector.updatePassword('new-password');
      await jest.advanceTimersByTimeAsync(15000);
      expect(await first).toEqual({ ok: false, failure: 'network' });
      session.saves[0]();
      await jest.advanceTimersByTimeAsync(0);
      const retry = connector.updatePassword('new-password');
      endSignOuts();
      await jest.advanceTimersByTimeAsync(0);
      session.saves[1]();
      await jest.advanceTimersByTimeAsync(0);
      endSignOuts();

      expect({ retry: await retry, heard, writes: session.writes, stored: session.stored() }).toEqual({
        retry: { ok: false, failure: 'unknown' },
        heard: [null, null],
        // The retry read the recovery session before the late sign-out removed it, and writes it back.
        writes: ['recovery', null, 'recovery', null],
        stored: null
      });
    } finally {
      jest.useRealTimers();
    }
  });

  it('does not read a bare code as email confirmation while Google is open', async () => {
    const calls: string[] = [];
    let consume: (url: string) => Promise<unknown> = async () => null;
    const connector = openConnector({
      client: client({
        signInWithOAuth: async () => ({ data: { url: 'https://accounts.example' }, error: null }),
        exchangeCodeForSession: async (code: string) => {
          calls.push(code);
          return {
            data: { session: { user: { id: 'learner-1', email: 'ada@example.com' } } },
            error: null
          };
        }
      }),
      openBrowser: async () => {
        expect(await consume(`${REDIRECT}?code=bare`)).toBeNull();
        return { url: `${REDIRECT}?code=from-google` };
      }
    });
    consume = (url) => connector.consumeAuthUrl(url);
    expect(await connector.signInWithProvider('google')).toEqual({ ok: true, profileRead: false, identity: GOOGLE });
    expect(calls).toEqual(['from-google']);
  });

  it('sends the reset to the redirect the caller provides', async () => {
    const calls: { redirectTo?: string }[] = [];
    const connector = openConnector({
      client: client({
        resetPasswordForEmail: async (_email: string, options: { redirectTo: string }) => {
          calls.push(options);
          return { error: null };
        }
      }),
      redirectTo: 'https://x/auth/callback'
    });
    expect(await connector.sendReset('ada@example.com')).toEqual({ ok: true, pending: 'passwordReset' });
    expect(calls[0].redirectTo).toBe('https://x/auth/callback?type=recovery');
  });

  it('sends the reset link back with type=recovery', async () => {
    const calls: { redirectTo?: string }[] = [];
    const connector = openConnector({
      client: client({
        resetPasswordForEmail: async (_email: string, options: { redirectTo: string }) => {
          calls.push(options);
          return { error: null };
        }
      })
    });
    expect(await connector.sendReset('ada@example.com')).toEqual({ ok: true, pending: 'passwordReset' });
    expect(calls[0].redirectTo).toBe(`${REDIRECT}?type=recovery`);
  });

  it('surfaces a recovery exchange that fails', async () => {
    const connector = openConnector({
      client: client({
        exchangeCodeForSession: async () => ({
          data: { session: null },
          error: { message: 'network down' }
        })
      })
    });
    expect(await connector.consumeAuthUrl(`${REDIRECT}?code=abc&type=recovery`)).toEqual({
      type: 'linkFailed',
      failure: 'network'
    });
  });

  it('surfaces a recovery exchange that hangs', async () => {
    const connector = openConnector({
      timeoutMs: 20,
      client: client({
        exchangeCodeForSession: () => new Promise(() => {})
      })
    });
    expect(await connector.consumeAuthUrl(`${REDIRECT}?code=abc&type=recovery`)).toEqual({
      type: 'linkFailed',
      failure: 'network'
    });
  }, 1000);

  it('signs out locally after delete-account accepts the access token', async () => {
    const scopes: unknown[] = [];
    const calls: { name: string; options: unknown }[] = [];
    const connector = openConnector({
      client: client({
        signOut: async (input: { scope: string }) => {
          scopes.push(input);
          throw new Error('storage');
        }
      }, {
        functions: {
          async invoke(name, options) {
            calls.push({ name, options });
            return { data: { ok: true }, error: null };
          }
        }
      })
    });
    expect(await connector.deleteAccount()).toEqual({ ok: true });
    expect(scopes).toEqual([{ scope: 'local' }]);
    expect(calls).toEqual([{
      name: 'delete-account',
      options: { method: 'POST', headers: { Authorization: 'Bearer access-token' } }
    }]);
  });

  it('maps delete-account failures and signs out locally only for notSignedIn', async () => {
    const scopes: unknown[] = [];
    const auth = {
      signOut: async () => {
        scopes.push('out');
        return { error: null };
      }
    };
    const notSignedIn = openConnector({
      client: client({
        ...auth,
        async getSession() {
          return { data: { session: null } };
        }
      })
    });
    expect(await notSignedIn.deleteAccount()).toEqual({ ok: false, failure: 'notSignedIn' });

    const unknown = openConnector({
      client: client(auth, {
        functions: {
          async invoke() {
            return {
              data: null,
              error: {
                name: 'FunctionsHttpError',
                message: 'Edge Function returned a non-2xx status code',
                context: { status: 500, json: async () => ({ ok: false, failure: 'unknown' }) }
              }
            };
          }
        }
      })
    });
    expect(await unknown.deleteAccount()).toEqual({ ok: false, failure: 'unknown' });

    const gateway = openConnector({
      client: client(auth, {
        functions: {
          async invoke() {
            return {
              data: null,
              error: {
                name: 'FunctionsHttpError',
                message: 'Edge Function returned a non-2xx status code',
                context: { status: 401, json: async () => ({ msg: 'Invalid JWT' }) }
              }
            };
          }
        }
      })
    });
    expect(await gateway.deleteAccount()).toEqual({ ok: false, failure: 'notSignedIn' });

    const offline = openConnector({
      client: client(auth, {
        functions: {
          async invoke() {
            return {
              data: null,
              error: { name: 'FunctionsFetchError', message: 'Failed to send a request to the Edge Function' }
            };
          }
        }
      })
    });
    expect(await offline.deleteAccount()).toEqual({ ok: false, failure: 'network' });
    expect(scopes).toEqual(['out', 'out']);
  });

  it('ends as guest on notSignedIn: local signOut, even if it throws, and a null announce', async () => {
    const onIdentity = jest.fn();
    const scopes: unknown[] = [];
    const expired = openConnector({
      onIdentity,
      client: client({
        async signOut(input: unknown) { scopes.push(input); throw new Error('storage'); }
      }, {
        functions: {
          async invoke() {
            return { data: null, error: { name: 'FunctionsHttpError', message: 'x', context: { status: 401, json: async () => ({ ok: false, failure: 'notSignedIn' }) } } };
          }
        }
      })
    });
    expect(await expired.deleteAccount()).toEqual({ ok: false, failure: 'notSignedIn' });
    expect(scopes).toEqual([{ scope: 'local' }]);
    expect(onIdentity).toHaveBeenCalledWith(null);
  });

  it('keeps the session on network and unknown failures', async () => {
    const onIdentity = jest.fn();
    const signOut = jest.fn(async () => ({ error: null }));
    for (const error of [
      { name: 'FunctionsFetchError', message: 'Failed to send a request to the Edge Function' },
      { name: 'FunctionsHttpError', message: 'x', context: { status: 500, json: async () => ({}) } }
    ]) {
      const connector = openConnector({
        onIdentity,
        client: client({ signOut }, { functions: { async invoke() { return { data: null, error }; } } })
      });
      await connector.deleteAccount();
    }
    expect(signOut).not.toHaveBeenCalled();
    expect(onIdentity).not.toHaveBeenCalled();
  });

  it('ends as guest when a timed-out delete succeeded late and the retry finds no session', async () => {
    let signedOut = false;
    const onIdentity = jest.fn();
    const connector = openConnector({
      onIdentity,
      client: client({
        async getSession() { return { data: { session: signedOut ? null : { access_token: 'access-token' } } }; },
        async signOut() { signedOut = true; return { error: null }; }
      }, {
        functions: {
          async invoke() {
            return { data: null, error: { name: 'FunctionsFetchError', message: 'Failed to send a request to the Edge Function' } };
          }
        }
      })
    });
    expect(await connector.deleteAccount()).toEqual({ ok: false, failure: 'network' });
    signedOut = true;
    expect(await connector.deleteAccount()).toEqual({ ok: false, failure: 'notSignedIn' });
    expect(onIdentity).toHaveBeenCalledWith(null);
  });

  it('offers the step only after a profile read that succeeded with no username', async () => {
    const empty = openConnector({
      client: profileClient(async () => ({ data: { username: null }, error: null }), {
        signInWithPassword: async () => ({
          data: { session: { user: { id: 'learner-1', email: 'ada@example.com', app_metadata: { provider: 'google' } } } },
          error: null
        })
      })
    });
    expect(await empty.signIn('ada@example.com', 'secret')).toEqual({
      ok: true,
      profileRead: true,
      identity: { id: 'learner-1', email: 'ada@example.com', username: null, provider: 'google' }
    });
  });

  it('keeps a timed-out profile read out of the username step', async () => {
    jest.useFakeTimers();
    try {
      const connector = openConnector({
        client: profileClient(() => new Promise(() => {}), {
          signInWithPassword: async () => ({
            data: { session: { user: { id: 'learner-1', email: 'ada@example.com' } } },
            error: null
          })
        })
      });
      const pending = connector.signIn('ada@example.com', 'secret');
      await jest.advanceTimersByTimeAsync(5000);
      await expect(pending).resolves.toEqual({
        ok: true,
        profileRead: false,
        identity: { id: 'learner-1', email: 'ada@example.com', username: null, provider: 'email' }
      });
    } finally {
      jest.useRealTimers();
    }
  });

  it('saves and checks a username through the same RPCs', async () => {
    const calls: unknown[] = [];
    const connector = openConnector({
      client: {
        ...client({}),
        rpc: async (fn: string, args: Record<string, unknown>) => {
          calls.push([fn, args]);
          if (fn === 'check_username') return { data: { status: 'available' }, error: null };
          return { data: { ok: false, reason: 'taken' }, error: null };
        }
      }
    });
    expect(await connector.setUsername('Ada')).toEqual({ ok: false, reason: 'taken' });
    expect(await connector.checkUsername('Ada')).toEqual({ status: 'available' });
    expect(calls).toEqual([
      ['set_username', { proposed: 'Ada' }],
      ['check_username', { candidate: 'Ada' }]
    ]);
  });

  it('calls rpc on the client, so a class method can read this', async () => {
    const seen: string[] = [];
    const base = client({});
    class BoundClient {
      rest = 'ready';
      auth = base.auth;
      functions = base.functions;
      rpc(fn: string, args: Record<string, unknown>) {
        if (this.rest !== 'ready') throw new TypeError('rpc lost its client');
        seen.push(`${this.rest}:${fn}`);
        if (fn === 'check_username') return Promise.resolve({ data: { status: 'available' }, error: null });
        return Promise.resolve({ data: { ok: true, username: args.proposed }, error: null });
      }
    }
    const connector = openConnector({ client: new BoundClient() });
    expect(await connector.setUsername('Ada')).toEqual({ ok: true, username: 'Ada' });
    expect(await connector.checkUsername('Ada')).toEqual({ status: 'available' });
    expect(seen).toEqual(['ready:set_username', 'ready:check_username']);
  });
});

function profileClient(
  maybeSingle: () => Promise<{ data: unknown; error?: { message?: string } | null }>,
  auth: Record<string, unknown>
): AccountClient {
  return {
    ...client(auth),
    from: () => ({
      select: () => ({
        eq: () => ({ maybeSingle })
      })
    })
  };
}

function client(
  auth: Record<string, unknown>,
  extra: { functions?: AccountClient['functions'] } = {}
): AccountClient {
  return {
    auth: {
      async signInWithPassword() {
        return { data: { session: null }, error: { message: 'missing' } };
      },
      async signUp() {
        return { data: { session: null }, error: null };
      },
      async resetPasswordForEmail() {
        return { error: null };
      },
      async updateUser() {
        return { data: { user: null }, error: { message: 'missing' } };
      },
      async signInWithOAuth() {
        return { data: {}, error: null };
      },
      async exchangeCodeForSession() {
        return { data: { session: null }, error: { message: 'missing' } };
      },
      async getSession() {
        return { data: { session: { access_token: 'access-token' } } };
      },
      async signOut() {
        return { error: null };
      },
      ...auth
    },
    functions: extra.functions ?? {
      async invoke() {
        return { data: { ok: true }, error: null };
      }
    }
  };
}
