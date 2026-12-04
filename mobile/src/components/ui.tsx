import { Pressable, Text, View, StyleSheet, ActivityIndicator, type ViewStyle, type TextStyle } from 'react-native';
import type { ReactNode } from 'react';
import { C } from '../lib/theme';

export const serif = 'Georgia';
export const mono = 'Menlo';

export function Kicker({ children, style }: { children: ReactNode; style?: TextStyle }) {
  return <Text style={[s.kicker, style]}>{children}</Text>;
}

export function H1({ children }: { children: ReactNode }) {
  return <Text style={s.h1}>{children}</Text>;
}

export function Body({ children, style }: { children: ReactNode; style?: TextStyle }) {
  return <Text style={[s.body, style]}>{children}</Text>;
}

export function Button({
  label, onPress, kind = 'dark', disabled, busy, style,
}: { label: string; onPress: () => void; kind?: 'dark' | 'outline' | 'link'; disabled?: boolean; busy?: boolean; style?: ViewStyle }) {
  const dark = kind === 'dark';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: !!disabled || !!busy }}
      onPress={disabled || busy ? undefined : onPress}
      style={({ pressed }) => [
        kind === 'link' ? s.link : s.btn,
        dark && { backgroundColor: C.ink },
        kind === 'outline' && { borderWidth: 1, borderColor: C.ink, backgroundColor: C.white },
        (disabled || busy) && { opacity: 0.5 },
        pressed && { opacity: 0.8 },
        style,
      ]}
    >
      {busy ? <ActivityIndicator color={dark ? C.paper : C.ink} /> : (
        <Text style={[kind === 'link' ? s.linkText : s.btnText, { color: dark ? C.paper : kind === 'link' ? C.teal : C.ink }]}>{label}</Text>
      )}
    </Pressable>
  );
}

export function Card({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  return <View style={[s.card, style]}>{children}</View>;
}

export function Note({ children }: { children: ReactNode }) {
  return <View style={s.note}><Text style={s.noteText}>{children}</Text></View>;
}

const s = StyleSheet.create({
  kicker: { fontFamily: mono, fontSize: 12, letterSpacing: 1.5, color: C.teal, marginBottom: 8 },
  h1: { fontFamily: serif, fontSize: 34, lineHeight: 38, color: C.ink, marginBottom: 10 },
  body: { fontSize: 16, lineHeight: 23, color: C.inkSoft },
  btn: { minHeight: 52, paddingHorizontal: 20, alignItems: 'center', justifyContent: 'center' },
  btnText: { fontFamily: mono, fontSize: 13, letterSpacing: 1.2 },
  link: { minHeight: 44, justifyContent: 'center' },
  linkText: { fontFamily: mono, fontSize: 12, letterSpacing: 1.2, textDecorationLine: 'underline' },
  card: { backgroundColor: C.white, borderWidth: 1, borderColor: C.line, padding: 16, marginBottom: 14 },
  note: { backgroundColor: C.warnBg, borderWidth: 1, borderColor: C.warnLine, padding: 12, marginBottom: 14 },
  noteText: { fontSize: 14, lineHeight: 20, color: '#5A4A2B' },
});
