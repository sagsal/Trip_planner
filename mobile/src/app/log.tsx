import { useCallback, useState } from 'react';
import { ScrollView, View, Text, StyleSheet, Alert } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { readLog, clearLog, isRecording, testNotification, type LogLine } from '../lib/tracker';
import * as Notifications from 'expo-notifications';
import * as Updates from 'expo-updates';
import { loadTrip, parseLocal } from '../lib/store';
import { readVisits, visitsAvailable } from '../../modules/tripshare-visits';
import { C } from '../lib/theme';
import { Body, Button, Kicker } from '../components/ui';

const when = (t: string) => parseLocal(t).toLocaleString(undefined, { weekday: 'short', hour: 'numeric', minute: '2-digit' });

/** Every spot the app noticed and what it did with it: helps explain a missed or extra place */
export default function Log() {
  const [lines, setLines] = useState<LogLine[]>([]);
  const [recording, setRecording] = useState<boolean | null>(null);
  const [notes, setNotes] = useState('…');
  useFocusEffect(useCallback(() => {
    setLines(readLog().slice().reverse());
    isRecording().then(setRecording);
    Notifications.getPermissionsAsync().then((p) => setNotes(p.granted ? 'allowed' : 'NOT ALLOWED')).catch(() => setNotes('?'));
  }, []));
  const t = loadTrip();

  return (
    <ScrollView contentContainerStyle={s.wrap}>
      <Body style={{ marginBottom: 10 }}>Every spot the app noticed, newest first, and what it did with it. If a place was missed, find the time you were there. A screenshot of this page helps fix problems.</Body>
      <Text style={s.status}>
        Recording: {recording === null ? '…' : recording ? 'on' : t.active ? 'SHOULD BE ON BUT ISN’T' : 'off'}
        {t.lastReading ? `  ·  last location ${when(t.lastReading)}` : ''}
        {t.anchor ? `  ·  here since ${when(t.anchor.arrived)}` : ''}
        {`  ·  home ${t.home ? 'set' : 'not set'}`}
        {`  ·  stop notifications ${t.notify ? 'on' : 'off'}, iPhone: ${notes}`}
        {`  ·  iPhone visits ${visitsAvailable() ? `on, ${readVisits().length} reports` : 'not available in this version'}`}
        {`  ·  app version ${Updates.createdAt ? Updates.createdAt.toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'built-in'}`}
      </Text>
      <Button kind="link" icon="notifications-outline" label="Send me a test notification" onPress={async () => Alert.alert('Test notification', await testNotification())} />
      <Kicker style={{ marginTop: 14 }}>LOG</Kicker>
      {!lines.length && <Text style={s.quiet}>Nothing yet. Spots appear here as you move around with recording on.</Text>}
      {lines.map((l, i) => (
        <View key={i} style={s.line}>
          <Text style={s.time}>{when(l.t)}</Text>
          <Text style={s.text}>{l.m}</Text>
        </View>
      ))}
      {lines.length > 0 && (
        <Button kind="link" danger label="Clear the log" onPress={() => Alert.alert('Clear the log?', 'Your recorded places are not affected.', [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Clear', style: 'destructive', onPress: () => { clearLog(); setLines([]); } },
        ])} />
      )}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  wrap: { padding: 18, paddingBottom: 60 },
  status: { fontFamily: 'Menlo', fontSize: 12, color: C.ink, lineHeight: 18 },
  quiet: { fontSize: 14, color: C.quiet },
  line: { flexDirection: 'row', paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: C.line },
  time: { width: 92, fontFamily: 'Menlo', fontSize: 11, color: C.quiet, paddingTop: 2 },
  text: { flex: 1, fontSize: 14, color: C.ink, lineHeight: 19 },
});
