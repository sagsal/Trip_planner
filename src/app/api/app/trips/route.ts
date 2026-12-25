import { NextRequest, NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { daysFromDates } from '@/lib/dates';

export const dynamic = 'force-dynamic';

/*
 * For the mobile app's Browse screen: GET ?q=&page= → { trips: [{ id, title, countries, cities, days, tripType, cover }], more }
 * Public, published trips only; a light list (no places), newest first. No sign-in needed.
 */
const list = (json: string | null): string[] => {
  try {
    let v: unknown = JSON.parse(json || '[]');
    if (typeof v === 'string') v = JSON.parse(v);
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string' && !!x.trim()) : [];
  } catch {
    return [];
  }
};

export async function GET(request: NextRequest) {
  const sp = new URL(request.url).searchParams;
  const page = Math.max(1, Math.min(50, parseInt(sp.get('page') || '1') || 1));
  const per = 20;
  const q = (sp.get('q') || '').trim().slice(0, 80);
  const words = q.split(/\s+/).filter((w) => w.length > 1).slice(0, 5);
  const where: any = {
    isPublic: true,
    isDraft: false,
    user: { blockedAt: null },
    AND: [
      { NOT: { title: { contains: 'TEMPLATE' } } },
      { NOT: { title: { contains: 'DATABASE:' } } },
      ...words.map((w) => ({
        OR: [
          { title: { contains: w } },
          { countries: { contains: w } },
          { tripType: { contains: w } },
          { cities_data: { some: { name: { contains: w } } } },
        ],
      })),
    ],
  };
  const rows = await prisma.trip.findMany({
    where,
    select: { id: true, title: true, countries: true, tripType: true, startDate: true, endDate: true, coverImageUrl: true, cities_data: { select: { name: true, numberOfDays: true }, orderBy: { createdAt: 'asc' } } },
    orderBy: { createdAt: 'desc' },
    skip: (page - 1) * per,
    take: per + 1,
  }).catch(() => []);
  const trips = rows.slice(0, per).map((t) => ({
    id: t.id,
    title: t.title,
    countries: list(t.countries),
    cities: t.cities_data.map((c) => c.name).slice(0, 6),
    days: daysFromDates(t.startDate, t.endDate) || t.cities_data.reduce((n, c) => n + (c.numberOfDays || 0), 0) || null,
    tripType: t.tripType || '',
    cover: t.coverImageUrl || null,
  }));
  return NextResponse.json({ trips, more: rows.length > per }, { headers: { 'Cache-Control': 'no-store' } });
}
