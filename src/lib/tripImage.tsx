import { ImageResponse } from 'next/og';
import os from 'os';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { prisma } from '@/lib/prisma';
import { daysFromDates, monthYear } from '@/lib/dates';

/**
 * Picture of a shared trip in the journal style, for link previews and Pinterest:
 *   /og/trip/<id>            → 1200×630 link-preview card (WhatsApp, Facebook, iMessage, X)
 *   /og/trip/<id>?f=pin      → 1000×1500 Pinterest pin
 * Only public, published trips. Outside /api/ so social sites may fetch it (robots.txt blocks /api/).
 * Fonts: IBM Plex Serif and Mono (SIL Open Font License, see src/assets/fonts/OFL.txt).
 */

export const PAPER = '#F8F6F1', INK = '#13212B', QUIET = '#5B6A73', RULE = '#E2DDD5', TEAL = '#1F6F78';

let fonts: { serif: Buffer; mono: Buffer } | null = null;
export function loadFonts() {
  if (!fonts) {
    const dir = path.join(process.cwd(), 'src', 'assets', 'fonts');
    fonts = { serif: fs.readFileSync(path.join(dir, 'IBMPlexSerif-Regular.ttf')), mono: fs.readFileSync(path.join(dir, 'IBMPlexMono-Regular.ttf')) };
  }
  return fonts;
}

export function list(json: unknown): string[] {
  try {
    let v: any = typeof json === 'string' ? JSON.parse(json) : json;
    if (typeof v === 'string') v = JSON.parse(v);
    return Array.isArray(v) ? v.map(String) : [];
  } catch {
    return [];
  }
}

/** The cover photo as a data URL (fetched from this server for our own photo links), or null */
export async function photo(url: string | null | undefined, width: number): Promise<string | null> {
  if (!url) return null;
  let u = url;
  if (u.includes('/api/places/photo') && !/[?&]w=/.test(u)) u += `${u.includes('?') ? '&' : '?'}w=${width}`;
  if (u.startsWith('/')) u = `http://127.0.0.1:${process.env.PORT || 3000}${u}`;
  if (!/^https?:\/\//.test(u)) return null;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 8000);
    const r = await fetch(u, { signal: ctrl.signal }).finally(() => clearTimeout(t));
    const type = r.headers.get('content-type') || '';
    if (!r.ok || !/^image\/(jpeg|png|webp|gif)/.test(type)) return null;
    const buf = Buffer.from(await r.arrayBuffer());
    if (buf.length > 6_000_000) return null;
    return `data:${type.split(';')[0]};base64,${buf.toString('base64')}`;
  } catch {
    return null;
  }
}

export const CACHE_DIR = path.join(os.tmpdir(), 'tripshare-og');
export const HEADERS = { 'Content-Type': 'image/png', 'Cache-Control': 'public, max-age=86400, s-maxage=86400' };

/**
 * The trip's picture as a PNG response. Each picture is drawn once per version of the trip and kept on disk,
 * so Pinterest and link previews (which give up after a few seconds) get it at once.
 */
export async function tripImageResponse(id: string, pin: boolean): Promise<Response> {
  if (!/^[A-Za-z0-9_-]{5,64}$/.test(id || '')) return new Response('Not found', { status: 404 });
  const stamp = await prisma.trip.findUnique({ where: { id }, select: { updatedAt: true, isPublic: true, isDraft: true } }).catch(() => null);
  if (!stamp || !stamp.isPublic || stamp.isDraft) return new Response('Not found', { status: 404 });
  const file = path.join(CACHE_DIR, `${id}-${pin ? 'pin' : 'card'}-${stamp.updatedAt.getTime()}.png`);
  try {
    const buf = await fs.promises.readFile(file);
    return new Response(new Uint8Array(buf), { headers: HEADERS });
  } catch {}
  const drawn = await drawTripImage(id, pin);
  if (drawn.status !== 200) return drawn;
  const buf = Buffer.from(await drawn.arrayBuffer());
  try {
    await fs.promises.mkdir(CACHE_DIR, { recursive: true });
    await fs.promises.writeFile(file, buf);
  } catch {}
  return new Response(new Uint8Array(buf), { headers: HEADERS });
}

async function drawTripImage(id: string, pin: boolean): Promise<Response> {

  const t = await prisma.trip.findUnique({
    where: { id },
    select: {
      title: true, isPublic: true, isDraft: true, coverImageUrl: true, countries: true, tripType: true, startDate: true, endDate: true,
      user: { select: { blockedAt: true } },
      cities_data: { select: { name: true, numberOfDays: true }, orderBy: { createdAt: 'asc' } },
    },
  }).catch(() => null);
  if (!t || !t.isPublic || t.isDraft || t.user?.blockedAt) return new Response('Not found', { status: 404 });

  const cities = t.cities_data || [];
  const days = daysFromDates(t.startDate, t.endDate) || cities.reduce((n, c) => n + (c.numberOfDays || 0), 0);
  const country = list(t.countries).join(' · ');
  const kind = [days ? `${days}-day` : '', (t.tripType || '').toLowerCase(), 'itinerary'].filter(Boolean).join(' ').toUpperCase();
  const route = cities.length < 2 ? '' : cities.map((c) => c.name).slice(0, 5).join(' → ').toUpperCase();
  const when = (monthYear(t.startDate) || '').toUpperCase();
  const title = t.title.length > 90 ? `${t.title.slice(0, 88)}…` : t.title;
  const img = await photo(t.coverImageUrl, pin ? 1000 : 700);
  const { serif, mono } = loadFonts();
  const fontList = [
    { name: 'Serif', data: serif, weight: 400 as const, style: 'normal' as const },
    { name: 'Mono', data: mono, weight: 400 as const, style: 'normal' as const },
  ];
  
  const photoBox = (w: number, h: number) =>
    img ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={img} width={w} height={h} style={{ width: w, height: h, objectFit: 'cover' }} />
    ) : (
      <div style={{ width: w, height: h, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#E9E4DA', color: QUIET, fontFamily: 'Mono', fontSize: 28, letterSpacing: 4 }}>
        {(country || 'A REAL TRIP').toUpperCase()}
      </div>
    );

  if (pin) {
    const size = title.length > 50 ? 64 : title.length > 28 ? 76 : 92;
    return new ImageResponse(
      (
        <div style={{ width: 1000, height: 1500, display: 'flex', flexDirection: 'column', background: PAPER, color: INK }}>
          <div style={{ display: 'flex', borderBottom: `2px solid ${INK}` }}>{photoBox(1000, 860)}</div>
          <div style={{ display: 'flex', flexDirection: 'column', flexGrow: 1, padding: '48px 64px 44px' }}>
            <div style={{ display: 'flex', fontFamily: 'Mono', fontSize: 26, letterSpacing: 4, color: TEAL }}>{kind}</div>
            <div style={{ display: 'flex', fontFamily: 'Serif', fontSize: size, lineHeight: 1.08, marginTop: 18 }}>{title}</div>
            {route && <div style={{ display: 'flex', fontFamily: 'Mono', fontSize: 24, letterSpacing: 2, color: QUIET, marginTop: 24 }}>{route}</div>}
            <div style={{ display: 'flex', flexGrow: 1 }} />
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', borderTop: `1px solid ${RULE}`, paddingTop: 24, fontFamily: 'Mono', fontSize: 24, letterSpacing: 3 }}>
              <span style={{ color: QUIET }}>STAYS, FOOD & WHAT TO SKIP</span>
              <span style={{ color: INK }}>TRIPSHARE.ORG</span>
            </div>
          </div>
        </div>
      ),
      { width: 1000, height: 1500, fonts: fontList }
    );
  }

  const size = title.length > 60 ? 46 : title.length > 34 ? 56 : 68;
  const facts = [when, days ? `${days} DAYS` : '', (t.tripType || '').toUpperCase(), country.toUpperCase()].filter(Boolean).join(' · ');
  return new ImageResponse(
    (
      <div style={{ width: 1200, height: 630, display: 'flex', background: PAPER, color: INK }}>
        <div style={{ display: 'flex', borderRight: `2px solid ${INK}` }}>{photoBox(560, 630)}</div>
        <div style={{ display: 'flex', flexDirection: 'column', width: 640, padding: '48px 52px 40px' }}>
          <div style={{ display: 'flex', fontFamily: 'Mono', fontSize: 20, letterSpacing: 4, color: TEAL }}>{`A REAL TRIP · ${kind}`}</div>
          <div style={{ display: 'flex', fontFamily: 'Serif', fontSize: size, lineHeight: 1.1, marginTop: 20 }}>{title}</div>
          {facts && <div style={{ display: 'flex', fontFamily: 'Mono', fontSize: 19, letterSpacing: 2, color: QUIET, marginTop: 22, borderTop: `1px solid ${RULE}`, paddingTop: 16 }}>{facts}</div>}
          {route && <div style={{ display: 'flex', fontFamily: 'Mono', fontSize: 19, letterSpacing: 2, color: QUIET, marginTop: 10 }}>{route}</div>}
          <div style={{ display: 'flex', flexGrow: 1 }} />
          <div style={{ display: 'flex', justifyContent: 'space-between', fontFamily: 'Mono', fontSize: 19, letterSpacing: 3 }}>
            <span style={{ color: QUIET }}>DAY BY DAY</span>
            <span>TRIPSHARE.ORG</span>
          </div>
        </div>
      </div>
    ),
    { width: 1200, height: 630, fonts: fontList }
  );
}

/* ------------------------------------------------------------------ */
/* Instagram: 1080×1350 (4:5), optionally with a real line from the trip */

const norm = (s: string) => s.replace(/[“”"]/g, '"').replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim().toLowerCase();

/**
 * /og/ig/<id>.png?q=<quote> — the trip for an Instagram post. The quote must be words that appear in the trip
 * itself (its comments or a place's notes), so nobody can put other words on our images.
 */
export async function instagramImageResponse(id: string, quoteIn: string | null, useCover = false): Promise<Response> {
  if (!/^[A-Za-z0-9_-]{5,64}$/.test(id || '')) return new Response('Not found', { status: 404 });
  const t = await prisma.trip.findUnique({
    where: { id },
    select: {
      title: true, isPublic: true, isDraft: true, updatedAt: true, coverImageUrl: true, countries: true, tripType: true, startDate: true, endDate: true, description: true,
      user: { select: { blockedAt: true } },
      cities_data: {
        select: {
          name: true, numberOfDays: true,
          hotels: { select: { name: true, review: true, imageUrl: true } },
          restaurants: { select: { name: true, review: true, imageUrl: true } },
          activities: { select: { name: true, review: true, imageUrl: true } },
        },
        orderBy: { createdAt: 'asc' },
      },
    },
  }).catch(() => null);
  if (!t || !t.isPublic || t.isDraft || t.user?.blockedAt) return new Response('Not found', { status: 404 });

  let quote = (quoteIn || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  // A quote from a place's review shows that place's photo and name; a quote from the trip comments shows the cover.
  let place: { name: string; city: string; imageUrl: string | null } | null = null;
  if (quote) {
    const inDesc = norm(t.description || '').includes(norm(quote));
    if (!inDesc) {
      for (const c of t.cities_data) {
        const p = [...c.hotels, ...c.restaurants, ...c.activities].find((x) => norm(x.review || '').includes(norm(quote)));
        if (p) { place = { name: p.name, city: c.name, imageUrl: p.imageUrl }; break; }
      }
      if (!place) return new Response('That quote is not in this trip', { status: 400 });
    }
  }
  const key = crypto.createHash('sha1').update(quote).digest('hex').slice(0, 10);
  const file = path.join(CACHE_DIR, `${id}-ig3-${key}${useCover ? '-c' : ''}-${t.updatedAt.getTime()}.png`);
  try {
    const buf = await fs.promises.readFile(file);
    return new Response(new Uint8Array(buf), { headers: HEADERS });
  } catch {}

  const cities = t.cities_data || [];
  const days = daysFromDates(t.startDate, t.endDate) || cities.reduce((n, c) => n + (c.numberOfDays || 0), 0);
  const country = list(t.countries).join(' · ');
  const kicker = [country, days ? `${days} days` : '', t.tripType || ''].filter(Boolean).join(' · ').toUpperCase();
  const route = cities.length < 2 ? '' : cities.map((c) => c.name).slice(0, 4).join(' → ').toUpperCase();
  const title = t.title.length > 70 ? `${t.title.slice(0, 68)}…` : t.title;
  const img = (place?.imageUrl && !useCover ? await photo(place.imageUrl, 1080) : null) || (await photo(t.coverImageUrl, 1080));
  const placeName = place ? place.name.replace(/\s*\(.*\)\s*$/, '').trim() : '';
  const fit = (x: string, n: number) => (x.length <= n ? x : `${x.slice(0, n).replace(/[\s,·-]+\S*$/, '')}…`);
  const withCity = place && place.city && !placeName.toLowerCase().includes(place.city.toLowerCase()) ? `${placeName}, ${place.city}` : placeName;
  const placeLine = !place ? '' : withCity.length <= 52 ? withCity : fit(placeName.split(/\s+[-–·|]\s+/)[0], 52);
  const shown = quote && /^[a-z]/.test(quote) ? `…${quote}` : quote;
  const { serif, mono } = loadFonts();
  const fonts = [
    { name: 'Serif', data: serif, weight: 400 as const, style: 'normal' as const },
    { name: 'Mono', data: mono, weight: 400 as const, style: 'normal' as const },
  ];
  const photoH = quote ? (quote.length > 110 ? 760 : 820) : 900;
  const qSize = quote.length > 110 ? 40 : quote.length > 70 ? 46 : 58;
  const tSize = title.length > 40 ? 44 : 56;

  const drawn = new ImageResponse(
    (
      <div style={{ width: 1080, height: 1350, display: 'flex', flexDirection: 'column', background: PAPER, color: INK }}>
        <div style={{ display: 'flex', borderBottom: `2px solid ${INK}` }}>
          {img ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={img} width={1080} height={photoH} style={{ width: 1080, height: photoH, objectFit: 'cover' }} />
          ) : (
            <div style={{ width: 1080, height: photoH, display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#E9E4DA', color: QUIET, fontFamily: 'Mono', fontSize: 30, letterSpacing: 4 }}>
              {(country || 'A REAL TRIP').toUpperCase()}
            </div>
          )}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', flexGrow: 1, padding: '40px 64px 40px' }}>
          <div style={{ display: 'flex', fontFamily: 'Mono', fontSize: 24, letterSpacing: 3, color: TEAL }}>{kicker}</div>
          {quote ? (
            <div style={{ display: 'flex', flexDirection: 'column', marginTop: 20 }}>
              <div style={{ display: 'flex', fontFamily: 'Serif', fontSize: qSize, lineHeight: 1.18 }}>{`“${shown}”`}</div>
              <div style={{ display: 'flex', fontFamily: 'Mono', fontSize: 24, letterSpacing: 2, color: QUIET, marginTop: 22 }}>{place ? `— ON ${placeLine.toUpperCase()}` : `— FROM “${title.toUpperCase()}”`}</div>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', marginTop: 18 }}>
              <div style={{ display: 'flex', fontFamily: 'Serif', fontSize: tSize, lineHeight: 1.08 }}>{title}</div>
              {route && <div style={{ display: 'flex', fontFamily: 'Mono', fontSize: 24, letterSpacing: 2, color: QUIET, marginTop: 20 }}>{route}</div>}
            </div>
          )}
          <div style={{ display: 'flex', flexGrow: 1 }} />
          <div style={{ display: 'flex', justifyContent: 'space-between', borderTop: `1px solid ${RULE}`, paddingTop: 22, fontFamily: 'Mono', fontSize: 24, letterSpacing: 3 }}>
            <span style={{ color: QUIET }}>A REAL TRIP, DAY BY DAY</span>
            <span>TRIPSHARE.ORG</span>
          </div>
        </div>
      </div>
    ),
    { width: 1080, height: 1350, fonts }
  );
  const buf = Buffer.from(await drawn.arrayBuffer());
  try {
    await fs.promises.mkdir(CACHE_DIR, { recursive: true });
    await fs.promises.writeFile(file, buf);
  } catch {}
  return new Response(new Uint8Array(buf), { headers: HEADERS });
}

/** Fixed cards that invite people to share (no trip): /og/ask/<key>.png */
const ASKS: Record<string, { kicker: string; head: string; sub: string }> = {
  'been-somewhere': {
    kicker: 'A LIBRARY OF REAL TRIPS',
    head: 'Been somewhere good?',
    sub: 'Paste your trip notes and AI does the typing. Five minutes, and the next traveler planning that place gets the real story.',
  },
  'founding': {
    kicker: 'FOUNDING CONTRIBUTORS',
    head: 'Be one of the first 50',
    sub: 'Share one trip you’ve taken and help build the largest database of real itineraries from actual trips.',
  },
  'blank-page': {
    kicker: 'PLANNING A TRIP?',
    head: 'Don’t start from a blank page.',
    sub: 'Real trips from real travelers, day by day: where they stayed, what they ate and what they explored. Borrow what worked.',
  },
  'why': {
    kicker: 'WHY TRIPSHARE',
    head: 'Not ads. Not top-ten lists. Real trips.',
    sub: 'Where people actually stayed, ate and explored, day by day, and what they’d skip.',
  },
};

export async function askCardResponse(key: string): Promise<Response> {
  const a = ASKS[key];
  if (!a) return new Response('Not found', { status: 404 });
  const file = path.join(CACHE_DIR, `ask-${key}-v1.png`);
  try {
    const buf = await fs.promises.readFile(file);
    return new Response(new Uint8Array(buf), { headers: HEADERS });
  } catch {}
  const { serif, mono } = loadFonts();
  const fonts = [
    { name: 'Serif', data: serif, weight: 400 as const, style: 'normal' as const },
    { name: 'Mono', data: mono, weight: 400 as const, style: 'normal' as const },
  ];
  const drawn = new ImageResponse(
    (
      <div style={{ width: 1080, height: 1350, display: 'flex', flexDirection: 'column', background: PAPER, color: INK, padding: 72 }}>
        <div style={{ display: 'flex', flexDirection: 'column', flexGrow: 1, border: `2px solid ${INK}`, padding: '72px 64px' }}>
          <div style={{ display: 'flex', fontFamily: 'Mono', fontSize: 28, letterSpacing: 4, color: TEAL }}>{a.kicker}</div>
          <div style={{ display: 'flex', fontFamily: 'Serif', fontSize: a.head.length > 28 ? 84 : 104, lineHeight: 1.04, marginTop: 40 }}>{a.head}</div>
          <div style={{ display: 'flex', fontFamily: 'Serif', fontSize: 40, lineHeight: 1.35, color: '#3A4A54', marginTop: 44 }}>{a.sub}</div>
          <div style={{ display: 'flex', flexGrow: 1 }} />
          <div style={{ display: 'flex', alignSelf: 'flex-start', background: INK, color: PAPER, fontFamily: 'Mono', fontSize: 30, letterSpacing: 4, padding: '26px 40px' }}>SHARE A TRIP →</div>
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', paddingTop: 28, fontFamily: 'Mono', fontSize: 26, letterSpacing: 3 }}>
          <span style={{ color: QUIET }}>FREE · NO ADS</span>
          <span>TRIPSHARE.ORG</span>
        </div>
      </div>
    ),
    { width: 1080, height: 1350, fonts }
  );
  const buf = Buffer.from(await drawn.arrayBuffer());
  try {
    await fs.promises.mkdir(CACHE_DIR, { recursive: true });
    await fs.promises.writeFile(file, buf);
  } catch {}
  return new Response(new Uint8Array(buf), { headers: HEADERS });
}
