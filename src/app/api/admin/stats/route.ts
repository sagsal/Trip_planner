import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import path from 'path';
import { prisma } from '@/lib/prisma';
import { isAdminRequest } from '@/lib/admin';

/**
 * GET /api/admin/stats?days=30 → site numbers for the owner's dashboard.
 * Owner only (anyone else gets "Not found"). Totals and breakdowns only: no names or emails.
 * Breakdowns of members (country, age…) hide groups smaller than 5 as "fewer than 5".
 */
export const dynamic = 'force-dynamic';
const SMALL = 5;
const NO_STORE = { 'Cache-Control': 'private, no-store' };

function parseList(json: unknown): string[] {
  try {
    let v: any = typeof json === 'string' ? JSON.parse(json) : json;
    if (typeof v === 'string') v = JSON.parse(v);
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
}

const tally = (values: (string | null | undefined)[], blank = 'Not given') => {
  const m = new Map<string, number>();
  for (const v of values) m.set(v || blank, (m.get(v || blank) || 0) + 1);
  return Array.from(m.entries()).map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count);
};

/** People breakdowns: merge groups under 5 into one "fewer than 5 each" row */
const protectSmall = (rows: { label: string; count: number }[]) => {
  const big = rows.filter((r) => r.count >= SMALL);
  const small = rows.filter((r) => r.count < SMALL);
  const total = small.reduce((n, r) => n + r.count, 0);
  return { rows: big, hidden: small.length ? { groups: small.length, people: total } : null };
};

/** Counts per week for the last N weeks (oldest first) */
function weekly(dates: Date[], weeks = 12) {
  const now = Date.now();
  const out = Array.from({ length: weeks }, (_, i) => {
    const end = now - (weeks - 1 - i) * 7 * 86400000;
    return { start: new Date(end - 7 * 86400000).toISOString().slice(0, 10), count: 0 };
  });
  for (const d of dates) {
    const ago = Math.floor((now - d.getTime()) / (7 * 86400000));
    if (ago >= 0 && ago < weeks) out[weeks - 1 - ago].count++;
  }
  return out;
}

function lastBackup(): { at: string | null; ok: boolean | null } {
  try {
    const p = path.join(process.env.HOME || '/root', 'tripshare-backup.log');
    if (!fs.existsSync(p)) return { at: null, ok: null };
    const lines = fs.readFileSync(p, 'utf8').trim().split('\n').slice(-20);
    const ok = [...lines].reverse().find((l) => l.startsWith('backup uploaded') || l.startsWith('BACKUP FAILED'));
    const m = ok?.match(/tripshare-(\d{4}-\d{2}-\d{2})-(\d{2})(\d{2})/);
    return { at: m ? `${m[1]} ${m[2]}:${m[3]} UTC` : null, ok: ok ? ok.startsWith('backup uploaded') : null };
  } catch {
    return { at: null, ok: null };
  }
}

export async function GET(request: NextRequest) {
  if (!(await isAdminRequest(request))) return NextResponse.json({ error: 'Not found' }, { status: 404, headers: NO_STORE });

  const days = Math.min(365, Math.max(1, Number(new URL(request.url).searchParams.get('days')) || 30));
  const since = new Date(Date.now() - days * 86400000);
  const real = { NOT: [{ email: { endsWith: '@example.invalid' } }] };

  const [users, trips, cities, sandboxTrips, savedPlaces, comments, reviewsUsage] = await Promise.all([
    prisma.user.findMany({ where: real, select: { id: true, email: true, createdAt: true, lastSeenAt: true, signupSource: true, homeRegion: true, homeCountry: true, ageBracket: true } }),
    prisma.trip.findMany({
      where: { NOT: [{ title: { contains: 'TEMPLATE' } }, { title: { contains: 'DATABASE:' } }] },
      select: { userId: true, createdAt: true, isPublic: true, isDraft: true, countries: true, tripType: true, region: true, source: true },
    }),
    prisma.city.findMany({ where: { trip: { isPublic: true, isDraft: false } }, select: { name: true, country: true } }),
    prisma.sandboxTrip.findMany({ select: { id: true, userId: true, createdAt: true, feedbackOpen: true, feedbackOpenedAt: true } }),
    prisma.savedPlace.findMany({ select: { createdAt: true, kind: true } }),
    prisma.tripComment.findMany({ select: { createdAt: true, status: true, userId: true, sandboxTripId: true } }),
    prisma.apiUsage.findUnique({ where: { key: `google-reviews:${new Date().toISOString().slice(0, 7)}` } }).catch(() => null),
  ]);

  const published = trips.filter((t) => t.isPublic && !t.isDraft);

  // Where visitors come from: visits per channel (one per browser session), new members and newly shared trips by first channel
  const visitRows = await prisma.channelVisit.findMany({ where: { day: { gte: since.toISOString().slice(0, 10) } } }).catch(() => []);
  const chan = new Map<string, { visits: number; members: number; trips: number }>();
  const bump = (k: string, f: 'visits' | 'members' | 'trips', n = 1) => { const r = chan.get(k) || { visits: 0, members: 0, trips: 0 }; r[f] += n; chan.set(k, r); };
  const welcomeBox = { shown: 0, share: 0, close: 0 };
  for (const v of visitRows) {
    if (v.source.startsWith('box:welcome-')) { const k = v.source.slice(12) as keyof typeof welcomeBox; if (k in welcomeBox) welcomeBox[k] += v.count; continue; }
    bump(v.source, 'visits', v.count);
  }
  for (const u of users) if (u.createdAt >= since) bump(u.signupSource || 'direct', 'members');
  for (const t of published) if (t.createdAt >= since) bump(t.source || 'direct', 'trips');
  const channels = Array.from(chan.entries()).map(([source, r]) => ({ source, ...r })).sort((a, b) => b.trips - a.trips || b.members - a.members || b.visits - a.visits);

  // Growth-plan measures
  const DAY = 86400000, nowMs = Date.now();
  const ownerEmails = (process.env.ADMIN_EMAILS || '').toLowerCase().split(/[,\s]+/).filter(Boolean);
  const ownerIds = new Set(users.filter((u) => ownerEmails.includes(u.email.toLowerCase())).map((u) => u.id));
  const byOthers = published.filter((t) => !ownerIds.has(t.userId));
  const firstShare = new Map<string, Date>();
  for (const t of published) { const f = firstShare.get(t.userId); if (!f || t.createdAt < f) firstShare.set(t.userId, t.createdAt); }
  const cohort = users.filter((u) => !ownerIds.has(u.id) && nowMs - u.createdAt.getTime() >= 30 * DAY && nowMs - u.createdAt.getTime() < 120 * DAY);
  const sharedIn30 = cohort.filter((u) => { const f = firstShare.get(u.id); return f && f.getTime() - u.createdAt.getTime() <= 30 * DAY; }).length;
  const asked = sandboxTrips.filter((t) => t.feedbackOpenedAt && nowMs - t.feedbackOpenedAt.getTime() >= 3 * DAY && nowMs - t.feedbackOpenedAt.getTime() < 90 * DAY);
  const answered = asked.filter((t) => comments.some((c) => c.sandboxTripId === t.id && c.userId !== t.userId && c.createdAt.getTime() - t.feedbackOpenedAt!.getTime() <= 3 * DAY)).length;
  const older = users.filter((u) => nowMs - u.createdAt.getTime() >= 30 * DAY);
  const returning = older.filter((u) => u.lastSeenAt && nowMs - u.lastSeenAt.getTime() < 30 * DAY).length;
  const countryTally = tally(published.flatMap((t) => parseList(t.countries)));

  return NextResponse.json(
    {
      days,
      welcomeBox,
      generatedAt: new Date().toISOString(),
      members: {
        total: users.length,
        new: users.filter((u) => u.createdAt >= since).length,
        weekly: weekly(users.map((u) => u.createdAt)),
        byRegion: protectSmall(tally(users.map((u) => u.homeRegion))),
        byCountry: protectSmall(tally(users.map((u) => u.homeCountry))),
        byAge: protectSmall(tally(users.map((u) => u.ageBracket), 'Prefer not to say')),
      },
      trips: {
        shared: published.length,
        drafts: trips.filter((t) => t.isDraft).length,
        private: trips.filter((t) => !t.isPublic && !t.isDraft).length,
        new: trips.filter((t) => t.createdAt >= since).length,
        newShared: published.filter((t) => t.createdAt >= since).length,
        weekly: weekly(published.map((t) => t.createdAt)),
        topCountries: countryTally.slice(0, 10),
        topCities: tally(cities.map((c) => c.name)).slice(0, 10),
        types: tally(published.map((t) => t.tripType), 'No type given'),
      },
      growth: {
        byOthersWeekly: weekly(byOthers.map((t) => t.createdAt)),
        byOthersTotal: byOthers.length,
        byOthersThisWeek: byOthers.filter((t) => nowMs - t.createdAt.getTime() < 7 * DAY).length,
        newMemberShare: { shared: sharedIn30, of: cohort.length },
        adviceAnswered: { answered, of: asked.length },
        returning: { returning, of: older.length },
      },
      channels,
      planning: {
        sandboxTrips: sandboxTrips.length,
        newSandboxTrips: sandboxTrips.filter((t) => t.createdAt >= since).length,
        savedPlaces: savedPlaces.length,
        newSavedPlaces: savedPlaces.filter((p) => p.createdAt >= since).length,
      },
      feedback: {
        openTrips: sandboxTrips.filter((t) => t.feedbackOpen).length,
        comments: comments.length,
        newComments: comments.filter((c) => c.createdAt >= since).length,
        accepted: comments.filter((c) => c.status === 'accepted').length,
      },
      costs: {
        googleReviewsThisMonth: reviewsUsage?.count || 0,
        googleReviewsCap: Math.max(0, Number(process.env.GOOGLE_REVIEWS_MONTHLY_CAP) || 2000),
      },
      health: { backup: lastBackup() },
    },
    { headers: NO_STORE }
  );
}
