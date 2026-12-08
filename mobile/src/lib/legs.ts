import { chosen, metres, type Stop, type TravelMode, type LegEdit } from './store';

/** A journey between two places on the trip, worked out from where you were and when. */
export interface Leg {
  id: string;
  mode: TravelMode;
  /** What the app guessed, before any change you made */
  guess: TravelMode;
  from: string;
  to: string;
  km: number;
  /** When you left and arrived (local times) */
  left: string;
  at: string;
  operator: string;
  flightNumber: string;
  details: string;
  removed: boolean;
  /** The airport/station stops this journey covers (not shown as places) */
  covers: string[];
}

export const MODES: { mode: TravelMode; label: string; icon: string; operator: string }[] = [
  { mode: 'flight', label: 'Flight', icon: '✈️', operator: 'Airline' },
  { mode: 'car', label: 'Drive', icon: '🚗', operator: 'Rental company or own car' },
  { mode: 'bus', label: 'Bus / shuttle', icon: '🚌', operator: 'Bus or shuttle company' },
  { mode: 'train', label: 'Train', icon: '🚆', operator: 'Train company' },
  { mode: 'boat', label: 'Boat', icon: '⛴️', operator: 'Ferry or boat company' },
];
export const modeOf = (m: TravelMode) => MODES.find((x) => x.mode === m)!;

const FLIGHT_KM = 300; // farther than this between two stops: you flew
const DRIVE_KM = 40;   // farther than this (and not a flight): you drove or took a bus

const label = (s: Stop) => {
  const p = chosen(s);
  if (p?.transport) return p.name;
  return p?.city || s.city || p?.name || '';
};

/**
 * Journeys between consecutive places you kept: a big jump is a flight (the app sees you vanish
 * at one airport and appear far away), a shorter one a drive. Two airports in a row are a flight
 * whatever the distance; two stations a train.
 */
export function findLegs(kept: Stop[], edits: Record<string, LegEdit> = {}): Leg[] {
  const list = [...kept].sort((a, b) => a.start.localeCompare(b.start));
  const legs: Leg[] = [];
  for (let i = 1; i < list.length; i++) {
    const a = list[i - 1], b = list[i];
    const km = metres(a, b) / 1000;
    const ta = chosen(a)?.transport, tb = chosen(b)?.transport;
    let guess: TravelMode | null = null;
    if (ta === 'flight' && tb === 'flight' && km > DRIVE_KM) guess = 'flight';
    else if (km > FLIGHT_KM) guess = 'flight';
    else if (km > DRIVE_KM) guess = ta && ta === tb ? ta : 'car';
    if (!guess) continue;
    const id = `${a.id}>${b.id}`;
    const e = edits[id] || {};
    legs.push({
      id, guess, mode: e.mode || guess, from: label(a), to: label(b), km: Math.round(km),
      left: a.end || a.start, at: b.start,
      operator: e.operator || '', flightNumber: e.flightNumber || '', details: e.details || '', removed: !!e.removed,
      covers: [a, b].filter((s) => chosen(s)?.transport).map((s) => s.id),
    });
  }
  return legs;
}
