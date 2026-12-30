import { useState } from 'react';
import { ScrollView, View, Text, Pressable, StyleSheet, Modal, Switch } from 'react-native';
import DateTimePicker from '@react-native-community/datetimepicker';
import { router } from 'expo-router';
import { readTripPhotos } from '../lib/photos';
import { fetchPhotoStops, addMatchedStops, type MatchedStop } from '../lib/match';
import { loadTrip, metres } from '../lib/store';
import { ApiError } from '../lib/api';
import { C } from '../lib/theme';
import { Button, Body, Note, Kicker } from '../components/ui';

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
        <Text style={s.change}>Change</Text>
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
          <Button label="Done" onPress={() => { onChange(draft); setOpen(false); }} style={{ marginTop: 6 }} />
        </View>
      </Modal>
    </View>
  );
}

interface Area { key: string; name: string; stops: MatchedStop[]; photos: number; nearHome: boolean; on: boolean }

/** Groups matched stops by town (and country) so the member can leave out places that weren't the trip */
function toAreas(stops: MatchedStop[], home: { lat: number; lng: number } | null): Area[] {
  const m = new Map<string, Area>();
  for (const st of stops) {
    const name = [st.city || st.options[0]?.city, st.country || st.options[0]?.country].filter(Boolean).join(', ') || 'Unknown place';
    const a = m.get(name) || { key: name, name, stops: [], photos: 0, nearHome: false, on: true };
    a.stops.push(st);
    a.photos += st.photos || 1;
    if (home && metres(home, st) < 30000) a.nearHome = true;
    m.set(name, a);
  }
  return [...m.values()].map((a) => ({ ...a, on: !a.nearHome })).sort((x, y) => (x.stops[0].start || '').localeCompare(y.stops[0].start || ''));
}

export default function Photos() {
  const today = startOfDay(new Date());
  const started = loadTrip().startedAt;
  const [from, setFrom] = useState(started ? startOfDay(new Date(started.slice(0, 10) + 'T12:00:00')) : addDays(today, -7));
  const [to, setTo] = useState(today);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [message, setMessage] = useState('');
  const [areas, setAreas] = useState<Area[] | null>(null);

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
      const stops = await fetchPhotoStops(points);
      if (!stops.length) throw new Error('No named places were found where these photos were taken.');
      const list = toAreas(stops, loadTrip().home);
      // Only one place and it's not home: no need to ask
      if (list.length === 1 && !list[0].nearHome) {
        addMatchedStops(list[0].stops);
        router.replace('/review');
      } else setAreas(list);
    } catch (e) {
      if (e instanceof ApiError && e.signIn) return router.replace('/login');
      setMessage(e instanceof Error ? e.message : 'Something went wrong reading your photos.');
    } finally {
      setBusy(false);
      setProgress('');
    }
  };

  const addChosen = () => {
    const chosenStops = (areas || []).filter((a) => a.on).flatMap((a) => a.stops);
    if (!chosenStops.length) return setMessage('Tick at least one place.');
    addMatchedStops(chosenStops);
    router.replace('/review');
  };

  if (areas) {
    const count = areas.filter((a) => a.on).reduce((n, a) => n + a.stops.length, 0);
    return (
      <ScrollView contentContainerStyle={s.wrap}>
        <Kicker>WHERE WAS YOUR TRIP?</Kicker>
        <Body style={{ marginBottom: 16 }}>Your photos from these dates were taken in these places. Untick any that weren’t part of the trip.</Body>
        {areas.map((a) => (
          <Pressable key={a.key} onPress={() => setAreas(areas.map((x) => (x.key === a.key ? { ...x, on: !x.on } : x)))} style={[s.area, a.on && { borderColor: C.ink }]} accessibilityRole="switch" accessibilityState={{ checked: a.on }}>
            <View style={{ flex: 1, paddingRight: 10 }}>
              <Text style={s.areaName}>{a.name}</Text>
              <Text style={s.areaMeta}>{a.stops.length} {a.stops.length === 1 ? 'place' : 'places'} · {a.photos} {a.photos === 1 ? 'photo' : 'photos'}{a.nearHome ? ' · near your home' : ''}</Text>
            </View>
            <Switch value={a.on} onValueChange={(v) => setAreas(areas.map((x) => (x.key === a.key ? { ...x, on: v } : x)))} trackColor={{ true: C.teal, false: C.line }} />
          </Pressable>
        ))}
        {!!message && <Note>{message}</Note>}
        <Button label={`ADD ${count} ${count === 1 ? 'PLACE' : 'PLACES'} TO MY TRIP`} onPress={addChosen} disabled={!count} style={{ marginTop: 8 }} />
        <Button kind="link" icon="calendar-outline" label="Change the dates" onPress={() => { setAreas(null); setMessage(''); }} />
      </ScrollView>
    );
  }

  return (
    <ScrollView contentContainerStyle={s.wrap}>
      <Body style={{ marginBottom: 18 }}>
        Choose the dates of your trip. tripshare finds the photos you took and reads when and where each one was taken, then finds the hotels, restaurants and sights. Your photos are not uploaded.
      </Body>
      <DateField title="Trip started" value={from} max={today} onChange={(d) => { setFrom(d); if (to < d) setTo(d); }} />
      <DateField title="Trip ended" value={to} min={from} max={today} onChange={setTo} />
      {!!message && <Note>{message}</Note>}
      {!!progress && <Text style={s.progress}>{progress}</Text>}
      <Button icon="sparkles-outline" label="Build my trip" onPress={go} busy={busy} style={{ marginTop: 8 }} />
    </ScrollView>
  );
}

const s = StyleSheet.create({
  wrap: { padding: 22, paddingBottom: 48 },
  dateRow: { marginBottom: 18 },
  dateTitle: { fontFamily: 'Menlo', fontSize: 11, letterSpacing: 1.2, color: C.quiet, marginBottom: 6 },
  dateBox: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', minHeight: 54, paddingHorizontal: 16, borderRadius: 10, borderWidth: 1, borderColor: C.line, backgroundColor: C.white },
  dateValue: { fontSize: 17, color: C.ink },
  change: { fontSize: 15, fontWeight: '500', color: C.teal },
  backdrop: { flex: 1, backgroundColor: 'rgba(19,33,43,0.35)' },
  sheet: { backgroundColor: C.paper, paddingHorizontal: 16, paddingTop: 16, paddingBottom: 34 },
  sheetTitle: { fontFamily: 'Georgia', fontSize: 22, color: C.ink, marginBottom: 4 },
  area: { flexDirection: 'row', alignItems: 'center', backgroundColor: C.white, borderRadius: 10, borderWidth: 1, borderColor: C.line, padding: 14, marginBottom: 10 },
  areaName: { fontFamily: 'Georgia', fontSize: 19, color: C.ink },
  areaMeta: { fontSize: 13, color: C.quiet, marginTop: 3 },
  progress: { fontFamily: 'Menlo', fontSize: 12, letterSpacing: 1, color: C.teal, marginBottom: 10 },
});
