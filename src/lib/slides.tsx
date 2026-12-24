import { ImageResponse } from 'next/og';
import fs from 'fs';
import path from 'path';
import { prisma } from '@/lib/prisma';
import { daysFromDates } from '@/lib/dates';
import { PAPER, INK, QUIET, RULE, TEAL, loadFonts, list, photo, CACHE_DIR, HEADERS } from '@/lib/tripImage';

/**
 * Instagram carousel slides for a public trip (1080×1350), and the same slides as Reel frames (1080×1920):
 *   /og/slide/<id>/info.json   → { title, count, units } (how many slides there are)
 *   /og/slide/<id>/<n>.png     → slide n: 0 = cover, then one per city (or per day for a one-city trip), last = "link in bio"
 *   /og/slide/<id>/<n>.png?f=reel → the same slide framed for a 9:16 Reel
 * Only public, published trips.
 */

type Place = { name: string; review: string | null; imageUrl: string | null; rating: number | null; dayNumber?: number | null };
type Unit = { name: string; label: string; stayed: string[]; ate: string[]; did: string[]; image: string | null; quote: string };

const fit = (x: string, n: number) => (x.length <= n ? x : `${x.slice(0, n).replace(/[\s,·(-]+\S*$/, '')}…`);
const clean = (x: string) => x.replace(/\s*\(.*\)\s*$/, '').replace(/\s+/g, ' ').trim();
/** The review text without place details the site stores after it (links, addresses) */
const reviewText = (r: string | null) => (r || '').split(/\n|📍|https?:\/\//)[0].replace(/\s+/g, ' ').trim();
const goodQuote = (ps: Place[]) => {
  const q = ps.map((p) => reviewText(p.review)).find((r) => r.length >= 20 && r.length <= 120);
  return q || '';
};

async function load(id: string) {
  if (!/^[A-Za-z0-9_-]{5,64}$/.test(id || '')) return null;
  const t = await prisma.trip.findUnique({
    where: { id },
    select: {
      title: true, isPublic: true, isDraft: true, updatedAt: true, coverImageUrl: true, countries: true, tripType: true, startDate: true, endDate: true,
      user: { select: { blockedAt: true } },
      cities_data: {
        select: {
          name: true, numberOfDays: true,
          hotels: { select: { name: true, review: true, imageUrl: true, rating: true } },
          restaurants: { select: { name: true, review: true, imageUrl: true, rating: true, dayNumber: true } },
          activities: { select: { name: true, review: true, imageUrl: true, rating: true, dayNumber: true } },
        },
        orderBy: { createdAt: 'asc' },
      },
    },
  }).catch(() => null);
  if (!t || !t.isPublic || t.isDraft || t.user?.blockedAt) return null;

  const cities = t.cities_data || [];
  const days = daysFromDates(t.startDate, t.endDate) || cities.reduce((n, c) => n + (c.numberOfDays || 0), 0);
  const byRating = (a: Place, b: Place) => (b.rating || 0) - (a.rating || 0);
  const unitOf = (name: string, label: string, hotels: Place[], rests: Place[], acts: Place[]): Unit => {
    const all = [...acts, ...rests, ...hotels];
    return {
      name, label,
      stayed: hotels.map((h) => clean(h.name)).slice(0, 1),
      ate: [...rests].sort(byRating).map((r) => clean(r.name)).slice(0, 2),
      did: [...acts].sort(byRating).map((a) => clean(a.name)).slice(0, 3),
      image: ([...acts].sort(byRating).find((p) => p.imageUrl) || all.find((p) => p.imageUrl))?.imageUrl || null,
      quote: goodQuote([...acts, ...rests, ...hotels].sort(byRating)),
    };
  };

  let units: Unit[] = [];
  if (cities.length >= 2) {
    let day = 1;
    units = cities.slice(0, 8).map((c, i) => {
      const n = c.numberOfDays || 1;
      const label = `STOP ${i + 1} OF ${Math.min(cities.length, 8)} · ${n > 1 ? `DAYS ${day}–${day + n - 1}` : `DAY ${day}`}`;
      day += n;
      return unitOf(c.name, label, c.hotels, c.restaurants, c.activities);
    });
  } else if (cities.length === 1) {
    const c = cities[0];
    const dayNums = Array.from(new Set([...c.restaurants, ...c.activities].map((p) => p.dayNumber).filter((d): d is number => !!d))).sort((a, b) => a - b);
    if (dayNums.length >= 2) {
      units = dayNums.slice(0, 8).map((d) => unitOf(`Day ${d}`, `${c.name.toUpperCase()} · DAY ${d}${days ? ` OF ${days}` : ''}`, d === dayNums[0] ? c.hotels : [], c.restaurants.filter((p) => p.dayNumber === d), c.activities.filter((p) => p.dayNumber === d)));
    } else {
      units = [unitOf(c.name, days ? `${days} DAYS` : 'THE STAY', c.hotels, c.restaurants, c.activities)];
    }
  }
  units = units.filter((u) => u.stayed.length || u.ate.length || u.did.length);
  return { t, units, days, count: units.length + 2 };
}

export async function slideInfo(id: string): Promise<Response> {
  const d = await load(id);
  if (!d) return new Response('Not found', { status: 404 });
  return Response.json({ title: d.t.title, count: d.count, days: d.days, countries: list(d.t.countries), units: d.units.map((u) => ({ name: u.name, label: u.label })) }, { headers: { 'Cache-Control': 'no-store' } });
}

export async function slideResponse(id: string, n: number, reel: boolean): Promise<Response> {
  const d = await load(id);
  if (!d || !Number.isInteger(n) || n < 0 || n >= d.count) return new Response('Not found', { status: 404 });
  const { t, units, days } = d;
  const file = path.join(CACHE_DIR, `${id}-slide3-${n}${reel ? '-r' : ''}-${t.updatedAt.getTime()}.png`);
  try {
    const buf = await fs.promises.readFile(file);
    return new Response(new Uint8Array(buf), { headers: HEADERS });
  } catch {}

  const { serif, mono } = loadFonts();
  const fonts = [
    { name: 'Serif', data: serif, weight: 400 as const, style: 'normal' as const },
    { name: 'Mono', data: mono, weight: 400 as const, style: 'normal' as const },
  ];
  const country = list(t.countries).join(' · ');
  const kicker = [country, days ? `${days} days` : '', t.tripType || ''].filter(Boolean).join(' · ').toUpperCase();
  const route = units.length >= 2 && !/^Day \d/.test(units[0].name) ? units.map((u) => u.name).join(' → ') : '';
  const title = fit(t.title, 70);
  const footer = (left: string) => (
    <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: `1px solid ${RULE}`, paddingTop: 22, fontFamily: 'Mono', fontSize: 24, letterSpacing: 3 }}>
      <span style={{ color: QUIET }}>{left}</span>
      <span>TRIPSHARE.ORG</span>
    </div>
  );
  const pic = (src: string | null, h: number, fallback: string) =>
    src ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={src} width={1080} height={h} style={{ width: 1080, height: h, objectFit: 'cover' }} />
    ) : (
      <div style={{ width: 1080, height: h, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#E9E4DA', color: QUIET, fontFamily: 'Mono', fontSize: 30, letterSpacing: 4 }}>{fallback.toUpperCase()}</div>
    );

  let body: React.ReactNode;
  const last = n === d.count - 1;
  if (n === 0) {
    const img = await photo(t.coverImageUrl, 1080);
    body = (
      <div style={{ width: 1080, height: 1350, display: 'flex', flexDirection: 'column', background: PAPER, color: INK }}>
        <div style={{ display: 'flex', borderBottom: `2px solid ${INK}` }}>{pic(img, 860, country || 'A real trip')}</div>
        <div style={{ display: 'flex', flexDirection: 'column', flexGrow: 1, padding: '40px 64px' }}>
          <div style={{ display: 'flex', fontFamily: 'Mono', fontSize: 24, letterSpacing: 3, color: TEAL }}>{kicker}</div>
          <div style={{ display: 'flex', fontFamily: 'Serif', fontSize: title.length > 40 ? 50 : 62, lineHeight: 1.08, marginTop: 18 }}>{title}</div>
          {route && <div style={{ display: 'flex', fontFamily: 'Mono', fontSize: 24, letterSpacing: 2, color: QUIET, marginTop: 18 }}>{fit(route.toUpperCase(), 80)}</div>}
          <div style={{ display: 'flex', flexGrow: 1 }} />
          {footer('SWIPE FOR THE ROUTE →')}
        </div>
      </div>
    );
  } else if (last) {
    body = (
      <div style={{ width: 1080, height: 1350, display: 'flex', flexDirection: 'column', background: INK, color: PAPER, padding: '110px 80px 64px' }}>
        <div style={{ display: 'flex', fontFamily: 'Mono', fontSize: 26, letterSpacing: 4, color: '#8CC5CB' }}>THE FULL TRIP</div>
        <div style={{ display: 'flex', fontFamily: 'Serif', fontSize: 84, lineHeight: 1.05, marginTop: 34 }}>Every place, every day, with maps.</div>
        <div style={{ display: 'flex', fontFamily: 'Serif', fontSize: 40, lineHeight: 1.3, marginTop: 40, color: '#C9D3D8' }}>{`“${title}” is free to read on tripshare, with where they stayed, ate and explored, and what they’d skip.`}</div>
        <div style={{ display: 'flex', flexGrow: 1 }} />
        <div style={{ display: 'flex', fontFamily: 'Mono', fontSize: 34, letterSpacing: 3, color: PAPER, borderTop: '2px solid #2E4250', paddingTop: 36 }}>LINK IN BIO → TRIPSHARE.ORG</div>
      </div>
    );
  } else {
    const u = units[n - 1];
    const img = await photo(u.image, 1080);
    const rows: [string, string[]][] = [['STAYED', u.stayed], ['ATE', u.ate], ['DID', u.did]];
    const shown = u.quote && /^[a-z]/.test(u.quote) ? `…${u.quote}` : u.quote;
    // Fewer lines of text, more photo
    const lines = u.stayed.length + u.ate.length + u.did.length + (shown ? 2 : 0);
    const photoH = lines <= 3 ? 780 : lines <= 5 ? 680 : 590;
    body = (
      <div style={{ width: 1080, height: 1350, display: 'flex', flexDirection: 'column', background: PAPER, color: INK }}>
        <div style={{ display: 'flex', borderBottom: `2px solid ${INK}` }}>{pic(img, photoH, u.name)}</div>
        <div style={{ display: 'flex', flexDirection: 'column', flexGrow: 1, padding: '36px 64px 40px' }}>
          <div style={{ display: 'flex', fontFamily: 'Mono', fontSize: 24, letterSpacing: 3, color: TEAL }}>{u.label}</div>
          <div style={{ display: 'flex', fontFamily: 'Serif', fontSize: 72, lineHeight: 1.05, marginTop: 12 }}>{fit(u.name, 26)}</div>
          <div style={{ display: 'flex', flexDirection: 'column', marginTop: 22 }}>
            {rows.filter(([, v]) => v.length).map(([k, v]) => (
              <div key={k} style={{ display: 'flex', borderTop: `1px solid ${RULE}`, padding: '14px 0' }}>
                <div style={{ display: 'flex', width: 150, fontFamily: 'Mono', fontSize: 22, letterSpacing: 3, color: QUIET, paddingTop: 6 }}>{k}</div>
                <div style={{ display: 'flex', flexDirection: 'column', flex: 1 }}>
                  {v.map((x) => <div key={x} style={{ display: 'flex', fontFamily: 'Serif', fontSize: 36, lineHeight: 1.25 }}>{fit(x, 40)}</div>)}
                </div>
              </div>
            ))}
          </div>
          {shown && <div style={{ display: 'flex', fontFamily: 'Serif', fontSize: 36, lineHeight: 1.3, color: TEAL, marginTop: 16 }}>{`“${shown}”`}</div>}
          <div style={{ display: 'flex', flexGrow: 1 }} />
          {footer(n < d.count - 2 ? 'SWIPE →' : 'ONE MORE →')}
        </div>
      </div>
    );
  }

  // A Reel is 9:16: the slide sits in the middle with a line above and below
  const tree = !reel ? body : (
    <div style={{ width: 1080, height: 1920, display: 'flex', flexDirection: 'column', background: PAPER, color: INK }}>
      <div style={{ display: 'flex', height: 285, alignItems: 'flex-end', justifyContent: 'center', paddingBottom: 30, fontFamily: 'Mono', fontSize: 30, letterSpacing: 4, color: TEAL }}>A REAL TRIP, DAY BY DAY</div>
      <div style={{ display: 'flex', borderTop: `2px solid ${INK}`, borderBottom: `2px solid ${INK}` }}>{body}</div>
      <div style={{ display: 'flex', flexGrow: 1, alignItems: 'flex-start', justifyContent: 'center', paddingTop: 34, fontFamily: 'Mono', fontSize: 30, letterSpacing: 4 }}>FULL TRIP: LINK IN BIO</div>
    </div>
  );
  const drawn = new ImageResponse(tree as React.ReactElement, { width: 1080, height: reel ? 1920 : 1350, fonts });
  const buf = Buffer.from(await drawn.arrayBuffer());
  try {
    await fs.promises.mkdir(CACHE_DIR, { recursive: true });
    await fs.promises.writeFile(file, buf);
  } catch {}
  return new Response(new Uint8Array(buf), { headers: HEADERS });
}
