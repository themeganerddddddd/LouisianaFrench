import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

import { canDismiss, type AccountEvent, type AccountView } from '../../account/accountMachine';
import { accountHeading, AccountDeletedView, CreateView, DeleteAccountView, DeleteBackLink, ForgotView, InboxView, PasswordSavedView, SetNewPasswordView, SignedInView, SignInView, UsernameSavedView, UsernameView } from './accountViews';

type Props = {
  visible: boolean;
  view: AccountView;
  dispatch: (event: AccountEvent) => void;
  onClose: () => void;
  accentColor: string;
};

export function AccountModal({ visible, view, dispatch, onClose, accentColor }: Props) {
  const dismiss = canDismiss(view);
  const heading = accountHeading(view);
  const showClose = dismiss && view.kind !== 'usernameSaved';
  function close() {
    if (!dismiss) return;
    if (view.kind === 'username') dispatch({ type: 'usernameSkipped' });
    if (view.kind === 'usernameSaved') dispatch({ type: 'opened', identity: view.identity });
    onClose();
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={close}>
      <Pressable style={styles.scrim} onPress={close} testID="account-backdrop">
        <Pressable onPress={() => {}} testID="account-modal" style={styles.card}>
          {showClose || heading ? (
            <View style={styles.header} testID="account-header">
              {dismiss && view.kind === 'deleteAccount' ? (
                <DeleteBackLink onPress={() => dispatch({ type: 'deleteCancelled' })} accentColor={accentColor} />
              ) : null}
              {heading ? <Text accessibilityRole="header" style={styles[heading.style]}>{heading.text}</Text> : null}
              {showClose ? (
                <Pressable
                  accessibilityLabel="Close"
                  accessibilityRole="button"
                  onPress={close}
                  style={styles.close}
                  testID="account-close"
                >
                  <Text style={[styles.closeLabel, { color: accentColor }]}>Close</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}
          {view.kind === 'signIn' ? (
            <SignInView view={view} dispatch={dispatch} accentColor={accentColor} />
          ) : null}
          {view.kind === 'create' ? (
            <CreateView view={view} dispatch={dispatch} accentColor={accentColor} />
          ) : null}
          {view.kind === 'forgot' ? (
            <ForgotView view={view} dispatch={dispatch} accentColor={accentColor} />
          ) : null}
          {view.kind === 'inbox' ? <InboxView view={view} dispatch={dispatch} accentColor={accentColor} /> : null}
          {view.kind === 'setNewPassword' ? (
            <SetNewPasswordView view={view} dispatch={dispatch} accentColor={accentColor} />
          ) : null}
          {view.kind === 'passwordSaved' ? (
            <PasswordSavedView
              view={view}
              accentColor={accentColor}
              onContinue={(identity) => {
                dispatch({ type: 'opened', identity });
                onClose();
              }}
            />
          ) : null}
          {view.kind === 'usernameSaved' ? (
            <UsernameSavedView view={view} accentColor={accentColor} onContinue={(identity) => dispatch({ type: 'opened', identity })} />
          ) : null}
          {view.kind === 'signedIn' ? <SignedInView view={view} dispatch={dispatch} accentColor={accentColor} /> : null}
          {view.kind === 'deleteAccount' ? (
            <DeleteAccountView view={view} dispatch={dispatch} accentColor={accentColor} />
          ) : null}
          {view.kind === 'accountDeleted' ? (
            <AccountDeletedView
              accentColor={accentColor}
              onBack={() => {
                dispatch({ type: 'opened', identity: null });
                onClose();
              }}
            />
          ) : null}
          {view.kind === 'username' ? (
            <UsernameView view={view} dispatch={dispatch} accentColor={accentColor} />
          ) : null}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  scrim: {
    flex: 1,
    backgroundColor: 'rgba(16, 42, 67, 0.45)',
    justifyContent: 'center',
    padding: 24
  },
  card: {
    alignSelf: 'center',
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    maxWidth: 420,
    padding: 16,
    width: '100%'
  },
  header: { alignItems: 'center', flexDirection: 'row', gap: 8, marginBottom: 4, minHeight: 44 },
  title: { color: '#102A43', flexShrink: 1, fontSize: 20, fontWeight: '800' },
  eyebrow: { color: '#64748B', fontSize: 12, fontWeight: '800', letterSpacing: 1.2 },
  close: { justifyContent: 'center', marginLeft: 'auto', minHeight: 44, minWidth: 44 },
  closeLabel: { fontSize: 15, fontWeight: '700' }
});
