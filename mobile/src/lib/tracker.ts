import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import * as Notifications from 'expo-notifications';
import Storage from 'expo-sqlite/kv-store';
import { startVisits, stopVisits } from '../../modules/tripshare-visits';
import { loadTrip, saveTrip, updateTrip, localTime, parseLocal, metres, type TripState } from './store';

/*
 * Recording a trip.
 *
 * While you move, the phone reports your position every ~20 m (GPS). Each report pushes back a
 * "still here?" reminder. When you stop, the reports stop too, so the reminder only goes off once you
 * have really stayed somewhere. When you move on, the place you left becomes a stop if you were there
 * 5 minutes or more (long enough for a shop or a viewpoint). The spot is the average of the readings
 * taken there, so one wobbly reading doesn't put you in the shop next door. Nothing leaves the phone.
 */
export const TASK = 'tripshare-location';
export const GEO_TASK = 'tripshare-moved-on';
const DWELL_MIN = 5;      // a stop: stayed at least this long
const REMIND_MIN = 10;    // the "still here?" notification
const SAME_SPOT_M = 40;   // plus the reading's own uncertainty
const HOME_M = 250;
const MAX_ACCURACY_M = 100;
const REMINDER_ID = 'tripshare-still-here';
export const CATEGORY = 'tripshare-stop';

const minutesBetween = (a: string, b: string) => (parseLocal(b).getTime() - parseLocal(a).getTime()) / 60000;
const hm = (t: string) => parseLocal(t).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

/* ---------------- What the app noticed (kept on the phone, to see why a place was or wasn't picked up) ---------------- */
const LOG_KEY = 'tripshare-log';
export interface LogLine { t: string; m: string }
export function readLog(): LogLine[] {
  try { return JSON.parse(Storage.getItemSync(LOG_KEY) || '[]'); } catch { return []; }
}
export function log(m: string, t = localTime()) {
  try {
    const lines = readLog();
    lines.push({ t, m });
    Storage.setItemSync(LOG_KEY, JSON.stringify(lines.slice(-400)));
  } catch {}
}
export function clearLog() { try { Storage.setItemSync(LOG_KEY, '[]'); } catch {} }

/** iOS stops location updates when the app is swiped away; leaving a small fence around where you are wakes it when you move on */
async function fenceHere(at: { lat: number; lng: number }) {
  await Location.startGeofencingAsync(GEO_TASK, [{ identifier: 'here', latitude: at.lat, longitude: at.lng, radius: 120, notifyOnEnter: false, notifyOnExit: true }]).catch(() => {});
}

/** Closes the current spot: keeps it as a stop if you stayed long enough (and it isn't home) */
function closeAnchor(t: TripState, leftAt: string) {
  const a = t.anchor;
  t.anchor = null;
  if (!a) return;
  const stayed = minutesBetween(a.arrived, leftAt);
  const nearHome = t.home && metres(t.home, a) < HOME_M;
  const existing = t.stops.find((s) => s.id === a.id);
  const span = `${hm(a.arrived)}–${hm(leftAt)} (${Math.round(stayed)} min)${a.reminder && a.reminder <= leftAt ? ', notification due ' + hm(a.reminder) : ''}`;
  if (existing) {
    existing.end = leftAt; // added from a notification while you were there
    log(`Spot ${span}: kept as a stop ✓`, leftAt);
    return;
  }
  // You tapped "I'm here" while at this spot: that stop covers your whole visit
  const tapped = t.stops.find((x) => x.added && !x.id.startsWith('m-') && x.source === 'live' && metres(x, a) < 80 && x.start >= a.arrived && x.start <= leftAt);
  if (tapped) {
    tapped.start = a.arrived < tapped.start ? a.arrived : tapped.start;
    tapped.end = leftAt;
    log(`Spot ${span}: the place you added ✓`, leftAt);
    return;
  }
  if (nearHome) { if (stayed >= 2) log(`Spot ${span}: near home, not recorded`, leftAt); return; }
  if (stayed < DWELL_MIN) { if (stayed >= 1) log(`Spot ${span}: too short to count (${DWELL_MIN} min needed)`, leftAt); return; }
  // Stepped out and came back (or the GPS wobbled): still the same stop
  const last = t.stops[t.stops.length - 1];
  // (not when this spot is a long stay of its own, like your room after dinner, or you picked that place yourself)
  if (last && !last.removed && !last.picked && stayed < 60 && last.source === 'live' && metres(last, a) < 60 && minutesBetween(last.end, a.arrived) < 10) {
    last.end = leftAt;
    log(`Spot ${span}: same place as the stop before, joined to it ✓`, leftAt);
    return;
  }
  t.stops.push({ id: a.id, lat: a.lat, lng: a.lng, start: a.arrived, end: leftAt, source: 'live' });
  log(`Spot ${span}: kept as a stop ✓`, leftAt);
}

/** Plans the "still here?" reminder for 10 minutes from now (quietly skipped at night or near home) */
async function planReminder(t: TripState, at: { lat: number; lng: number }) {
  await Notifications.cancelScheduledNotificationAsync(REMINDER_ID).catch(() => {});
  if (!t.notify) return;
  if (t.home && metres(t.home, at) < HOME_M) return;
  // Don't ask twice about the same place
  if (t.stops.some((s) => metres(s, at) < SAME_SPOT_M && !s.removed)) return;
  const fireAt = new Date(Date.now() + REMIND_MIN * 60000);
  const h = fireAt.getHours();
  if (h >= 22 || h < 7) return;
  const perm = await Notifications.getPermissionsAsync().catch(() => null);
  if (perm && !perm.granted && perm.ios?.status !== Notifications.IosAuthorizationStatus.PROVISIONAL) {
    log('Notification not sent: tripshare isn’t allowed to send notifications');
    return;
  }
  try {
    await Notifications.scheduleNotificationAsync({
      identifier: REMINDER_ID,
      content: {
        title: 'Somewhere good?',
        body: 'Looks like you’ve stopped here for a while. Tap to see where you are and add it to your trip.',
        data: { kind: 'stop' },
        categoryIdentifier: CATEGORY,
        sound: 'default',
        interruptionLevel: 'timeSensitive',
      },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: REMIND_MIN * 60 },
    });
    // Noted on the stop so the log can say whether it went out
    if (t.anchor) t.anchor.reminder = localTime(fireAt);
  } catch (e) {
    log(`Notification couldn’t be set: ${String((e as Error)?.message || e).slice(0, 120)}`);
  }
}

/** A notification in 5 seconds, to check they reach the phone (lock the phone after tapping) */
export async function testNotification(): Promise<string> {
  const p = await Notifications.requestPermissionsAsync().catch(() => null);
  if (!p?.granted) return 'tripshare isn’t allowed to send notifications. Turn them on in iPhone Settings → Notifications → tripshare.';
  await Notifications.scheduleNotificationAsync({
    content: { title: 'tripshare test', body: 'Notifications are working.', sound: 'default' },
    trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 5 },
  });
  log('Test notification sent');
  return 'Sent. Lock your phone now: it should appear in about 5 seconds.';
}

/** Handles a batch of positions from the phone (runs in the background too) */
export async function handlePositions(locations: Location.LocationObject[]) {
  const t = loadTrip();
  if (!t.active || !locations.length) return;
  const sorted = [...locations].sort((a, b) => a.timestamp - b.timestamp);
  let movedAt: { lat: number; lng: number } | null = null;
  let vague = 0;
  for (const loc of sorted) {
    const when = localTime(new Date(loc.timestamp));
    if (t.lastReading && when < t.lastReading) continue; // already seen
    if (t.lastReading && minutesBetween(t.lastReading, when) >= 10 && !(t.anchor && metres(t.anchor, { lat: loc.coords.latitude, lng: loc.coords.longitude }) < SAME_SPOT_M + 100)) {
      log(`No new location ${hm(t.lastReading)}–${hm(when)}${t.anchor ? ' (normal while you stay in one place)' : ' (the phone may have paused the app)'}`, when);
    }
    t.lastReading = when;
    const acc = loc.coords.accuracy || 50;
    if (acc > MAX_ACCURACY_M) { vague++; continue; } // too vague to use (often indoors)
    const p = { lat: loc.coords.latitude, lng: loc.coords.longitude };
    const moving = (loc.coords.speed ?? 0) > 1.2; // walking on (about 4 km/h) or faster
    const origin = t.anchor ? { lat: t.anchor.lat0 ?? t.anchor.lat, lng: t.anchor.lng0 ?? t.anchor.lng } : null;
    const away = origin ? metres(origin, p) : Infinity;
    if (t.anchor && origin && !moving && away < SAME_SPOT_M + Math.min(acc, 60)) {
      // Still here: fold the reading into the spot, trusting precise readings more
      const a = t.anchor, w = a.w || 1, wp = 1 / Math.max(5, acc);
      a.lat = (a.lat * w + p.lat * wp) / (w + wp);
      a.lng = (a.lng * w + p.lng * wp) / (w + wp);
      a.w = w + wp;
      a.lastSeen = when;
      a.out = undefined; // that jump was just the GPS wobbling
      continue;
    }
    // Outside the spot. Indoors the GPS jumps about, so one stray reading doesn't mean you left:
    // you've left once you're moving, or two readings in a row put you elsewhere for 45+ seconds, or you're far off.
    let leftAt = when, from = p;
    if (t.anchor && !moving && away < 250) {
      const o = t.anchor.out || (t.anchor.out = { n: 0, at: when, lat: p.lat, lng: p.lng });
      o.n++;
      if (o.n < 2 || minutesBetween(o.at, when) < 0.75) continue;
      leftAt = o.at; from = { lat: o.lat, lng: o.lng };
    } else if (t.anchor?.out) {
      leftAt = t.anchor.out.at;
    }
    // Somewhere new: close the old spot, start a new one
    closeAnchor(t, leftAt);
    t.anchor = { id: `${loc.timestamp}`, lat: from.lat, lng: from.lng, lat0: from.lat, lng0: from.lng, arrived: leftAt, lastSeen: when, w: 1 / Math.max(5, acc) };
    movedAt = from;
  }
  if (vague >= 3) log(`${vague} rough readings skipped (often indoors)`);
  saveTrip(t);
  if (movedAt) {
    await fenceHere(movedAt);
    await planReminder(t, movedAt);
  }
}

/** Woken by the fence: you've left the spot. Make sure recording is running and note where you are. */
TaskManager.defineTask<{ eventType: Location.GeofencingEventType }>(GEO_TASK, async ({ data, error }) => {
  if (error || data?.eventType !== Location.GeofencingEventType.Exit) return;
  try {
    if (!loadTrip().active) return;
    if (!(await Location.hasStartedLocationUpdatesAsync(TASK).catch(() => false))) {
      log('The app had been closed: woke it up because you moved on');
      // How long you stayed is unknown (nothing was recorded meanwhile): count only the time actually seen
      updateTrip((t) => { if (t.anchor) closeAnchor(t, t.anchor.lastSeen); });
      await Location.startLocationUpdatesAsync(TASK, OPTIONS).catch(() => {});
    }
    const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }).catch(() => null);
    if (loc) await handlePositions([loc]);
  } catch {}
});

TaskManager.defineTask<{ locations: Location.LocationObject[] }>(TASK, async ({ data, error }) => {
  if (error || !data?.locations) return;
  try {
    await handlePositions(data.locations);
  } catch {}
});

const OPTIONS: Location.LocationTaskOptions = {
  accuracy: Location.Accuracy.High,
  distanceInterval: 20,
  pausesUpdatesAutomatically: false,
  activityType: Location.ActivityType.Other,
  showsBackgroundLocationIndicator: false,
  foregroundService: {
    notificationTitle: 'tripshare is recording your trip',
    notificationBody: 'Noticing the places you stop at. Open the app to pause.',
  },
};
const SETTINGS_VERSION = '3';

/** After an app update: a phone already recording switches to the current settings (no new questions asked) */
export async function refreshRecording() {
  try {
    if (loadTrip().active) startVisits(); // also for a trip that began before iPhone visits were used
    // Recording should be on but isn't (the app was swiped away): switch it back on
    if (loadTrip().active && !(await Location.hasStartedLocationUpdatesAsync(TASK))) {
      log('App opened: recording had stopped, switched it back on');
      await Location.startLocationUpdatesAsync(TASK, OPTIONS);
      Storage.setItemSync('tripshare-tracker-settings', SETTINGS_VERSION);
      return;
    }
    if (Storage.getItemSync('tripshare-tracker-settings') === SETTINGS_VERSION) return;
    if (loadTrip().active && (await Location.hasStartedLocationUpdatesAsync(TASK))) {
      await Location.stopLocationUpdatesAsync(TASK);
      await Location.startLocationUpdatesAsync(TASK, OPTIONS);
    }
    Storage.setItemSync('tripshare-tracker-settings', SETTINGS_VERSION);
  } catch {}
}

export type StartResult = 'ok' | 'no-location' | 'no-background';

/** Asks for permission and starts recording */
export async function startRecording(): Promise<StartResult> {
  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.status !== 'granted') return 'no-location';
  const bg = await Location.requestBackgroundPermissionsAsync();
  if (bg.status !== 'granted') return 'no-background';
  if (loadTrip().notify) await Notifications.requestPermissionsAsync().catch(() => null);
  updateTrip((t) => {
    t.active = true;
    t.startedAt = t.startedAt || localTime();
  });
  if (await Location.hasStartedLocationUpdatesAsync(TASK).catch(() => false)) await Location.stopLocationUpdatesAsync(TASK).catch(() => {});
  await Location.startLocationUpdatesAsync(TASK, OPTIONS);
  startVisits(); // iOS's own visit detection, alongside ours
  log('Recording started');
  // A first position right away, so the place you start from counts
  Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High })
    .then((loc) => handlePositions([loc]))
    .catch(() => {});
  return 'ok';
}

/** Pauses recording (the trip and its stops are kept) */
export async function pauseRecording() {
  if (await Location.hasStartedLocationUpdatesAsync(TASK).catch(() => false)) {
    await Location.stopLocationUpdatesAsync(TASK).catch(() => {});
  }
  await Notifications.cancelScheduledNotificationAsync(REMINDER_ID).catch(() => {});
  if (await Location.hasStartedGeofencingAsync(GEO_TASK).catch(() => false)) await Location.stopGeofencingAsync(GEO_TASK).catch(() => {});
  updateTrip((t) => {
    closeAnchor(t, localTime());
    t.active = false;
  });
  stopVisits();
  log('Recording paused');
}

export async function isRecording() {
  return Location.hasStartedLocationUpdatesAsync(TASK).catch(() => false);
}

/** Review while you're still somewhere (your hotel tonight): that spot counts already, if you've been there a while */
export function includeCurrentSpot() {
  updateTrip((t) => {
    const a = t.anchor;
    if (!a || !t.active) return;
    if (t.home && metres(t.home, a) < HOME_M) return;
    const now = localTime();
    if (minutesBetween(a.arrived, now) < DWELL_MIN) return;
    const existing = t.stops.find((x) => x.id === a.id);
    if (existing) { existing.end = now; return; }
    t.stops.push({ id: a.id, lat: a.lat, lng: a.lng, start: a.arrived, end: now, source: 'live' });
  });
}

/** "I'm here, add it": for quick stops (a viewpoint, a shop) — the spot you're at becomes a stop now */
export async function addWhereIAm(): Promise<string | null> {
  const loc = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High }).catch(() => null);
  if (!loc) return null;
  const now = localTime();
  const here = { lat: loc.coords.latitude, lng: loc.coords.longitude };
  let id = `${loc.timestamp}-here`;
  let since = now;
  updateTrip((t) => {
    const a = t.anchor;
    const anchorStop = a ? t.stops.find((x) => x.id === a.id) : undefined;
    if (a && !anchorStop && metres(a, here) < 200 && minutesBetween(a.arrived, now) < 240) {
      // Already noticed you here but not yet a stop: this is that visit, at the spot you tapped
      id = a.id; since = a.arrived;
    } else if (a) {
      // The spot you were at is already a stop (e.g. dinner): keep it as it is, ending now,
      // and start a fresh spot here so the two places stay separate
      if (anchorStop) anchorStop.end = now;
      t.anchor = { id, lat: here.lat, lng: here.lng, lat0: here.lat, lng0: here.lng, arrived: now, lastSeen: now, w: 1 / Math.max(5, loc.coords.accuracy || 30) };
    }
    t.stops.push({ id, lat: here.lat, lng: here.lng, start: since, end: now, source: 'live', added: true });
  });
  log(since !== now ? `You added where you were (here since ${hm(since)}) ✓` : 'You added where you were ✓', now);
  return id;
}

/** "Add" from a notification: the spot you're at becomes a stop straight away */
export function addCurrentSpot(): string | null {
  let id: string | null = null;
  updateTrip((t) => {
    const a = t.anchor;
    if (!a) return;
    id = a.id;
    if (!t.stops.some((s) => s.id === a.id)) t.stops.push({ id: a.id, lat: a.lat, lng: a.lng, start: a.arrived, end: localTime(), source: 'live', added: true });
  });
  return id;
}

export async function setUpNotifications() {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: false }),
  });
  await Notifications.setNotificationCategoryAsync(CATEGORY, [
    { identifier: 'add', buttonTitle: 'Add to my trip', options: { opensAppToForeground: true } },
    { identifier: 'skip', buttonTitle: 'Not now', options: { opensAppToForeground: false, isDestructive: true } },
  ]).catch(() => {});
}
