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
import { Button, Card, H1, Body, Kicker, Note } from '../components/ui';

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
    <ScrollView contentContainerStyle={s.wrap}>
      <Kicker>{member ? `HI ${member.name.split(' ')[0].toUpperCase()}` : 'TRIPSHARE'}</Kicker>
      <H1>{recording ? 'Your trip is recording' : 'Capture your trip as you go'}</H1>
      <Body style={{ marginBottom: 18 }}>
        {recording
          ? 'Keep travelling as usual. tripshare notices the places you stop at, and you choose what goes in your trip.'
          : 'Tap Start when your trip begins. tripshare notices the hotels, restaurants and sights you stop at. Nothing is shared until you review it and publish.'}
      </Body>

      {!!problem && <Note>{problem}</Note>}
      {!!problem && <Button kind="link" label="OPEN SETTINGS" onPress={() => Linking.openSettings()} />}

      {recording ? (
        <Card>
          <Text style={s.big}>{kept.length} {kept.length === 1 ? 'place' : 'places'} so far</Text>
          <Text style={s.quiet}>Recording since {trip.startedAt ? nice(trip.startedAt) : 'today'}</Text>
          <Button label="I’M HERE — ADD THIS PLACE" onPress={() => router.push({ pathname: '/here', params: { now: '1' } })} style={{ marginTop: 14 }} />
          <Text style={[s.quiet, { marginTop: 6 }]}>For quick stops (a viewpoint, a shop). Places where you stay 5 minutes or more are picked up on their own.</Text>
          <Button kind="outline" label="REVIEW MY PLACES" onPress={() => router.push('/review')} style={{ marginTop: 14 }} />
          <Button kind="outline" label="PAUSE RECORDING" onPress={pause} busy={busy} style={{ marginTop: 10 }} />
          <Button kind="link" label="CANCEL AND DELETE THIS TRIP" onPress={newTrip} />
        </Card>
      ) : (
        <>
          <Button label={kept.length ? 'CONTINUE RECORDING' : 'START MY TRIP'} onPress={start} busy={busy} />
          {trip.stops.length > 0 && (
            <Card style={{ marginTop: 14 }}>
              <Text style={s.big}>{kept.length} {kept.length === 1 ? 'place' : 'places'} recorded</Text>
              <Text style={s.quiet}>Paused. Review them and publish when you’re ready.</Text>
              <Button label="REVIEW AND PUBLISH" onPress={() => router.push('/review')} style={{ marginTop: 14 }} />
              <Button kind="link" label="DELETE THESE PLACES AND START OVER" onPress={newTrip} />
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
        <Text style={[s.quiet, { marginBottom: 10 }]}>Build a trip from the photos you took between two dates. Works for past trips too.</Text>
        <Button kind="outline" label="BUILD FROM MY PHOTOS" onPress={() => router.push('/photos')} />
      </Card>

      <Card>
        <Text style={s.rowTitle}>Privacy</Text>
        <Text style={[s.quiet, { marginBottom: 6 }]}>
          {trip.home ? 'Places near your home are never recorded.' : 'Set your home so places near it are never recorded.'} Your locations stay on this phone until you publish.
        </Text>
        <Button kind="link" label="WHAT THE APP NOTICED (RECORDING LOG)" onPress={() => router.push('/log')} />
        <Button kind="link" label={trip.home ? 'UPDATE HOME TO WHERE I AM NOW' : 'SET HOME TO WHERE I AM NOW'} onPress={setHome} />
      </Card>

      <View style={{ marginTop: 6 }}>
        <Button kind="link" label="BROWSE TRIPS OTHERS HAVE SHARED" onPress={() => router.push('/browse')} />
        <Button kind="link" label="HOW TRIPSHARE WORKS" onPress={() => router.push('/welcome')} />
        <Button kind="link" label="YOUR ACCOUNT" onPress={() => router.push('/account')} />
      </View>
    </ScrollView>
  );
}

const s = StyleSheet.create({
  wrap: { padding: 22, paddingBottom: 48 },
  big: { fontFamily: 'Georgia', fontSize: 24, color: C.ink },
  quiet: { fontSize: 14, lineHeight: 20, color: C.quiet, marginTop: 4 },
  row: { flexDirection: 'row', alignItems: 'center', marginTop: 22, paddingVertical: 14, borderTopWidth: 1, borderBottomWidth: 1, borderColor: C.line },
  rowTitle: { fontSize: 17, fontWeight: '600', color: C.ink },
});
