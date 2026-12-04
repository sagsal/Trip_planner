import { Query, AssetField, MediaType, requestPermissionsAsync } from 'expo-media-library';
import { localTime } from './store';

export interface PhotoPoint { lat: number; lng: number; time: string }

/**
 * Finds the photos taken between two dates and reads where and when each was taken.
 * Only these numbers are used; the photos themselves never leave the phone.
 */
export async function readTripPhotos(from: Date, to: Date, onProgress?: (done: number, total: number) => void): Promise<{ points: PhotoPoint[]; total: number; limited: boolean }> {
  const perm = await requestPermissionsAsync(false, ['photo']);
  if (!perm.granted) throw new Error('tripshare needs access to your photos to find the ones from your trip. You can allow it in Settings → tripshare → Photos.');
  const start = new Date(from.getFullYear(), from.getMonth(), from.getDate(), 0, 0, 0).getTime();
  const end = new Date(to.getFullYear(), to.getMonth(), to.getDate(), 23, 59, 59).getTime();
  const assets = await new Query()
    .eq(AssetField.MEDIA_TYPE, MediaType.IMAGE)
    .gte(AssetField.CREATION_TIME, start)
    .lte(AssetField.CREATION_TIME, end)
    .orderBy({ key: AssetField.CREATION_TIME, ascending: true })
    .limit(5000)
    .exe();
  const points: PhotoPoint[] = [];
  let done = 0;
  const queue = [...assets];
  const worker = async () => {
    while (queue.length) {
      const a = queue.shift()!;
      try {
        const [loc, created] = await Promise.all([a.getLocation(), a.getCreationTime()]);
        if (loc && Number.isFinite(loc.latitude) && Number.isFinite(loc.longitude) && !(loc.latitude === 0 && loc.longitude === 0)) {
          const ms = created && created < 1e12 ? created * 1000 : created; // seconds or milliseconds
          if (ms) points.push({ lat: loc.latitude, lng: loc.longitude, time: localTime(new Date(ms)) });
        }
      } catch {}
      done++;
      if (onProgress && (done % 20 === 0 || done === assets.length)) onProgress(done, assets.length);
    }
  };
  await Promise.all(Array.from({ length: 4 }, worker));
  points.sort((a, b) => a.time.localeCompare(b.time));
  return { points, total: assets.length, limited: perm.accessPrivileges === 'limited' };
}
