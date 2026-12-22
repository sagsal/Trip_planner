import { api } from './api';
import { loadTrip, updateTrip, type PlaceOption, type Stop } from './store';

interface Matched { lat: number; lng: number; start: string | null; end: string | null; city: string; country: string; photos?: number; options: PlaceOption[] }

const hoursBetween = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 3600000;
/** Not looked up yet, or a stay that has grown by hours since (an evening at the hotel became the night) */
const stale = (s: Stop) => !s.removed && (!s.options || (!s.picked && s.source === 'live' && !!s.matchedEnd && hoursBetween(s.matchedEnd, s.end) >= 2));
export const needsMatch = (stops: Stop[]) => stops.some(stale);

/** Asks tripshare which places each unmatched stop most likely was (needs a connection). */
export async function matchStops(): Promise<number> {
  const todo = loadTrip().stops.filter(stale);
  if (!todo.length) { updateTrip(joinWalks); return 0; }
  let done = 0;
  for (let i = 0; i < todo.length; i += 20) {
    const batch = todo.slice(i, i + 20);
    const res = await api<{ stops: Matched[] }>('/api/app/stops', {
      stops: batch.map((s) => ({ lat: s.lat, lng: s.lng, start: s.start, end: s.end })),
    });
    updateTrip((t) => {
      batch.forEach((b, j) => {
        const m = res.stops[j];
        const s = t.stops.find((x) => x.id === b.id);
        if (!s || !m) return;
        s.options = m.options || [];
        s.matchedEnd = s.end;
        s.city = m.city;
        s.country = m.country;
        s.choice = 0;
        if (!s.options.length) s.removed = true; // nothing named here (a road, open countryside)
      });
    });
    done += batch.length;
  }
  updateTrip(joinWalks);
  return done;
}

const gapMinutes = (a: string, b: string) => (Date.parse(b) - Date.parse(a)) / 60000;

/**
 * A walk through a park makes several stops along the way. When stops one after another share
 * the same park (as their pick, or among their nearby places), they become one visit to that park.
 */
export function joinWalks(t: { stops: Stop[] }) {
  const live = t.stops.filter((s) => s.source === 'live' && !s.removed && s.options?.length).sort((a, b) => a.start.localeCompare(b.start));
  const gone = new Set<string>();
  for (let i = 0; i < live.length; i++) {
    const a = live[i];
    if (gone.has(a.id)) continue;
    for (let j = i + 1; j < live.length; j++) {
      const b = live[j];
      if (gapMinutes(a.end, b.start) > 20) break;
      const pa = a.options![a.choice || 0], pb = b.options![b.choice || 0];
      // Only stretches of the walk itself join up: never a place you picked, added, wrote about or rated,
      // and never a restaurant, hotel or shop you went into (a lodge's restaurant sits next to its reserve)
      const plain = (x: Stop, p?: PlaceOption) => !x.picked && !x.added && !x.review && !x.rating && !x.kind && (!!p?.outdoor || gapMinutes(x.start, x.end) < 15) && p?.kind !== 'restaurant' && p?.kind !== 'hotel';
      if (!plain(a, pa) || !plain(b, pb)) break;
      const park = pa?.outdoor && b.options!.some((o) => o.id === pa.id) ? pa : pb?.outdoor && a.options!.some((o) => o.id === pb.id) ? pb : null;
      if (!park) break;
      a.choice = a.options!.findIndex((o) => o.id === park.id);
      if (b.end > a.end) a.end = b.end;
      if (b.review && !a.review) a.review = b.review;
      gone.add(b.id);
    }
  }
  if (gone.size) t.stops = t.stops.filter((s) => !gone.has(s.id));
}

export type MatchedStop = Matched;

/** Turns photo locations into stops matched to places (nothing is added yet) */
export async function fetchPhotoStops(points: { lat: number; lng: number; time: string }[]): Promise<MatchedStop[]> {
  const res = await api<{ stops: Matched[] }>('/api/app/stops', { points });
  return (res.stops || []).filter((m) => m.options?.length && m.start);
}

/** Adds chosen photo stops to the trip (skipping places already recorded that day) */
export function addMatchedStops(stops: MatchedStop[]): number {
  let added = 0;
  updateTrip((t) => {
    for (const m of stops) {
      if (!m.options?.length || !m.start) continue;
      const near = t.stops.find((s) => !s.removed && s.options?.[s.choice || 0]?.id === m.options[0].id && s.start.slice(0, 10) === m.start!.slice(0, 10));
      if (near) continue; // already recorded live
      const stop: Stop = {
        id: `p-${m.start}-${m.options[0].id}`,
        lat: m.lat, lng: m.lng, start: m.start, end: m.end || m.start, source: 'photos',
        options: m.options, city: m.city, country: m.country, choice: 0,
      };
      if (!t.stops.some((s) => s.id === stop.id)) { t.stops.push(stop); added++; }
    }
    t.stops.sort((a, b) => a.start.localeCompare(b.start));
  });
  return added;
}
