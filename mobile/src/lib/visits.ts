import { readVisits, visitsAvailable } from '../../modules/tripshare-visits';
import { updateTrip, localTime, parseLocal, metres, type Stop } from './store';

const HOME_M = 250;
const MIN_STAY = 5; // minutes

/**
 * Brings in the places iOS itself noticed you visiting (it works this out with very little battery, even while
 * the app is closed). A visit that matches a stop the app already has makes that stop's times exact; a visit the
 * app missed becomes a new stop. A visit already brought in is never added again, even if you deleted its stop.
 */
export function syncVisits() {
  if (!visitsAvailable()) return;
  const raw = readVisits();
  if (!raw.length) return;
  // iOS reports a visit twice: when you arrive, then again (with the time you left) when you leave
  const byArrival = new Map<number, { lat: number; lng: number; arrival: number; departure?: number }>();
  for (const v of raw) {
    if (!v.arrival) continue;
    const k = Math.round(v.arrival / 60000);
    const old = byArrival.get(k);
    if (!old || (v.departure && !old.departure)) byArrival.set(k, { lat: v.lat, lng: v.lng, arrival: v.arrival, departure: v.departure });
  }
  updateTrip((t) => {
    if (!t.startedAt) return;
    const from = parseLocal(t.startedAt).getTime() - 60 * 60000;
    t.visits = t.visits || {};
    for (const [k, v] of [...byArrival.entries()].sort((a, b) => a[0] - b[0])) {
      if (v.arrival < from) continue;
      const key = String(k);
      const start = localTime(new Date(v.arrival));
      const end = localTime(new Date(v.departure || Date.now()));
      const stayed = ((v.departure || Date.now()) - v.arrival) / 60000;
      const known = t.visits[key];
      if (known) {
        // Already brought in: just finish it once you've left (unless the stop has gone)
        const st = t.stops.find((x) => x.id === known);
        if (st && v.departure && st.end < end) st.end = end;
        continue;
      }
      if (stayed < MIN_STAY) { if (v.departure) t.visits[key] = ''; continue; }
      if (t.home && metres(t.home, v) < HOME_M) { t.visits[key] = ''; continue; }
      // The app's own stop for the same visit: same time, nearby
      const same = t.stops.find((x) => x.source === 'live' && metres(x, v) < 300 && x.start <= end && x.end >= start);
      if (same) {
        if (!same.picked && !same.added) {
          if (start < same.start) same.start = start;
          if (end > same.end) same.end = end;
        }
        same.visit = true;
        t.visits[key] = same.id;
        continue;
      }
      const stop: Stop = { id: `v-${key}`, lat: v.lat, lng: v.lng, start, end, source: 'live', visit: true };
      t.stops.push(stop);
      t.visits[key] = stop.id;
    }
    t.stops.sort((a, b) => a.start.localeCompare(b.start));
  });
}
