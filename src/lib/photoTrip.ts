/**
 * Builds a draft trip from where and when photos were taken (server side).
 *
 * 1. Photos taken close together in place and time become one "stop".
 * 2. Each stop is matched to the nearest named place with Google Places (Nearby Search).
 * 3. Stops are grouped into cities and days, in the same shape as the other importers,
 *    so the member checks and edits it on the usual form. Nothing here is stored.
 */
import { GOOGLE_PLACES_API_KEY } from '@/lib/googlePlaces';
import type { ImportedTrip, ImportedCity, ImportedPlace } from '@/lib/tripImport';
import type { Arrival, FlightLeg, TravelMode } from '@/lib/travel';

export interface Point { lat: number; lng: number; time: string | null }
export interface Stop { lat: number; lng: number; start: string | null; end: string | null; photos: number; spread: number }

const R = 6371000;
export function metres(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const dLat = ((b.lat - a.lat) * Math.PI) / 180, dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(x)));
}
const ms = (t: string | null) => (t ? Date.parse(`${t}Z`) : NaN);

/** Groups photos (in time order) into stops: a new stop when you move more than ~250 m or 3+ hours pass. */
export function groupStops(points: Point[]): Stop[] {
  const sorted = [...points].sort((a, b) => (a.time || '').localeCompare(b.time || ''));
  const stops: (Stop & { pts: Point[] })[] = [];
  for (const p of sorted) {
    const cur = stops[stops.length - 1];
    const gap = cur && p.time && cur.end ? ms(p.time) - ms(cur.end) : 0;
    if (cur && metres(cur, p) < 250 && !(gap > 3 * 3600_000)) {
      cur.pts.push(p);
      cur.lat = cur.pts.reduce((s, q) => s + q.lat, 0) / cur.pts.length;
      cur.lng = cur.pts.reduce((s, q) => s + q.lng, 0) / cur.pts.length;
      cur.end = p.time || cur.end;
      cur.photos++;
    } else {
      stops.push({ lat: p.lat, lng: p.lng, start: p.time, end: p.time, photos: 1, spread: 0, pts: [p] });
    }
  }
  return stops.map(({ pts, ...s }) => ({ ...s, spread: Math.max(0, ...pts.map((q) => metres(s, q))) }));
}

/* ------------------------------- Google Places ------------------------------- */

export interface Candidate {
  id: string; name: string; types: string[]; primary: string; lat: number; lng: number;
  city: string; country: string; address: string; maps: string; photo: string | null;
}

// Types that name an area or a road rather than a place someone visited
const GENERIC = new Set(['route', 'street_address', 'premise', 'subpremise', 'locality', 'political', 'sublocality', 'neighborhood',
  'administrative_area_level_1', 'administrative_area_level_2', 'administrative_area_level_3', 'country', 'postal_code', 'plus_code',
  'geocode', 'intersection', 'bus_stop', 'transit_station', 'parking', 'atm', 'gas_station', 'electric_vehicle_charging_station',
  'local_government_office', 'school', 'apartment_building', 'apartment_complex', 'housing_complex', 'insurance_agency',
  'real_estate_agency', 'lawyer', 'accounting', 'dentist', 'doctor', 'hospital', 'pharmacy', 'post_office', 'storage', 'car_repair',
  'courthouse', 'police', 'city_hall', 'embassy', 'corporate_office', 'consultant', 'general_contractor', 'finance', 'bank', 'laundry', 'moving_company', 'electrician', 'plumber']);
const FOOD = ['restaurant', 'cafe', 'coffee_shop', 'bar', 'bakery', 'meal_takeaway', 'food_court', 'pub', 'wine_bar', 'ice_cream_shop', 'brunch_restaurant', 'breakfast_restaurant'];
const STAY = ['lodging', 'hotel', 'resort_hotel', 'motel', 'hostel', 'bed_and_breakfast', 'guest_house', 'campground', 'cottage', 'farmstay', 'inn', 'extended_stay_hotel'];

export type Kind = 'hotel' | 'restaurant' | 'activity';

// Places you pass through on the way somewhere: shown as part of a journey, not as a place you visited
export const transportOf = (c: { primary: string; types: string[] }): 'flight' | 'train' | 'boat' | 'bus' | null => {
  const t = [c.primary, ...c.types];
  if (t.some((x) => x === 'airport' || x === 'international_airport')) return 'flight';
  if (t.includes('train_station')) return 'train';
  if (t.includes('ferry_terminal')) return 'boat';
  if (t.includes('bus_station')) return 'bus';
  return null;
};
const OUTDOOR = ['park', 'national_park', 'state_park', 'hiking_area', 'dog_park', 'garden', 'botanical_garden', 'beach', 'nature_preserve'];
/** A park, trail, garden or beach: a place you can wander around in for a while */
export const outdoorOf = (c: { primary: string; types: string[] }) => [c.primary, ...c.types].some((t) => OUTDOOR.includes(t));
const AIRPORTISH = /airport|aeropuerto|aéroport|aeroporto|flughafen|luchthaven|terminal [0-9a-z]\b/i;
export const kindOf = (c: { primary: string; types: string[] }): Kind => {
  if (STAY.includes(c.primary) || (!FOOD.includes(c.primary) && c.types.some((t) => STAY.includes(t)))) return 'hotel';
  if (FOOD.includes(c.primary) || c.types.some((t) => FOOD.includes(t) || t.endsWith('_restaurant'))) return 'restaurant';
  return 'activity';
};

const FIELDS = ['places.id', 'places.displayName', 'places.types', 'places.primaryType', 'places.location', 'places.addressComponents',
  'places.shortFormattedAddress', 'places.googleMapsUri', 'places.photos'].join(',');

function toCandidate(p: any, lat: number, lng: number): Candidate {
  const comp = (t: string) => (p.addressComponents || []).find((c: any) => (c.types || []).includes(t))?.longText || '';
  return {
    id: String(p.id),
    name: p.displayName?.text || '',
    types: p.types || [],
    primary: p.primaryType || '',
    lat: p.location?.latitude ?? lat,
    lng: p.location?.longitude ?? lng,
    city: comp('locality') || comp('postal_town') || comp('administrative_area_level_3') || comp('administrative_area_level_2') || comp('administrative_area_level_1'),
    country: comp('country'),
    address: p.shortFormattedAddress || '',
    maps: p.googleMapsUri || `https://www.google.com/maps/place/?q=place_id:${p.id}`,
    photo: p.photos?.[0]?.name ? `/api/places/photo?place=${encodeURIComponent(p.id)}&name=${encodeURIComponent(p.photos[0].name)}` : null,
  } as Candidate;
}

/** Places matching a name near a point (when the guess is wrong and the place isn't in the list) */
export async function searchNear(q: string, lat: number, lng: number): Promise<Candidate[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch('https://places.googleapis.com/v1/places:searchText', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': GOOGLE_PLACES_API_KEY, 'X-Goog-FieldMask': FIELDS },
      body: JSON.stringify({ textQuery: q, maxResultCount: 8, locationBias: { circle: { center: { latitude: lat, longitude: lng }, radius: 20000 } } }),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { console.error('Places search failed:', res.status); return []; }
    return (data.places || []).map((p: any) => toCandidate(p, lat, lng)).filter((c: Candidate) => c.name);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/** Places near a point, nearest first; null if Google refused the request (e.g. an unknown place type). */
async function nearby(lat: number, lng: number, radius: number, includedTypes?: string[], primaryOnly = false, rank: 'DISTANCE' | 'POPULARITY' = 'DISTANCE'): Promise<Candidate[] | null> {
  const body: any = {
    maxResultCount: 10,
    rankPreference: rank,
    locationRestriction: { circle: { center: { latitude: lat, longitude: lng }, radius } },
  };
  if (includedTypes) body[primaryOnly ? 'includedPrimaryTypes' : 'includedTypes'] = includedTypes;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch('https://places.googleapis.com/v1/places:searchNearby', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Goog-Api-Key': GOOGLE_PLACES_API_KEY, 'X-Goog-FieldMask': FIELDS },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      console.error('Places nearby failed:', res.status, data?.error?.message || '');
      return null;
    }
    return (data.places || []).map((p: any) => toCandidate(p, lat, lng)).filter((c: Candidate) => c.name);
  } catch (e) {
    console.error('Places nearby error:', e instanceof Error ? e.message : e);
    return [];
  } finally {
    clearTimeout(timer);
  }
}

// Car parks are often listed as attractions in other languages ("Parqueo Reserva…"): never a place you visited
const PARKING = /\b(parking|car ?park|parqueo|parqueadero|estacionamiento|aparcamiento|parkplatz|stationnement|parcheggio)\b/i;
const useful = (c: Candidate) => !c.types.every((t) => GENERIC.has(t) || t === 'point_of_interest' || t === 'establishment') && !GENERIC.has(c.primary) && !PARKING.test(c.name);

/** The place a stop most likely was: the nearest named place, preferring a hotel for overnight stops. */
export async function matchStop(s: Stop, lookups: { n: number }, opts: { live?: boolean } = {}): Promise<{ place: Candidate | null; options: Candidate[]; areaCity: string; areaCountry: string }> {
  const radius = Math.min(150, Math.max(60, s.spread + 40));
  lookups.n++;
  const all = (await nearby(s.lat, s.lng, radius)) || [];
  const area = all[0];
  let options = all.filter(useful);
  const hourOf = (t: string | null) => (t ? Number(t.slice(11, 13)) : 12);
  const night = [s.start, s.end].some((t) => { const h = hourOf(t); return h >= 21 || h < 7; });
  const hours = s.start && s.end ? (ms(s.end) - ms(s.start)) / 3600000 : 0;
  // Where you slept: a long stop over the night (or a very long one)
  const overnight = (night && hours >= 4) || hours >= 7 || (night && !s.end);
  // Inside an airport the nearest places are its shops and gates: name the airport itself
  if (!overnight && all.some((c) => transportOf(c) === 'flight' || (kindOf(c) !== 'hotel' && AIRPORTISH.test(`${c.name} ${c.address}`)))) {
    lookups.n++;
    // Airline desks inside are tagged "airport" too: ask for places whose main type is an airport
    const ports = (await nearby(s.lat, s.lng, 5000, ['international_airport', 'airport'], true)) || [];
    const port = ports.find((c) => AIRPORTISH.test(c.name)) || ports[0];
    if (port) return { place: port, options: [port, ...options.filter((c) => c.id !== port.id)].slice(0, 6), areaCity: port.city || area?.city || '', areaCountry: port.country || area?.country || '' };
  }
  if (overnight) {
    let stay = options.find((c) => kindOf(c) === 'hotel');
    if (!stay) {
      lookups.n++;
      stay = ((await nearby(s.lat, s.lng, 400, ['lodging'])) || []).find(useful);
      if (stay) options = [stay, ...options];
    }
    if (stay) return { place: stay, options: [stay, ...options.filter((c) => c !== stay)].slice(0, 6), areaCity: stay.city, areaCountry: stay.country };
  } else if (options.some((c) => kindOf(c) !== 'hotel')) {
    // A daytime visit is rarely your hotel: list hotels and rentals after everything else
    options = [...options.filter((c) => kindOf(c) !== 'hotel'), ...options.filter((c) => kindOf(c) === 'hotel')];
  }
  // Live, in the evening or morning, with no hotel in the list: add the nearest one (you may be staying there)
  const h0 = hourOf(s.start), h1 = hourOf(s.end);
  if (opts.live && !overnight && (h0 >= 17 || h1 >= 17 || h1 < 10) && !options.some((c) => kindOf(c) === 'hotel')) {
    lookups.n++;
    const stay = ((await nearby(s.lat, s.lng, 400, ['lodging'])) || []).find(useful);
    if (stay) options = [...options, stay];
  }
  // Live, in the daytime, with no shop or café right where you stood: you're likely in a park
  // (a ravine trail can be far from the park's middle, so look a little wider for one)
  if (opts.live && !overnight && !(options[0] && metres(s, options[0]) <= 40 && !outdoorOf(options[0]))) {
    lookups.n++;
    // Most-visited first, so a walk along a big park's trail names that park, not a parkette by the path
    const parks = ((await nearby(s.lat, s.lng, 700, OUTDOOR.slice(0, 6), true, 'POPULARITY')) || []).filter(useful);
    const near = parks.find((c) => metres(s, c) <= 60);
    // Both the park right here and the big one around it, so stops along one walk share a park and join up
    const picks = [near, parks[0]].filter((c, i, a): c is Candidate => !!c && a.findIndex((x) => x?.id === c.id) === i);
    if (picks.length) options = [...picks, ...options.filter((c) => !picks.some((p) => p.id === c.id))];
  }
  if (!options.length) {
    // Out in nature (a volcano, beach or park): look wider for a park or attraction
    lookups.n++;
    // (photos can be taken from far off, e.g. of a volcano; a place you stood at, recorded live, is close by)
    const far = opts.live ? 400 : 3000;
    let wide = await nearby(s.lat, s.lng, far, ['tourist_attraction', 'park', 'national_park', 'hiking_area', 'beach']);
    if (wide === null) { lookups.n++; wide = await nearby(s.lat, s.lng, far, ['tourist_attraction', 'park', 'national_park']); }
    options = (wide || []).filter(useful);
  }
  let place = options[0] || null;
  const mins = (t: string | null) => (t ? Number(t.slice(11, 13)) * 60 + Number(t.slice(14, 16)) : -1);
  const meal = [s.start, s.end].some((t) => { const m = mins(t); return (m >= 690 && m <= 870) || (m >= 1080 && m <= 1290); });
  if (meal && place && kindOf(place) !== 'restaurant' && !outdoorOf(place)) {
    const food = options.find((c) => kindOf(c) === 'restaurant');
    if (food && metres(s, food) <= metres(s, place) + 30) place = food;
  }
  const ranked = place ? [place, ...options.filter((c) => c !== place)] : options;
  return { place, options: ranked.slice(0, 6), areaCity: place?.city || area?.city || '', areaCountry: place?.country || area?.country || '' };
}

/* ------------------------------- Building the trip ------------------------------- */

const dayOf = (t: string | null) => (t ? t.slice(0, 10) : '');
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);
const monthName = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });

export async function buildTripFromPhotos(points: Point[], maxStops = 60): Promise<{ trip: ImportedTrip; lookups: number }> {
  const stops = groupStops(points);
  const warnings: string[] = [];
  const lookups = { n: 0 };
  let used = stops;
  if (stops.length > maxStops) {
    // Keep the stops with the most photos (most likely the places that mattered), in time order
    const keep = new Set([...stops].sort((a, b) => b.photos - a.photos).slice(0, maxStops));
    used = stops.filter((s) => keep.has(s));
    warnings.push(`Your photos were taken at ${stops.length} different spots, so we looked up the ${maxStops} with the most photos. Add anything missing on the next page.`);
  }

  const visits: Visit[] = [];
  // A few lookups at a time, to be quick without hammering the API
  for (let i = 0; i < used.length; i += 5) {
    const batch = await Promise.all(used.slice(i, i + 5).map((s) => matchStop(s, lookups)));
    batch.forEach((m, j) => visits.push({ stop: used[i + j], place: m.place, city: m.areaCity, country: m.areaCountry }));
  }

  if (points.some((p) => !p.time)) warnings.push('Some photos had no date, so their order may be off.');
  return { trip: assembleTrip(visits, warnings, points.map((p) => p.time)), lookups: lookups.n };
}

export type Visit = {
  stop: Stop; place: Candidate | null; city: string; country: string;
  /** Set by the app when the member chose a different kind, wrote a comment or gave a rating */
  kind?: Kind; review?: string; rating?: number;
};

/** A journey between places: a flight, a drive, a train… `at` is when you arrived (local time). */
export type Leg = { mode: TravelMode; from: string; to: string; operator: string; flightNumber: string; details: string; at: string };

/** Turns visits (a stop and the place it was) into cities and days in the import format. */
export function assembleTrip(visits: Visit[], warnings: string[] = [], times: (string | null)[] = visits.flatMap((v) => [v.stop.start, v.stop.end]), legs: Leg[] = []): ImportedTrip {
  // Airports and stations are part of getting somewhere, not places you visited
  visits = visits.filter((v) => !(v.place && !v.kind && transportOf(v.place)));
  // Fill a missing city from the visit before (or after) it
  visits.forEach((v, i) => {
    if (!v.city) {
      const near = visits.slice(0, i).reverse().find((x) => x.city) || visits.slice(i + 1).find((x) => x.city);
      if (near) { v.city = near.city; v.country = v.country || near.country; }
    }
  });

  // Places you stayed, in order: consecutive stops within ~30 km of each other belong together
  // (Google names the same area differently, e.g. a town and its district), named after where you slept
  type Group = { visits: Visit[]; lat: number; lng: number };
  const groups: Group[] = [];
  for (const v of visits) {
    const g = groups[groups.length - 1];
    if (g && metres(g, v.stop) < 30000) {
      g.visits.push(v);
      g.lat = g.visits.reduce((t, x) => t + x.stop.lat, 0) / g.visits.length;
      g.lng = g.visits.reduce((t, x) => t + x.stop.lng, 0) / g.visits.length;
    } else groups.push({ visits: [v], lat: v.stop.lat, lng: v.stop.lng });
  }
  const cities: (ImportedCity & { firstDay: string; lastDay: string; seen: Set<string> })[] = [];
  const cityOf = new Map<Visit, (typeof cities)[number]>();
  let unnamed = 0;
  for (const g of groups) {
    const stay = g.visits.find((v) => v.place && (v.kind || kindOf(v.place)) === 'hotel' && v.city);
    const counts = new Map<string, number>();
    g.visits.forEach((v) => v.city && counts.set(v.city, (counts.get(v.city) || 0) + v.stop.photos));
    const name = stay?.city || [...counts.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || 'Unknown place';
    const country = stay?.country || g.visits.find((v) => v.country)?.country || '';
    const days = g.visits.flatMap((v) => [dayOf(v.stop.start), dayOf(v.stop.end)]).filter(Boolean).sort();
    const c = { name, country, numberOfDays: 1, hotels: [] as ImportedPlace[], days: [] as ImportedCity['days'], firstDay: days[0] || '', lastDay: days[days.length - 1] || '', seen: new Set<string>() };
    // The same name twice in a row (you moved, but within the same town): one city
    const prev = cities[cities.length - 1];
    const target = prev && prev.name === c.name ? prev : c;
    if (target === prev) { if (c.lastDay > prev.lastDay) prev.lastDay = c.lastDay; } else cities.push(c);
    for (const v of g.visits) {
      cityOf.set(v, target);
      if (!v.place) { unnamed++; continue; }
      if (target.seen.has(v.place.id)) continue;
      target.seen.add(v.place.id);
      const item: ImportedPlace = { name: v.place.name, location: v.place.address, rating: v.rating || 0, review: v.review || '', imageUrl: v.place.photo, webUrl: v.place.maps };
      const kind = v.kind || kindOf(v.place);
      if (kind === 'hotel') { target.hotels.push(item); continue; }
      const dayNumber = target.firstDay && dayOf(v.stop.start) ? daysBetween(target.firstDay, dayOf(v.stop.start)) + 1 : 1;
      let d = target.days.find((x) => x.dayNumber === dayNumber);
      if (!d) { d = { dayNumber, restaurants: [], activities: [] }; target.days.push(d); }
      (kind === 'restaurant' ? d.restaurants : d.activities).push(item);
    }
  }
  for (const c of cities) {
    c.numberOfDays = c.firstDay && c.lastDay ? Math.max(1, daysBetween(c.firstDay, c.lastDay) + 1) : Math.max(1, c.days.length);
    c.days.sort((a, b) => a.dayNumber - b.dayNumber);
  }
  // How you got there: flights to and from the trip, and how you reached each city
  const outbound: FlightLeg[] = [], back: FlightLeg[] = [];
  const arrivals = new Map<(typeof cities)[number], Leg[]>();
  for (const l of [...legs].sort((a, b) => a.at.localeCompare(b.at))) {
    const i = visits.findIndex((v) => (v.stop.start || '') >= l.at);
    const flight: FlightLeg = { from: l.from, to: l.to, airline: l.operator, flightNumber: l.flightNumber };
    if (i < 0) { if (l.mode === 'flight') back.push(flight); continue; }
    const city = cityOf.get(visits[i]);
    if (i === 0 && l.mode === 'flight') { outbound.push(flight); continue; }
    if (!city || (i > 0 && cityOf.get(visits[i - 1]) === city)) continue; // a trip out and back within the same place
    arrivals.set(city, [...(arrivals.get(city) || []), l]);
  }
  for (const [city, ls] of arrivals) {
    const main = ls.find((l) => l.mode === 'flight') || ls[ls.length - 1];
    const notes = ls.map((l) => [ls.length > 1 ? `${l.from} → ${l.to}` : '', l.flightNumber, l.details].filter(Boolean).join(' · ')).filter(Boolean);
    const arrival: Arrival = { mode: main.mode, from: ls[0].from, operator: Array.from(new Set(ls.map((l) => l.operator).filter(Boolean))).join(', '), details: notes.join('\n') };
    (city as ImportedCity).arrival = arrival;
  }

  if (unnamed) warnings.push(`${unnamed} ${unnamed === 1 ? 'spot' : 'spots'} had no named place nearby (a road or open countryside), so ${unnamed === 1 ? 'it was' : 'they were'} left out.`);
  warnings.push('Places are best guesses from where each photo was taken. Check each one, remove anything private, and add your thoughts.');

  const dates = times.map((t) => dayOf(t)).filter(Boolean).sort();
  const startDate = dates[0] || '', endDate = dates[dates.length - 1] || '';
  const countries = Array.from(new Set(cities.map((c) => c.country).filter(Boolean)));
  const title = [countries.slice(0, 2).join(' & ') || cities[0]?.name || 'My trip', startDate ? monthName(startDate) : ''].filter(Boolean).join(', ');

  return {
      title,
      startDate,
      endDate,
      cities: cities.filter((c) => c.hotels.length || c.days.length).map(({ firstDay, lastDay, seen, ...c }) => c),
      warnings,
      rowCount: times.length,
      source: 'file',
      ...(outbound.length || back.length ? { travelInfo: { outbound, return: back } } : {}),
  };
}
