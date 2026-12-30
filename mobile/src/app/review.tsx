import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView, View, Text, TextInput, Pressable, StyleSheet, Alert, KeyboardAvoidingView, Platform } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { Image } from 'expo-image';
import * as WebBrowser from 'expo-web-browser';
import { api, getMember, ApiError } from '../lib/api';
import { loadTrip, updateTrip, chosen, parseLocal, type Stop, type Kind, type PlaceOption, type TripState, type LegEdit } from '../lib/store';
import { findLegs, MODES, modeOf, type Leg } from '../lib/legs';
import { matchStops, needsMatch } from '../lib/match';
import { PlaceSearch } from '../components/PlaceSearch';
import { photoAccess, photosAt, photoUri, uploadMyPhoto, type MyPhoto } from '../lib/myPhotos';
import { includeCurrentSpot } from '../lib/tracker';
import { syncVisits } from '../lib/visits';
import { C, SITE } from '../lib/theme';
import { Button, Note, Kicker, Pill } from '../components/ui';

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
  const [adding, setAdding] = useState<string | null>(null);
  // Your own photos: whether the app may look at them, and where the ones you picked are on the phone
  const [access, setAccess] = useState<'yes' | 'no' | 'ask'>('ask');
  const [myUris, setMyUris] = useState<Record<string, string>>({});
  useEffect(() => { photoAccess().then(setAccess); }, []);
  // A place the app missed: added to that day by searching its name
  const addPlace = (day: string, near: Stop, o: PlaceOption) => setTrip(updateTrip((t) => {
    const later = t.stops.filter((x) => x.start.slice(0, 10) === day).map((x) => x.end).sort().pop() || `${day}T12:00:00`;
    t.stops.push({ id: `m-${Date.now()}`, lat: o.lat, lng: o.lng, start: later, end: later, source: 'live', added: true, picked: true, options: [o], choice: 0, city: o.city || near.city, country: o.country || near.country });
    t.stops.sort((a, b) => a.start.localeCompare(b.start));
  }));

  const refresh = () => setTrip(loadTrip());
  const change = (id: string, f: (s: Stop) => void) => setTrip(updateTrip((t) => { const s = t.stops.find((x) => x.id === id); if (s) f(s); }));

  const match = useCallback(async () => {
    setMessage('');
    syncVisits(); // places iOS itself saw you visit
    includeCurrentSpot(); // where you are right now (e.g. your hotel) shows before you leave
    if (!needsMatch(loadTrip().stops)) { refresh(); return; }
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
  useEffect(() => {
    if (access !== 'yes') return;
    for (const x of stops) {
      if (x.myPhoto && !myUris[x.myPhoto]) photoUri(x.myPhoto).then((u) => u && setMyUris((m) => ({ ...m, [x.myPhoto!]: u })));
    }
  }, [stops, access]); // eslint-disable-line react-hooks/exhaustive-deps
  const removedStops = stops.filter((x) => x.removed && x.options?.length);
  const [showRemoved, setShowRemoved] = useState(false);
  const waiting = trip.stops.filter((s) => !s.options && !s.removed).length;
  const changeLeg = (id: string, f: (e: LegEdit) => void) => setTrip(updateTrip((t) => { t.legs = t.legs || {}; const e = t.legs[id] || {}; f(e); t.legs[id] = e; }));
  // Your photos confirm a stop: short stops with no photos (and nothing you added) wait under "Maybe"
  const [photoCount, setPhotoCount] = useState<Record<string, number>>({});
  useEffect(() => {
    if (access !== 'yes') return;
    let alive = true;
    (async () => {
      for (const x of kept) {
        if (photoCount[x.id] !== undefined) continue;
        const n = (await photosAt(x).catch(() => [])).length;
        if (!alive) return;
        setPhotoCount((m) => ({ ...m, [x.id]: n }));
      }
    })();
    return () => { alive = false; };
  }, [kept.length, access]); // eslint-disable-line react-hooks/exhaustive-deps
  const minutes = (x: Stop) => (parseLocal(x.end || x.start).getTime() - parseLocal(x.start).getTime()) / 60000;
  const isMaybe = (x: Stop) => {
    if (x.keep || x.picked || x.added || x.review || x.rating || x.kind || chosen(x)?.transport) return false;
    if (minutes(x) >= MAYBE_MIN) return false;
    if (access === 'yes') return photoCount[x.id] === 0; // still checking photos: show it for now
    return true;
  };
  const confirmed = kept.filter((x) => !isMaybe(x));
  const inTrip = new Set(confirmed.map((x) => chosen(x)?.id || '').filter(Boolean));
  const maybes = kept.filter(isMaybe).filter((x, i, all) => {
    const pid = chosen(x)?.id || '';
    return !inTrip.has(pid) && all.findIndex((y) => (chosen(y)?.id || '') === pid) === i; // each place once
  });
  const [showMaybe, setShowMaybe] = useState(false);
  const legs = findLegs(confirmed, trip.legs);
  // Airports and stations you passed through show as part of the journey, not as places
  const covered = new Set(legs.flatMap((l) => l.covers));
  // A place is named once: going back to the same hotel or sight later shows on its first visit ("Also …")
  const firstOf = new Map<string, Stop>();
  const repeats: Record<string, Stop[]> = {};
  const unique = confirmed.filter((x) => {
    const pid = chosen(x)?.id;
    if (!pid || chosen(x)?.transport) return true;
    const first = firstOf.get(pid);
    if (first) { (repeats[first.id] = repeats[first.id] || []).push(x); return false; }
    firstOf.set(pid, x);
    return true;
  });
  const places = unique.filter((x) => !covered.has(x.id));
  const removedLegs = legs.filter((l) => l.removed);
  type Entry = { leg: Leg; stop?: undefined } | { stop: Stop; leg?: undefined };
  const days = (() => {
    const entries: [string, Entry][] = [
      // Removed places and journeys leave the list (they're kept below under "Removed", to bring back)
      ...places.map((x) => [`${x.start}1`, { stop: x }] as [string, Entry]),
      ...legs.filter((l) => !l.removed).map((l) => [`${l.at}0`, { leg: l }] as [string, Entry]),
    ];
    const m = new Map<string, Entry[]>();
    for (const [key, e] of entries.sort((a, b) => a[0].localeCompare(b[0]))) {
      const d = key.slice(0, 10);
      m.set(d, [...(m.get(d) || []), e]);
    }
    return [...m.entries()];
  })();

  const saveLock = useRef(false);
  const save = async (publish: boolean) => {
    if (saveLock.current) return; // a second tap while saving would make a copy
    if (!places.length) return Alert.alert('Nothing to save yet', 'Keep at least one place in your trip.');
    saveLock.current = true;
    setSaving(publish ? 'publish' : 'draft');
    const member = await getMember();
    if (!member) { saveLock.current = false; setSaving(''); return router.replace('/login'); }
    setMessage('');
    try {
      // Your own photos first: shrunk to web size and uploaded (a photo that fails keeps Google's)
      const own: Record<string, string> = {};
      const mine = places.filter((x) => x.myPhoto);
      let failed = 0;
      for (let k = 0; k < mine.length; k++) {
        setMessage(`Uploading your photos ${k + 1} of ${mine.length}…`);
        try { own[mine[k].id] = await uploadMyPhoto(mine[k].myPhoto!); } catch (e) {
          if (e instanceof ApiError && e.signIn) throw e;
          failed++;
        }
      }
      setMessage(failed ? `${failed} photo${failed > 1 ? 's' : ''} couldn’t be uploaded; Google’s photo is used there.` : '');
      // tripshare groups your places into cities and days
      const { trip: built } = await api<{ trip: any }>('/api/app/build', {
        items: places.map((s) => {
          const p = chosen(s)!;
          const place = own[s.id] ? { ...p, photo: own[s.id] } : p;
          return { lat: p.lat, lng: p.lng, start: s.start, end: s.end, kind: s.kind || p.kind, review: s.review || '', rating: s.rating || 0, city: p.city || s.city, country: p.country || s.country, place };
        }),
        legs: legs.filter((l) => !l.removed).map((l) => ({ mode: l.mode, from: l.from, to: l.to, operator: l.operator, flightNumber: l.mode === 'flight' ? l.flightNumber : '', details: l.details, at: l.at })),
      });
      const cities = built.cities || [];
      const countries = Array.from(new Set(cities.map((c: any) => c.country).filter(Boolean)));
      const cover = places.map((x) => own[x.id]).find(Boolean) || places.map((s) => chosen(s)?.photo).find((p) => p && p.startsWith('/api/places/photo?')) || null;
      const body = {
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
          arrival: c.arrival || null,
        })),
        travelInfo: built.travelInfo || null,
        userId: member.id,
        userName: member.name,
        userEmail: member.email,
        isDraft: !publish,
        coverImageUrl: cover,
      };
      // Saved before? Update that trip rather than making another copy (unless it was deleted on the site)
      const prev = loadTrip().savedId;
      let id: string | undefined;
      if (prev) {
        try {
          const r = await api<{ trip?: { id: string }; id?: string }>(`/api/trips/${prev}`, body, 'PUT');
          id = r.trip?.id || r.id || prev;
        } catch (e) {
          if (!(e instanceof ApiError) || e.status !== 404) throw e;
        }
      }
      if (!id) {
        const r = await api<{ trip?: { id: string }; id?: string }>('/api/trips', body);
        id = r.trip?.id || r.id;
      }
      updateTrip((t) => { t.title = title.trim(); t.savedId = id; t.savedPublished = publish; });
      setTrip(loadTrip());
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
      saveLock.current = false;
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
            <Button kind="outline" icon="refresh" label="Try again" onPress={match} />
          </View>
        )}
        {!!message && <Note>{message}</Note>}
        {!stops.length && !matching && !waiting && (
          <Note>No places yet. Keep the app recording during your trip, or build it from your photos on the home screen.</Note>
        )}

        {days.map(([day, list], di) => (
          <View key={day} style={{ marginBottom: 8 }}>
            <Kicker style={{ marginTop: 14 }}>{`DAY ${di + 1} · ${dayLabel(day).toUpperCase()}`}</Kicker>
            {list.map(({ stop, leg }) => {
              if (leg) return <LegCard key={leg.id} leg={leg} change={(f) => changeLeg(leg.id, f)} />;
              const p = chosen(stop)!;
              const kind = stop.kind || p.kind;
              const out = !!stop.removed;
              return (
                <View key={stop.id} style={[s.card, out && { opacity: 0.55 }]}>
                  <View style={{ flexDirection: 'row' }}>
                    {stop.myPhoto && myUris[stop.myPhoto] ? <Image source={{ uri: myUris[stop.myPhoto] }} style={s.photo} contentFit="cover" />
                      : p.photo ? <Image source={{ uri: p.photo.startsWith('http') ? p.photo : `${SITE}${p.photo}` }} style={s.photo} contentFit="cover" /> : <View style={[s.photo, { backgroundColor: C.line }]} />}
                    <View style={{ flex: 1, marginLeft: 12 }}>
                      <Text style={s.name}>{p.name}</Text>
                      <Text style={s.meta}>{timeLabel(stop.start)}{stop.end && stop.end !== stop.start ? `–${timeLabel(stop.end)}` : ""}{p.city ? ` · ${p.city}` : ''}</Text>
                      {!!repeats[stop.id]?.length && (
                        <Text style={s.meta}>{`Also here ${repeats[stop.id].map((r) => r.start.slice(0, 10) === stop.start.slice(0, 10) ? timeLabel(r.start) : `${dayLabel(r.start)} ${timeLabel(r.start)}`).slice(0, 4).join(', ')}${repeats[stop.id].length > 4 ? ` and ${repeats[stop.id].length - 4} more` : ''}`}</Text>
                      )}
                    </View>
                  </View>
                  {!out && (
                    <>
                      <View style={s.actions}>
                        {(stop.options?.length || 0) > 0 && (
                          <Pill icon="swap-horizontal" label={openOptions === stop.id ? 'Done' : 'Change place'} active={openOptions === stop.id} onPress={() => setOpenOptions(openOptions === stop.id ? null : stop.id)} />
                        )}
                        <Pill icon="close" label="Remove" tone="red" onPress={() => {
                          // Every visit to this place goes, not just the first
                          const ids = new Set([stop.id, ...(repeats[stop.id] || []).map((r) => r.id)]);
                          setTrip(updateTrip((t) => { for (const x of t.stops) if (ids.has(x.id)) x.removed = true; }));
                        }} />
                      </View>
                      {openOptions === stop.id && <Text style={[s.meta, { marginTop: 10 }]}>Tap the right place, or search for it by name.</Text>}
                      {openOptions === stop.id && stop.options!.map((o, i) => (
                        <Pressable key={o.id} onPress={() => { change(stop.id, (x) => { x.choice = i; x.kind = undefined; x.picked = true; }); setOpenOptions(null); }} style={[s.option, i === (stop.choice || 0) && { borderColor: C.ink, borderWidth: 1.5 }]}>
                          <Text style={s.optionName}>{o.name}</Text>
                          <Text style={s.meta}>{o.address}</Text>
                        </Pressable>
                      ))}
                      {openOptions === stop.id && (
                        <PlaceSearch lat={stop.lat} lng={stop.lng} onPick={(o) => { change(stop.id, (x) => { x.options = [o, ...(x.options || []).filter((y) => y.id !== o.id)]; x.choice = 0; x.kind = undefined; x.picked = true; }); setOpenOptions(null); }} />
                      )}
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
                      <MyPhotosRow
                        stop={stop}
                        access={access}
                        allow={async () => setAccess(await photoAccess(true))}
                        onPick={(ph) => {
                          change(stop.id, (x) => { x.myPhoto = x.myPhoto === ph.id ? undefined : ph.id; });
                          setMyUris((m) => ({ ...m, [ph.id]: ph.uri }));
                        }}
                      />
                    </>
                  )}
                </View>
              );
            })}
            {(() => {
              const near = list.map((e) => e.stop).filter(Boolean).pop() as Stop | undefined;
              if (!near) return null;
              return adding === day ? (
                <PlaceSearch lat={near.lat} lng={near.lng} onPick={(o) => { addPlace(day, near, o); setAdding(null); }} />
              ) : (
                <Button kind="outline" icon="add" label="Add a place the app missed" onPress={() => setAdding(day)} style={{ marginTop: 4 }} />
              );
            })()}
          </View>
        ))}

        {maybes.length > 0 && (
          <View style={{ marginTop: 14 }}>
            <Button kind="link" icon={showMaybe ? 'chevron-down' : 'chevron-forward'} label={`Maybe (${maybes.length}): short stops with no photos`} onPress={() => setShowMaybe(!showMaybe)} />
            {showMaybe && maybes.map((x) => (
              <View key={x.id} style={s.removedRow}>
                <Text style={s.removedName} numberOfLines={2}>{chosen(x)?.name || 'A place'} · {dayLabel(x.start)} {timeLabel(x.start)} · {Math.max(1, Math.round(minutes(x)))} min</Text>
                <Pill icon="add" label="Add" tone="teal" onPress={() => change(x.id, (y) => { y.keep = true; })} />
              </View>
            ))}
          </View>
        )}

        {(removedStops.length > 0 || removedLegs.length > 0) && (
          <View style={{ marginTop: 14 }}>
            <Button kind="link" icon={showRemoved ? 'chevron-down' : 'chevron-forward'} label={`Removed (${removedStops.length + removedLegs.length})`} onPress={() => setShowRemoved(!showRemoved)} />
            {showRemoved && (
              <View>
                {removedStops.map((x) => (
                  <View key={x.id} style={s.removedRow}>
                    <Text style={s.removedName} numberOfLines={1}>{chosen(x)?.name || 'A place'} · {dayLabel(x.start)} {timeLabel(x.start)}</Text>
                    <Pill icon="arrow-undo" label="Add back" tone="teal" onPress={() => change(x.id, (y) => { y.removed = false; })} />
                  </View>
                ))}
                {removedLegs.map((l) => (
                  <View key={l.id} style={s.removedRow}>
                    <Text style={s.removedName} numberOfLines={1}>{modeOf(l.mode).icon} {l.from} → {l.to}</Text>
                    <Pill icon="arrow-undo" label="Add back" tone="teal" onPress={() => changeLeg(l.id, (e) => { e.removed = false; })} />
                  </View>
                ))}
                {removedStops.length > 0 && (
                  <Button kind="link" danger icon="trash-outline" label="Delete removed places for good" onPress={() => Alert.alert('Delete removed places?', 'They can’t be brought back.', [
                    { text: 'Keep', style: 'cancel' },
                    { text: 'Delete', style: 'destructive', onPress: () => setTrip(updateTrip((t) => { t.stops = t.stops.filter((y) => !y.removed); })) },
                  ])} />
                )}
              </View>
            )}
          </View>
        )}

        {places.length > 0 && (
          <View style={{ marginTop: 18 }}>
            <Text style={s.label}>TRIP NAME</Text>
            <TextInput style={s.input} value={title} onChangeText={setTitle} placeholder="e.g. Costa Rica with the kids" placeholderTextColor={C.quiet} />
            {trip.savedId && <Text style={[s.meta, { marginBottom: 10 }]}>Already saved to tripshare. Saving again updates that trip; it won’t make a copy.</Text>}
            <Button icon="cloud-upload-outline" label={trip.savedId && trip.savedPublished ? 'Update my published trip' : 'Publish my trip'} onPress={() => save(true)} busy={saving === 'publish'} disabled={!!saving && saving !== 'publish'} />
            <Button kind="outline" icon="document-outline" label="Save as draft" onPress={() => save(false)} busy={saving === 'draft'} disabled={!!saving && saving !== 'draft'} style={{ marginTop: 10 }} />
            <Text style={[s.meta, { marginTop: 10 }]}>{places.length} {places.length === 1 ? 'place' : 'places'}{legs.some((l) => !l.removed) ? ` and ${legs.filter((l) => !l.removed).length} ${legs.filter((l) => !l.removed).length === 1 ? 'journey' : 'journeys'}` : ''} will be included. You can add more detail later on tripshare.org.</Text>
          </View>
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** Stops shorter than this, with no photos and nothing you added, are only a "Maybe" */
const MAYBE_MIN = 20;

/** The photos you took at a place: tap one to use it on your trip instead of Google's */
function MyPhotosRow({ stop, access, allow, onPick }: { stop: Stop; access: 'yes' | 'no' | 'ask'; allow: () => void; onPick: (p: MyPhoto) => void }) {
  const [found, setFound] = useState<MyPhoto[] | null>(null);
  useEffect(() => {
    if (access !== 'yes') return;
    let alive = true;
    photosAt(stop).then((f) => alive && setFound(f)).catch(() => alive && setFound([]));
    return () => { alive = false; };
  }, [access, stop.start, stop.end]); // eslint-disable-line react-hooks/exhaustive-deps
  if (access === 'no') return null;
  if (access === 'ask') return <View style={{ marginTop: 10, flexDirection: 'row' }}><Pill icon="images-outline" label="Show my photos from here" tone="teal" onPress={allow} /></View>;
  if (!found?.length) return null;
  return (
    <View style={{ marginTop: 12 }}>
      <Text style={s.photosLabel}>{stop.myPhoto ? 'YOUR PHOTO WILL BE SHOWN · TAP IT AGAIN TO UNDO' : 'YOUR PHOTOS FROM HERE · TAP ONE TO USE IT'}</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {found.map((ph) => (
          <Pressable key={ph.id} onPress={() => onPick(ph)} accessibilityLabel="Use this photo">
            <Image source={{ uri: ph.uri }} style={[s.thumb, stop.myPhoto === ph.id && s.thumbOn]} contentFit="cover" recyclingKey={ph.id} />
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

/** A flight or drive between two places: what it was, who with, and any tips */
function LegCard({ leg, change }: { leg: Leg; change: (f: (e: LegEdit) => void) => void }) {
  const m = modeOf(leg.mode);
  const out = leg.removed;
  return (
    <View style={[s.leg, out && { opacity: 0.55 }]}>
      <Text style={s.legTitle}>{m.icon}  {m.label.toUpperCase()} · {leg.km.toLocaleString()} KM</Text>
      <Text style={s.legRoute}>{leg.from || 'Somewhere'} → {leg.to || 'somewhere'}</Text>
      <Text style={s.meta}>{`Left ${timeLabel(leg.left)}, arrived ${leg.left.slice(0, 10) === leg.at.slice(0, 10) ? '' : `${dayLabel(leg.at)} `}${timeLabel(leg.at)}`}</Text>
      <View style={[s.actions, { marginTop: 8 }]}>
        <Pill icon={out ? 'arrow-undo' : 'close'} label={out ? 'Add back' : 'Leave out'} tone={out ? 'teal' : 'red'} onPress={() => change((e) => { e.removed = !e.removed; })} />
      </View>
      {!out && (
        <>
          <View style={s.chips}>
            {MODES.map((x) => (
              <Pressable key={x.mode} onPress={() => change((e) => { e.mode = x.mode; })} style={[s.chip, leg.mode === x.mode && s.chipOn]}>
                <Text style={[s.chipText, leg.mode === x.mode && { color: C.paper }]}>{x.label}</Text>
              </Pressable>
            ))}
          </View>
          <View style={{ flexDirection: 'row', gap: 8, marginTop: 10 }}>
            <TextInput
              key={`op-${leg.mode}`}
              style={[s.field, { flex: 2 }]}
              placeholder={m.operator}
              placeholderTextColor={C.quiet}
              defaultValue={leg.operator}
              onEndEditing={(e) => change((x) => { x.operator = e.nativeEvent.text.trim(); })}
            />
            {leg.mode === 'flight' && (
              <TextInput
                style={[s.field, { flex: 1 }]}
                placeholder="Flight no."
                placeholderTextColor={C.quiet}
                autoCapitalize="characters"
                defaultValue={leg.flightNumber}
                onEndEditing={(e) => change((x) => { x.flightNumber = e.nativeEvent.text.trim(); })}
              />
            )}
          </View>
          <TextInput
            style={s.comment}
            placeholder={leg.mode === 'flight' ? 'Anything worth knowing? Seats, lounges, connections…' : 'How was the trip? Road conditions, stops on the way, tips…'}
            placeholderTextColor={C.quiet}
            multiline
            defaultValue={leg.details}
            onEndEditing={(e) => change((x) => { x.details = e.nativeEvent.text; })}
          />
        </>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  photosLabel: { fontFamily: 'Menlo', fontSize: 10, letterSpacing: 1, color: C.quiet, marginBottom: 6 },
  thumb: { width: 64, height: 64, borderWidth: 2, borderColor: 'transparent' },
  thumbOn: { borderColor: C.teal, borderWidth: 3 },
  removedRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10, borderBottomWidth: 1, borderBottomColor: C.line },
  removedName: { flex: 1, fontSize: 14, color: C.quiet },
  leg: { borderLeftWidth: 3, borderLeftColor: C.teal, backgroundColor: C.paper, paddingVertical: 10, paddingLeft: 14, paddingRight: 4, marginBottom: 12 },
  legTitle: { fontFamily: 'Menlo', fontSize: 11, letterSpacing: 1.2, color: C.teal },
  legRoute: { fontFamily: 'Georgia', fontSize: 17, color: C.ink, marginTop: 4 },
  field: { minHeight: 44, borderRadius: 10, borderWidth: 1, borderColor: C.line, backgroundColor: C.white, paddingHorizontal: 10, fontSize: 15, color: C.ink },
  wrap: { padding: 18, paddingBottom: 60 },
  intro: { fontSize: 15, lineHeight: 21, color: C.inkSoft, marginBottom: 14 },
  card: { backgroundColor: C.white, borderRadius: 10, borderWidth: 1, borderColor: C.line, padding: 14, marginBottom: 12 },
  photo: { width: 76, height: 76 },
  name: { fontFamily: 'Georgia', fontSize: 19, color: C.ink },
  meta: { fontSize: 13, color: C.quiet, marginTop: 3 },
  toggle: { fontFamily: 'Menlo', fontSize: 11, letterSpacing: 1, marginTop: 8 },
  link: { color: C.teal, fontSize: 14, marginTop: 12, textDecorationLine: 'underline' },
  option: { borderRadius: 10, borderWidth: 1, borderColor: C.line, padding: 10, marginTop: 8 },
  optionName: { fontSize: 15, color: C.ink },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 12 },
  chip: { borderRadius: 18, borderWidth: 1, borderColor: C.line, paddingHorizontal: 12, minHeight: 36, justifyContent: 'center' },
  chipOn: { backgroundColor: C.ink, borderColor: C.ink },
  chipText: { fontSize: 14, color: C.ink },
  stars: { flexDirection: 'row', gap: 6, marginTop: 10 },
  star: { fontSize: 28 },
  comment: { borderRadius: 10, borderWidth: 1, borderColor: C.line, minHeight: 70, padding: 10, fontSize: 15, color: C.ink, marginTop: 10, textAlignVertical: 'top' },
  label: { fontFamily: 'Menlo', fontSize: 11, letterSpacing: 1.2, color: C.quiet, marginBottom: 6 },
  input: { minHeight: 50, borderRadius: 10, borderWidth: 1, borderColor: C.line, backgroundColor: C.white, paddingHorizontal: 14, fontSize: 17, color: C.ink, marginBottom: 14 },
});
