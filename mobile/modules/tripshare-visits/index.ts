import { requireOptionalNativeModule } from 'expo';

/** One visit as iOS reports it (times in ms since 1970; departure missing while you're still there) */
export interface NativeVisit { lat: number; lng: number; acc: number; seen: number; arrival?: number; departure?: number }

interface VisitsModule {
  isAvailable(): boolean;
  start(): void;
  stop(): void;
  isEnabled(): boolean;
  getVisits(): string;
  clear(): void;
}

// Missing in an app build from before this was added: everything then quietly does nothing
const mod = requireOptionalNativeModule<VisitsModule>('TripshareVisits');

export const visitsAvailable = () => { try { return !!mod?.isAvailable(); } catch { return false; } };
export const startVisits = () => { try { mod?.start(); } catch {} };
export const stopVisits = () => { try { mod?.stop(); } catch {} };
export const clearVisits = () => { try { mod?.clear(); } catch {} };
export function readVisits(): NativeVisit[] {
  try { return JSON.parse(mod?.getVisits() || '[]'); } catch { return []; }
}
