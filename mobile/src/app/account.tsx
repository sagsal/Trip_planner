import { useEffect, useState } from 'react';
import { ScrollView, Text, TextInput, StyleSheet, Alert, View } from 'react-native';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { getMember, signOut, deleteAccount, type Member } from '../lib/api';
import { pauseRecording, clearLog } from '../lib/tracker';
import { resetTrip } from '../lib/store';
import { C, SITE } from '../lib/theme';
import { Button, Card, Kicker, Body, RowLink } from '../components/ui';
import { TabBar } from '../components/TabBar';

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
    <View style={{ flex: 1 }}>
    <ScrollView contentContainerStyle={s.wrap} keyboardShouldPersistTaps="handled">
      <Kicker>SIGNED IN AS</Kicker>
      <Text style={s.name}>{member?.name || '…'}</Text>
      <Text style={s.email}>{member?.email || ''}</Text>

      <View style={{ marginTop: 18 }}>
        <RowLink icon="globe-outline" label="My trips on tripshare.org" detail="Edit, share or delete trips you’ve saved" onPress={() => WebBrowser.openBrowserAsync(`${SITE}/account`)} />
        <RowLink icon="help-circle-outline" label="How tripshare works" onPress={() => router.push('/welcome')} />
        <RowLink icon="document-text-outline" label="What the app noticed" detail="The recording log" onPress={() => router.push('/log')} />
        <RowLink icon="shield-checkmark-outline" label="Privacy policy" onPress={() => WebBrowser.openBrowserAsync(`${SITE}/privacy`)} />
        <RowLink icon="reader-outline" label="Terms of use" onPress={() => WebBrowser.openBrowserAsync(`${SITE}/terms`)} />
      </View>
      <Button kind="outline" icon="log-out-outline" label="Sign out" onPress={async () => { await signOut(); router.replace('/login'); }} style={{ marginTop: 22 }} />

      <Card style={{ marginTop: 26 }}>
        <Kicker style={{ color: C.red }}>DELETE ACCOUNT</Kicker>
        <Body>Deletes your tripshare account and every trip, place, photo and comment in it, on the app and on tripshare.org. It can’t be undone.</Body>
        {!deleting ? (
          <Button kind="outline" danger icon="trash-outline" label="Delete my account" onPress={() => setDeleting(true)} style={{ marginTop: 12 }} />
        ) : (
          <View style={{ marginTop: 14 }}>
            <Text style={s.label}>YOUR PASSWORD, TO CONFIRM</Text>
            <TextInput style={s.input} value={password} onChangeText={setPassword} secureTextEntry textContentType="password" autoComplete="password" />
            {!!error && <Text style={s.error}>{error}</Text>}
            <Button danger icon="trash" label="Delete my account for good" onPress={confirmDelete} busy={busy} />
            <Button kind="link" label="Cancel" onPress={() => { setDeleting(false); setPassword(''); setError(''); }} />
          </View>
        )}
      </Card>
    </ScrollView>
    <TabBar current="account" />
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { padding: 22, paddingBottom: 60 },
  name: { fontFamily: 'Georgia', fontSize: 28, color: C.ink },
  email: { fontSize: 15, color: C.quiet, marginTop: 4 },
  label: { fontFamily: 'Menlo', fontSize: 11, letterSpacing: 1.2, color: C.quiet, marginBottom: 6 },
  input: { minHeight: 50, borderRadius: 10, borderWidth: 1, borderColor: C.line, backgroundColor: C.white, paddingHorizontal: 14, fontSize: 17, color: C.ink, marginBottom: 12 },
  error: { color: C.red, fontSize: 15, marginBottom: 10 },
});
