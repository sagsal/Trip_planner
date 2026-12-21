import { useState } from 'react';
import { View, Text, TextInput, Pressable, StyleSheet, ActivityIndicator } from 'react-native';
import { api } from '../lib/api';
import type { PlaceOption } from '../lib/store';
import { C } from '../lib/theme';

/** "Not in the list? Search for it": finds a place by name near the stop */
export function PlaceSearch({ lat, lng, onPick }: { lat: number; lng: number; onPick: (o: PlaceOption) => void }) {
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [found, setFound] = useState<PlaceOption[] | null>(null);
  const [error, setError] = useState('');
  const search = async () => {
    if (q.trim().length < 2) return;
    setBusy(true); setError('');
    try {
      const res = await api<{ options: PlaceOption[] }>('/api/app/search', { q: q.trim(), lat, lng });
      setFound(res.options || []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t search right now.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <View style={{ marginTop: 8 }}>
      <View style={s.row}>
        <TextInput
          style={s.input}
          value={q}
          onChangeText={setQ}
          placeholder="Not listed? Type its name"
          placeholderTextColor={C.quiet}
          returnKeyType="search"
          onSubmitEditing={search}
        />
        <Pressable onPress={search} style={s.go} hitSlop={6}>
          {busy ? <ActivityIndicator color={C.paper} /> : <Text style={s.goText}>FIND</Text>}
        </Pressable>
      </View>
      {!!error && <Text style={s.quiet}>{error}</Text>}
      {found?.length === 0 && <Text style={s.quiet}>Nothing found nearby with that name.</Text>}
      {found?.map((o) => (
        <Pressable key={o.id} onPress={() => { onPick(o); setFound(null); setQ(''); }} style={s.option}>
          <Text style={s.name}>{o.name}</Text>
          <Text style={s.quiet}>{o.address}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: 'row', gap: 8 },
  input: { flex: 1, minHeight: 44, borderWidth: 1, borderColor: C.line, backgroundColor: C.white, paddingHorizontal: 10, fontSize: 15, color: C.ink },
  go: { backgroundColor: C.ink, paddingHorizontal: 16, justifyContent: 'center' },
  goText: { color: C.paper, fontFamily: 'Menlo', fontSize: 12, letterSpacing: 1 },
  option: { backgroundColor: C.white, borderWidth: 1, borderColor: C.line, padding: 10, marginTop: 8 },
  name: { fontFamily: 'Georgia', fontSize: 16, color: C.ink },
  quiet: { fontSize: 13, color: C.quiet, marginTop: 4 },
});
