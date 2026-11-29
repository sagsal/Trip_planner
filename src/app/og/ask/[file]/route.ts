import { askCardResponse } from '@/lib/tripImage';

/** /og/ask/<key>.png → a fixed "share your trip" card for social posts (see src/lib/tripImage.tsx) */
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(_request: Request, { params }: { params: Promise<{ file: string }> }) {
  const { file } = await params;
  const m = /^([a-z-]{2,30})\.png$/.exec(file || '');
  if (!m) return new Response('Not found', { status: 404 });
  return askCardResponse(m[1]);
}
