import { NextRequest, NextResponse } from 'next/server';
import { requireUser } from '@/lib/session';
import { prisma } from '@/lib/prisma';
import { GOOGLE_PLACES_API_KEY } from '@/lib/googlePlaces';
import { searchNear, kindOf, transportOf, outdoorOf } from '@/lib/photoTrip';

export const dynamic = 'force-dynamic';

/*
 * For the mobile app: POST { q, lat, lng } → { options: [places matching the name, near that point] }.
 * Used when the app's guess is wrong and the right place isn't in the list. Members only; counts toward
 * the monthly lookup cap. The position is used for the search and not stored.
 */
const MONTHLY_CAP = Number(process.env.PHOTO_LOOKUP_CAP || 4000);

export async function POST(request: NextRequest) {
  const auth = requireUser(request);
  if ('error' in auth) return auth.error;
  if (!GOOGLE_PLACES_API_KEY) return NextResponse.json({ error: 'Place lookups aren’t set up yet.' }, { status: 503 });
  const body = await request.json().catch(() => ({}));
  const q = typeof body?.q === 'string' ? body.q.trim().slice(0, 100) : '';
  const lat = Number(body?.lat), lng = Number(body?.lng);
  if (q.length < 2 || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return NextResponse.json({ options: [] });
  }
  const key = `photo-lookups:${new Date().toISOString().slice(0, 7)}`;
  const row = await prisma.apiUsage.findUnique({ where: { key } }).catch(() => null);
  if ((row?.count || 0) >= MONTHLY_CAP) return NextResponse.json({ error: 'Place lookups are paused for the rest of the month.' }, { status: 429 });
  const found = await searchNear(q, lat, lng);
  await prisma.apiUsage.upsert({ where: { key }, create: { key, count: 1 }, update: { count: { increment: 1 } } }).catch(() => {});
  return NextResponse.json({
    options: found.map((c) => ({ id: c.id, name: c.name, kind: kindOf(c), transport: transportOf(c), outdoor: outdoorOf(c), address: c.address, city: c.city, country: c.country, photo: c.photo, maps: c.maps, lat: c.lat, lng: c.lng })),
  }, { headers: { 'Cache-Control': 'no-store' } });
}
