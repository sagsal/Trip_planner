import { useState } from 'react';
import { View, TextInput, StyleSheet, KeyboardAvoidingView, Platform, ScrollView, Text, Pressable } from 'react-native';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { signUp } from '../lib/api';
import { C, SITE } from '../lib/theme';
import { Button, H1, Body, Kicker } from '../components/ui';

/** A new tripshare account, made right in the app (the same account works on tripshare.org) */
export default function SignUp() {
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const go = async () => {
    setError('');
    if (!name.trim() || !email.trim() || !password) return setError('Please fill in your name, email and a password.');
    if (password.length < 8) return setError('Please use a password of at least 8 characters.');
    if (!agree) return setError('Please agree to the Terms of Use and Privacy Policy.');
    setBusy(true);
    try {
      await signUp(name, email, password);
      router.replace('/');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t create your account.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView contentContainerStyle={s.wrap} keyboardShouldPersistTaps="handled">
        <Kicker>JOIN TRIPSHARE</Kicker>
        <H1>Create your account</H1>
        <Body style={{ marginBottom: 22 }}>Free. Use it here and on tripshare.org to share the trips you take.</Body>
        <Text style={s.label}>YOUR NAME</Text>
        <TextInput style={s.input} value={name} onChangeText={setName} textContentType="name" autoComplete="name" />
        <Text style={s.label}>EMAIL</Text>
        <TextInput style={s.input} value={email} onChangeText={setEmail} autoCapitalize="none" autoCorrect={false} keyboardType="email-address" textContentType="emailAddress" autoComplete="email" />
        <Text style={s.label}>PASSWORD (8+ CHARACTERS)</Text>
        <TextInput style={s.input} value={password} onChangeText={setPassword} secureTextEntry textContentType="newPassword" autoComplete="new-password" />
        <Pressable onPress={() => setAgree(!agree)} style={s.agree} accessibilityRole="checkbox" accessibilityState={{ checked: agree }}>
          <View style={[s.box, agree && s.boxOn]}>{agree && <Text style={s.tick}>✓</Text>}</View>
          <Text style={s.agreeText}>
            I agree to the{' '}
            <Text style={s.a} onPress={() => WebBrowser.openBrowserAsync(`${SITE}/terms`)}>Terms of Use</Text> and{' '}
            <Text style={s.a} onPress={() => WebBrowser.openBrowserAsync(`${SITE}/privacy`)}>Privacy Policy</Text>
          </Text>
        </Pressable>
        {!!error && <Text style={s.error}>{error}</Text>}
        <Button label="Create account" onPress={go} busy={busy} style={{ marginTop: 8 }} />
        <Button kind="link" label="Already have an account? Sign in" onPress={() => router.replace('/login')} style={{ marginTop: 14 }} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  wrap: { padding: 24, paddingTop: 32 },
  label: { fontFamily: 'Menlo', fontSize: 11, letterSpacing: 1.2, color: C.quiet, marginBottom: 6 },
  input: { minHeight: 50, borderRadius: 10, borderWidth: 1, borderColor: C.line, backgroundColor: C.white, paddingHorizontal: 14, fontSize: 17, color: C.ink, marginBottom: 16 },
  agree: { flexDirection: 'row', alignItems: 'flex-start', gap: 12, marginBottom: 14 },
  box: { width: 24, height: 24, borderWidth: 1.5, borderColor: C.ink, alignItems: 'center', justifyContent: 'center', marginTop: 1 },
  boxOn: { backgroundColor: C.ink },
  tick: { color: C.paper, fontSize: 15 },
  agreeText: { flex: 1, fontSize: 15, lineHeight: 22, color: C.inkSoft },
  a: { color: C.teal, textDecorationLine: 'underline' },
  error: { color: C.red, fontSize: 15, marginBottom: 10 },
});
