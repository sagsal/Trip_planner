import fs from 'fs';
import { PHOTO_NAME, photoPath } from '@/lib/photoStore';

/** /p/<name>.jpg → a member's own trip photo uploaded from the app */
export const runtime = 'nodejs';

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  if (!PHOTO_NAME.test(file || '')) return new Response('Not found', { status: 404 });
  try {
    const buf = await fs.promises.readFile(photoPath(file));
    return new Response(new Uint8Array(buf), { headers: { 'Content-Type': 'image/jpeg', 'Cache-Control': 'public, max-age=31536000, immutable' } });
  } catch {
    return new Response('Not found', { status: 404 });
  }
}
