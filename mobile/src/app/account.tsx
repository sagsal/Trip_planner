import { useEffect, useState } from 'react';
import { ScrollView, Text, TextInput, StyleSheet, Alert, View } from 'react-native';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { getMember, signOut, deleteAccount, type Member } from '../lib/api';
import { pauseRecording, clearLog } from '../lib/tracker';
import { resetTrip } from '../lib/store';
import { C, SITE } from '../lib/theme';
import { Button, Card, Kicker, Body } from '../components/ui';

/** Your account: who you're signed in as, sign out, and deleting the account */
export default function Account() {
  const [member, setMember] = useState<Member | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => { getMember().then(setMember); }, []);

  // Everything recorded on this phone goes too, so nothing of the account is left behind
  const clearPhone = async () => {
    await pauseRecording().catch(() => {});
    resetTrip();
    clearLog();
  };

  const confirmDelete = () => {
    if (!password) return setError('Enter your password to confirm.');
    Alert.alert(
      'Delete your account?',
      'Your account, your trips and everything in them are deleted from tripshare for good. This can’t be undone.',
      [
        { text: 'Keep my account', style: 'cancel' },
        {
          text: 'Delete for good', style: 'destructive', onPress: async () => {
            setError(''); setBusy(true);
            try {
              await deleteAccount(password);
              await clearPhone();
              Alert.alert('Account deleted', 'Your tripshare account and trips have been deleted.');
              router.replace('/login');
            } catch (e) {
              setError(e instanceof Error ? e.message : 'Couldn’t delete the account. Please try again.');
            } finally {
              setBusy(false);
            }
          },
        },
      ],
    );
  };

  return (
    <ScrollView contentContainerStyle={s.wrap} keyboardShouldPersistTaps="handled">
      <Kicker>SIGNED IN AS</Kicker>
      <Text style={s.name}>{member?.name || '…'}</Text>
      <Text style={s.email}>{member?.email || ''}</Text>

      <Button kind="outline" label="MY TRIPS ON TRIPSHARE.ORG" onPress={() => WebBrowser.openBrowserAsync(`${SITE}/account`)} style={{ marginTop: 22 }} />
      <Button kind="outline" label="SIGN OUT" onPress={async () => { await signOut(); router.replace('/login'); }} style={{ marginTop: 10 }} />
      <Button kind="link" label="PRIVACY POLICY" onPress={() => WebBrowser.openBrowserAsync(`${SITE}/privacy`)} style={{ marginTop: 10 }} />
      <Button kind="link" label="TERMS OF USE" onPress={() => WebBrowser.openBrowserAsync(`${SITE}/terms`)} />

      <Card style={{ marginTop: 26 }}>
        <Kicker style={{ color: C.red }}>DELETE ACCOUNT</Kicker>
        <Body>Deletes your tripshare account and every trip, place, photo and comment in it, on the app and on tripshare.org. It can’t be undone.</Body>
        {!deleting ? (
          <Button kind="link" label="DELETE MY ACCOUNT" onPress={() => setDeleting(true)} style={{ marginTop: 8 }} />
        ) : (
          <View style={{ marginTop: 14 }}>
            <Text style={s.label}>YOUR PASSWORD, TO CONFIRM</Text>
            <TextInput style={s.input} value={password} onChangeText={setPassword} secureTextEntry textContentType="password" autoComplete="password" />
            {!!error && <Text style={s.error}>{error}</Text>}
            <Button label="DELETE MY ACCOUNT FOR GOOD" onPress={confirmDelete} busy={busy} style={{ backgroundColor: C.red }} />
            <Button kind="link" label="CANCEL" onPress={() => { setDeleting(false); setPassword(''); setError(''); }} />
          </View>
        )}
      </Card>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  wrap: { padding: 22, paddingBottom: 60 },
  name: { fontFamily: 'Georgia', fontSize: 28, color: C.ink },
  email: { fontSize: 15, color: C.quiet, marginTop: 4 },
  label: { fontFamily: 'Menlo', fontSize: 11, letterSpacing: 1.2, color: C.quiet, marginBottom: 6 },
  input: { minHeight: 50, borderWidth: 1, borderColor: C.line, backgroundColor: C.white, paddingHorizontal: 14, fontSize: 17, color: C.ink, marginBottom: 12 },
  error: { color: C.red, fontSize: 15, marginBottom: 10 },
});
