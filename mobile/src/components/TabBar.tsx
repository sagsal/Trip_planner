import { View, Pressable, Text, StyleSheet } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { C } from '../lib/theme';
import type { IconName } from './ui';

const TABS: { key: 'trip' | 'browse' | 'account'; label: string; icon: IconName; on: IconName; path: '/' | '/browse' | '/account' }[] = [
  { key: 'trip', label: 'Trip', icon: 'location-outline', on: 'location', path: '/' },
  { key: 'browse', label: 'Browse', icon: 'search-outline', on: 'search', path: '/browse' },
  { key: 'account', label: 'Account', icon: 'person-circle-outline', on: 'person-circle', path: '/account' },
];

/** The bar at the bottom of the three main screens: Trip, Browse, Account */
export function TabBar({ current }: { current: 'trip' | 'browse' | 'account' }) {
  const insets = useSafeAreaInsets();
  return (
    <View style={[s.bar, { paddingBottom: Math.max(insets.bottom, 8) }]} accessibilityRole="tablist">
      {TABS.map((t) => {
        const on = t.key === current;
        return (
          <Pressable
            key={t.key}
            accessibilityRole="tab"
            accessibilityState={{ selected: on }}
            accessibilityLabel={t.label}
            onPress={() => { if (!on) router.replace(t.path); }}
            style={s.tab}
          >
            <Ionicons name={on ? t.on : t.icon} size={25} color={on ? C.teal : C.quiet} />
            <Text style={[s.label, { color: on ? C.teal : C.quiet }]}>{t.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const s = StyleSheet.create({
  bar: { flexDirection: 'row', borderTopWidth: 1, borderTopColor: C.line, backgroundColor: C.white, paddingTop: 6 },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 50, gap: 2 },
  label: { fontSize: 11, fontWeight: '600' },
});
