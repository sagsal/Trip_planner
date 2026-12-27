import Storage from 'expo-sqlite/kv-store';
import { clearVisits } from '../../modules/tripshare-visits';

/** A place the website suggested for a stop */
export interface PlaceOption {
  id: string;
  name: string;
  kind: Kind;
  address: string;
  city: string;
  country: string;
  photo: string | null;
  maps: string;
  lat: number;
  lng: number;
  /** An airport, station or ferry terminal: part of a journey rather than a place you visited */
  transport?: TravelMode | null;
  /** A park, trail, garden or beach */
  outdoor?: boolean;
}
export type Kind = 'hotel' | 'restaurant' | 'activity';

/** Somewhere you stayed for a while during the trip */
export interface Stop {
  id: string;
  lat: number;
  lng: number;
  /** Local times, "YYYY-MM-DDTHH:MM:SS" */
  start: string;
  end: string;
  source: 'live' | 'photos';
  /** Filled in once the website has matched the stop to places */
  options?: PlaceOption[];
  city?: string;
  country?: string;
  /** Which option the member picked (default the first) */
  choice?: number;
  /** You picked the place yourself (so it's never re-guessed) */
  picked?: boolean;
  /** The end time when the place was guessed: a stay that grows into a night is guessed again (it's probably your hotel) */
  matchedEnd?: string;
  /** Removed from the trip by the member */
  removed?: boolean;
  /** Added from a notification while still there */
  added?: boolean;
  kind?: Kind;
  review?: string;
  rating?: number;
  /** iOS itself saw you stay here (more reliable than our own GPS reading) */
  visit?: boolean;
  /** You said to keep this short stop (it was under "Maybe") */
  keep?: boolean;
  /** One of your own photos (an iPhone photo-library id) to show for this place instead of Google's */
  myPhoto?: string;
}

/** Where you are right now, while recording (not yet a stop) */
export interface Anchor { id: string; lat: number; lng: number; arrived: string; lastSeen: string; /** weight of the readings averaged into lat/lng */ w?: number; /** where you first stopped: "still here" is measured from this, so a slow walk can't drag the spot along */ lat0?: number; lng0?: number; /** when the "still here?" notification was set to go off */ reminder?: string; /** readings outside the spot not yet trusted (indoor GPS jumps about) */ out?: { n: number; at: string; lat: number; lng: number } }

export interface TripState {
  active: boolean;
  startedAt: string | null;
  notify: boolean;
  anchor: Anchor | null;
  stops: Stop[];
  /** Your home: stops near it are never recorded */
  home: { lat: number; lng: number } | null;
  title?: string;
  /** What you changed about each journey between places (keyed by the two stops it joins) */
  legs?: Record<string, LegEdit>;
  /** When the phone last gave a position (to notice gaps in recording) */
  lastReading?: string;
  /** The trip on tripshare this recording was saved as: saving again updates it instead of making a copy */
  savedId?: string;
  savedPublished?: boolean;
  /** iPhone visits already turned into stops (by arrival time), so a stop you delete isn't added back */
  visits?: Record<string, string>;
}

export type TravelMode = 'flight' | 'car' | 'boat' | 'train' | 'bus';
export interface LegEdit { mode?: TravelMode; operator?: string; flightNumber?: string; details?: string; removed?: boolean }

const KEY = 'tripshare-trip';
const EMPTY: TripState = { active: false, startedAt: null, notify: true, anchor: null, stops: [], home: null };

export function loadTrip(): TripState {
  try {
    const raw = Storage.getItemSync(KEY);
    return raw ? { ...EMPTY, ...(JSON.parse(raw) as TripState) } : { ...EMPTY };
  } catch {
    return { ...EMPTY };
  }
}

export function saveTrip(t: TripState) {
  Storage.setItemSync(KEY, JSON.stringify(t));
}

/** Read, change and save in one step */
export function updateTrip(change: (t: TripState) => void): TripState {
  const t = loadTrip();
  change(t);
  saveTrip(t);
  return t;
}

/** Starts a new, empty trip (keeps your settings) */
export function resetTrip(): TripState {
  clearVisits();
  const old = loadTrip();
  const t: TripState = { ...EMPTY, notify: old.notify, home: old.home };
  saveTrip(t);
  return t;
}

export const localTime = (d: Date = new Date()) => {
  const z = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}T${z(d.getHours())}:${z(d.getMinutes())}:${z(d.getSeconds())}`;
};
export const parseLocal = (t: string) => {
  const [d, h] = t.split('T');
  const [y, m, day] = d.split('-').map(Number);
  const [hh, mm, ss] = (h || '0:0:0').split(':').map(Number);
  return new Date(y, m - 1, day, hh, mm, ss || 0);
};

export function metres(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const R = 6371000;
  const dLat = ((b.lat - a.lat) * Math.PI) / 180, dLng = ((b.lng - a.lng) * Math.PI) / 180;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos((a.lat * Math.PI) / 180) * Math.cos((b.lat * Math.PI) / 180) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(x)));
}

export const chosen = (s: Stop): PlaceOption | null => (s.options && s.options.length ? s.options[Math.min(s.choice || 0, s.options.length - 1)] : null);
