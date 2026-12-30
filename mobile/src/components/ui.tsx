import { Pressable, Text, View, StyleSheet, ActivityIndicator, type ViewStyle, type TextStyle } from 'react-native';
import type { ReactNode, ComponentProps } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { C } from '../lib/theme';

export const serif = 'Georgia';
export const mono = 'Menlo';
export type IconName = ComponentProps<typeof Ionicons>['name'];

/** Small capitals above a heading or a section ("DAY 2 · TUE, DEC 22") */
export function Kicker({ children, style }: { children: ReactNode; style?: TextStyle }) {
  return <Text style={[s.kicker, style]}>{children}</Text>;
}

export function H1({ children }: { children: ReactNode }) {
  return <Text style={s.h1}>{children}</Text>;
}

export function Body({ children, style }: { children: ReactNode; style?: TextStyle }) {
  return <Text style={[s.body, style]}>{children}</Text>;
}

/**
 * Three kinds of button, used by rule:
 *   dark    – the one main action on a screen (solid ink)
 *   outline – secondary actions (white with an ink border)
 *   link    – small things only (Terms, Cancel, Skip): plain teal text
 * `danger` turns any of them red, for deleting.
 */
export function Button({
  label, onPress, kind = 'dark', disabled, busy, style, icon, danger,
}: { label: string; onPress: () => void; kind?: 'dark' | 'outline' | 'link'; disabled?: boolean; busy?: boolean; style?: ViewStyle; icon?: IconName; danger?: boolean }) {
  const solid = kind === 'dark';
  const tint = danger ? C.red : C.ink;
  const color = solid ? C.paper : kind === 'link' ? (danger ? C.red : C.teal) : tint;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: !!disabled || !!busy }}
      onPress={disabled || busy ? undefined : onPress}
      hitSlop={kind === 'link' ? 6 : 0}
      style={({ pressed }) => [
        kind === 'link' ? s.link : s.btn,
        solid && { backgroundColor: tint },
        kind === 'outline' && { borderWidth: 1.5, borderColor: tint, backgroundColor: C.white },
        (disabled || busy) && { opacity: 0.5 },
        pressed && { opacity: 0.75 },
        style,
      ]}
    >
      {busy ? <ActivityIndicator color={solid ? C.paper : C.ink} /> : (
        <View style={s.inner}>
          {icon && <Ionicons name={icon} size={kind === 'link' ? 17 : 20} color={color} />}
          <Text style={[kind === 'link' ? s.linkText : s.btnText, { color }]}>{label}</Text>
        </View>
      )}
    </Pressable>
  );
}

/** A small rounded button for actions on a card (Change place, Remove, Photos…) */
export function Pill({ label, icon, onPress, tone = 'ink', active }: { label: string; icon?: IconName; onPress: () => void; tone?: 'ink' | 'teal' | 'red'; active?: boolean }) {
  const color = tone === 'red' ? C.red : tone === 'teal' ? C.teal : C.ink;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [s.pill, { borderColor: active ? color : C.line, backgroundColor: active ? color : C.white }, pressed && { opacity: 0.7 }]}
    >
      {icon && <Ionicons name={icon} size={16} color={active ? C.paper : color} />}
      <Text style={[s.pillText, { color: active ? C.paper : color }]}>{label}</Text>
    </Pressable>
  );
}

/** A row you tap to open something (Recording log, Privacy policy…) */
export function RowLink({ label, detail, icon, onPress, danger }: { label: string; detail?: string; icon?: IconName; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={({ pressed }) => [s.row, pressed && { backgroundColor: '#F2EFE8' }]}>
      {icon && <Ionicons name={icon} size={20} color={danger ? C.red : C.teal} style={{ width: 28 }} />}
      <View style={{ flex: 1 }}>
        <Text style={[s.rowLabel, danger && { color: C.red }]}>{label}</Text>
        {!!detail && <Text style={s.rowDetail}>{detail}</Text>}
      </View>
      <Ionicons name="chevron-forward" size={18} color={C.quiet} />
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
  h1: { fontFamily: serif, fontSize: 32, lineHeight: 37, color: C.ink, marginBottom: 10 },
  body: { fontSize: 16, lineHeight: 23, color: C.inkSoft },
  btn: { minHeight: 52, paddingHorizontal: 20, alignItems: 'center', justifyContent: 'center', borderRadius: 10 },
  inner: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  btnText: { fontSize: 17, fontWeight: '600' },
  link: { minHeight: 44, justifyContent: 'center', alignSelf: 'flex-start' },
  linkText: { fontSize: 16, fontWeight: '500' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, paddingHorizontal: 14, borderRadius: 20, borderWidth: 1 },
  pillText: { fontSize: 15, fontWeight: '500' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 56, paddingVertical: 10, paddingHorizontal: 4, borderBottomWidth: 1, borderBottomColor: C.line },
  rowLabel: { fontSize: 17, color: C.ink },
  rowDetail: { fontSize: 13, color: C.quiet, marginTop: 2 },
  card: { backgroundColor: C.white, borderWidth: 1, borderColor: C.line, padding: 16, marginBottom: 14, borderRadius: 12 },
  note: { backgroundColor: C.warnBg, borderWidth: 1, borderColor: C.warnLine, padding: 12, marginBottom: 14, borderRadius: 10 },
  noteText: { fontSize: 15, lineHeight: 21, color: '#5A4A2B' },
});
