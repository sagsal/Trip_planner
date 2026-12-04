import { useEffect, useState } from 'react';
import { ScrollView, View, Text, Pressable, StyleSheet } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { api, ApiError } from '../lib/api';
import { loadTrip, updateTrip, localTime, type PlaceOption } from '../lib/store';
import { addCurrentSpot } from '../lib/tracker';
import { C, SITE } from '../lib/theme';
import { Button, Body, Note } from '../components/ui';

/** Opened from a "still here?" notification: shows the likely places where you are now */
export default function Here() {
  const { add } = useLocalSearchParams<{ add?: string }>();
  const [options, setOptions] = useState<PlaceOption[] | null>(null);
  const [message, setMessage] = useState('');
  const [stopId, setStopId] = useState<string | null>(null);

  useEffect(() => {
    const t = loadTrip();
    const a = t.anchor;
    if (!a) {
      setMessage('You seem to have moved on. Anything you stopped at is in your trip to review.');
      setOptions([]);
      return;
    }
    const id = addCurrentSpot();
    setStopId(id);
    api<{ stops: { options: PlaceOption[]; city: string; country: string }[] }>('/api/app/stops', {
      stops: [{ lat: a.lat, lng: a.lng, start: a.arrived, end: localTime() }],
    })
      .then((r) => {
        const m = r.stops[0];
        setOptions(m?.options || []);
        if (id && m) updateTrip((x) => { const s = x.stops.find((y) => y.id === id); if (s) { s.options = m.options; s.city = m.city; s.country = m.country; s.choice = 0; } });
      })
      .catch((e) => {
        if (e instanceof ApiError && e.signIn) return router.replace('/login');
        setMessage('No connection right now. This stop is saved, and you can pick the place when you review your trip.');
        setOptions([]);
      });
  }, []);

  const pick = (i: number) => {
    if (stopId) updateTrip((x) => { const s = x.stops.find((y) => y.id === stopId); if (s) { s.choice = i; s.removed = false; } });
    router.back();
  };
  const skip = () => {
    if (stopId) updateTrip((x) => { const s = x.stops.find((y) => y.id === stopId); if (s) s.removed = true; });
    router.back();
  };

  return (
    <ScrollView contentContainerStyle={s.wrap}>
      <Body style={{ marginBottom: 14 }}>{add === '1' ? 'Added. Which of these is it?' : 'Where are you? Tap the place to add it to your trip.'}</Body>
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
      <Button kind="outline" label="NOT WORTH ADDING" onPress={skip} style={{ marginTop: 10 }} />
      <Button kind="link" label="DECIDE LATER" onPress={() => router.back()} />
    </ScrollView>
  );
}

const s = StyleSheet.create({
  wrap: { padding: 20, paddingBottom: 48 },
  option: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.white, borderWidth: 1, borderColor: C.line, padding: 12, marginBottom: 10 },
  photo: { width: 60, height: 60 },
  name: { fontFamily: 'Georgia', fontSize: 18, color: C.ink },
  quiet: { fontSize: 13, color: C.quiet, marginTop: 3 },
});
