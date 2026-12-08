import { api } from './api';
import { loadTrip, updateTrip, type PlaceOption, type Stop } from './store';

interface Matched { lat: number; lng: number; start: string | null; end: string | null; city: string; country: string; photos?: number; options: PlaceOption[] }

/** Asks tripshare which places each unmatched stop most likely was (needs a connection). */
export async function matchStops(): Promise<number> {
  const todo = loadTrip().stops.filter((s) => !s.options && !s.removed);
  if (!todo.length) return 0;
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
        s.city = m.city;
        s.country = m.country;
        s.choice = 0;
        if (!s.options.length) s.removed = true; // nothing named here (a road, open countryside)
      });
    });
    done += batch.length;
  }
  return done;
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
