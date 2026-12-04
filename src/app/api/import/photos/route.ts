import { NextRequest, NextResponse } from 'next/server';
import { requireUser } from '@/lib/session';
import { prisma } from '@/lib/prisma';
import { GOOGLE_PLACES_API_KEY } from '@/lib/googlePlaces';
import { buildTripFromPhotos, type Point } from '@/lib/photoTrip';

export const dynamic = 'force-dynamic';
export const maxDuration = 120;

/*
 * POST /api/import/photos { points: [{ lat, lng, time }] } → a draft trip to check.
 * Only the time and position of each photo arrive here (the browser reads them; pictures are
 * never uploaded), they are used for the place lookups and then forgotten.
 * Members only, and a monthly cap on paid lookups keeps the Google bill small.
 */
const MONTHLY_CAP = Number(process.env.PHOTO_LOOKUP_CAP || 4000);
const monthKey = () => `photo-lookups:${new Date().toISOString().slice(0, 7)}`;

export async function POST(request: NextRequest) {
  const auth = requireUser(request);
  if ('error' in auth) return auth.error;
  if (!GOOGLE_PLACES_API_KEY) return NextResponse.json({ error: 'Place lookups aren’t set up yet.' }, { status: 503 });

  let body: any = {};
  try { body = await request.json(); } catch {}
  const raw: any[] = Array.isArray(body?.points) ? body.points.slice(0, 5000) : [];
  const points: Point[] = raw
    .map((p) => ({
      lat: Number(p?.lat),
      lng: Number(p?.lng),
      time: typeof p?.time === 'string' && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(p.time) ? p.time : null,
    }))
    .filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng) && Math.abs(p.lat) <= 90 && Math.abs(p.lng) <= 180);
  if (!points.length) return NextResponse.json({ error: 'None of these photos have a location saved in them.' }, { status: 400 });

  const key = monthKey();
  const row = await prisma.apiUsage.findUnique({ where: { key } }).catch(() => null);
  if ((row?.count || 0) >= MONTHLY_CAP) {
    return NextResponse.json({ error: 'Building trips from photos is paused for the rest of the month. Please paste your notes instead.' }, { status: 429 });
  }

  try {
    const { trip, lookups } = await buildTripFromPhotos(points);
    await prisma.apiUsage.upsert({ where: { key }, create: { key, count: lookups }, update: { count: { increment: lookups } } }).catch(() => {});
    if (!trip.cities.length) {
      return NextResponse.json({ error: 'We couldn’t find any named places where these photos were taken. Try adding photos from restaurants, hotels or sights.' }, { status: 422 });
    }
    return NextResponse.json({ trip }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (e) {
    console.error('photo import failed', e instanceof Error ? e.message : e);
    return NextResponse.json({ error: 'Something went wrong building your trip. Please try again.' }, { status: 500 });
  }
}
