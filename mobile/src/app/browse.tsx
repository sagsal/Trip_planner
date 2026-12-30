import { useCallback, useEffect, useState } from 'react';
import { FlatList, View, Text, TextInput, Pressable, StyleSheet, ActivityIndicator } from 'react-native';
import { Image } from 'expo-image';
import * as WebBrowser from 'expo-web-browser';
import { api } from '../lib/api';
import { C, SITE } from '../lib/theme';
import { TabBar } from '../components/TabBar';

interface TripCard { id: string; title: string; countries: string[]; cities: string[]; days: number | null; tripType: string; cover: string | null }

const photoUrl = (u: string | null) => (!u ? null : u.startsWith('/') ? `${SITE}${u}${u.includes('?') ? '&' : '?'}w=800` : u);

/** Trips others have shared: search, scroll, tap to read the full trip */
export default function Browse() {
  const [q, setQ] = useState('');
  const [trips, setTrips] = useState<TripCard[]>([]);
  const [page, setPage] = useState(1);
  const [more, setMore] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async (query: string, p: number) => {
    setBusy(true); setError('');
    try {
      const r = await api<{ trips: TripCard[]; more: boolean }>(`/api/app/trips?q=${encodeURIComponent(query)}&page=${p}`);
      setTrips((old) => (p === 1 ? r.trips : [...old, ...r.trips]));
      setMore(r.more);
      setPage(p);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Couldn’t load trips.');
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => { load('', 1); }, [load]);

  return (
    <View style={{ flex: 1 }}>
    <FlatList
      data={trips}
      keyExtractor={(t) => t.id}
      contentContainerStyle={{ padding: 16, paddingBottom: 60 }}
      keyboardShouldPersistTaps="handled"
      ListHeaderComponent={
        <View style={{ marginBottom: 14 }}>
          <TextInput
            style={s.search}
            value={q}
            onChangeText={setQ}
            placeholder="Search a place, country or kind of trip"
            placeholderTextColor={C.quiet}
            returnKeyType="search"
            onSubmitEditing={() => load(q.trim(), 1)}
            clearButtonMode="while-editing"
          />
          {!!error && <Text style={s.error}>{error}</Text>}
          {!busy && !error && trips.length === 0 && <Text style={s.quiet}>No trips found{q ? ` for “${q}”` : ''}.</Text>}
        </View>
      }
      renderItem={({ item: t }) => (
        <Pressable onPress={() => WebBrowser.openBrowserAsync(`${SITE}/trips/${t.id}`)} style={({ pressed }) => [s.card, pressed && { opacity: 0.85 }]}>
          {photoUrl(t.cover) ? <Image source={{ uri: photoUrl(t.cover)! }} style={s.photo} contentFit="cover" transition={150} /> : <View style={[s.photo, { backgroundColor: C.line }]} />}
          <View style={{ padding: 14 }}>
            <Text style={s.kicker}>{[t.countries.join(' · '), t.days ? `${t.days} days` : '', t.tripType].filter(Boolean).join(' · ').toUpperCase()}</Text>
            <Text style={s.title}>{t.title}</Text>
            {t.cities.length > 1 && <Text style={s.route} numberOfLines={1}>{t.cities.join(' → ')}</Text>}
          </View>
        </Pressable>
      )}
      ListFooterComponent={busy ? <ActivityIndicator style={{ marginTop: 20 }} color={C.ink} /> : undefined}
      onEndReached={() => { if (more && !busy) load(q.trim(), page + 1); }}
      onEndReachedThreshold={0.5}
    />
    <TabBar current="browse" />
    </View>
  );
}

const s = StyleSheet.create({
  search: { minHeight: 48, borderRadius: 10, borderWidth: 1, borderColor: C.line, backgroundColor: C.white, paddingHorizontal: 14, fontSize: 16, color: C.ink },
  card: { backgroundColor: C.white, borderWidth: 1, borderColor: C.line, marginBottom: 14, borderRadius: 12, overflow: 'hidden' },
  photo: { width: '100%', height: 190 },
  kicker: { fontFamily: 'Menlo', fontSize: 11, letterSpacing: 1.2, color: C.teal, marginBottom: 6 },
  title: { fontFamily: 'Georgia', fontSize: 22, color: C.ink },
  route: { fontSize: 14, color: C.quiet, marginTop: 6 },
  quiet: { fontSize: 15, color: C.quiet, marginTop: 12 },
  error: { color: C.red, fontSize: 15, marginTop: 10 },
});
