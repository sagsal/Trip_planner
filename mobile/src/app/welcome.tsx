import { useState } from 'react';
import { ScrollView, Text, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import Storage from 'expo-sqlite/kv-store';
import { C } from '../lib/theme';
import { Button, Kicker } from '../components/ui';

import { ONBOARDED } from '../lib/onboarding';

const PAGES = [
  {
    kicker: 'HOW IT WORKS',
    title: 'Record your trip as you go',
    body: 'Tap Start when your trip begins. tripshare notices the places you stop at (hotels, restaurants, sights) so you don’t have to write anything down.',
    icon: '📍',
  },
  {
    kicker: 'WHY “ALWAYS” LOCATION',
    title: 'It works with your phone in your pocket',
    body: 'Your iPhone will ask to use your location. Choose “Allow While Using”, then “Change to Always Allow” when asked, so the app can notice your stops while it’s closed. It only records while you have a trip going, and you can pause any time. Your location stays on your phone; only the places you choose to publish are shared.',
    icon: '🧭',
  },
  {
    kicker: 'YOUR PHOTOS',
    title: 'Your photos, only if you want',
    body: 'If you allow it, tripshare can build a trip from where your photos were taken, and show you the photos you took at each place so you can add your favourites. Nothing is uploaded unless you pick it.',
    icon: '📷',
  },
  {
    kicker: 'YOU DECIDE',
    title: 'Review, then publish',
    body: 'Before anything goes online you see every place, remove the ones you don’t want, add comments and stars, and choose whether to publish or keep it as a private draft.',
    icon: '✍️',
  },
];

/** First-run walkthrough: explains what the app records and why, before iPhone asks for permissions */
export default function Welcome() {
  const [i, setI] = useState(0);
  const p = PAGES[i];
  const last = i === PAGES.length - 1;
  const done = () => {
    try { Storage.setItemSync(ONBOARDED, '1'); } catch {}
    if (router.canGoBack()) router.back(); else router.replace('/');
  };
  return (
    <ScrollView contentContainerStyle={s.wrap}>
      <Text style={s.icon}>{p.icon}</Text>
      <Kicker>{p.kicker}</Kicker>
      <Text style={s.title}>{p.title}</Text>
      <Text style={s.body}>{p.body}</Text>
      <View style={s.dots}>{PAGES.map((_, k) => <View key={k} style={[s.dot, k === i && s.dotOn]} />)}</View>
      <Button label={last ? 'GOT IT' : 'NEXT'} onPress={() => (last ? done() : setI(i + 1))} />
      {!last && <Button kind="link" label="SKIP" onPress={done} style={{ marginTop: 6, alignSelf: 'center' }} />}
    </ScrollView>
  );
}

const s = StyleSheet.create({
  wrap: { padding: 28, paddingTop: 48, flexGrow: 1 },
  icon: { fontSize: 54, marginBottom: 18 },
  title: { fontFamily: 'Georgia', fontSize: 32, lineHeight: 37, color: C.ink, marginBottom: 16 },
  body: { fontSize: 17, lineHeight: 26, color: C.inkSoft },
  dots: { flexDirection: 'row', gap: 8, marginVertical: 30 },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: C.line },
  dotOn: { backgroundColor: C.teal },
});
