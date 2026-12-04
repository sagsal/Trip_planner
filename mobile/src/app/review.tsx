import { useCallback, useMemo, useState } from 'react';
import { ScrollView, View, Text, TextInput, Pressable, StyleSheet, Alert, KeyboardAvoidingView, Platform } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Image } from 'expo-image';
import * as WebBrowser from 'expo-web-browser';
import { api, getMember, ApiError } from '../lib/api';
import { loadTrip, updateTrip, chosen, parseLocal, type Stop, type Kind, type TripState } from '../lib/store';
import { matchStops } from '../lib/match';
import { C, SITE } from '../lib/theme';
import { Button, Note, Kicker } from '../components/ui';

const KINDS: { k: Kind; label: string }[] = [
  { k: 'hotel', label: 'Stay' },
  { k: 'restaurant', label: 'Food & drink' },
  { k: 'activity', label: 'Thing to do' },
];
const dayLabel = (t: string) => parseLocal(t).toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
const timeLabel = (t: string) => parseLocal(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

export default function Review() {
  const [trip, setTrip] = useState<TripState>(loadTrip());
  const [matching, setMatching] = useState(false);
  const [message, setMessage] = useState('');
  const [title, setTitle] = useState(loadTrip().title || '');
  const [saving, setSaving] = useState<'' | 'draft' | 'publish'>('');
  const [openOptions, setOpenOptions] = useState<string | null>(null);

  const refresh = () => setTrip(loadTrip());
  const change = (id: string, f: (s: Stop) => void) => setTrip(updateTrip((t) => { const s = t.stops.find((x) => x.id === id); if (s) f(s); }));

  const match = useCallback(async () => {
    setMessage('');
    if (!loadTrip().stops.some((s) => !s.options && !s.removed)) return;
    setMatching(true);
    try {
      await matchStops();
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Couldn’t look up places.');
    } finally {
      setMatching(false);
      refresh();
    }
  }, []);

  useFocusEffect(useCallback(() => { refresh(); match(); }, [match]));

  const stops = trip.stops.filter((s) => s.options && s.options.length);
  const kept = stops.filter((s) => !s.removed);
  const waiting = trip.stops.filter((s) => !s.options && !s.removed).length;
  const days = useMemo(() => {
    const m = new Map<string, Stop[]>();
    for (const s of [...stops].sort((a, b) => a.start.localeCompare(b.start))) {
      const d = s.start.slice(0, 10);
      m.set(d, [...(m.get(d) || []), s]);
    }
    return [...m.entries()];
  }, [stops]);

  const save = async (publish: boolean) => {
    if (!kept.length) return Alert.alert('Nothing to save yet', 'Keep at least one place in your trip.');
    const member = await getMember();
    if (!member) return router.replace('/login');
    setSaving(publish ? 'publish' : 'draft');
    setMessage('');
    try {
      // tripshare groups your places into cities and days
      const { trip: built } = await api<{ trip: any }>('/api/app/build', {
        items: kept.map((s) => {
          const p = chosen(s)!;
          return { lat: p.lat, lng: p.lng, start: s.start, end: s.end, kind: s.kind || p.kind, review: s.review || '', rating: s.rating || 0, city: p.city || s.city, country: p.country || s.country, place: p };
        }),
      });
      const cities = built.cities || [];
      const countries = Array.from(new Set(cities.map((c: any) => c.country).filter(Boolean)));
      const cover = kept.map((s) => chosen(s)?.photo).find((p) => p && p.startsWith('/api/places/photo?')) || null;
      const res = await api<{ trip?: { id: string }; id?: string }>('/api/trips', {
        title: (title.trim() || built.title || 'My trip').slice(0, 120),
        description: '',
        startDate: built.startDate,
        endDate: built.endDate,
        countries,
        cities: cities.map((c: any) => c.name),
        citiesData: cities.map((c: any) => ({
          name: c.name,
          country: c.country,
          numberOfDays: c.numberOfDays,
          hotels: c.hotels,
          days: c.days,
        })),
        userId: member.id,
        userName: member.name,
        userEmail: member.email,
        isDraft: !publish,
        coverImageUrl: cover,
      });
      const id = res.trip?.id || res.id;
      updateTrip((t) => { t.title = title.trim(); });
      Alert.alert(
        publish ? 'Your trip is published 🎉' : 'Saved as a draft',
        publish ? 'Thanks for sharing it. You can keep editing it on tripshare.org.' : 'Finish it any time in the app or on tripshare.org (My trips).',
        [
          { text: 'Done', style: 'cancel' },
          ...(id ? [{ text: 'View it', onPress: () => WebBrowser.openBrowserAsync(publish ? `${SITE}/trips/${id}` : `${SITE}/trips/new?id=${id}`) }] : []),
        ],
      );
    } catch (e) {
      if (e instanceof ApiError && e.signIn) return router.replace('/login');
      setMessage(e instanceof Error ? e.message : 'Couldn’t save your trip.');
    } finally {
      setSaving('');
    }
  };

  return (
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined} keyboardVerticalOffset={90}>
      <ScrollView contentContainerStyle={s.wrap} keyboardShouldPersistTaps="handled">
        <Text style={s.intro}>Keep the places that belong in your trip, fix any wrong guesses, and add what you thought. Nothing is shared until you publish.</Text>
        {matching && <Note>Looking up the places you stopped at…</Note>}
        {!matching && waiting > 0 && (
          <View style={{ marginBottom: 14 }}>
            <Note>{waiting} {waiting === 1 ? 'stop is' : 'stops are'} waiting for a connection to look up the place.</Note>
            <Button kind="outline" label="TRY AGAIN" onPress={match} />
          </View>
        )}
        {!!message && <Note>{message}</Note>}
        {!stops.length && !matching && !waiting && (
          <Note>No places yet. Keep the app recording during your trip, or build it from your photos on the home screen.</Note>
        )}

        {days.map(([day, list], di) => (
          <View key={day} style={{ marginBottom: 8 }}>
            <Kicker style={{ marginTop: 14 }}>{`DAY ${di + 1} · ${dayLabel(day).toUpperCase()}`}</Kicker>
            {list.map((stop) => {
              const p = chosen(stop)!;
              const kind = stop.kind || p.kind;
              const out = !!stop.removed;
              return (
                <View key={stop.id} style={[s.card, out && { opacity: 0.55 }]}>
                  <View style={{ flexDirection: 'row' }}>
                    {p.photo ? <Image source={{ uri: `${SITE}${p.photo}` }} style={s.photo} contentFit="cover" /> : <View style={[s.photo, { backgroundColor: C.line }]} />}
                    <View style={{ flex: 1, marginLeft: 12 }}>
                      <Text style={s.name}>{p.name}</Text>
                      <Text style={s.meta}>{timeLabel(stop.start)}{p.city ? ` · ${p.city}` : ''}</Text>
                      <Pressable onPress={() => change(stop.id, (x) => { x.removed = !x.removed; })} hitSlop={8}>
                        <Text style={[s.toggle, { color: out ? C.teal : C.red }]}>{out ? 'ADD BACK' : 'REMOVE'}</Text>
                      </Pressable>
                    </View>
                  </View>
                  {!out && (
                    <>
                      {(stop.options?.length || 0) > 1 && (
                        <Pressable onPress={() => setOpenOptions(openOptions === stop.id ? null : stop.id)} hitSlop={6}>
                          <Text style={s.link}>{openOptions === stop.id ? 'Hide other places' : 'Not the right place?'}</Text>
                        </Pressable>
                      )}
                      {openOptions === stop.id && stop.options!.map((o, i) => (
                        <Pressable key={o.id} onPress={() => { change(stop.id, (x) => { x.choice = i; x.kind = undefined; }); setOpenOptions(null); }} style={[s.option, i === (stop.choice || 0) && { borderColor: C.ink }]}>
                          <Text style={s.optionName}>{o.name}</Text>
                          <Text style={s.meta}>{o.address}</Text>
                        </Pressable>
                      ))}
                      <View style={s.chips}>
                        {KINDS.map(({ k, label }) => (
                          <Pressable key={k} onPress={() => change(stop.id, (x) => { x.kind = k; })} style={[s.chip, kind === k && s.chipOn]}>
                            <Text style={[s.chipText, kind === k && { color: C.paper }]}>{label}</Text>
                          </Pressable>
                        ))}
                      </View>
                      <View style={s.stars}>
                        {[1, 2, 3, 4, 5].map((n) => (
                          <Pressable key={n} onPress={() => change(stop.id, (x) => { x.rating = x.rating === n ? 0 : n; })} hitSlop={6} accessibilityLabel={`${n} stars`}>
                            <Text style={[s.star, { color: (stop.rating || 0) >= n ? '#C08A2B' : C.line }]}>★</Text>
                          </Pressable>
                        ))}
                      </View>
                      <TextInput
                        style={s.comment}
                        placeholder="What did you think? What would you tell a friend?"
                        placeholderTextColor={C.quiet}
                        multiline
                        defaultValue={stop.review || ''}
                        onEndEditing={(e) => change(stop.id, (x) => { x.review = e.nativeEvent.text; })}
                      />
                    </>
                  )}
                </View>
              );
            })}
          </View>
        ))}

        {kept.length > 0 && (
          <View style={{ marginTop: 18 }}>
            <Text style={s.label}>TRIP NAME</Text>
            <TextInput style={s.input} value={title} onChangeText={setTitle} placeholder="e.g. Costa Rica with the kids" placeholderTextColor={C.quiet} />
            <Button label="PUBLISH MY TRIP" onPress={() => save(true)} busy={saving === 'publish'} disabled={!!saving && saving !== 'publish'} />
            <Button kind="outline" label="SAVE AS DRAFT" onPress={() => save(false)} busy={saving === 'draft'} disabled={!!saving && saving !== 'draft'} style={{ marginTop: 10 }} />
            <Text style={[s.meta, { marginTop: 10 }]}>{kept.length} {kept.length === 1 ? 'place' : 'places'} will be included. You can add more detail later on tripshare.org.</Text>
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const s = StyleSheet.create({
  wrap: { padding: 18, paddingBottom: 60 },
  intro: { fontSize: 15, lineHeight: 21, color: C.inkSoft, marginBottom: 14 },
  card: { backgroundColor: C.white, borderWidth: 1, borderColor: C.line, padding: 14, marginBottom: 12 },
  photo: { width: 76, height: 76 },
  name: { fontFamily: 'Georgia', fontSize: 19, color: C.ink },
  meta: { fontSize: 13, color: C.quiet, marginTop: 3 },
  toggle: { fontFamily: 'Menlo', fontSize: 11, letterSpacing: 1, marginTop: 8 },
  link: { color: C.teal, fontSize: 14, marginTop: 12, textDecorationLine: 'underline' },
  option: { borderWidth: 1, borderColor: C.line, padding: 10, marginTop: 8 },
  optionName: { fontSize: 15, color: C.ink },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  chip: { borderWidth: 1, borderColor: C.line, paddingHorizontal: 12, minHeight: 36, justifyContent: 'center' },
  chipOn: { backgroundColor: C.ink, borderColor: C.ink },
  chipText: { fontSize: 14, color: C.ink },
  stars: { flexDirection: 'row', gap: 6, marginTop: 10 },
  star: { fontSize: 28 },
  comment: { borderWidth: 1, borderColor: C.line, minHeight: 70, padding: 10, fontSize: 15, color: C.ink, marginTop: 10, textAlignVertical: 'top' },
  label: { fontFamily: 'Menlo', fontSize: 11, letterSpacing: 1.2, color: C.quiet, marginBottom: 6 },
  input: { minHeight: 50, borderWidth: 1, borderColor: C.line, backgroundColor: C.white, paddingHorizontal: 14, fontSize: 17, color: C.ink, marginBottom: 14 },
});
