import { describe, expect, it } from '@jest/globals';

import {
  canDismiss,
  effectFor,
  reduce,
  usernameSaveBlocked,
  type AccountEvent,
  type AccountView,
  type Identity
} from '../accountMachine';

const named: Identity = { id: 'learner-1', email: 'ada@example.com', username: 'Elise', provider: 'email' };
const unnamed: Identity = { ...named, username: null };

function step(view: AccountView, event: AccountEvent) {
  const next = reduce(view, event);
  return { next, effect: effectFor(view, next) };
}

const open = reduce({ kind: 'signedIn', identity: named, signingOut: false }, { type: 'usernameEntryChosen' });

describe('change username', () => {
  it('opens change mode from Signed in with the current name as the draft', () => {
    expect(open).toEqual({
      kind: 'username', identity: named, draft: 'Elise', mode: 'change',
      availability: { status: 'unchecked' }, submit: { status: 'editing' }
    });
  });

  it('opens first mode with an empty draft when there is no username', () => {
    expect(reduce({ kind: 'signedIn', identity: unnamed, signingOut: false }, { type: 'usernameEntryChosen' })).toMatchObject({
      kind: 'username', identity: unnamed, draft: '', mode: 'first'
    });
  });

  it('ignores the entry while signing out and from other views', () => {
    const out: AccountView = { kind: 'signedIn', identity: named, signingOut: true };
    expect(reduce(out, { type: 'usernameEntryChosen' })).toBe(out);
    const inbox: AccountView = { kind: 'inbox', reason: 'passwordReset', email: 'ada@example.com' };
    expect(reduce(inbox, { type: 'usernameEntryChosen' })).toBe(inbox);
  });

  it('blocks Save and the RPC for a byte-identical draft', () => {
    expect(usernameSaveBlocked(open)).toBe(true);
    expect(step(open, { type: 'usernameSaved' })).toEqual({ next: open, effect: null });
  });

  it('keeps Save enabled for a re-cased draft once it reads current, and calls the RPC', () => {
    const edited = step(open, { type: 'usernameEdited', value: 'élise' });
    expect(edited.effect).toEqual({ run: 'checkUsername', value: 'élise' });
    const current = reduce(edited.next, { type: 'usernameChecked', value: 'élise', result: { status: 'current' } });
    expect(usernameSaveBlocked(current)).toBe(false);
    expect(step(current, { type: 'usernameSaved' }).effect).toEqual({ run: 'setUsername', name: 'élise' });
  });

  it('cancels back to Signed in with the identity unchanged', () => {
    expect(reduce(open, { type: 'usernameSkipped' })).toEqual({ kind: 'signedIn', identity: named, signingOut: false });
  });

  const saving: AccountView = { ...(open as Extract<AccountView, { kind: 'username' }>), draft: 'Céline', submit: { status: 'submitting' } };
  const renamed = { ...named, username: 'Céline' };
  const saved: AccountView = { kind: 'usernameSaved', identity: renamed };

  it('shows Username saved with the new name after a change-mode save, with no effect', () => {
    expect(step(saving, { type: 'usernameSettled', result: { ok: true, username: 'Céline' } })).toEqual({ next: saved, effect: null });
  });

  it('still goes straight to Signed in after a first-run save', () => {
    const first: AccountView = { ...(saving as Extract<AccountView, { kind: 'username' }>), identity: unnamed, mode: 'first' };
    expect(reduce(first, { type: 'usernameSettled', result: { ok: true, username: 'Céline' } })).toEqual({
      kind: 'signedIn', identity: renamed, signingOut: false
    });
  });

  it('leaves Username saved for Signed in with the new name on opened', () => {
    expect(reduce(saved, { type: 'opened', identity: renamed })).toEqual({ kind: 'signedIn', identity: renamed, signingOut: false });
  });

  it('can be dismissed, and ignores every other event', () => {
    expect(canDismiss(saved)).toBe(true);
    const others: AccountEvent[] = [{ type: 'submitted' }, { type: 'navigated', to: 'signIn' }, { type: 'usernameSkipped' }, { type: 'signedOut' }, { type: 'usernameSaved' }];
    for (const event of others) expect(reduce(saved, event)).toBe(saved);
  });

  it('handles the app-wide link events on Username saved like on Password saved', () => {
    expect(reduce(saved, { type: 'opened', identity: null })).toMatchObject({ kind: 'signIn' });
    expect(reduce(saved, { type: 'recoveryLinkOpened' })).toMatchObject({ kind: 'setNewPassword' });
    expect(reduce(saved, { type: 'linkFailed', failure: 'unknown' })).toBe(saved);
  });
});
