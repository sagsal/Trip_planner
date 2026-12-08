import { useState } from 'react';
import { ScrollView, View, Text, Pressable, StyleSheet, Modal } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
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

/** A date field: tap it to pick the day on a calendar */
function DateField({ title, value, onChange, min, max }: { title: string; value: Date; onChange: (d: Date) => void; min?: Date; max?: Date }) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(value);
  return (
    <View style={s.dateRow}>
      <Text style={s.dateTitle}>{title.toUpperCase()}</Text>
      <Pressable
        onPress={() => { setDraft(value); setOpen(true); }}
        style={({ pressed }) => [s.dateBox, pressed && { borderColor: C.ink }]}
        accessibilityRole="button"
        accessibilityLabel={`${title}: ${label(value)}. Tap to change`}
      >
        <Text style={s.dateValue}>{label(value)}</Text>
        <Text style={s.change}>CHANGE</Text>
      </Pressable>
      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <Pressable style={s.backdrop} onPress={() => setOpen(false)} accessibilityLabel="Close calendar" />
        <View style={s.sheet}>
          <Text style={s.sheetTitle}>{title}</Text>
          <DateTimePicker
            value={draft}
            mode="date"
            display="inline"
            minimumDate={min}
            maximumDate={max}
            accentColor={C.teal}
            themeVariant="light"
            onChange={(_e, d) => { if (d) setDraft(startOfDay(d)); }}
          />
          <Button label="DONE" onPress={() => { onChange(draft); setOpen(false); }} style={{ marginTop: 6 }} />
        </View>
      </Modal>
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
      <DateField title="Trip started" value={from} max={today} onChange={(d) => { setFrom(d); if (to < d) setTo(d); }} />
      <DateField title="Trip ended" value={to} min={from} max={today} onChange={setTo} />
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
  dateBox: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 54, paddingHorizontal: 16, borderWidth: 1, borderColor: C.line, backgroundColor: C.white },
  dateValue: { fontSize: 17, color: C.ink },
  change: { fontFamily: 'Menlo', fontSize: 11, letterSpacing: 1.2, color: C.teal },
  backdrop: { flex: 1, backgroundColor: 'rgba(19,33,43,0.35)' },
  sheet: { backgroundColor: C.paper, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 34 },
  sheetTitle: { fontFamily: 'Georgia', fontSize: 22, color: C.ink, marginBottom: 4 },
  progress: { fontFamily: 'Menlo', fontSize: 12, letterSpacing: 1, color: C.teal, marginBottom: 10 },
});
