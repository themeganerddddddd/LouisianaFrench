import { describe, expect, it } from '@jest/globals';
import { act, fireEvent, render, screen } from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { createAccountConnector, type AccountClient } from '../../../account/accountConnector';
import { initialView, reduce, type AccountView } from '../../../account/accountMachine';
import { useAccountMachine } from '../../../account/useAccountMachine';
import { accentFor } from '../../../theme/languageAccent';
import { AccountModal } from '../AccountModal';

const NOTICE = 'Your new password was saved. Sign in with it.';
const USER = { id: 'learner-1', email: 'ada@example.com' };
const SAME_PASSWORD = { data: { user: null }, error: { code: 'same_password', message: 'New password should be different.' } };
const TINT = { cajun: { fill: '#EEF4FB', border: '#BED4EF' }, kreole: { fill: '#EBF5F1', border: '#B5DAC9' } };

// A save and a local sign-out the test settles by hand, so the timing is the real one.
function rig(language: 'cajun' | 'kreole') {
  const saves: ((value: unknown) => void)[] = [];
  const signOuts: (() => void)[] = [];
  let holdSignOuts = false;
  const client = {
    auth: {
      updateUser: () => new Promise((resolve) => { saves.push(resolve); }),
      signOut: () => new Promise((resolve) => {
        const end = () => resolve({ error: null });
        if (holdSignOuts) signOuts.push(end);
        else end();
      }),
      signInWithPassword: async () => ({ data: { session: null }, error: { message: 'missing' } })
    }
  } as unknown as AccountClient;
  const connector = createAccountConnector({ client, redirectTo: 'app://auth/callback', timeoutMs: 20 });
  const slot: { dispatch?: ReturnType<typeof useAccountMachine>['dispatch'] } = {};
  function Host() {
    const { view, dispatch } = useAccountMachine(connector, null);
    slot.dispatch = dispatch;
    return <AccountModal visible view={view} dispatch={dispatch} accentColor={accentFor(language)} onClose={() => {}} />;
  }
  render(<Host />);
  const send = (run: () => void, waitMs = 0) => act(async () => {
    run();
    await new Promise((resolve) => setTimeout(resolve, waitMs));
  });
  const dispatch: NonNullable<typeof slot.dispatch> = (event) => slot.dispatch?.(event);
  const saveNewPassword = () => send(() => {
    dispatch({ type: 'recoveryLinkOpened' });
    dispatch({ type: 'edited', field: 'password', value: 'new-password' });
    dispatch({ type: 'submitted' });
  }, 40);
  return { saves, signOuts, hold: () => { holdSignOuts = true; }, send, dispatch, saveNewPassword };
}

describe.each(['cajun', 'kreole'] as const)('Sign in after a late password save, in the %s accent', (language) => {
  it('says the password was saved when the late success lands while the learner waits', async () => {
    const { saves, send, saveNewPassword } = rig(language);
    await saveNewPassword();
    expect(screen.getByText('The network failed. Try again.')).toBeOnTheScreen();

    await send(() => saves[0]({ data: { user: USER }, error: null }));
    expect(screen.getByTestId('account-forgot')).toBeOnTheScreen();
    expect(screen.getByText(NOTICE)).toBeOnTheScreen();
  });

  it('draws the message as a calm tinted callout above the fields, not as an error', async () => {
    const { saves, send, saveNewPassword } = rig(language);
    await saveNewPassword();
    await send(() => saves[0]({ data: { user: USER }, error: null }));

    const callout = screen.getByTestId('account-notice');
    expect(StyleSheet.flatten(callout.props.style)).toMatchObject({ backgroundColor: TINT[language].fill, borderColor: TINT[language].border });
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('says it after a retry that fails once the late save signed the session out', async () => {
    const { saves, send, saveNewPassword, dispatch } = rig(language);
    await saveNewPassword();
    await send(() => dispatch({ type: 'submitted' }));
    await send(() => saves[0]({ data: { user: USER }, error: null }));
    expect(screen.queryByText(NOTICE)).toBeNull();

    await send(() => saves[1](SAME_PASSWORD));
    expect(screen.getByText(NOTICE)).toBeOnTheScreen();
  });

  it('says it after a retry that succeeds once the late save signed the session out', async () => {
    const { saves, send, saveNewPassword, dispatch } = rig(language);
    await saveNewPassword();
    await send(() => dispatch({ type: 'submitted' }));
    await send(() => saves[0]({ data: { user: USER }, error: null }));

    await send(() => saves[1]({ data: { user: USER }, error: null }));
    expect(screen.getByText(NOTICE)).toBeOnTheScreen();
  });

  it('says it after a retry that started while the late save was still signing out and succeeds', async () => {
    const { saves, signOuts, hold, send, saveNewPassword, dispatch } = rig(language);
    hold();
    await saveNewPassword();
    await send(() => saves[0]({ data: { user: USER }, error: null }));
    await send(() => dispatch({ type: 'submitted' }));
    await send(() => signOuts.splice(0).forEach((end) => end()));
    await send(() => saves[1]({ data: { user: USER }, error: null }));
    await send(() => signOuts.splice(0).forEach((end) => end()), 0);

    expect(screen.getByTestId('account-forgot')).toBeOnTheScreen();
    expect(screen.getByText(NOTICE)).toBeOnTheScreen();
  });

  it('leaves the message off a Sign in opened any other way', async () => {
    const { send, dispatch } = rig(language);
    expect(screen.queryByText(NOTICE)).toBeNull();

    await send(() => dispatch({ type: 'navigated', to: 'forgot' }));
    await send(() => dispatch({ type: 'navigated', to: 'signIn' }));
    expect(screen.queryByText(NOTICE)).toBeNull();

    await send(() => dispatch({ type: 'recoveryLinkOpened' }));
    await send(() => dispatch({ type: 'opened', identity: null }));
    expect(screen.getByTestId('account-forgot')).toBeOnTheScreen();
    expect(screen.queryByText(NOTICE)).toBeNull();
  });

  it('keeps the message until the learner leaves Sign in', async () => {
    const { saves, send, saveNewPassword } = rig(language);
    await saveNewPassword();
    await send(() => saves[0]({ data: { user: USER }, error: null }));
    fireEvent.changeText(screen.getByTestId('account-email'), 'ada@example.com');
    expect(screen.getByText(NOTICE)).toBeOnTheScreen();

    fireEvent.press(screen.getByTestId('account-create'));
    fireEvent.press(screen.getByTestId('account-create-back'));
    expect(screen.queryByText(NOTICE)).toBeNull();
  });
});

describe('the late-save notice in the machine', () => {
  const settling: AccountView = { kind: 'setNewPassword', password: 'new-password', submit: { status: 'submitting' } };
  const failedView: AccountView = { kind: 'setNewPassword', password: 'new-password', submit: { status: 'failed', failure: 'network' } };

  it('opens Sign in with the notice after a late save, from idle or from a retry', () => {
    const late = { type: 'opened', identity: null, passwordSaved: true } as const;
    const expected = { kind: 'signIn', email: '', password: '', submit: { status: 'editing' }, notice: 'passwordSaved' };
    expect(reduce(failedView, late)).toEqual(expected);
    const waiting = reduce(settling, late);
    expect(waiting).toMatchObject({ kind: 'setNewPassword', submit: { status: 'submitting' } });
    expect(reduce(waiting, { type: 'authSettled', result: { ok: false, failure: 'unknown' } })).toEqual(expected);
  });

  it('opens a plain Sign in for an ordinary sign-out', () => {
    expect(reduce(failedView, { type: 'opened', identity: null })).toEqual(initialView(null));
    const waiting = reduce(settling, { type: 'opened', identity: null });
    expect(reduce(waiting, { type: 'authSettled', result: { ok: false, failure: 'unknown' } })).toEqual(initialView(null));
  });
});
