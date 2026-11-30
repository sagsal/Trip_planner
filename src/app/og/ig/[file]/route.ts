import { instagramImageResponse } from '@/lib/tripImage';

/** /og/ig/<id>.png?q=<a line from the trip>[&photo=cover] → 1080×1350 Instagram image (see src/lib/tripImage.tsx) */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const m = /^([A-Za-z0-9_-]{5,64})\.png$/.exec(file || '');
  if (!m) return new Response('Not found', { status: 404 });
  const sp = new URL(request.url).searchParams;
  return instagramImageResponse(m[1], sp.get('q'), sp.get('photo') === 'cover');
}
