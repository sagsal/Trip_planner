import { NextRequest, NextResponse } from 'next/server';
import { requireUser } from '@/lib/session';
import { prisma } from '@/lib/prisma';
import { GOOGLE_PLACES_API_KEY } from '@/lib/googlePlaces';
import { groupStops, matchStop, kindOf, transportOf, outdoorOf, type Point, type Stop } from '@/lib/photoTrip';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

/*
 * For the mobile app. POST { stops: [{ lat, lng, start, end }] } (places it noticed you stopped)
 * or { points: [{ lat, lng, time }] } (photo locations, grouped into stops here)
 * → { stops: [{ lat, lng, start, end, city, country, options: [nearest likely places, best first] }] }.
 * Positions are used for the lookups and not stored. Members only, with a monthly cap on lookups.
 */
const MONTHLY_CAP = Number(process.env.PHOTO_LOOKUP_CAP || 4000);
const TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/;
const time = (t: unknown) => (typeof t === 'string' && TIME.test(t) ? t : null);
const okPos = (lat: number, lng: number) => Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;

export async function POST(request: NextRequest) {
  const auth = requireUser(request);
  if ('error' in auth) return auth.error;
  if (!GOOGLE_PLACES_API_KEY) return NextResponse.json({ error: 'Place lookups aren’t set up yet.' }, { status: 503 });
  const body = await request.json().catch(() => ({}));

  let stops: Stop[] = [];
  const live = !Array.isArray(body?.points); // stops recorded as you went, not photos
  if (Array.isArray(body?.points)) {
    const points: Point[] = body.points.slice(0, 5000)
      .map((p: any) => ({ lat: Number(p?.lat), lng: Number(p?.lng), time: time(p?.time) }))
      .filter((p: Point) => okPos(p.lat, p.lng));
    stops = groupStops(points);
  } else if (Array.isArray(body?.stops)) {
    stops = body.stops.slice(0, 200)
      .map((s: any) => ({ lat: Number(s?.lat), lng: Number(s?.lng), start: time(s?.start), end: time(s?.end), photos: 1, spread: Math.min(200, Math.max(0, Number(s?.spread) || 0)) }))
      .filter((s: Stop) => okPos(s.lat, s.lng));
  }
  if (!stops.length) return NextResponse.json({ stops: [] });
  if (stops.length > 80) stops = [...stops].sort((a, b) => b.photos - a.photos).slice(0, 80).sort((a, b) => (a.start || '').localeCompare(b.start || ''));

  const key = `photo-lookups:${new Date().toISOString().slice(0, 7)}`;
  const row = await prisma.apiUsage.findUnique({ where: { key } }).catch(() => null);
  if ((row?.count || 0) >= MONTHLY_CAP) return NextResponse.json({ error: 'Place lookups are paused for the rest of the month.' }, { status: 429 });

  const lookups = { n: 0 };
  const out: any[] = [];
  for (let i = 0; i < stops.length; i += 5) {
    const batch = await Promise.all(stops.slice(i, i + 5).map((s) => matchStop(s, lookups, { live })));
    batch.forEach((m, j) => {
      const s = stops[i + j];
      out.push({
        lat: s.lat, lng: s.lng, start: s.start, end: s.end, photos: s.photos,
        city: m.areaCity, country: m.areaCountry,
        options: m.options.map((c) => ({ id: c.id, name: c.name, kind: kindOf(c), transport: transportOf(c), outdoor: outdoorOf(c), address: c.address, city: c.city, country: c.country, photo: c.photo, maps: c.maps, lat: c.lat, lng: c.lng })),
      });
    });
  }
  await prisma.apiUsage.upsert({ where: { key }, create: { key, count: lookups.n }, update: { count: { increment: lookups.n } } }).catch(() => {});
  return NextResponse.json({ stops: out }, { headers: { 'Cache-Control': 'no-store' } });
}
