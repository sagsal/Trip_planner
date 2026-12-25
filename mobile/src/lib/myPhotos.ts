import { Asset, Query, AssetField, MediaType, getPermissionsAsync, requestPermissionsAsync } from 'expo-media-library';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { parseLocal, type Stop } from './store';
import { uploadPhoto } from './api';

export interface MyPhoto { id: string; uri: string }

/** Whether tripshare may look at the photo library ('ask' = not decided yet) */
export async function photoAccess(ask = false): Promise<'yes' | 'no' | 'ask'> {
  const p = await (ask ? requestPermissionsAsync(false, ['photo']) : getPermissionsAsync(false, ['photo'])).catch(() => null);
  if (p?.granted) return 'yes';
  return p?.canAskAgain === false || p?.status === 'denied' ? 'no' : 'ask';
}

const cache = new Map<string, MyPhoto[]>();

/** The photos you took while you were at a stop (from 20 minutes before you arrived to 20 after you left) */
export async function photosAt(stop: Stop): Promise<MyPhoto[]> {
  const key = `${stop.start}|${stop.end}`;
  if (cache.has(key)) return cache.get(key)!;
  const from = parseLocal(stop.start).getTime() - 20 * 60000;
  const to = parseLocal(stop.end || stop.start).getTime() + 20 * 60000;
  const assets = await new Query()
    .eq(AssetField.MEDIA_TYPE, MediaType.IMAGE)
    .gte(AssetField.CREATION_TIME, from)
    .lte(AssetField.CREATION_TIME, to)
    .orderBy({ key: AssetField.CREATION_TIME, ascending: true })
    .limit(24)
    .exe();
  const out: MyPhoto[] = [];
  for (const a of assets) {
    try { out.push({ id: a.id, uri: await a.getUri() }); } catch {}
  }
  cache.set(key, out);
  return out;
}

/** Local address of one of your photos, to show it in the app */
export async function photoUri(id: string): Promise<string | null> {
  try { return await new Asset(id).getUri(); } catch { return null; }
}

/** Shrinks your photo to a web size (1600 px wide, JPEG) and uploads it; returns its tripshare address */
export async function uploadMyPhoto(id: string): Promise<string> {
  const a = new Asset(id);
  const [uri, width] = await Promise.all([a.getUri(), a.getWidth().catch(() => 0)]);
  const ctx = ImageManipulator.manipulate(uri);
  if (!width || width > 1600) ctx.resize({ width: 1600 });
  const img = await ctx.renderAsync();
  const saved = await img.saveAsync({ format: SaveFormat.JPEG, compress: 0.75 });
  return uploadPhoto(saved.uri);
}
