import { useState } from 'react';
import { View, TextInput, StyleSheet, KeyboardAvoidingView, Platform, ScrollView, Text } from 'react-native';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { signIn } from '../lib/api';
import { C, SITE } from '../lib/theme';
import { Button, H1, Body, Kicker } from '../components/ui';

export default function Login() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const go = async () => {
    setError('');
    if (!email.trim() || !password) return setError('Enter your email and password.');
    setBusy(true);
    try {
      await signIn(email, password);
      router.replace('/');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Sign-in failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={s.wrap} keyboardShouldPersistTaps="handled">
        <Kicker>WELCOME</Kicker>
        <H1>Sign in to tripshare</H1>
        <Body style={{ marginBottom: 22 }}>Use the same email and password as on tripshare.org.</Body>
        <Text style={s.label}>EMAIL</Text>
        <TextInput style={s.input} value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" textContentType="username" autoComplete="email" />
        <Text style={s.label}>PASSWORD</Text>
        <TextInput style={s.input} value={password} onChangeText={setPassword} secureTextEntry textContentType="password" autoComplete="password" onSubmitEditing={go} returnKeyType="go" />
        {!!error && <Text style={s.error}>{error}</Text>}
        <Button label="SIGN IN" onPress={go} busy={busy} style={{ marginTop: 8 }} />
        <View style={{ marginTop: 18 }}>
          <Button kind="link" label="NEW TO TRIPSHARE? CREATE AN ACCOUNT" onPress={() => WebBrowser.openBrowserAsync(`${SITE}/register`)} />
          <Button kind="link" label="FORGOT YOUR PASSWORD?" onPress={() => WebBrowser.openBrowserAsync(`${SITE}/login`)} />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  wrap: { padding: 24, paddingTop: 32 },
  label: { fontFamily: 'Menlo', fontSize: 11, letterSpacing: 1.2, color: C.quiet, marginBottom: 6 },
  input: { minHeight: 50, borderWidth: 1, borderColor: C.line, backgroundColor: C.white, paddingHorizontal: 14, fontSize: 17, color: C.ink, marginBottom: 16 },
  error: { color: C.red, fontSize: 15, marginBottom: 10 },
});
