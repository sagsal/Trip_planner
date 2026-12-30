import { useCallback, useState } from 'react';
import { ScrollView, View, Text, Switch, StyleSheet, Alert, Linking } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import * as Location from 'expo-location';
import { getMember, type Member } from '../lib/api';
import { loadTrip, updateTrip, resetTrip, parseLocal, type TripState } from '../lib/store';
import { startRecording, pauseRecording, isRecording, clearLog } from '../lib/tracker';
import { C } from '../lib/theme';
import Storage from 'expo-sqlite/kv-store';
import { ONBOARDED } from '../lib/onboarding';
import { Button, Card, H1, Body, Kicker, Note, RowLink } from '../components/ui';
import { TabBar } from '../components/TabBar';

const nice = (t: string) => parseLocal(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });

export default function Home() {
  const [member, setMember] = useState<Member | null>(null);
  const [trip, setTrip] = useState<TripState>(loadTrip());
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  useFocusEffect(
    useCallback(() => {
      let alive = true;
      getMember().then((m) => {
        if (!alive) return;
        if (!m) router.replace('/login');
        else {
          setMember(m);
          // First time: explain what the app records before iPhone asks for location and photos
          let seen = false;
          try { seen = Storage.getItemSync(ONBOARDED) === '1'; } catch {}
          if (!seen) router.push('/welcome');
        }
      });
      setTrip(loadTrip());
      isRecording().then((r) => alive && setRecording(r));
      const timer = setInterval(() => setTrip(loadTrip()), 5000);
      return () => { alive = false; clearInterval(timer); };
    }, []),
  );

  const kept = trip.stops.filter((s) => !s.removed);

  const start = async () => {
    setProblem('');
    setBusy(true);
    try {
      const r = await startRecording();
      if (r === 'no-location') setProblem('tripshare needs your location to notice where you stop. Allow it in Settings → tripshare → Location.');
      if (r === 'no-background') setProblem('To keep recording when the app is closed, choose “Always” for tripshare in Settings → tripshare → Location.');
      setRecording(await isRecording());
      setTrip(loadTrip());
    } finally {
      setBusy(false);
    }
  };

  const pause = async () => {
    setBusy(true);
    await pauseRecording();
    setRecording(false);
    setTrip(loadTrip());
    setBusy(false);
  };

  const newTrip = () =>
    Alert.alert('Delete this trip?', 'Recording stops and every place recorded on this phone is deleted, along with its log. Trips you already saved to tripshare are not affected.', [
      { text: 'Keep it', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: async () => { await pauseRecording(); setTrip(resetTrip()); clearLog(); setRecording(false); } },
    ]);

  const setHome = async () => {
    const p = await Location.requestForegroundPermissionsAsync();
    if (p.status !== 'granted') return;
    const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }).catch(() => null);
    if (!loc) return Alert.alert('Couldn’t find your location', 'Please try again in a moment.');
    setTrip(updateTrip((t) => { t.home = { lat: loc.coords.latitude, lng: loc.coords.longitude }; }));
    Alert.alert('Home saved', 'Places within about 250 m of here (your street) will never be recorded.');
  };

  return (
    <View style={{ flex: 1 }}>
    <ScrollView contentContainerStyle={s.wrap}>
      <Kicker>{member ? `HI ${member.name.split(' ')[0].toUpperCase()}` : 'TRIPSHARE'}</Kicker>
      <H1>{recording ? 'Your trip is recording' : 'Capture your trip as you go'}</H1>
      <Body style={{ marginBottom: 18 }}>
        {recording
          ? 'Keep travelling as usual. tripshare notices the places you stop at, and you choose what goes in your trip.'
          : 'Tap Start when your trip begins. tripshare notices the hotels, restaurants and sights you stop at. Nothing is shared until you review it and publish.'}
      </Body>

      {!!problem && <Note>{problem}</Note>}
      {!!problem && <Button kind="outline" icon="settings-outline" label="Open Settings" onPress={() => Linking.openSettings()} style={{ marginBottom: 14 }} />}

      {recording ? (
        <Card>
          <View style={s.live}><View style={s.dot} /><Text style={s.liveText}>RECORDING</Text></View>
          <Text style={s.big}>{kept.length} {kept.length === 1 ? 'place' : 'places'} so far</Text>
          <Text style={s.quiet}>Since {trip.startedAt ? nice(trip.startedAt) : 'today'}</Text>
          <Button label="Review my places" icon="list" onPress={() => router.push('/review')} style={{ marginTop: 16 }} />
          <Button kind="outline" icon="pin-outline" label="I’m here: add this place" onPress={() => router.push({ pathname: '/here', params: { now: '1' } })} style={{ marginTop: 10 }} />
          <Text style={[s.quiet, { marginTop: 6 }]}>For quick stops like a viewpoint or a shop. Places where you stay a while are picked up on their own.</Text>
          <Button kind="outline" icon="pause" label="Pause recording" onPress={pause} busy={busy} style={{ marginTop: 14 }} />
        </Card>
      ) : (
        <>
          <Button icon={kept.length ? 'play' : 'navigate'} label={kept.length ? 'Continue recording' : 'Start my trip'} onPress={start} busy={busy} />
          {trip.stops.length > 0 && (
            <Card style={{ marginTop: 14 }}>
              <Text style={s.big}>{kept.length} {kept.length === 1 ? 'place' : 'places'} recorded</Text>
              <Text style={s.quiet}>Paused. Review them and publish when you’re ready.</Text>
              <Button label="Review and publish" icon="checkmark-done" onPress={() => router.push('/review')} style={{ marginTop: 14 }} />
            </Card>
          )}
        </>
      )}

      <View style={s.row}>
        <View style={{ flex: 1, paddingRight: 12 }}>
          <Text style={s.rowTitle}>Notify me at each stop</Text>
          <Text style={s.quiet}>After 10 minutes somewhere, a notification lets you add it. Off: everything waits for you to review later.</Text>
        </View>
        <Switch value={trip.notify} onValueChange={(v) => setTrip(updateTrip((t) => { t.notify = v; }))} trackColor={{ true: C.teal, false: C.line }} />
      </View>

      <Card style={{ marginTop: 18 }}>
        <Text style={s.rowTitle}>Forgot to tap Start?</Text>
        <Text style={[s.quiet, { marginBottom: 12 }]}>Build a trip from the photos you took between two dates. Works for past trips too.</Text>
        <Button kind="outline" icon="images-outline" label="Build from my photos" onPress={() => router.push('/photos')} />
      </Card>

      <Kicker style={{ marginTop: 10 }}>PRIVACY</Kicker>
      <RowLink icon="home-outline" label={trip.home ? 'Update home to where I am' : 'Set home to where I am'} detail={trip.home ? 'Places near your home are never recorded' : 'So places near your home are never recorded'} onPress={setHome} />
      <RowLink icon="document-text-outline" label="What the app noticed" detail="The recording log: why a place was or wasn’t picked up" onPress={() => router.push('/log')} />

      {trip.stops.length > 0 && (
        <Button kind="outline" danger icon="trash-outline" label={recording ? 'Cancel and delete this trip' : 'Delete these places and start over'} onPress={newTrip} style={{ marginTop: 28 }} />
      )}
    </ScrollView>
    <TabBar current="trip" />
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { padding: 22, paddingBottom: 48 },
  big: { fontFamily: 'Georgia', fontSize: 24, color: C.ink },
  quiet: { fontSize: 14, lineHeight: 20, color: C.quiet, marginTop: 4 },
  row: { flexDirection: 'row', alignItems: 'center', marginTop: 22, paddingVertical: 14, borderTopWidth: 1, borderBottomWidth: 1, borderColor: C.line },
  rowTitle: { fontSize: 17, fontWeight: '600', color: C.ink },
  live: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 },
  dot: { width: 9, height: 9, borderRadius: 5, backgroundColor: C.red },
  liveText: { fontFamily: 'Menlo', fontSize: 11, letterSpacing: 1.4, color: C.red },
});
