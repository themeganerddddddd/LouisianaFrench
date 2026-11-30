import { Feather, MaterialCommunityIcons } from '@expo/vector-icons';
import { useEffect, useRef, type ReactNode } from 'react';
import { ActivityIndicator, Animated, Easing, Image, Pressable, StyleSheet, Text, View } from 'react-native';

import { DELETE_WORD, isDeleteArmed, usernameSaveBlocked, type AccountEvent, type AccountView, type Identity, type Submit, type SubmitFailure } from '../../account/accountMachine';
import { usernameFormatIssue } from '../../account/usernameFormat';
import TBoySpeechBubble from '../TBoySpeechBubble';
import { DestructiveButton, Field, LinkButton, PrimaryButton, SecondaryButton } from './formControls';
// English placeholders. Louisiana French and Kouri-Vini are TBD-copy.
const GOOGLE = { // TBD-copy
  label: 'Continue with Google',
  or: 'or',
  failed: 'Google sign-in did not finish. Try again.'
};

const SIGN_IN = { // TBD-copy
  title: 'Sign in',
  says: 'Sign in with Google or your email. I only keep what the app needs.',
  email: 'Email',
  password: 'Password',
  submit: 'Sign in',
  forgot: 'Forgot password?',
  create: 'Create an account',
  wrongPassword: 'That email or password is not right.',
  network: 'The network failed. Try again.',
  unavailable: 'Sign-in is unavailable.',
  failed: 'Sign-in failed.',
  passwordSaved: 'Your new password was saved. Sign in with it.'
};

const CREATE = { // TBD-copy
  title: 'Create an account',
  says: "A username, an email, and a password. That's the account.",
  username: 'Username (optional)',
  usernameHelper: '3–20 characters. Start with a letter.',
  email: 'Email',
  password: 'Password',
  passwordHint: 'At least 8 characters.',
  passwordShort: 'Use at least 8 characters.',
  emailTaken: 'That email is already registered.',
  submit: 'Create account',
  back: 'I already have an account',
  network: 'The network failed. Try again.',
  unavailable: 'Sign-in is unavailable.',
  failed: 'Sign-up failed.'
};

const FORGOT = { // TBD-copy
  title: 'Reset your password',
  says: 'I can email a one-time link. It opens this app so you can choose a new password.',
  email: 'Email',
  submit: 'Email me a link',
  back: 'Back to sign in',
  network: 'The network failed. Try again.',
  unavailable: 'Sign-in is unavailable.',
  failed: 'Sign-in failed.'
};

const INBOX = { // TBD-copy
  passwordReset: {
    title: 'Check your inbox',
    says: 'Check that inbox. I give the same reply for every address.',
    body: (email: string) => `If ${email} has an account, a link is on its way.`
  },
  confirmSignUp: {
    title: 'Confirm your email',
    says: 'Almost there! Tap the link to finish.',
    body: (email: string) => `We sent a link to ${email}. You stay a guest until you tap it.`
  },
  back: 'Back to sign in'
};

const USERNAME = { // TBD-copy
  title: 'Choose a username',
  says: 'Pick a username so people know you on the board. You can skip and set it later.',
  label: 'Username',
  placeholder: 'your_username',
  helper: '3–20 characters. Start with a letter. Letters, numbers, and underscores.',
  checking: 'Checking…',
  length: 'Use 3 to 20 characters.',
  charset: 'Use letters, numbers, or underscores, and start with a letter.',
  taken: 'That username is taken.',
  reserved: "That username isn't available. Try another.",
  skip: 'Skip for now',
  save: 'Save username',
  change: {
    title: 'Change username',
    says: 'This is how other learners will see you.',
    helper: 'You can fix a typo for 24 hours after you first set your username. After that, you can change it once every 30 days.'
  },
  tooSoon: (date: string) => `You can change your username again on ${date}.`
};

const NEW_PASSWORD = { // TBD-copy
  title: 'Choose a new password',
  says: 'Choose a new password. Home stays closed until it is saved.',
  label: 'New password',
  hint: 'At least 8 characters.',
  short: 'Use at least 8 characters.',
  submit: 'Save password',
  network: 'The network failed. Try again.',
  unavailable: 'Sign-in is unavailable.',
  failed: 'Could not save the password.'
};

const SAVED = { // TBD-copy
  title: 'Password saved',
  says: "You're in. That link is finished.",
  next: 'Continue'
};

const USERNAME_SAVED = { // TBD-copy
  title: 'Username saved',
  says: (name: string) => `You're on the board as ${name}.`,
  next: 'Continue'
};

const SIGNED_IN = { // TBD-copy
  eyebrow: 'ACCOUNT',
  guest: 'Learner',
  email: 'Signed in with Email',
  google: 'Signed in with Google',
  note: 'Lessons, XP, and streaks stay on this device.',
  signOut: 'Sign out',
  prompt: 'Choose a username so people know you on the board.',
  setUsername: 'Set a username',
  change: 'Change',
  changeLabel: 'Change username',
  delete: 'Delete account'
};

const DELETE = { // TBD-copy
  previous: 'Back',
  title: 'Delete your account?',
  goes: (email: string) => `This permanently deletes your account for ${email}:`,
  lost: ['Your sign-in and username', 'Anything saved to your account'],
  stays: 'Lessons and progress on this phone stay here. You can keep learning as a guest.',
  label: 'Type DELETE to confirm',
  confirm: 'Delete account',
  deleting: 'Deleting account…',
  keep: 'Keep my account',
  network: 'The network failed. Try again.',
  unknown: 'Could not delete the account. Try again.',
  gone: 'Your account is gone.\nYour lessons are still here.',
  doneTitle: 'Account deleted',
  done: "You're learning as a guest now.",
  back: 'Back to lessons'
};

const T_BOY = require('../../../assets/images/mainscreen.png');
const GOOGLE_G = require('../../../assets/images/google-g.png');

// Opaque, so the bubble tail can cover the bubble border it overlaps.
function tint(accentColor: string, amount: number): string {
  const mix = (at: number) => Math.round(parseInt(accentColor.slice(at, at + 2), 16) * amount + 255 * (1 - amount));
  return `#${[1, 3, 5].map((at) => mix(at).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
}

type Dispatch = (event: AccountEvent) => void;
type SignIn = Extract<AccountView, { kind: 'signIn' }>;
type Create = Extract<AccountView, { kind: 'create' }>;
type Inbox = Extract<AccountView, { kind: 'inbox' }>;
type Forgot = Extract<AccountView, { kind: 'forgot' }>;
type Username = Extract<AccountView, { kind: 'username' }>;
type NewPassword = Extract<AccountView, { kind: 'setNewPassword' }>;
type Saved = Extract<AccountView, { kind: 'passwordSaved' }>;
type NameSaved = Extract<AccountView, { kind: 'usernameSaved' }>;
type SignedIn = Extract<AccountView, { kind: 'signedIn' }>;
type DeleteAccount = Extract<AccountView, { kind: 'deleteAccount' }>;

type AccountHeading = { text: string; style: 'title' | 'eyebrow' };

export function accountHeading(view: AccountView): AccountHeading | null {
  switch (view.kind) {
    case 'signIn': return { text: SIGN_IN.title, style: 'title' };
    case 'create': return { text: CREATE.title, style: 'title' };
    case 'forgot': return { text: FORGOT.title, style: 'title' };
    case 'setNewPassword': return { text: NEW_PASSWORD.title, style: 'title' };
    case 'username': return { text: view.mode === 'change' ? USERNAME.change.title : USERNAME.title, style: 'title' };
    case 'signedIn': return { text: SIGNED_IN.eyebrow, style: 'eyebrow' };
    default: return null;
  }
}

function TBoySays({ text, accentColor }: { text: string; accentColor: string }) {
  return (
    <View style={styles.tBoyRow}>
      <Image source={T_BOY} style={styles.tBoy} resizeMode="contain" accessibilityRole="image" accessibilityLabel="T-Boy" />
      <TBoySpeechBubble body={text} accentColor={accentColor} fill={tint(accentColor, 0.08)} layout="row" tailPosition="left" testID="account-bubble" />
    </View>
  );
}

function IconCircle({ children, accentColor }: { children: ReactNode; accentColor: string }) {
  return <View style={[styles.iconCircle, { backgroundColor: tint(accentColor, 0.12) }]} testID="account-icon-circle">{children}</View>;
}

function ProviderLine({ provider, centered }: { provider: Identity['provider']; centered?: boolean }) {
  return (
    <View style={[styles.provider, centered && styles.selfCentered]} testID="account-provider-line">
      {provider === 'google'
        ? <Image source={GOOGLE_G} style={styles.googleMark} accessible={false} testID="account-provider-mark" />
        : <Feather accessible={false} color="#64748B" name="mail" size={16} testID="account-provider-icon" />}
      <Text style={styles.providerText}>{provider === 'google' ? SIGNED_IN.google : SIGNED_IN.email}</Text>
    </View>
  );
}

function formatError(draft: string): string | undefined {
  const issue = usernameFormatIssue(draft);
  return issue ? USERNAME[issue] : undefined;
}

function usernameMessage(view: Username): { kind: 'error' | 'checking' | 'available' | 'helper' | 'notice'; text: string } {
  const invalid = formatError(view.draft);
  if (invalid) return { kind: 'error', text: invalid };
  if (view.submit.status === 'failed' && view.submit.failure === 'too_soon') {
    const retry = new Date(view.submit.retryAt);
    const year = retry.getFullYear() === new Date().getFullYear() ? {} : { year: 'numeric' as const };
    return { kind: 'notice', text: USERNAME.tooSoon(retry.toLocaleDateString(undefined, { ...year, month: 'long', day: 'numeric' })) };
  }
  const found = view.availability;
  if (found.status === 'checking' && found.value === view.draft) return { kind: 'checking', text: USERNAME.checking };
  if (found.status === 'settled' && found.value === view.draft) {
    if (found.reply === 'available') return { kind: 'available', text: `${view.draft} is available.` };
    if (found.reply === 'taken') return { kind: 'error', text: USERNAME.taken };
    if (found.reply === 'reserved' || found.reply === 'invalid') return { kind: 'error', text: USERNAME.reserved };
  }
  return { kind: 'helper', text: view.mode === 'change' ? USERNAME.change.helper : USERNAME.helper };
}

function busy(status: string): boolean {
  return status === 'submitting' || status === 'oauth';
}

type Site = 'google' | 'username' | 'email' | 'password';
const SITE: Record<SubmitFailure, Site> = {
  oauthFailed: 'google', invalidUsername: 'username', weakPassword: 'password', wrongCredentials: 'password',
  emailTaken: 'email', emailNotConfirmed: 'email', rateLimited: 'email', network: 'email', unavailable: 'email', unknown: 'email'
};

function failedAt(submit: Submit, site: Site): boolean {
  return submit.status === 'failed' && SITE[submit.failure] === site;
}

function errorAt(submit: Submit, site: Site, text: (failure: SubmitFailure) => string | undefined): string | undefined {
  return submit.status === 'failed' && failedAt(submit, site) ? text(submit.failure) : undefined;
}

function otherFailure(failure: string, copy: { network: string; unavailable: string; failed: string }): string {
  if (failure === 'network') return copy.network;
  if (failure === 'unavailable') return copy.unavailable;
  return copy.failed;
}

export function SignInView({ view, dispatch, accentColor }: { view: SignIn; dispatch: Dispatch; accentColor: string }) {
  const locked = busy(view.submit.status);
  const oauth = view.submit.status === 'oauth';
  return (
    <View style={styles.stack}>
      <TBoySays text={SIGN_IN.says} accentColor={accentColor} />
      {view.notice ? (
        <View style={[styles.callout, { backgroundColor: tint(accentColor, 0.08), borderColor: tint(accentColor, 0.3) }]} testID="account-notice">
          <Text accessibilityLiveRegion="polite">{SIGN_IN[view.notice]}</Text>
        </View>
      ) : null}
      {failedAt(view.submit, 'google') ? <GoogleError /> : null}
      <GoogleButton locked={locked} oauth={oauth} dispatch={dispatch} accentColor={accentColor} />
      <OrDivider rules />
      <Field
        label={SIGN_IN.email}
        value={view.email}
        onChangeText={(value) => dispatch({ type: 'edited', field: 'email', value })}
        accentColor={accentColor}
        editable={!locked}
        autoCapitalize="none"
        keyboardType="email-address"
        error={errorAt(view.submit, 'email', (failure) => otherFailure(failure, SIGN_IN))}
        testID="account-email"
      />
      <Field
        label={SIGN_IN.password}
        value={view.password}
        onChangeText={(value) => dispatch({ type: 'edited', field: 'password', value })}
        accentColor={accentColor}
        editable={!locked}
        secureTextEntry
        error={errorAt(view.submit, 'password', () => SIGN_IN.wrongPassword)}
        testID="account-password"
      />
      <PrimaryButton
        label={SIGN_IN.submit}
        onPress={() => dispatch({ type: 'submitted' })}
        accentColor={accentColor}
        disabled={locked}
        loading={view.submit.status === 'submitting'}
        testID="account-submit"
      />
      <LinkButton
        label={SIGN_IN.forgot}
        onPress={() => dispatch({ type: 'navigated', to: 'forgot' })}
        accentColor={accentColor}
        disabled={locked}
        start
        testID="account-forgot"
      />
      <LinkButton
        label={SIGN_IN.create}
        onPress={() => dispatch({ type: 'navigated', to: 'create' })}
        accentColor={accentColor}
        disabled={locked}
        start
        testID="account-create"
      />
    </View>
  );
}

export function CreateView({ view, dispatch, accentColor }: { view: Create; dispatch: Dispatch; accentColor: string }) {
  const locked = busy(view.submit.status);
  const usernameError = errorAt(view.submit, 'username', () => formatError(view.username));
  const weak = errorAt(view.submit, 'password', (failure) => failure === 'weakPassword' ? CREATE.passwordShort : undefined);
  return (
    <View style={styles.stack}>
      <TBoySays text={CREATE.says} accentColor={accentColor} />
      {failedAt(view.submit, 'google') ? <GoogleError /> : null}
      <GoogleButton locked={locked} oauth={view.submit.status === 'oauth'} dispatch={dispatch} accentColor={accentColor} />
      <OrDivider />
      <Field
        label={CREATE.username}
        value={view.username}
        placeholder={USERNAME.placeholder}
        onChangeText={(value) => dispatch({ type: 'edited', field: 'username', value })}
        accentColor={accentColor}
        editable={!locked}
        autoCapitalize="none"
        error={usernameError}
        testID="account-username"
      />
      {usernameError ? null : <Text style={styles.helper}>{CREATE.usernameHelper}</Text>}
      <Field
        label={CREATE.email}
        value={view.email}
        onChangeText={(value) => dispatch({ type: 'edited', field: 'email', value })}
        accentColor={accentColor}
        editable={!locked}
        autoCapitalize="none"
        keyboardType="email-address"
        error={errorAt(view.submit, 'email', (failure) => failure === 'emailTaken' ? CREATE.emailTaken : otherFailure(failure, CREATE))}
        testID="account-email"
      />
      <Field
        label={CREATE.password}
        value={view.password}
        onChangeText={(value) => dispatch({ type: 'edited', field: 'password', value })}
        accentColor={accentColor}
        editable={!locked}
        secureTextEntry
        error={weak}
        testID="account-password"
      />
      {weak ? null : <Text style={styles.helper}>{CREATE.passwordHint}</Text>}
      <PrimaryButton
        label={CREATE.submit}
        onPress={() => dispatch({ type: 'submitted' })}
        accentColor={accentColor}
        disabled={locked}
        loading={view.submit.status === 'submitting'}
        testID="account-submit"
      />
      <LinkButton
        label={CREATE.back}
        onPress={() => dispatch({ type: 'navigated', to: 'signIn' })}
        accentColor={accentColor}
        disabled={locked}
        testID="account-create-back"
      />
    </View>
  );
}

export function ForgotView({ view, dispatch, accentColor }: { view: Forgot; dispatch: Dispatch; accentColor: string }) {
  const locked = busy(view.submit.status);
  const failure = view.submit.status === 'failed' ? view.submit.failure : '';
  return (
    <View style={styles.stack}>
      <TBoySays text={FORGOT.says} accentColor={accentColor} />
      <Field
        label={FORGOT.email}
        value={view.email}
        onChangeText={(value) => dispatch({ type: 'edited', field: 'email', value })}
        accentColor={accentColor}
        editable={!locked}
        autoCapitalize="none"
        keyboardType="email-address"
        error={failure ? otherFailure(failure, FORGOT) : undefined}
        testID="account-email"
      />
      <PrimaryButton
        label={FORGOT.submit}
        onPress={() => dispatch({ type: 'submitted' })}
        accentColor={accentColor}
        disabled={locked}
        loading={view.submit.status === 'submitting'}
        testID="account-send"
      />
      <LinkButton
        label={FORGOT.back}
        onPress={() => dispatch({ type: 'navigated', to: 'signIn' })}
        accentColor={accentColor}
        disabled={locked}
        testID="account-forgot-back"
      />
    </View>
  );
}

function CheckingRing({ color }: { color: string }) {
  const turn = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    const spin = Animated.loop(Animated.timing(turn, {
      toValue: 1, duration: 900, easing: Easing.linear, useNativeDriver: true
    }));
    spin.start();
    return () => spin.stop();
  }, [turn]);
  const rotate = turn.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  return <Animated.View testID="account-username-checking" style={[styles.ring, { borderColor: color, transform: [{ rotate }] }]} />;
}

function GoogleButton({ locked, oauth, dispatch, accentColor }: {
  locked: boolean; oauth: boolean; dispatch: Dispatch; accentColor: string;
}) {
  return (
    <Pressable
      accessibilityLabel={GOOGLE.label}
      accessibilityRole="button"
      accessibilityState={{ busy: oauth, disabled: locked }}
      disabled={locked}
      onPress={() => {
        if (!locked) dispatch({ type: 'providerChosen', provider: 'google' });
      }}
      style={[styles.google, locked ? styles.locked : null]}
      testID="account-google"
    >
      {oauth ? (
        <ActivityIndicator color={accentColor} testID="account-google-spinner" />
      ) : (
        <Image source={GOOGLE_G} style={styles.googleMark} accessible={false} testID="account-google-mark" />
      )}
      <Text style={styles.googleLabel}>{GOOGLE.label}</Text>
    </Pressable>
  );
}

function OrDivider({ rules = false }: { rules?: boolean }) {
  return (
    <View style={styles.or} testID="account-or">
      {rules ? <View style={styles.rule} /> : null}
      <Text style={styles.orText}>{GOOGLE.or}</Text>
      {rules ? <View style={styles.rule} /> : null}
    </View>
  );
}

function GoogleError() {
  return <View style={styles.error}>
    <Feather accessible={false} color="#B91C1C" name="alert-circle" size={16} />
    <Text accessibilityRole="alert" style={styles.errorText} testID="account-google-error">{GOOGLE.failed}</Text>
  </View>;
}

export function UsernameView({ view, dispatch, accentColor }: { view: Username; dispatch: Dispatch; accentColor: string }) {
  const locked = view.submit.status === 'submitting';
  const message = usernameMessage(view);
  const changing = view.mode === 'change';
  const trailing = message.kind === 'checking'
    ? <CheckingRing color={accentColor} />
    : message.kind === 'available'
      ? <Feather accessible={false} color={accentColor} name="check-circle" size={18} testID="account-username-available-icon" />
      : undefined;
  return (
    <View style={styles.stack}>
      <TBoySays text={changing ? USERNAME.change.says : USERNAME.says} accentColor={accentColor} />
      {view.identity.provider === 'google' && !changing ? <ProviderLine provider="google" centered /> : null}
      <Field
        label={USERNAME.label}
        value={view.draft}
        placeholder={USERNAME.placeholder}
        onChangeText={(value) => dispatch({ type: 'usernameEdited', value })}
        accentColor={accentColor}
        editable={!locked}
        autoCapitalize="none"
        error={message.kind === 'error' ? message.text : undefined}
        testID="account-username"
        trailing={trailing}
      />
      {message.kind === 'checking' ? (
        <View>
          <Text accessibilityLiveRegion="polite" style={styles.checking}>{message.text}</Text>
        </View>
      ) : null}
      {message.kind === 'available' || message.kind === 'notice' ? (
        <Text accessibilityLiveRegion="polite" style={styles.ink} testID={message.kind === 'notice' ? 'account-username-notice' : 'account-username-available'}>{message.text}</Text>
      ) : null}
      {message.kind === 'helper' ? <Text style={styles.helper}>{message.text}</Text> : null}
      <PrimaryButton
        label={USERNAME.save}
        onPress={() => dispatch({ type: 'usernameSaved' })}
        accentColor={accentColor}
        disabled={usernameSaveBlocked(view)}
        loading={locked}
        testID="account-username-save"
      />
      {changing ? null : (
        <LinkButton
          label={USERNAME.skip}
          onPress={() => dispatch({ type: 'usernameSkipped' })}
          accentColor={accentColor}
          disabled={locked}
          testID="account-username-skip"
        />
      )}
    </View>
  );
}

export function InboxView({ view, dispatch, accentColor }: { view: Inbox; dispatch: Dispatch; accentColor: string }) {
  const copy = INBOX[view.reason];
  return (
    <View style={styles.stack}>
      <IconCircle accentColor={accentColor}>
        {view.reason === 'passwordReset'
          ? <Feather accessible={false} color={accentColor} name="mail" size={28} testID="account-icon" />
          : <MaterialCommunityIcons accessible={false} color={accentColor} name="email-check-outline" size={28} testID="account-icon" />}
      </IconCircle>
      <Text style={[styles.title, styles.centered]}>{copy.title}</Text>
      <TBoySays text={copy.says} accentColor={accentColor} />
      <Text style={styles.centered}>{copy.body(view.email)}</Text>
      <SecondaryButton
        label={INBOX.back}
        onPress={() => dispatch({ type: 'navigated', to: 'signIn' })}
        accentColor={accentColor}
        testID="account-back"
      />
    </View>
  );
}

export function SetNewPasswordView({ view, dispatch, accentColor }: { view: NewPassword; dispatch: Dispatch; accentColor: string }) {
  const locked = busy(view.submit.status);
  const error = view.submit.status === 'failed'
    ? view.submit.failure === 'weakPassword' ? NEW_PASSWORD.short : otherFailure(view.submit.failure, NEW_PASSWORD)
    : undefined;
  return (
    <View style={styles.stack}>
      <TBoySays text={NEW_PASSWORD.says} accentColor={accentColor} />
      <Field
        label={NEW_PASSWORD.label}
        value={view.password}
        onChangeText={(value) => dispatch({ type: 'edited', field: 'password', value })}
        accentColor={accentColor}
        editable={!locked}
        secureTextEntry
        error={error}
        testID="account-new-password"
      />
      {error ? null : <Text style={styles.helper}>{NEW_PASSWORD.hint}</Text>}
      <PrimaryButton
        label={NEW_PASSWORD.submit}
        onPress={() => dispatch({ type: 'submitted' })}
        accentColor={accentColor}
        disabled={locked}
        loading={view.submit.status === 'submitting'}
        testID="account-submit"
      />
    </View>
  );
}

export function PasswordSavedView({ view, onContinue, accentColor }: { view: Saved; onContinue: (identity: Saved['identity']) => void; accentColor: string }) {
  return (
    <View style={styles.stack}>
      <IconCircle accentColor={accentColor}>
        <Feather accessible={false} color={accentColor} name="check" size={28} testID="account-icon" />
      </IconCircle>
      <Text style={[styles.title, styles.centered]}>{SAVED.title}</Text>
      <TBoySays text={SAVED.says} accentColor={accentColor} />
      <PrimaryButton label={SAVED.next} onPress={() => onContinue(view.identity)} accentColor={accentColor} testID="account-continue" />
    </View>
  );
}

export function UsernameSavedView({ view, onContinue, accentColor }: { view: NameSaved; onContinue: (identity: NameSaved['identity']) => void; accentColor: string }) {
  return (
    <View style={styles.stack}>
      <IconCircle accentColor={accentColor}>
        <Feather accessible={false} color={accentColor} name="check" size={28} testID="account-icon" />
      </IconCircle>
      <Text style={[styles.title, styles.centered]}>{USERNAME_SAVED.title}</Text>
      <TBoySays text={USERNAME_SAVED.says(view.identity.username)} accentColor={accentColor} />
      <PrimaryButton label={USERNAME_SAVED.next} onPress={() => onContinue(view.identity)} accentColor={accentColor} testID="account-continue" />
    </View>
  );
}

export function SignedInView({ view, dispatch, accentColor }: { view: SignedIn; dispatch: Dispatch; accentColor: string }) {
  const { identity, signingOut } = view;
  const name = identity.username ?? SIGNED_IN.guest;
  const chooseUsername = () => dispatch({ type: 'usernameEntryChosen' });
  return (
    <View style={styles.stack}>
      <View style={styles.profile}>
        <View style={[styles.avatar, { backgroundColor: tint(accentColor, 0.12) }]} testID="account-avatar-circle">
          <Text style={[styles.initial, { color: accentColor }]} testID="account-avatar">{name.charAt(0).toUpperCase()}</Text>
        </View>
        <Text style={styles.title} testID="account-name">{name}</Text>
        {identity.username === null ? null : (
          <LinkButton label={SIGNED_IN.change} accessibilityLabel={SIGNED_IN.changeLabel} onPress={chooseUsername} accentColor={accentColor} disabled={signingOut} testID="account-username-entry" />
        )}
        <Text style={styles.helper} testID="account-email">{identity.email}</Text>
        <ProviderLine provider={identity.provider} />
      </View>
      <View style={[styles.card, { backgroundColor: tint(accentColor, 0.08) }]} testID="account-note">
        <Text style={styles.centered}>{SIGNED_IN.note}</Text>
      </View>
      {identity.username === null ? (
        <View style={[styles.card, { backgroundColor: tint(accentColor, 0.12) }]} testID="account-username-prompt">
          <Text style={styles.centered}>{SIGNED_IN.prompt}</Text>
          <PrimaryButton label={SIGNED_IN.setUsername} onPress={chooseUsername} accentColor={accentColor} disabled={signingOut} testID="account-username-entry" />
        </View>
      ) : null}
      <SecondaryButton
        label={SIGNED_IN.signOut}
        onPress={() => dispatch({ type: 'signOutRequested' })}
        accentColor={accentColor}
        icon="log-out"
        loading={signingOut}
        testID="account-sign-out"
      />
      <DestructiveButton label={SIGNED_IN.delete} onPress={() => dispatch({ type: 'deleteRequested' })} accentColor={accentColor} disabled={signingOut} testID="account-delete" />
    </View>
  );
}

export function DeleteAccountView({ view, dispatch, accentColor }: { view: DeleteAccount; dispatch: Dispatch; accentColor: string }) {
  const { deletion } = view;
  const deleting = deletion.phase === 'deleting';
  return (
    <View style={styles.stack}>
      <Text style={styles.title}>{DELETE.title}</Text>
      <View style={styles.lost}>
        <Text>{DELETE.goes(view.identity.email)}</Text>
        {DELETE.lost.map((item) => (
          <View key={item} style={styles.bullet}>
            <Text accessible={false}>•</Text>
            <Text>{item}</Text>
          </View>
        ))}
      </View>
      <View style={[styles.callout, { backgroundColor: tint(accentColor, 0.08), borderColor: tint(accentColor, 0.3) }]} testID="account-delete-callout">
        <Text>{DELETE.stays}</Text>
      </View>
      <Field
        label={DELETE.label}
        value={deleting ? DELETE_WORD : deletion.typed}
        onChangeText={(value) => dispatch({ type: 'edited', field: 'typed', value })}
        accentColor={accentColor}
        autoCapitalize="characters"
        editable={!deleting}
        error={!deleting && deletion.failure ? DELETE[deletion.failure] : undefined}
        testID="account-delete-input"
      />
      <DestructiveButton
        label={deleting ? DELETE.deleting : DELETE.confirm}
        onPress={() => dispatch({ type: 'deleteConfirmed' })}
        accentColor={accentColor}
        disabled={!isDeleteArmed(deletion)}
        loading={deleting}
        confirm
        testID="account-delete-confirm"
      />
      <SecondaryButton
        label={DELETE.keep}
        onPress={() => dispatch({ type: 'deleteCancelled' })}
        accentColor={accentColor}
        disabled={deleting}
        testID="account-delete-keep"
      />
    </View>
  );
}

export function DeleteBackLink({ onPress, accentColor }: { onPress: () => void; accentColor: string }) {
  return (
    <Pressable accessibilityLabel={DELETE.previous} accessibilityRole="button" onPress={onPress} style={styles.back} testID="account-delete-back">
      <Feather accessible={false} color={accentColor} name="chevron-left" size={20} />
      <Text style={[styles.backLabel, { color: accentColor }]}>{DELETE.previous}</Text>
    </Pressable>
  );
}

export function AccountDeletedView({ onBack, accentColor }: { onBack: () => void; accentColor: string }) {
  return (
    <View style={styles.stack}>
      <TBoySays text={DELETE.gone} accentColor={accentColor} />
      <Text style={[styles.title, styles.centered]}>{DELETE.doneTitle}</Text>
      <Text style={styles.centered}>{DELETE.done}</Text>
      <PrimaryButton label={DELETE.back} onPress={onBack} accentColor={accentColor} testID="account-deleted-back" />
    </View>
  );
}

const styles = StyleSheet.create({
  profile: { alignItems: 'center', gap: 4 },
  avatar: { alignItems: 'center', borderRadius: 28, height: 56, justifyContent: 'center', width: 56 },
  initial: { fontSize: 24, fontWeight: '800' },
  provider: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  selfCentered: { alignSelf: 'center' },
  providerText: { color: '#64748B', fontWeight: '600' },
  card: { alignItems: 'stretch', borderRadius: 12, gap: 10, padding: 12 },
  stack: { gap: 12 },
  google: {
    alignItems: 'center', backgroundColor: '#FFFFFF', borderColor: '#64748B', borderRadius: 12,
    borderWidth: 1, flexDirection: 'row', gap: 8, justifyContent: 'center', minHeight: 48
  },
  googleLabel: { color: '#102A43', fontSize: 15, fontWeight: '800' },
  googleMark: { height: 18, width: 18 },
  or: { alignItems: 'center', flexDirection: 'row', gap: 10, justifyContent: 'center' },
  rule: { backgroundColor: '#CBD5E1', flex: 1, height: 1 },
  orText: { color: '#64748B', fontSize: 13, fontWeight: '600' },
  helper: { color: '#64748B', fontSize: 13 },
  locked: { opacity: 0.55 },
  error: { alignItems: 'center', flexDirection: 'row', gap: 6 },
  checking: { color: '#64748B', fontSize: 13, fontWeight: '600' },
  ring: {
    borderRadius: 9, borderTopColor: 'transparent', borderWidth: 2, height: 18, width: 18
  },
  ink: { color: '#102A43', flexShrink: 1, fontSize: 13, fontWeight: '700' },
  errorText: { color: '#B91C1C', flexShrink: 1, fontSize: 13, fontWeight: '700' },
  title: { color: '#102A43', fontSize: 20, fontWeight: '800' },
  lost: { gap: 4 },
  bullet: { flexDirection: 'row', gap: 8, paddingLeft: 4 },
  callout: { borderRadius: 10, borderWidth: 1, padding: 12 },
  back: { alignItems: 'center', flexDirection: 'row', minHeight: 44 },
  backLabel: { fontSize: 15, fontWeight: '700' },
  tBoyRow: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  tBoy: { height: 96, width: 82 },
  centered: { textAlign: 'center' },
  iconCircle: { alignItems: 'center', alignSelf: 'center', borderRadius: 32, height: 64, justifyContent: 'center', width: 64 }
});
