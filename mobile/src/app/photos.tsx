import { useState } from 'react';
import { ScrollView, View, Text, Pressable, StyleSheet } from 'react-native';
import { router } from 'expo-router';
import { readTripPhotos } from '../lib/photos';
import { addPhotoStops } from '../lib/match';
import { loadTrip } from '../lib/store';
import { ApiError } from '../lib/api';
import { C } from '../lib/theme';
import { Button, Body, Note } from '../components/ui';

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
const addDays = (d: Date, n: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const label = (d: Date) => d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });

/** A simple date control: tap the arrows to move a day (hold the label for a week) */
function DateStep({ title, value, onChange }: { title: string; value: Date; onChange: (d: Date) => void }) {
  return (
    <View style={s.dateRow}>
      <Text style={s.dateTitle}>{title}</Text>
      <View style={s.stepper}>
        <Pressable onPress={() => onChange(addDays(value, -1))} onLongPress={() => onChange(addDays(value, -7))} style={s.arrow} accessibilityLabel={`${title} one day earlier`}><Text style={s.arrowText}>‹</Text></Pressable>
        <Text style={s.dateValue}>{label(value)}</Text>
        <Pressable onPress={() => onChange(addDays(value, 1))} onLongPress={() => onChange(addDays(value, 7))} style={s.arrow} accessibilityLabel={`${title} one day later`}><Text style={s.arrowText}>›</Text></Pressable>
      </View>
    </View>
  );
}

export default function Photos() {
  const today = startOfDay(new Date());
  const started = loadTrip().startedAt;
  const [from, setFrom] = useState(started ? startOfDay(new Date(started.slice(0, 10) + 'T12:00:00')) : addDays(today, -7));
  const [to, setTo] = useState(today);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [message, setMessage] = useState('');

  const go = async () => {
    setMessage('');
    if (to < from) return setMessage('The end date is before the start date.');
    setBusy(true);
    try {
      setProgress('Finding your photos…');
      const { points, total, limited } = await readTripPhotos(from, to, (d, n) => setProgress(`Reading photo ${d} of ${n}…`));
      if (!total) throw new Error(`No photos taken between ${label(from)} and ${label(to)}.${limited ? ' tripshare can only see the photos you allowed. To let it see all of them: Settings → tripshare → Photos → Full Access.' : ''}`);
      if (!points.length) throw new Error(`Found ${total} photos from those dates, but none have a location saved. Check Settings → Privacy & Security → Location Services → Camera is set to “While Using”.`);
      setProgress(`Found ${points.length} photos with a location. Looking up the places…`);
      const added = await addPhotoStops(points);
      router.replace('/review');
      if (!added) setMessage('Those places were already in your trip.');
    } catch (e) {
      if (e instanceof ApiError && e.signIn) return router.replace('/login');
      setMessage(e instanceof Error ? e.message : 'Something went wrong reading your photos.');
    } finally {
      setBusy(false);
      setProgress('');
    }
  };

  return (
    <ScrollView contentContainerStyle={s.wrap}>
      <Body style={{ marginBottom: 18 }}>
        Choose the dates of your trip. tripshare finds the photos you took and reads when and where each one was taken, then finds the hotels, restaurants and sights. Your photos are not uploaded.
      </Body>
      <DateStep title="Trip started" value={from} onChange={setFrom} />
      <DateStep title="Trip ended" value={to} onChange={setTo} />
      {!!message && <Note>{message}</Note>}
      {!!progress && <Text style={s.progress}>{progress}</Text>}
      <Button label="BUILD MY TRIP" onPress={go} busy={busy} style={{ marginTop: 8 }} />
    </ScrollView>
  );
}

const s = StyleSheet.create({
  wrap: { padding: 22, paddingBottom: 48 },
  dateRow: { marginBottom: 18 },
  dateTitle: { fontFamily: 'Menlo', fontSize: 11, letterSpacing: 1.2, color: C.quiet, marginBottom: 6 },
  stepper: { flexDirection: 'row', alignItems: 'center', borderWidth: 1, borderColor: C.line, backgroundColor: C.white },
  arrow: { width: 52, height: 52, alignItems: 'center', justifyContent: 'center' },
  arrowText: { fontSize: 30, color: C.ink, marginTop: -4 },
  dateValue: { flex: 1, textAlign: 'center', fontSize: 17, color: C.ink },
  progress: { fontFamily: 'Menlo', fontSize: 12, letterSpacing: 1, color: C.teal, marginBottom: 10 },
});
