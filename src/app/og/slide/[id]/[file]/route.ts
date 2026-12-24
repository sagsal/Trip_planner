import { slideInfo, slideResponse } from '@/lib/slides';

/** /og/slide/<id>/info.json, /og/slide/<id>/<n>.png[?f=reel] → Instagram carousel slides (see src/lib/slides.tsx) */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request, { params }: { params: Promise<{ id: string; file: string }> }) {
  const { id, file } = await params;
  if (file === 'info.json') return slideInfo(id);
  const m = /^(\d{1,2})\.png$/.exec(file || '');
  if (!m) return new Response('Not found', { status: 404 });
  return slideResponse(id, Number(m[1]), new URL(request.url).searchParams.get('f') === 'reel');
}
