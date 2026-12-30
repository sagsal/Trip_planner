import { useEffect, useState } from 'react';
import { ScrollView, View, Text, Pressable, StyleSheet } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { api, ApiError } from '../lib/api';
import { loadTrip, updateTrip, localTime, type PlaceOption } from '../lib/store';
import { addCurrentSpot, addWhereIAm } from '../lib/tracker';
import { PlaceSearch } from '../components/PlaceSearch';
import { C, SITE } from '../lib/theme';
import { Button, Body, Note } from '../components/ui';

/** Opened from a "still here?" notification: shows the likely places where you are now */
export default function Here() {
  const { add, now } = useLocalSearchParams<{ add?: string; now?: string }>();
  const [options, setOptions] = useState<PlaceOption[] | null>(null);
  const [message, setMessage] = useState('');
  const [stopId, setStopId] = useState<string | null>(null);

  useEffect(() => { (async () => {
    let a: { lat: number; lng: number; arrived: string } | null = loadTrip().anchor;
    let id: string | null = null;
    if (now === '1') {
      // "I'm here": a fresh reading of exactly where you are
      id = await addWhereIAm();
      const st = id ? loadTrip().stops.find((x) => x.id === id) : null;
      a = st ? { lat: st.lat, lng: st.lng, arrived: st.start } : null;
      if (!a) {
        setMessage('Couldn’t get your location just now. Step outside or wait a moment, then try again.');
        setOptions([]);
        return;
      }
    } else {
      if (!a) {
        setMessage('You seem to have moved on. Anything you stopped at is in your trip to review.');
        setOptions([]);
        return;
      }
      id = addCurrentSpot();
    }
    setStopId(id);
    api<{ stops: { options: PlaceOption[]; city: string; country: string }[] }>('/api/app/stops', {
      stops: [{ lat: a.lat, lng: a.lng, start: a.arrived, end: localTime() }],
    })
      .then((r) => {
        const m = r.stops[0];
        setOptions(m?.options || []);
        if (id && m) updateTrip((x) => { const s = x.stops.find((y) => y.id === id); if (s && !s.picked) { s.options = m.options; s.city = m.city; s.country = m.country; s.choice = 0; } });
      })
      .catch((e) => {
        if (e instanceof ApiError && e.signIn) return router.replace('/login');
        setMessage('No connection right now. This stop is saved, and you can pick the place when you review your trip.');
        setOptions([]);
      });
  })(); }, []);

  const pick = (i: number) => {
    if (stopId) updateTrip((x) => { const s = x.stops.find((y) => y.id === stopId); if (s) { s.choice = i; s.removed = false; s.picked = true; } });
    router.back();
  };
  const skip = () => {
    if (stopId) updateTrip((x) => { const s = x.stops.find((y) => y.id === stopId); if (s) s.removed = true; });
    router.back();
  };

  return (
    <ScrollView contentContainerStyle={s.wrap}>
      <Body style={{ marginBottom: 14 }}>{add === '1' || now === '1' ? 'Added. Which of these is it?' : 'Where are you? Tap the place to add it to your trip.'}</Body>
      {!!message && <Note>{message}</Note>}
      {options === null && <Text style={s.quiet}>Looking around you…</Text>}
      {options?.map((o, i) => (
        <Pressable key={o.id} onPress={() => pick(i)} style={({ pressed }) => [s.option, pressed && { borderColor: C.ink }]}>
          {o.photo ? <Image source={{ uri: `${SITE}${o.photo}` }} style={s.photo} contentFit="cover" /> : <View style={[s.photo, { backgroundColor: C.line }]} />}
          <View style={{ flex: 1, marginLeft: 12 }}>
            <Text style={s.name}>{o.name}</Text>
            <Text style={s.quiet}>{o.address}</Text>
          </View>
        </Pressable>
      ))}
      {stopId && options !== null && (() => {
        const st = loadTrip().stops.find((y) => y.id === stopId);
        return st ? (
          <PlaceSearch lat={st.lat} lng={st.lng} onPick={(o) => {
            updateTrip((x) => { const y = x.stops.find((z) => z.id === stopId); if (y) { y.options = [o, ...(y.options || []).filter((z) => z.id !== o.id)]; y.choice = 0; y.removed = false; y.picked = true; if (!y.city) { y.city = o.city; y.country = o.country; } } });
            router.back();
          }} />
        ) : null;
      })()}
      <Button kind="outline" icon="close" label="Not worth adding" onPress={skip} style={{ marginTop: 10 }} />
      <Button kind="link" label="Decide later" onPress={() => router.back()} />
    </ScrollView>
  );
}

const s = StyleSheet.create({
  wrap: { padding: 20, paddingBottom: 48 },
  option: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.white, borderRadius: 10, borderWidth: 1, borderColor: C.line, padding: 12, marginBottom: 10 },
  photo: { width: 60, height: 60 },
  name: { fontFamily: 'Georgia', fontSize: 18, color: C.ink },
  quiet: { fontSize: 13, color: C.quiet, marginTop: 3 },
});
