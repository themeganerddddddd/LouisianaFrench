import AsyncStorage from '@react-native-async-storage/async-storage';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, useState } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { Modal, StyleSheet } from 'react-native';
import { readLearnerProgress, SEEDED_PROGRESS, resetDeviceAndSeedLearnerProgress } from '../../../test/fixtures/learnerProgress/learnerProgressOnDevice';

import type { AccountConnector } from '../../../account/accountConnector';
import type { AccountEvent, AccountView, AuthResult, Identity } from '../../../account/accountMachine';
import { useAccountMachine } from '../../../account/useAccountMachine';
import { accentFor } from '../../../theme/languageAccent';
import { AccountModal } from '../AccountModal';

const WRONG = 'That email or password is not right.';
const GOOGLE_FAILED = 'Google sign-in did not finish. Try again.';
const INBOX = 'Check that inbox. I give the same reply for every address.';

function connector(signIn: AccountConnector['signIn']): AccountConnector {
  return {
    signIn,
    signUp: async () => ({ ok: false, failure: 'unknown' }),
    sendReset: async () => ({ ok: true, pending: 'passwordReset' }),
    updatePassword: async () => ({ ok: false, failure: 'unknown' }),
    signInWithProvider: async () => ({ ok: false, failure: 'unknown' }),
    signOut: async () => {},
    deleteAccount: async () => ({ ok: false, failure: 'unknown' }),
    consumeAuthUrl: async () => null,
    setUsername: async () => ({ ok: false, reason: 'network' }),
    checkUsername: async () => ({ status: 'error' }),
    beginAttempt: () => 1,
    noteSuccess: () => {},
    orphaned: () => true,
    bind: () => {}
  };
}

function Host({ account, accent = accentFor('cajun') }: { account: AccountConnector; accent?: string }) {
  const [stable] = useState(() => account);
  const { view, dispatch } = useAccountMachine(stable, null);
  return (
    <AccountModal
      visible
      view={view}
      dispatch={dispatch}
      accentColor={accent}
      onClose={() => {}}
    />
  );
}

function sheet(view: AccountView, accent = accentFor('cajun'), onClose = () => {}) {
  return render(
    <AccountModal visible view={view} dispatch={() => {}} accentColor={accent} onClose={onClose} />
  );
}

// Light tints of the accent over white: 8% for the fill, 30% for the callout border.
const TINTS = { cajun: { hex: '#2771CB', fill: '#EEF4FB', border: '#BED4EF' }, kreole: { hex: '#08834C', fill: '#EBF5F1', border: '#B5DAC9' } };

const idle: AccountView = { kind: 'signIn', email: '', password: '', submit: { status: 'editing' } };
const oauth: AccountView = {
  kind: 'signIn',
  email: 'ada@example.com',
  password: 'secret',
  submit: { status: 'oauth', provider: 'google' }
};
const submitting: AccountView = {
  kind: 'signIn',
  email: 'ada@example.com',
  password: 'secret',
  submit: { status: 'submitting' }
};
const replacing: AccountView = { kind: 'setNewPassword', password: '', submit: { status: 'editing' } };
const learner: Identity = { id: 'learner-1', email: 'ada@example.com', username: 'Ada', provider: 'email' };
const inbox: AccountView = { kind: 'inbox', reason: 'passwordReset', email: 'ada@example.com' };
const confirmEmail: AccountView = { kind: 'inbox', reason: 'confirmSignUp', email: 'ada@example.com' };
const saved: AccountView = { kind: 'passwordSaved', identity: learner };

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe('AccountModal', () => {
  it('clears the password and shows the error under it when the password is wrong', async () => {
    const signIn = jest.fn(async (_email: string, _password: string): Promise<AuthResult> => ({
      ok: false,
      failure: 'wrongCredentials'
    }));
    render(<Host account={connector(signIn)} />);
    fireEvent.changeText(screen.getByLabelText('Email'), 'ada@example.com');
    fireEvent.changeText(screen.getByLabelText('Password'), 'secret');
    fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
    await waitFor(() => expect(screen.getByLabelText('Password').props.value).toBe(''));
    expect(screen.getByLabelText('Password').props.accessibilityHint).toBe(WRONG);
    expect(screen.getByRole('alert')).toHaveTextContent(WRONG);
    expect(signIn).toHaveBeenCalledWith('ada@example.com', 'secret');
  });

  it('calls Google sign-in once when Continue with Google is tapped twice', async () => {
    const signInWithProvider = jest.fn((_provider: string): Promise<AuthResult> => new Promise(() => {}));
    const account = connector(async () => ({ ok: false, failure: 'unknown' }));
    account.signInWithProvider = signInWithProvider;
    render(<Host account={account} />);
    const google = screen.getByRole('button', { name: 'Continue with Google' });
    fireEvent.press(google);
    fireEvent.press(google);
    await waitFor(() => expect(signInWithProvider).toHaveBeenCalledTimes(1));
    expect(signInWithProvider).toHaveBeenCalledWith('google');
  });

  it('blocks email submit, fields, and links while Google sign-in is in progress', async () => {
    const signIn = jest.fn(async (_email: string, _password: string): Promise<AuthResult> => ({
      ok: false,
      failure: 'unknown'
    }));
    const account = connector(signIn);
    account.signInWithProvider = () => new Promise(() => {});
    render(<Host account={account} />);
    fireEvent.changeText(screen.getByLabelText('Email'), 'ada@example.com');
    fireEvent.changeText(screen.getByLabelText('Password'), 'secret');
    fireEvent.press(screen.getByRole('button', { name: 'Continue with Google' }));
    await waitFor(() => expect(screen.getByTestId('account-google-spinner')).toBeOnTheScreen());
    expect(screen.getByLabelText('Email').props.editable).toBe(false);
    expect(screen.getByLabelText('Password').props.editable).toBe(false);
    expect(screen.getByRole('button', { name: 'Sign in' }).props.accessibilityState).toMatchObject({
      disabled: true
    });
    expect(screen.getByRole('link', { name: 'Forgot password?' }).props.accessibilityState).toMatchObject({
      disabled: true
    });
    fireEvent.press(screen.getByRole('button', { name: 'Sign in' }));
    fireEvent.press(screen.getByRole('link', { name: 'Forgot password?' }));
    expect(signIn).not.toHaveBeenCalled();
    expect(screen.getByLabelText('Password')).toBeOnTheScreen();
  });

  it('returns to an idle form after Google is cancelled, and shows a failure above the button', async () => {
    let release: (result: AuthResult) => void = () => {};
    const account = connector(async () => ({ ok: false, failure: 'unknown' }));
    account.signInWithProvider = () => new Promise<AuthResult>((resolve) => {
      release = resolve;
    });
    render(<Host account={account} />);
    fireEvent.press(screen.getByRole('button', { name: 'Continue with Google' }));
    await act(async () => {
      release({ ok: false, failure: 'oauthCancelled' });
    });
    expect(screen.queryByText(GOOGLE_FAILED)).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByLabelText('Email').props.editable).toBe(true);
    expect(screen.getByTestId('account-close')).toBeOnTheScreen();

    fireEvent.press(screen.getByRole('button', { name: 'Continue with Google' }));
    await act(async () => {
      release({ ok: false, failure: 'oauthFailed' });
    });
    expect(screen.getByText(GOOGLE_FAILED)).toBeOnTheScreen();
    expect(screen.getByLabelText('Email').props.editable).toBe(true);
    expect(screen.getByRole('button', { name: 'Sign in' }).props.accessibilityState.disabled).toBeFalsy();
  });

  it('hides Close whenever the sheet cannot be dismissed', () => {
    const shown = sheet(idle);
    expect(screen.getByTestId('account-close')).toBeOnTheScreen();
    expect(StyleSheet.flatten(screen.getByTestId('account-close').props.style).minHeight).toBe(44);
    shown.unmount();

    for (const view of [oauth, submitting, replacing]) {
      const hidden = sheet(view);
      expect(screen.queryByTestId('account-close')).toBeNull();
      hidden.unmount();
    }

    const mail = sheet(inbox);
    expect(screen.getByTestId('account-close')).toBeOnTheScreen();
    mail.unmount();
  });

  it('paints Close and Sign in with the Language accent', () => {
    const blue = sheet(idle, accentFor('cajun'));
    expect(StyleSheet.flatten(screen.getByText('Close').props.style).color).toBe('#2771CB');
    expect(StyleSheet.flatten(screen.getByRole('button', { name: 'Sign in' }).props.style).backgroundColor).toBe(
      '#2771CB'
    );
    blue.unmount();

    sheet(idle, accentFor('kreole'));
    expect(StyleSheet.flatten(screen.getByText('Close').props.style).color).toBe('#08834C');
    expect(StyleSheet.flatten(screen.getByRole('button', { name: 'Sign in' }).props.style).backgroundColor).toBe(
      '#08834C'
    );
    expect(StyleSheet.flatten(screen.getByText('Close').props.style).color).not.toBe('#2771CB');
  });

  it('goes back to sign in from Forgot, and locks that link while the email is sending', () => {
    const shown = render(<Host account={connector(async () => ({ ok: false, failure: 'unknown' }))} />);
    fireEvent.press(screen.getByRole('link', { name: 'Forgot password?' }));
    expect(screen.queryByLabelText('Password')).toBeNull();
    fireEvent.press(screen.getByRole('link', { name: 'Back to sign in' }));
    expect(screen.getByLabelText('Password')).toBeOnTheScreen();
    shown.unmount();

    sheet({ kind: 'forgot', email: 'ada@example.com', submit: { status: 'submitting' } });
    expect(screen.getByRole('link', { name: 'Back to sign in' }).props.accessibilityState).toMatchObject({
      disabled: true
    });
  });

  it('asks for the email only, then shows the same inbox reply for every address', async () => {
    render(<Host account={connector(async () => ({ ok: false, failure: 'unknown' }))} />);
    fireEvent.press(screen.getByRole('link', { name: 'Forgot password?' }));
    expect(screen.queryByLabelText('Password')).toBeNull();
    fireEvent.changeText(screen.getByLabelText('Email'), 'ada@example.com');
    fireEvent.press(screen.getByRole('button', { name: 'Email me a link' }));
    await waitFor(() => expect(screen.getByText('Check your inbox')).toBeOnTheScreen());
    expect(screen.getByText(INBOX)).toBeOnTheScreen();
    expect(screen.getByText('If ada@example.com has an account, a link is on its way.')).toBeOnTheScreen();

    fireEvent.press(screen.getByRole('button', { name: 'Back to sign in' }));
    fireEvent.press(screen.getByRole('link', { name: 'Forgot password?' }));
    fireEvent.changeText(screen.getByLabelText('Email'), 'other@example.com');
    fireEvent.press(screen.getByRole('button', { name: 'Email me a link' }));
    await waitFor(() => expect(screen.getByText(INBOX)).toBeOnTheScreen());
    expect(screen.getByText('If other@example.com has an account, a link is on its way.')).toBeOnTheScreen();
  });
});

const HELPER = '3–20 characters. Start with a letter. Letters, numbers, and underscores.';
const LENGTH = 'Use 3 to 20 characters.';
const CHARSET = 'Use letters, numbers, or underscores, and start with a letter.';
const TAKEN = 'That username is taken.';
const RESERVED = "That username isn't available. Try another.";

function username(over: Partial<Extract<AccountView, { kind: 'username' }>> = {}): AccountView {
  return {
    kind: 'username',
    identity: { id: 'ada', email: 'ada@example.com', username: null, provider: 'google' },
    draft: '',
    availability: { status: 'unchecked' },
    submit: { status: 'editing' },
    mode: 'first',
    ...over
  };
}

function openUsername(view: AccountView, dispatch = jest.fn(), accent = accentFor('cajun')) {
  render(<AccountModal visible view={view} dispatch={dispatch} accentColor={accent} onClose={() => {}} />);
  return dispatch;
}

describe('username step view', () => {
  it('starts empty for Google and email, with the rules and Save disabled', () => {
    openUsername(username());
    expect(screen.getByText('Choose a username')).toBeOnTheScreen();
    expect(screen.getByText('Pick a username so people know you on the board. You can skip and set it later.')).toBeOnTheScreen();
    expect(screen.getByLabelText('Username').props.value).toBe('');
    expect(screen.getByLabelText('Username').props.placeholder).toBe('your_username');
    expect(screen.getByText(HELPER)).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Save username' }).props.accessibilityState).toMatchObject({
      disabled: true
    });
    expect(screen.getByRole('link', { name: 'Skip for now' })).toBeOnTheScreen();
    expect(screen.queryByText('ada@example.com')).toBeNull();

    screen.unmount();
    openUsername(username({
      identity: { id: 'ada', email: 'ada@example.com', username: null, provider: 'email' }
    }));
    expect(screen.getByLabelText('Username').props.value).toBe('');
  });

  it('shows Checking while a check is in flight and keeps Save enabled', () => {
    openUsername(username({
      draft: 'Ada',
      availability: { status: 'checking', value: 'Ada' }
    }));
    expect(screen.getByText('Checking…')).toBeOnTheScreen();
    expect(screen.getByTestId('account-username-checking')).toBeOnTheScreen();
    expect(screen.queryByText(HELPER)).toBeNull();
    expect(screen.getByRole('button', { name: 'Save username' }).props.accessibilityState.disabled).toBe(false);
  });

  it('draws the checking ring inside the field and leaves the helper as plain text', () => {
    openUsername(username({
      draft: 'Ada',
      availability: { status: 'checking', value: 'Ada' }
    }), jest.fn(), accentFor('cajun'));
    const field = screen.getByTestId('account-username-field');
    const ring = within(field).getByTestId('account-username-checking');
    expect(StyleSheet.flatten(ring.props.style)).toMatchObject({
      width: 18,
      height: 18,
      borderWidth: 2,
      borderColor: '#2771CB',
      borderTopColor: 'transparent'
    });
    const input = within(field).getByLabelText('Username');
    expect(StyleSheet.flatten(input.props.style)).toMatchObject({ minHeight: 48, borderWidth: 1 });
    const line = screen.getByText('Checking…');
    if (!line.parent) throw new Error('Checking line has no row');
    expect(within(line.parent).queryByTestId('account-username-checking')).toBeNull();
    expect(line.props.accessibilityLiveRegion).toBe('polite');
    expect(StyleSheet.flatten(line.props.style)).toMatchObject({
      fontSize: 13,
      fontWeight: '600',
      color: '#64748B'
    });
    expect(screen.getByRole('button', { name: 'Save username' }).props.accessibilityState.disabled).toBe(false);

    screen.unmount();
    openUsername(username({
      draft: 'Ada',
      availability: { status: 'settled', value: 'Ada', reply: 'available' }
    }));
    expect(screen.queryByTestId('account-username-checking')).toBeNull();
    expect(screen.getByText('Ada is available.').props.accessibilityLiveRegion).toBe('polite');
  });

  it.each([['cajun', '#2771CB'], ['kreole', '#08834C']] as const)('shows that the typed name is available, with a check inside the %s field and dark text', (language, hex) => {
    openUsername(username({
      draft: 'Ada',
      availability: { status: 'settled', value: 'Ada', reply: 'available' }
    }), jest.fn(), accentFor(language));
    const line = screen.getByText('Ada is available.');
    expect(line).toBeOnTheScreen();
    expect(StyleSheet.flatten(line.props.style).color).toBe('#102A43');
    expect(screen.getAllByTestId('account-username-available-icon')).toHaveLength(1);
    expect(line).toHaveProp('testID', 'account-username-available');
    const check = within(screen.getByTestId('account-username-field')).getByTestId('account-username-available-icon');
    expect(check).toHaveTextContent('check-circle');
    expect(check.props.color ?? StyleSheet.flatten(check.props.style)?.color).toBe(hex);
    expect(screen.getByRole('button', { name: 'Save username' }).props.accessibilityState.disabled).toBe(false);
  });

  it('shows a Google provider line above the field, and none for email', () => {
    openUsername(username());
    const line = screen.getByTestId('account-provider-line');
    expect(line).toHaveTextContent('Signed in with Google');
    expect(within(line).getByTestId('account-provider-mark')).toBeOnTheScreen();
    expect(StyleSheet.flatten(line.props.style).alignSelf).toBe('center');
    const tree = JSON.stringify(screen.toJSON());
    expect(tree.indexOf('Signed in with Google')).toBeLessThan(tree.indexOf('your_username'));

    screen.unmount();
    openUsername(username({ identity: { id: 'ada', email: 'ada@example.com', username: null, provider: 'email' } }));
    expect(screen.queryByTestId('account-provider-line')).toBeNull();
    expect(screen.queryByText(/Signed in with/)).toBeNull();
  });

  it('draws the rules helper as small grey text', () => {
    openUsername(username());
    expect(StyleSheet.flatten(screen.getByText(HELPER).props.style)).toMatchObject({ color: '#64748B', fontSize: 13 });
  });

  it('shows only the rules when the availability check cannot reach the server', () => {
    openUsername(username({
      draft: 'Ada',
      availability: { status: 'settled', value: 'Ada', reply: 'error' }
    }));
    expect(screen.getByText(HELPER)).toBeOnTheScreen();
    expect(screen.queryByText('Checking…')).toBeNull();
    expect(screen.queryByText('Ada is available.')).toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: 'Save username' }).props.accessibilityState.disabled).toBe(false);
  });

  it('shows a format error with an icon, and disables Save', () => {
    openUsername(username({ draft: 'lo' }));
    expect(screen.getByRole('alert')).toHaveTextContent(LENGTH);
    expect(screen.getByTestId('account-username-error-icon')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Save username' }).props.accessibilityState.disabled).toBe(true);

    screen.unmount();
    openUsername(username({ draft: 'a'.repeat(21) }));
    expect(screen.getByRole('alert')).toHaveTextContent(LENGTH);

    screen.unmount();
    openUsername(username({ draft: 'logan!' }));
    expect(screen.getByRole('alert')).toHaveTextContent(CHARSET);
    expect(screen.getByTestId('account-username-error-icon')).toBeOnTheScreen();

    screen.unmount();
    openUsername(username({ draft: '1ada' }));
    expect(screen.getByRole('alert')).toHaveTextContent(CHARSET);
  });

  it('shows taken, reserved, and invalid with an icon, and disables Save', () => {
    openUsername(username({
      draft: 'Ada',
      availability: { status: 'settled', value: 'Ada', reply: 'taken' },
      submit: { status: 'failed', failure: 'taken' }
    }));
    expect(screen.getByRole('alert')).toHaveTextContent(TAKEN);
    expect(screen.getByTestId('account-username-error-icon')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Save username' }).props.accessibilityState.disabled).toBe(true);

    screen.unmount();
    for (const reply of ['reserved', 'invalid'] as const) {
      openUsername(username({
        draft: 'Ada',
        availability: { status: 'settled', value: 'Ada', reply }
      }));
      expect(screen.getByRole('alert')).toHaveTextContent(RESERVED);
      expect(screen.getByTestId('account-username-error-icon')).toBeOnTheScreen();
      screen.unmount();
    }
  });

  it('keeps Save enabled when the reply is current', () => {
    openUsername(username({
      draft: 'Ada',
      availability: { status: 'settled', value: 'Ada', reply: 'current' }
    }));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByRole('button', { name: 'Save username' }).props.accessibilityState.disabled).toBe(false);
  });

  it('dispatches Skip, Close, edit, and Save', () => {
    const skipped = openUsername(username());
    fireEvent.press(screen.getByRole('link', { name: 'Skip for now' }));
    fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect(skipped).toHaveBeenNthCalledWith(1, { type: 'usernameSkipped' });
    expect(skipped).toHaveBeenNthCalledWith(2, { type: 'usernameSkipped' });
    screen.unmount();

    const edited = openUsername(username({
      draft: 'Ada',
      availability: { status: 'settled', value: 'Ada', reply: 'available' }
    }));
    fireEvent.changeText(screen.getByLabelText('Username'), 'Adam');
    fireEvent.press(screen.getByRole('button', { name: 'Save username' }));
    expect(edited).toHaveBeenNthCalledWith(1, { type: 'usernameEdited', value: 'Adam' });
    expect(edited).toHaveBeenNthCalledWith(2, { type: 'usernameSaved' });
    screen.unmount();

    const blocked = openUsername(username({ draft: 'lo' }));
    fireEvent.press(screen.getByRole('button', { name: 'Save username' }));
    expect(blocked).not.toHaveBeenCalled();
  });

  it('locks the field, Skip, and Close while Save is running', () => {
    openUsername(username({
      draft: 'Ada',
      availability: { status: 'settled', value: 'Ada', reply: 'available' },
      submit: { status: 'submitting' }
    }));
    expect(screen.getByLabelText('Username').props.editable).toBe(false);
    expect(screen.getByRole('link', { name: 'Skip for now' }).props.accessibilityState).toMatchObject({
      disabled: true
    });
    expect(screen.getByRole('button', { name: 'Save username' }).props.accessibilityState).toMatchObject({
      busy: true,
      disabled: true
    });
    expect(screen.queryByRole('button', { name: 'Close' })).toBeNull();
  });
});

describe('change username view', () => {
  const HELPER_17A = 'You can fix a typo for 24 hours after you first set your username. After that, you can change it once every 30 days.';
  const named: Identity = { ...learner, username: 'Elise' };

  const closed = jest.fn();
  function Flow({ account }: { account: AccountConnector }) {
    const [stable] = useState(() => account);
    const { view, dispatch } = useAccountMachine(stable, named);
    return <AccountModal visible view={view} dispatch={dispatch} accentColor={accentFor('cajun')} onClose={closed} />;
  }

  function changing(setUsername: AccountConnector['setUsername'], checkUsername: AccountConnector['checkUsername'] = async () => ({ status: 'current' })) {
    render(<Flow account={{ ...connector(async () => ({ ok: false, failure: 'unknown' })), setUsername, checkUsername }} />);
    fireEvent.press(screen.getByRole('link', { name: 'Change username' }));
  }

  const save = () => screen.getByRole('button', { name: 'Save username' });

  it('opens from Signed in with the current name, the 17A helper under the field and Save disabled', () => {
    changing(jest.fn(async () => ({ ok: false as const, reason: 'network' as const })));
    const helper = screen.getByText(HELPER_17A);
    expect(StyleSheet.flatten(helper.props.style)).toMatchObject({ color: '#64748B', fontSize: 13 });
    const tree = JSON.stringify(screen.toJSON());
    expect(tree.indexOf('your_username')).toBeLessThan(tree.indexOf('You can fix a typo'));
    expect(screen.queryByText(HELPER)).toBeNull();
    expect(screen.getByLabelText('Username').props.value).toBe('Elise');
    expect(save().props.accessibilityState.disabled).toBe(true);
    fireEvent.press(save());
  });

  it('has no Cancel or Skip link, and Close leaves the name unchanged and closes the modal', () => {
    const setUsername = jest.fn(async () => ({ ok: false as const, reason: 'network' as const }));
    closed.mockClear();
    changing(setUsername);
    fireEvent.press(save());
    expect(setUsername).not.toHaveBeenCalled();
    expect(screen.queryByRole('link', { name: 'Cancel' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Skip for now' })).toBeNull();
    fireEvent.press(screen.getByRole('button', { name: 'Close' }));
    expect(closed).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Elise')).toBeOnTheScreen();
    expect(screen.getByRole('link', { name: 'Change username' })).toBeOnTheScreen();
  });

  it('enables Save for a re-cased value, calls the RPC and shows Username saved, then Signed in on Continue', async () => {
    const setUsername = jest.fn(async (name: string) => ({ ok: true as const, username: name }));
    changing(setUsername);
    fireEvent.changeText(screen.getByLabelText('Username'), 'ELISE');
    await waitFor(() => expect(save().props.accessibilityState.disabled).toBeFalsy());
    fireEvent.press(save());
    expect(setUsername).toHaveBeenCalledWith('ELISE');
    fireEvent.press(await screen.findByTestId('account-continue'));
    expect(screen.getByTestId('account-avatar')).toHaveTextContent('E');
    expect(screen.getByText('ELISE')).toBeOnTheScreen();
  });

  it.each([
    ['taken', 'That username is taken.'],
    ['reserved', "That username isn't available. Try another."]
  ] as const)('shows the %s copy when Save is refused', async (reason, copy) => {
    changing(jest.fn(async () => ({ ok: false as const, reason })));
    fireEvent.changeText(screen.getByLabelText('Username'), 'Elisa');
    await waitFor(() => expect(save().props.accessibilityState.disabled).toBeFalsy());
    fireEvent.press(save());
    await waitFor(() => expect(screen.getByText(copy)).toBeOnTheScreen());
  });

  describe('too soon', () => {
    afterEach(() => { jest.useRealTimers(); });

    async function tooSoon(retryAt: string) {
      jest.useFakeTimers({ now: new Date('2026-11-29T12:00:00.000Z'), doNotFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'setImmediate', 'clearImmediate', 'queueMicrotask', 'nextTick'] });
      changing(jest.fn(async () => ({ ok: false as const, reason: 'too_soon' as const, retryAt })));
      fireEvent.changeText(screen.getByLabelText('Username'), 'Elisa');
      await waitFor(() => expect(save().props.accessibilityState.disabled).toBeFalsy());
      fireEvent.press(save());
    }

    it('says the date without the year in the current year, in dark ink, with a neutral field and Save disabled', async () => {
      await tooSoon('2026-12-23T12:00:00.000Z');
      const line = await screen.findByText(/You can change your username again on/);
      const date = new Date('2026-12-23T12:00:00.000Z').toLocaleDateString(undefined, { month: 'long', day: 'numeric' });
      expect(line).toHaveTextContent(`You can change your username again on ${date}.`);
      expect(line).not.toHaveTextContent('2026');
      expect(StyleSheet.flatten(line.props.style).color).toBe('#102A43');
      expect(screen.queryByRole('alert')).toBeNull();
      expect(StyleSheet.flatten(screen.getByLabelText('Username').props.style).borderColor).not.toBe('#DC2626');
      expect(save().props.accessibilityState.disabled).toBe(true);
      expect(line).toHaveProp('testID', 'account-username-notice');
      expect(screen.queryByTestId('account-username-available')).toBeNull();
    });

    it('keeps Save disabled and the notice after the learner edits the name', async () => {
      await tooSoon('2026-12-23T12:00:00.000Z');
      await screen.findByText(/You can change your username again on/);
      fireEvent.changeText(screen.getByLabelText('Username'), 'Elisab');
      expect(screen.getByText(/You can change your username again on/)).toBeOnTheScreen();
      expect(save().props.accessibilityState.disabled).toBe(true);
    });

    it('keeps the year when the date is in another year', async () => {
      await tooSoon('2027-01-05T12:00:00.000Z');
      const date = new Date('2027-01-05T12:00:00.000Z').toLocaleDateString(undefined, { year: 'numeric', month: 'long', day: 'numeric' });
      expect(date).toContain('2027');
      expect(await screen.findByText(`You can change your username again on ${date}.`)).toBeOnTheScreen();
    });
  });

  it.each([
    ['taken' as const, 'That username is taken.'],
    ['reserved' as const, "That username isn't available. Try another."]
  ])('shows the %s copy and stays in change mode when Save is refused', async (reason, copy) => {
    changing(jest.fn(async () => ({ ok: false as const, reason })));
    fireEvent.changeText(screen.getByLabelText('Username'), 'Elisa');
    await waitFor(() => expect(save().props.accessibilityState.disabled).toBeFalsy());
    fireEvent.press(save());
    await waitFor(() => expect(screen.getByText(copy)).toBeOnTheScreen());
    expect(screen.getByText('Change username')).toBeOnTheScreen();
    expect(save().props.accessibilityState.disabled).toBe(true);
  });
});

describe('create account view', () => {
  const createView = (over: Partial<Extract<AccountView, { kind: 'create' }>> = {}): AccountView => ({
    kind: 'create', username: '', email: '', password: '', submit: { status: 'editing' }, ...over
  });
  const ada = { id: 'ada', email: 'ada@example.com', username: null, provider: 'email' as const };
  const base = connector(async () => ({ ok: false, failure: 'unknown' }));

  function fill(name: string) {
    fireEvent.press(screen.getByRole('link', { name: 'Create an account' }));
    if (name) fireEvent.changeText(screen.getByLabelText('Username (optional)'), name);
    fireEvent.changeText(screen.getByLabelText('Email'), 'ada@example.com');
    fireEvent.changeText(screen.getByLabelText('Password'), 'secret12');
    fireEvent.press(screen.getByRole('button', { name: 'Create account' }));
  }

  it('shows Username, Email, Password with the hint, Google, and no Display name', () => {
    sheet(createView());
    expect(screen.getByLabelText('Username (optional)')).toBeOnTheScreen();
    expect(screen.getByLabelText('Email')).toBeOnTheScreen();
    expect(screen.getByLabelText('Password')).toBeOnTheScreen();
    expect(screen.getByText('At least 8 characters.')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Continue with Google' })).toBeOnTheScreen();
    expect(screen.queryByLabelText('Display name')).toBeNull();
  });

  it('shows emailTaken under Email and the hint as an error for a weak password', () => {
    sheet(createView({ submit: { status: 'failed', failure: 'emailTaken' } }));
    expect(screen.getByLabelText('Email').props.accessibilityHint).toBe('That email is already registered.');
    screen.unmount();
    sheet(createView({ submit: { status: 'failed', failure: 'weakPassword' } }));
    expect(screen.getByLabelText('Password').props.accessibilityHint).toBe('Use at least 8 characters.');
  });

  it('does not show the password hint as an error for a wrong-credentials failure', () => {
    sheet(createView({ submit: { status: 'failed', failure: 'wrongCredentials' } }));
    expect(screen.getByLabelText('Password').props.accessibilityHint).toBeUndefined();
  });

  it('sends the typed name to sign-up and goes on without the step when it was saved', async () => {
    const signUp = jest.fn(async (_e: string, _p: string, _u: string | null): Promise<AuthResult> => ({
      ok: true, profileRead: false, identity: { ...ada, username: 'Elise' }
    }));
    render(<Host account={{ ...base, signUp }} />);
    fill('Elise');
    await waitFor(() => expect(signUp).toHaveBeenCalledWith('ada@example.com', 'secret12', 'Elise'));
    expect(screen.queryByText('Choose a username')).toBeNull();
  });

  it('lands in the step with the typed value and the taken error when set_username failed', async () => {
    const signUp = async (): Promise<AuthResult> => ({
      ok: true, profileRead: false, identity: ada, usernameFailed: { ok: false, reason: 'taken' }
    });
    render(<Host account={{ ...base, signUp }} />);
    fill('Elise');
    await waitFor(() => expect(screen.getByText('Choose a username')).toBeOnTheScreen());
    expect(screen.getByLabelText('Username').props.value).toBe('Elise');
    expect(screen.getAllByText('That username is taken.').length).toBeGreaterThan(0);
  });

  it('lands in the step for an empty username with a session', async () => {
    const signUp = async (): Promise<AuthResult> => ({ ok: true, profileRead: true, identity: ada });
    render(<Host account={{ ...base, signUp }} />);
    fill('');
    await waitFor(() => expect(screen.getByText('Choose a username')).toBeOnTheScreen());
    expect(screen.getByLabelText('Username').props.value).toBe('');
  });

  it('shows Confirm your email for confirmSignUp and calls no RPC', async () => {
    const setUsername = jest.fn(async () => ({ ok: false as const, reason: 'network' as const }));
    const signUp = async (): Promise<AuthResult> => ({ ok: true, pending: 'confirmSignUp' });
    render(<Host account={{ ...base, signUp, setUsername }} />);
    fill('Elise');
    await waitFor(() => expect(screen.getByText('Confirm your email')).toBeOnTheScreen());
    expect(screen.queryByText('Check your inbox')).toBeNull();
    expect(setUsername).not.toHaveBeenCalled();
  });

  it('paints Create account with the accent of each Language', () => {
    sheet(createView(), accentFor('cajun'));
    expect(StyleSheet.flatten(screen.getByRole('button', { name: 'Create account' }).props.style).backgroundColor).toBe('#2771CB');
    screen.unmount();
    sheet(createView(), accentFor('kreole'));
    expect(StyleSheet.flatten(screen.getByRole('button', { name: 'Create account' }).props.style).backgroundColor).toBe('#08834C');
  });

  it('cannot dismiss Set new password by backdrop or Android back, and shows its heading', () => {
    const onClose = jest.fn();
    sheet(replacing, accentFor('cajun'), onClose);
    fireEvent.press(screen.getByTestId('account-backdrop'));
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.queryByTestId('account-close')).toBeNull();
    screen.UNSAFE_getByType(Modal).props.onRequestClose();
    expect(onClose).not.toHaveBeenCalled();
    expect(screen.getByText('Choose a new password')).toBeOnTheScreen();
  });

  it('saves a new password, shows Password saved, and Continue opens the identity then closes', async () => {
    const onClose = jest.fn();
    const updatePassword = jest.fn(async (_password: string): Promise<AuthResult> => ({ ok: true, identity: learner }));
    const dispatched: AccountEvent[] = [];
    let open: () => void = () => {};
    function Flow() {
      const [account] = useState(() => ({ ...connector(async () => ({ ok: false, failure: 'unknown' })), updatePassword }));
      const { view, dispatch } = useAccountMachine(account, null);
      open = () => dispatch({ type: 'recoveryLinkOpened' });
      return (
        <AccountModal
          visible
          view={view}
          dispatch={(event) => { dispatched.push(event); dispatch(event); }}
          accentColor={accentFor('cajun')}
          onClose={onClose}
        />
      );
    }
    render(<Flow />);
    act(() => open());
    fireEvent.changeText(screen.getByLabelText('New password'), 'longenough1');
    fireEvent.press(screen.getByRole('button', { name: 'Save password' }));
    await waitFor(() => expect(screen.getByText('Password saved')).toBeOnTheScreen());
    expect(updatePassword).toHaveBeenCalledWith('longenough1');
    fireEvent.press(screen.getByRole('button', { name: 'Continue' }));
    expect(dispatched).toContainEqual({ type: 'opened', identity: learner });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('paints the Sign out label differently from its background', () => {
    sheet({ kind: 'signedIn', identity: learner, signingOut: false });
    const button = StyleSheet.flatten(screen.getByRole('button', { name: 'Sign out' }).props.style);
    const label = StyleSheet.flatten(screen.getByText('Sign out').props.style);
    expect(label.color).not.toBe(button.backgroundColor);
    expect(button.borderWidth).toBe(1);
  });

  it('signs out to the guest view, leaves Learner Progress alone, and locks while signing out', async () => {
    await resetDeviceAndSeedLearnerProgress();
    let release: () => void = () => {};
    const signOut = jest.fn(() => new Promise<void>((resolve) => { release = resolve; }));
    function Out() {
      const [account] = useState(() => ({ ...connector(async () => ({ ok: false, failure: 'unknown' })), signOut }));
      const { view, dispatch } = useAccountMachine(account, learner);
      return <AccountModal visible view={view} dispatch={dispatch} accentColor={accentFor('cajun')} onClose={() => {}} />;
    }
    render(<Out />);
    fireEvent.press(screen.getByRole('button', { name: 'Sign out' }));
    fireEvent.press(screen.getByRole('button', { name: 'Sign out' }));
    expect(signOut).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Sign out' }).props.accessibilityState).toEqual({ disabled: true, busy: true });
    expect(screen.getByTestId('account-sign-out-spinner')).toBeOnTheScreen();
    expect(screen.queryByTestId('account-close')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    await act(async () => { release(); });
    await waitFor(() => expect(screen.getByRole('button', { name: 'Sign in' })).toBeOnTheScreen());
    expect(await readLearnerProgress()).toEqual(SEEDED_PROGRESS);
  });
});

describe('delete account', () => {
  const googleLearner: Identity = { ...learner, provider: 'google' };

  function Deleting({ account, identity = learner, onClose = () => {} }: { account: AccountConnector; identity?: Identity; onClose?: () => void }) {
    const [stable] = useState(() => account);
    const { view, dispatch } = useAccountMachine(stable, identity);
    return <AccountModal visible view={view} dispatch={dispatch} accentColor={accentFor('cajun')} onClose={onClose} />;
  }

  function withDelete(deleteAccount: AccountConnector['deleteAccount']): AccountConnector {
    return { ...connector(async () => ({ ok: false, failure: 'unknown' })), deleteAccount };
  }

  function openConfirm() {
    fireEvent.press(screen.getByTestId('account-delete'));
  }

  it('explains what goes for the signed-in email and what stays, with no password field, and Keep my account goes back', () => {
    render(<Deleting account={withDelete(async () => ({ ok: true }))} />);
    openConfirm();
    expect(screen.getByText('This permanently deletes your account for ada@example.com:')).toBeOnTheScreen();
    expect(screen.getByText('Your sign-in and username')).toBeOnTheScreen();
    expect(screen.getByText('Anything saved to your account')).toBeOnTheScreen();
    expect(screen.getByText('Lessons and progress on this phone stay here. You can keep learning as a guest.')).toBeOnTheScreen();
    expect(screen.queryByText(/display name/i)).toBeNull();
    expect(screen.queryByLabelText('Password')).toBeNull();
    fireEvent.press(screen.getByTestId('account-delete-keep'));
    expect(screen.getByTestId('account-sign-out')).toBeOnTheScreen();
  });

  it('shows the email of the signed-in identity, not a fixed one', () => {
    render(<Deleting account={withDelete(async () => ({ ok: true }))} identity={{ ...googleLearner, email: 'boudreaux@example.org' }} />);
    openConfirm();
    expect(screen.getByText('This permanently deletes your account for boudreaux@example.org:')).toBeOnTheScreen();
  });

  it('shows Back next to Close on Confirm, and Back returns to Signed in', () => {
    render(<Deleting account={withDelete(async () => ({ ok: true }))} />);
    openConfirm();
    expect(screen.getByTestId('account-close')).toBeOnTheScreen();
    fireEvent.press(screen.getByRole('button', { name: 'Back' }));
    expect(screen.getByTestId('account-sign-out')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
  });

  it.each(['cajun', 'kreole'] as const)('paints Back and the callout with the %s accent', (language) => {
    const { hex, fill, border } = TINTS[language];
    sheet({ kind: 'deleteAccount', identity: learner, deletion: { phase: 'confirm', typed: '' } }, accentFor(language));
    expect(StyleSheet.flatten(screen.getByText('Back').props.style).color).toBe(hex);
    const callout = StyleSheet.flatten(screen.getByTestId('account-delete-callout').props.style);
    expect(callout.borderColor).toBe(border);
    expect(callout.backgroundColor).toBe(fill);
  });

  it.each([['delete', true], ['DELETE ', true], ['DELETE', false]])('arms Delete for %j only when exact (disabled=%s)', (typed, disabled) => {
    const invoke = jest.fn(async () => ({ ok: true as const }));
    render(<Deleting account={withDelete(invoke)} />);
    openConfirm();
    fireEvent.changeText(screen.getByTestId('account-delete-input'), typed);
    const button = screen.getByTestId('account-delete-confirm');
    expect(Boolean(button.props.accessibilityState.disabled)).toBe(disabled);
    fireEvent.press(button);
    expect(invoke).toHaveBeenCalledTimes(disabled ? 0 : 1);
  });

  it('locks Back, Close and the input while deleting, and a double tap sends one invoke', async () => {
    let release: () => void = () => {};
    const invoke = jest.fn(() => new Promise<{ ok: true }>((resolve) => { release = () => resolve({ ok: true }); }));
    render(<Deleting account={withDelete(invoke)} />);
    openConfirm();
    fireEvent.changeText(screen.getByTestId('account-delete-input'), 'DELETE');
    fireEvent.press(screen.getByTestId('account-delete-confirm'));
    fireEvent.press(screen.getByTestId('account-delete-confirm'));
    expect(invoke).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Deleting account…')).toBeOnTheScreen();
    expect(screen.getByTestId('account-delete-confirm').props.accessibilityState).toEqual({ disabled: true, busy: true });
    expect(screen.getByTestId('account-delete-keep').props.accessibilityState.disabled).toBe(true);
    expect(screen.getByTestId('account-delete-input').props.editable).toBe(false);
    expect(screen.queryByTestId('account-close')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Back' })).toBeNull();
    await act(async () => { release(); });
  });

  it.each([['email', learner], ['google', googleLearner]])('deletes a %s user, shows Account deleted, and Back to lessons opens as guest and closes with progress kept', async (_name, identity) => {
    await resetDeviceAndSeedLearnerProgress();
    const onClose = jest.fn();
    render(<Deleting account={withDelete(async () => ({ ok: true }))} identity={identity} onClose={onClose} />);
    openConfirm();
    fireEvent.changeText(screen.getByTestId('account-delete-input'), 'DELETE');
    fireEvent.press(screen.getByTestId('account-delete-confirm'));
    expect(await screen.findByText("You're learning as a guest now.")).toBeOnTheScreen();
    expect(screen.queryByTestId('account-close')).toBeNull();
    fireEvent.press(screen.getByTestId('account-deleted-back'));
    expect(onClose).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Sign in' })).toBeOnTheScreen());
    expect(await readLearnerProgress()).toEqual(SEEDED_PROGRESS);
  });

  it('returns to Confirm with the error and stays signed in after a network failure', async () => {
    render(<Deleting account={withDelete(async () => ({ ok: false, failure: 'network' }))} />);
    openConfirm();
    fireEvent.changeText(screen.getByTestId('account-delete-input'), 'DELETE');
    fireEvent.press(screen.getByTestId('account-delete-confirm'));
    expect(await screen.findByText('The network failed. Try again.')).toBeOnTheScreen();
    expect(screen.getByTestId('account-delete-input').props.value).toBe('');
    fireEvent.press(screen.getByTestId('account-delete-keep'));
    expect(screen.getByTestId('account-sign-out')).toBeOnTheScreen();
  });

  it.each(['cajun', 'kreole'] as const)('shows T-Boy saying the account is gone, centered, in the %s accent', (language) => {
    const { hex, fill } = TINTS[language];
    sheet({ kind: 'accountDeleted' }, accentFor(language));
    expect(screen.getByLabelText('T-Boy')).toBeOnTheScreen();
    const bubble = screen.getByTestId('account-bubble');
    expect(bubble).toHaveTextContent('Your account is gone. Your lessons are still here.');
    expect(StyleSheet.flatten(bubble.props.style).borderColor).toBe(hex);
    expect(StyleSheet.flatten(bubble.props.style).backgroundColor).toBe(fill);
    expect(StyleSheet.flatten(screen.getByText('Account deleted').props.style).textAlign).toBe('center');
    expect(StyleSheet.flatten(screen.getByText("You're learning as a guest now.").props.style).textAlign).toBe('center');
    expect(StyleSheet.flatten(screen.getByRole('button', { name: 'Back to lessons' }).props.style).backgroundColor).toBe(hex);
  });

  it('shows an unknown failure in Confirm', async () => {
    render(<Deleting account={withDelete(async () => ({ ok: false, failure: 'unknown' }))} />);
    openConfirm();
    fireEvent.changeText(screen.getByTestId('account-delete-input'), 'DELETE');
    fireEvent.press(screen.getByTestId('account-delete-confirm'));
    expect(await screen.findByText('Could not delete the account. Try again.')).toBeOnTheScreen();
  });
});

describe('account header and T-Boy, as on the boards', () => {
  const elise: Identity = { ...learner, username: 'Elise' };
  const headed: [string, AccountView, string, string][] = [
    ['Sign in (1A)', idle, 'Sign in', 'Sign in with Google or your email. I only keep what the app needs.'],
    ['Create (3A)', { kind: 'create', username: '', email: '', password: '', submit: { status: 'editing' } }, 'Create an account', "A username, an email, and a password. That's the account."],
    ['Forgot (4A)', { kind: 'forgot', email: '', submit: { status: 'editing' } }, 'Reset your password', 'I can email a one-time link. It opens this app so you can choose a new password.'],
    ['Username first run (13C)', username(), 'Choose a username', 'Pick a username so people know you on the board. You can skip and set it later.'],
    ['Change username (17A)', username({ mode: 'change', identity: elise, draft: 'Elise' }), 'Change username', 'This is how other learners will see you.'],
    ['Set new password (5A)', replacing, 'Choose a new password', 'Choose a new password. Home stays closed until it is saved.']
  ];
  const untitled: [string, AccountView, string][] = [
    ['Check your inbox (4B)', inbox, 'Check that inbox. I give the same reply for every address.'],
    ['Confirm your email (10A)', confirmEmail, 'Almost there! Tap the link to finish.'],
    ['Password saved (5B)', { kind: 'passwordSaved', identity: learner }, "You're in. That link is finished."]
  ];

  function expectBubble(text: string, language: 'cajun' | 'kreole') {
    expect(screen.getByLabelText('T-Boy')).toBeOnTheScreen();
    const bubble = screen.getByTestId('account-bubble');
    expect(bubble).toHaveTextContent(text);
    expect(StyleSheet.flatten(bubble.props.style).borderColor).toBe(TINTS[language].hex);
    expect(StyleSheet.flatten(bubble.props.style).backgroundColor).toBe(TINTS[language].fill);
  }

  describe.each(['cajun', 'kreole'] as const)('in the %s accent', (language) => {
    it.each(headed)('%s puts its title on the Close row and T-Boy says the board line', (_board, view, title, said) => {
      sheet(view, accentFor(language));
      const header = screen.getByTestId('account-header');
      expect(within(header).getByRole('header')).toHaveTextContent(title, { exact: true });
      if (view.kind !== 'setNewPassword') expect(within(header).getByTestId('account-close')).toBeOnTheScreen();
      expectBubble(said, language);
    });

    it.each(untitled)('%s has T-Boy saying the board line', (_board, view, said) => {
      sheet(view, accentFor(language));
      expectBubble(said, language);
    });

    it('Signed in (16C) puts the ACCOUNT eyebrow on the Close row', () => {
      sheet({ kind: 'signedIn', identity: elise, signingOut: false }, accentFor(language));
      const header = screen.getByTestId('account-header');
      expect(within(header).getByRole('header')).toHaveTextContent('ACCOUNT', { exact: true });
      expect(within(header).getByTestId('account-close')).toBeOnTheScreen();
    });

    it('Delete (7A) keeps Back and Close on the header row with its title below', () => {
      sheet({ kind: 'deleteAccount', identity: learner, deletion: { phase: 'confirm', typed: '' } }, accentFor(language));
      const header = screen.getByTestId('account-header');
      expect(within(header).getByRole('button', { name: 'Back' })).toBeOnTheScreen();
      expect(within(header).getByTestId('account-close')).toBeOnTheScreen();
      expect(within(header).queryByText('Delete your account?')).toBeNull();
    });
  });
});


function testIdsInOrder(node: unknown): string[] {
  if (!node || typeof node !== 'object') return [];
  if (Array.isArray(node)) return node.flatMap(testIdsInOrder);
  const { props, children } = node as { props?: { testID?: string }; children?: unknown };
  return [...(props?.testID ? [props.testID] : []), ...testIdsInOrder(children)];
}

describe('Sign in and Create, as on boards 1A, 3A, 3C and 20A', () => {
  const create: AccountView = { kind: 'create', username: '', email: '', password: '', submit: { status: 'editing' } };

  describe.each(['cajun', 'kreole'] as const)('in the %s accent', (language) => {
    const accent = accentFor(language);

    it('Sign in draws an "or" between Continue with Google and the email field, with the multicolor Google mark', () => {
      sheet(idle, accent);
      expect(within(screen.getByTestId('account-or')).getByText('or')).toBeOnTheScreen();
      expect(within(screen.getByTestId('account-google')).getByTestId('account-google-mark')).toBeOnTheScreen();
    });

    it('Sign in shows Show in the password field, and it reveals then hides the password', () => {
      sheet({ ...idle, password: 'secret12' }, accent);
      expect(screen.getByLabelText('Password').props.secureTextEntry).toBe(true);
      fireEvent.press(screen.getByRole('button', { name: 'Show password' }));
      expect(screen.getByLabelText('Password').props.secureTextEntry).toBe(false);
      expect(screen.getByText('Hide')).toBeOnTheScreen();
      fireEvent.press(screen.getByRole('button', { name: 'Hide password' }));
      expect(screen.getByLabelText('Password').props.secureTextEntry).toBe(true);
      expect(screen.getByText('Show')).toBeOnTheScreen();
    });

    it('Sign in left-aligns Forgot password? and Create an account', () => {
      sheet(idle, accent);
      expect(screen.getByRole('link', { name: 'Create an account' })).toBeOnTheScreen();
      for (const id of ['account-forgot', 'account-create']) {
        expect(StyleSheet.flatten(screen.getByTestId(id).props.style).alignSelf).toBe('flex-start');
      }
    });

    it('Create draws an "or", Username (optional), the always-visible username helper and the back link', () => {
      sheet(create, accent);
      expect(within(screen.getByTestId('account-or')).getByText('or')).toBeOnTheScreen();
      expect(screen.getByLabelText('Username (optional)')).toBeOnTheScreen();
      expect(screen.getByText('3–20 characters. Start with a letter.')).toBeOnTheScreen();
      expect(screen.getByRole('link', { name: 'I already have an account' })).toBeOnTheScreen();
    });

    it('Create keeps the hint "At least 8 characters." and shows "Use at least 8 characters." as the error, with Show', () => {
      sheet(create, accent);
      expect(screen.getByText('At least 8 characters.')).toBeOnTheScreen();
      expect(screen.getByRole('button', { name: 'Show password' })).toBeOnTheScreen();
      screen.unmount();
      sheet({ ...create, submit: { status: 'failed', failure: 'weakPassword' } }, accent);
      expect(screen.getByText('Use at least 8 characters.')).toBeOnTheScreen();
      expect(screen.queryByText('At least 8 characters.')).toBeNull();
    });

    it('Set new password shows Show and the short-password error "Use at least 8 characters."', () => {
      sheet({ ...replacing, submit: { status: 'failed', failure: 'weakPassword' } }, accent);
      expect(screen.getByText('Use at least 8 characters.')).toBeOnTheScreen();
      expect(screen.getByRole('button', { name: 'Show password' })).toBeOnTheScreen();
    });

    it('Sign in and Create draw the "or" after Continue with Google and before the first field', () => {
      for (const view of [idle, create]) {
        const shown = sheet(view, accent);
        const order = testIdsInOrder(screen.toJSON());
        const first = view.kind === 'create' ? 'account-username' : 'account-email';
        expect(order.indexOf('account-google')).toBeGreaterThanOrEqual(0);
        expect(order.indexOf('account-or')).toBeGreaterThan(order.indexOf('account-google'));
        expect(order.indexOf(first)).toBeGreaterThan(order.indexOf('account-or'));
        shown.unmount();
      }
    });

    it('Sign in draws the "or" between two rules and Create draws a bare "or", as on the boards', () => {
      const signIn = sheet(idle, accent);
      expect(screen.getByTestId('account-or').children).toHaveLength(3);
      signIn.unmount();
      sheet(create, accent);
      expect(screen.getByTestId('account-or').children).toHaveLength(1);
      expect(within(screen.getByTestId('account-or')).getByText('or')).toBeOnTheScreen();
    });

    it('locks Show while the sign-in is loading or Google is open', () => {
      for (const view of [submitting, oauth]) {
        const shown = sheet(view, accent);
        const toggle = screen.getByRole('button', { name: 'Show password' });
        expect(toggle.props.accessibilityState.disabled).toBe(true);
        fireEvent.press(toggle);
        expect(screen.getByLabelText('Password').props.secureTextEntry).toBe(true);
        shown.unmount();
      }
    });

    it('hides the username helper while the username error shows', () => {
      sheet({ ...create, username: 'ab', submit: { status: 'failed', failure: 'invalidUsername' } }, accent);
      expect(screen.getByRole('alert')).toHaveTextContent(LENGTH);
      expect(screen.queryByText('3–20 characters. Start with a letter.')).toBeNull();
    });
  });
});

describe('Check your inbox, Confirm your email and Password saved, as on boards 4B, 10A, 10B and 5B', () => {
  // 12% of the accent over white.
  const CIRCLE = { cajun: '#E5EEF9', kreole: '#E1F0EA' };
  const views: [string, AccountView, string, string, string, string | null][] = [
    ['4B', inbox, 'mail', 'Check your inbox', 'If ada@example.com has an account, a link is on its way.', 'Back to sign in'],
    ['10A', confirmEmail, 'email-check-outline', 'Confirm your email', 'We sent a link to ada@example.com. You stay a guest until you tap it.', 'Back to sign in'],
    ['5B', saved, 'check', 'Password saved', '', null]
  ];

  describe.each(['cajun', 'kreole'] as const)('in the %s accent', (language) => {
    it.each(views)('%s shows its icon in a tinted circle, a centered title and its body', (_board, view, icon, title, body) => {
      sheet(view, accentFor(language));
      expect(screen.getByTestId('account-icon')).toHaveTextContent(icon);
      expect(StyleSheet.flatten(screen.getByTestId('account-icon-circle').props.style).backgroundColor).toBe(CIRCLE[language]);
      expect(StyleSheet.flatten(screen.getByText(title).props.style).textAlign).toBe('center');
      if (body) expect(screen.getByText(body)).toBeOnTheScreen();
    });

    it.each([['4B', inbox], ['10A', confirmEmail]] as const)('%s has an outlined Back to sign in button that opens sign in', (_board, view) => {
      const dispatch = jest.fn();
      render(<AccountModal visible view={view} dispatch={dispatch} accentColor={accentFor(language)} onClose={() => {}} />);
      const back = screen.getByRole('button', { name: 'Back to sign in' });
      expect(StyleSheet.flatten(back.props.style)).toMatchObject({ borderWidth: 1, backgroundColor: '#FFFFFF' });
      expect(screen.queryByRole('link', { name: 'Sign in' })).toBeNull();
      fireEvent.press(back);
      expect(dispatch).toHaveBeenCalledWith({ type: 'navigated', to: 'signIn' });
    });

    it('dims the Show toggle while the fields are locked, as on board 2A', () => {
      sheet(idle, accentFor(language));
      expect(StyleSheet.flatten(screen.getByRole('button', { name: 'Show password' }).props.style).opacity).toBeUndefined();
      screen.unmount();
      sheet(submitting, accentFor(language));
      expect(StyleSheet.flatten(screen.getByRole('button', { name: 'Show password' }).props.style).opacity).toBe(0.55);
    });
  });
});

describe('Signed in, as on boards 6A, 16A, 16C, 18B and 18C', () => {
  const named: Identity = { ...learner, username: 'Élise', provider: 'google' };
  const unnamed: Identity = { ...learner, username: null, provider: 'google' };
  const signedIn = (identity: Identity): AccountView => ({ kind: 'signedIn', identity, signingOut: false });
  const NOTE = 'Lessons, XP, and streaks stay on this device.';
  const PROMPT = 'Choose a username so people know you on the board.';
  const CIRCLE = { cajun: '#E5EEF9', kreole: '#E1F0EA' };

  function open(view: AccountView, language: 'cajun' | 'kreole', dispatch = jest.fn()) {
    render(<AccountModal visible view={view} dispatch={dispatch} accentColor={accentFor(language)} onClose={() => {}} />);
    return dispatch;
  }

  describe.each(['cajun', 'kreole'] as const)('in the %s accent', (language) => {
    it('draws the avatar as a tinted circle with the initial in the accent color', () => {
      open(signedIn(named), language);
      expect(screen.getByTestId('account-avatar')).toHaveTextContent('É');
      expect(StyleSheet.flatten(screen.getByTestId('account-avatar-circle').props.style).backgroundColor).toBe(CIRCLE[language]);
      expect(StyleSheet.flatten(screen.getByTestId('account-avatar').props.style).color).toBe(TINTS[language].hex);
    });

    it('puts a Change link right under the name, and it opens the username step', () => {
      const dispatch = open(signedIn(named), language);
      const order = testIdsInOrder(screen.toJSON());
      expect(order.indexOf('account-name')).toBeLessThan(order.indexOf('account-username-entry'));
      expect(order.indexOf('account-username-entry')).toBeLessThan(order.indexOf('account-email'));
      const change = screen.getByRole('link', { name: 'Change username' });
      expect(StyleSheet.flatten(screen.getByText('Change').props.style).color).toBe(TINTS[language].hex);
      fireEvent.press(change);
      expect(dispatch).toHaveBeenCalledWith({ type: 'usernameEntryChosen' });
      expect(screen.queryByText('Change username')).toBeNull();
      expect(screen.queryByText(PROMPT)).toBeNull();
      expect(screen.queryByText('Set a username')).toBeNull();
    });

    it('draws the email small and grey, like the provider line', () => {
      open(signedIn(named), language);
      const email = StyleSheet.flatten(screen.getByTestId('account-email').props.style);
      const provider = StyleSheet.flatten(screen.getByText('Signed in with Google').props.style);
      expect(email.color).toBe('#64748B');
      expect(email.color).toBe(provider.color);
      expect(email.fontSize).toBe(13);
    });

    it('shows the Google mark on the Google provider line', () => {
      open(signedIn(named), language);
      expect(screen.getByText('Signed in with Google')).toBeOnTheScreen();
      expect(screen.getByTestId('account-provider-mark')).toBeOnTheScreen();
      expect(screen.queryByTestId('account-provider-icon')).toBeNull();
    });

    it('keeps "Signed in with Email" with a neutral mail icon', () => {
      open(signedIn({ ...named, provider: 'email' }), language);
      expect(screen.getByText('Signed in with Email')).toBeOnTheScreen();
      expect(screen.getByTestId('account-provider-icon')).toHaveTextContent('mail');
      expect(screen.queryByTestId('account-provider-mark')).toBeNull();
    });

    it('shows the note in a tinted, centered callout', () => {
      open(signedIn(named), language);
      expect(screen.queryByText('Your progress stays on this device.')).toBeNull();
      const note = screen.getByTestId('account-note');
      expect(note).toHaveTextContent(NOTE);
      expect(StyleSheet.flatten(note.props.style).backgroundColor).toBe(TINTS[language].fill);
      expect(StyleSheet.flatten(screen.getByText(NOTE).props.style).textAlign).toBe('center');
    });

    it('asks for a username in a tinted card with a filled button that opens the username step', () => {
      const dispatch = open(signedIn(unnamed), language);
      expect(screen.getByText('Learner')).toBeOnTheScreen();
      expect(screen.queryByText('Change')).toBeNull();
      expect(StyleSheet.flatten(screen.getByTestId('account-username-prompt').props.style).backgroundColor).toBe(CIRCLE[language]);
      expect(screen.getByText(PROMPT)).toBeOnTheScreen();
      expect(screen.queryByRole('link', { name: 'Set a username' })).toBeNull();
      const button = screen.getByRole('button', { name: 'Set a username' });
      expect(StyleSheet.flatten(button.props.style).backgroundColor).toBe(TINTS[language].hex);
      fireEvent.press(button);
      expect(dispatch).toHaveBeenCalledWith({ type: 'usernameEntryChosen' });
      const order = testIdsInOrder(screen.toJSON());
      expect(order.indexOf('account-username-prompt')).toBeLessThan(order.indexOf('account-sign-out'));
    });

    it('ends Sign out with a log-out icon and Delete with a trash icon, with no rule between them', () => {
      open(signedIn(named), language);
      const signOut = within(screen.getByTestId('account-sign-out'));
      expect(signOut.getByTestId('account-sign-out-icon')).toHaveTextContent('log-out');
      const order = testIdsInOrder(screen.toJSON());
      expect(screen.queryByTestId('account-delete-divider')).toBeNull();
      const labelAt = order.indexOf('account-delete-label');
      expect(labelAt).toBeGreaterThan(-1);
      expect(order.indexOf('account-delete-icon')).toBeGreaterThan(labelAt);
      expect(screen.getByTestId('account-delete-icon')).toHaveTextContent('trash-2');
    });
  });

  it('shows the spinner and hides the log-out icon while signing out', () => {
    open({ kind: 'signedIn', identity: named, signingOut: true }, 'cajun');
    expect(screen.getByTestId('account-sign-out-spinner')).toBeOnTheScreen();
    expect(screen.getByTestId('account-sign-out-label')).toBeOnTheScreen();
    expect(screen.queryByTestId('account-sign-out-icon')).toBeNull();
  });

  it('locks Change, Set a username and Delete while signing out', () => {
    const signingOut = (identity: Identity): AccountView => ({ kind: 'signedIn', identity, signingOut: true });
    const dispatch = open(signingOut(named), 'cajun');
    fireEvent.press(screen.getByRole('link', { name: 'Change username' }));
    fireEvent.press(screen.getByRole('button', { name: 'Delete account' }));
    expect(screen.getByRole('link', { name: 'Change username' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Delete account' })).toBeDisabled();
    expect(dispatch).not.toHaveBeenCalled();
    screen.unmount();
    const other = open(signingOut(unnamed), 'cajun');
    fireEvent.press(screen.getByRole('button', { name: 'Set a username' }));
    expect(screen.getByRole('button', { name: 'Set a username' })).toBeDisabled();
    expect(other).not.toHaveBeenCalled();
  });

  it('shows the email and the first letter of the name for a learner without a username', () => {
    open(signedIn({ ...unnamed, provider: 'email' }), 'cajun');
    expect(screen.getByTestId('account-avatar')).toHaveTextContent('L');
    expect(screen.getByText('ada@example.com')).toBeOnTheScreen();
  });
});

describe('Username saved (17D)', () => {
  const elise: Identity = { ...learner, username: 'Elise' };
  const nameless: Identity = { ...learner, username: null };

  function renamed(from: Identity, accent: string, onClose = jest.fn()) {
    const setUsername = jest.fn(async (name: string) => ({ ok: true as const, username: name }));
    function Flow() {
      const [account] = useState<AccountConnector>(() => ({ ...connector(async () => ({ ok: false, failure: 'unknown' })), setUsername, checkUsername: async () => ({ status: 'current' }) }));
      const { view, dispatch } = useAccountMachine(account, from);
      return <AccountModal visible view={view} dispatch={dispatch} accentColor={accent} onClose={onClose} />;
    }
    render(<Flow />);
    fireEvent.press(screen.getByTestId('account-username-entry'));
    return onClose;
  }

  async function saveAs(name: string) {
    fireEvent.changeText(screen.getByLabelText('Username'), name);
    const button = screen.getByRole('button', { name: 'Save username' });
    await waitFor(() => expect(button.props.accessibilityState.disabled).toBeFalsy());
    fireEvent.press(button);
  }

  describe.each(['cajun', 'kreole'] as const)('in the %s accent', (language) => {
    const accent = accentFor(language);

    it('shows a check, the title, the name in the T-Boy bubble and a filled Continue, with no Close', async () => {
      renamed(elise, accent);
      await saveAs('ELISE');
      expect(await screen.findByText('Username saved')).toBeOnTheScreen();
      expect(screen.getByTestId('account-icon')).toHaveProp('color', accent);
      expect(screen.getByTestId('account-bubble')).toHaveTextContent("You're on the board as ELISE.");
      expect(screen.queryByTestId('account-close')).toBeNull();
      expect(StyleSheet.flatten(screen.getByTestId('account-continue').props.style).backgroundColor).toBe(accent);
    });

    it('Continue lands on Signed in with the new name and keeps the modal open', async () => {
      const onClose = renamed(elise, accent);
      await saveAs('ELISE');
      fireEvent.press(await screen.findByTestId('account-continue'));
      expect(screen.getByTestId('account-name')).toHaveTextContent('ELISE');
      expect(onClose).not.toHaveBeenCalled();
    });

    it('the backdrop closes the modal onto Signed in with the new name', async () => {
      const onClose = renamed(elise, accent);
      await saveAs('ELISE');
      await screen.findByText('Username saved');
      fireEvent.press(screen.getByTestId('account-backdrop'));
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('account-name')).toHaveTextContent('ELISE');
    });

    it('Android back does the same', async () => {
      const onClose = renamed(elise, accent);
      await saveAs('ELISE');
      await screen.findByText('Username saved');
      act(() => { screen.UNSAFE_getByType(Modal).props.onRequestClose(); });
      expect(onClose).toHaveBeenCalledTimes(1);
      expect(screen.getByTestId('account-name')).toHaveTextContent('ELISE');
    });

    it('a first-run save still goes straight to Signed in', async () => {
      renamed(nameless, accent);
      await saveAs('Ada');
      await waitFor(() => expect(screen.getByTestId('account-name')).toHaveTextContent('Ada'));
      expect(screen.queryByText('Username saved')).toBeNull();
    });
  });
});
