import { NextRequest, NextResponse } from 'next/server';
import { requireUser } from '@/lib/session';
import { assembleTrip, type Visit, type Kind, type Leg } from '@/lib/photoTrip';
import { TRAVEL_MODES } from '@/lib/travel';

export const dynamic = 'force-dynamic';

/*
 * For the mobile app. POST { items: [the places the member kept, with their comments and ratings] }
 * and legs: [{ mode, from, to, operator, flightNumber, details, at }] (how they travelled between places)
 * → { trip } in the import format (cities in order, days, stays), ready to save as a trip.
 * No lookups and nothing stored here.
 */
const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/;
const time = (t: unknown) => (typeof t === 'string' && TIME.test(t) ? t : null);
const text = (t: unknown, n: number) => (typeof t === 'string' ? t.trim().slice(0, n) : '');
const KINDS: Kind[] = ['hotel', 'restaurant', 'activity'];

export async function POST(request: NextRequest) {
  const auth = requireUser(request);
  if ('error' in auth) return auth.error;
  const body = await request.json().catch(() => ({}));
  const items: any[] = Array.isArray(body?.items) ? body.items.slice(0, 300) : [];

  const visits: Visit[] = items
    .map((it) => {
      const lat = Number(it?.lat), lng = Number(it?.lng);
      const p = it?.place || {};
      const name = text(p.name, 200);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || !name) return null;
      const photo = typeof p.photo === 'string' && (p.photo.startsWith('/api/places/photo?') || /^https:\/\/tripshare\.org\/p\/[a-z0-9]+\.jpg$/.test(p.photo)) ? p.photo : null; // Google's photo, or the member's own
      const maps = typeof p.maps === 'string' && /^https:\/\//.test(p.maps) ? p.maps : '';
      const kind = KINDS.includes(it?.kind) ? (it.kind as Kind) : undefined;
      const rating = Math.max(0, Math.min(5, Math.round(Number(it?.rating) || 0)));
      return {
        stop: { lat, lng, start: time(it?.start), end: time(it?.end) || time(it?.start), photos: 1, spread: 0 },
        place: { id: text(p.id, 300) || name, name, types: [], primary: kind === 'hotel' ? 'lodging' : kind === 'restaurant' ? 'restaurant' : '', lat, lng, city: text(p.city, 120), country: text(p.country, 120), address: text(p.address, 300), maps, photo },
        city: text(it?.city, 120) || text(p.city, 120),
        country: text(it?.country, 120) || text(p.country, 120),
        kind,
        review: text(it?.review, 4000),
        rating,
      } as Visit;
    })
    .filter(Boolean) as Visit[];
  if (!visits.length) return NextResponse.json({ error: 'Add at least one place to your trip.' }, { status: 400 });
  visits.sort((a, b) => (a.stop.start || '').localeCompare(b.stop.start || ''));

  // Journeys between places (flights, drives…) the member kept
  const legs: Leg[] = (Array.isArray(body?.legs) ? body.legs.slice(0, 60) : [])
    .map((l: any) => ({
      mode: TRAVEL_MODES.some((m) => m.value === l?.mode) ? l.mode : 'car',
      from: text(l?.from, 60), to: text(l?.to, 60), operator: text(l?.operator, 80),
      flightNumber: text(l?.flightNumber, 20), details: text(l?.details, 1000), at: time(l?.at) || '',
    }))
    .filter((l: Leg) => l.at && (l.from || l.to));

  const trip = assembleTrip(visits, [], undefined, legs);
  trip.warnings = [];
  return NextResponse.json({ trip }, { headers: { 'Cache-Control': 'no-store' } });
}
