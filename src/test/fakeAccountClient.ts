import type { AccountClient } from '../account/accountConnector';

// Only builds made with EXPO_PUBLIC_E2E=1 bundle this module. `npm run check:no-e2e-fake`
// fails when this marker shows up in the production export.
export const FAKE_ACCOUNT_MARKER = 'lf-e2e-fake-account-client';

type FakeAccount = { id: string; email: string; password: string; username: string | null; confirmed: boolean; provider: 'email' | 'google' };

const GOOGLE_EMAIL = 'google.learner@example.com';
// Named outcomes are chosen by the email's local part, so a walkthrough picks one by typing it.
const OFFLINE = { name: 'AuthRetryableFetchError', message: 'Network request failed' };
const SLOW_SAVE_MS = 20000;
const outcome = (email: string) => email.split('@')[0];

export function createFakeAccount() {
  let nextId = 1;
  let session: { access_token: string; user: { id: string; email: string; app_metadata: { provider: string } } } | null = null;
  const accounts = new Map<string, FakeAccount>();
  const add = (email: string, fields: Partial<FakeAccount> = {}) => {
    const created: FakeAccount = { id: `e2e-learner-${nextId++}`, email, password: '', username: null, confirmed: true, provider: 'email', ...fields };
    accounts.set(email, created);
    return created;
  };
  const signedIn = (found: FakeAccount) => {
    session = { access_token: FAKE_ACCOUNT_MARKER, user: { id: found.id, email: found.email, app_metadata: { provider: found.provider } } };
    return { data: { session, user: session.user }, error: null };
  };
  const current = () => [...accounts.values()].find((found) => found.id === session?.user.id);
  const failed = (error: { code?: string; message?: string }) => ({ data: { session: null }, error });
  add('learner@example.com', { password: 'password1', username: 'Ada_E2E' });

  const client: AccountClient = {
    auth: {
      async signInWithPassword({ email, password }) {
        if (outcome(email) === 'offline') return failed(OFFLINE);
        const found = accounts.get(email);
        if (!found || found.password !== password) return failed({ code: 'invalid_credentials' });
        if (!found.confirmed) return failed({ code: 'email_not_confirmed' });
        return signedIn(found);
      },
      async signUp({ email, password }) {
        if (outcome(email) === 'offline') return failed(OFFLINE);
        if (accounts.has(email)) return failed({ code: 'user_already_exists' });
        add(email, { password, confirmed: false });
        return { data: { session: null, user: null }, error: null };
      },
      async resetPasswordForEmail(email) {
        return { error: outcome(email) === 'offline' ? OFFLINE : null };
      },
      async updateUser({ password }) {
        const found = current();
        if (!found) return failed({ message: 'Auth session missing' });
        if (outcome(found.email) === 'slow') await new Promise((resolve) => setTimeout(resolve, SLOW_SAVE_MS));
        found.password = password;
        return { data: { user: session?.user }, error: null };
      },
      async signInWithOAuth({ options }) {
        return { data: { url: `${options.redirectTo}?code=${encodeURIComponent(GOOGLE_EMAIL)}` }, error: null };
      },
      // The code in a fake link is the email it was sent to.
      async exchangeCodeForSession(code) {
        const found = accounts.get(code) ?? add(code, { provider: code === GOOGLE_EMAIL ? 'google' : 'email' });
        found.confirmed = true;
        return signedIn(found);
      },
      async getSession() {
        return { data: { session } };
      },
      async signOut() {
        session = null;
        return { error: null };
      }
    },
    functions: {
      async invoke() {
        const found = current();
        if (!found) return { data: { ok: false, failure: 'notSignedIn' }, error: null };
        accounts.delete(found.email);
        session = null;
        return { data: { ok: true }, error: null };
      }
    },
    async rpc(fn, args) {
      const name = String(args.proposed ?? args.candidate);
      const taken = [...accounts.values()].some((found) => found.username === name && found !== current());
      if (fn === 'check_username') return { data: { status: taken ? 'taken' : 'available' }, error: null };
      const found = current();
      if (!found) return { data: null, error: { message: 'not signed in' } };
      if (taken) return { data: { ok: false, reason: 'taken' }, error: null };
      found.username = name;
      return { data: { ok: true, username: name }, error: null };
    },
    from: () => ({
      select: () => ({
        eq: (_column, id) => ({
          maybeSingle: async () => ({ data: { username: [...accounts.values()].find((found) => found.id === id)?.username ?? null } })
        })
      })
    })
  };
  return { client, openBrowser: async (url: string) => ({ url }) };
}
