import { NextRequest, NextResponse } from 'next/server';
import fs from 'fs';
import crypto from 'crypto';
import { requireUser } from '@/lib/session';
import { prisma } from '@/lib/prisma';
import { PHOTO_DIR, photoPath } from '@/lib/photoStore';

/*
 * For the mobile app: POST multipart "photo" (a JPEG the app has already shrunk) → { url }.
 * Members only; at most 6 MB a photo and 300 photos a day per member. The photo is stored on the server
 * and shown on the member's trip at https://tripshare.org/p/<name>.jpg.
 */
const MAX_BYTES = 6 * 1024 * 1024;
const DAILY = 300;

export async function POST(request: NextRequest) {
  const auth = requireUser(request);
  if ('error' in auth) return auth.error;
  const form = await request.formData().catch(() => null);
  const file = form?.get('photo');
  if (!file || typeof file === 'string') return NextResponse.json({ error: 'No photo was sent.' }, { status: 400 });
  if (file.size > MAX_BYTES) return NextResponse.json({ error: 'That photo is too large.' }, { status: 413 });
  const buf = Buffer.from(await file.arrayBuffer());
  if (buf.length < 100 || buf[0] !== 0xff || buf[1] !== 0xd8) return NextResponse.json({ error: 'Photos must be JPEG.' }, { status: 415 });

  const key = `app-photos:${auth.userId}:${new Date().toISOString().slice(0, 10)}`;
  const row = await prisma.apiUsage.findUnique({ where: { key } }).catch(() => null);
  if ((row?.count || 0) >= DAILY) return NextResponse.json({ error: 'That’s a lot of photos for one day. Please try again tomorrow.' }, { status: 429 });

  const name = `${crypto.randomBytes(16).toString('hex')}.jpg`;
  await fs.promises.mkdir(PHOTO_DIR, { recursive: true });
  await fs.promises.writeFile(photoPath(name), buf);
  await prisma.apiUsage.upsert({ where: { key }, create: { key, count: 1 }, update: { count: { increment: 1 } } }).catch(() => {});
  return NextResponse.json({ url: `https://tripshare.org/p/${name}` }, { status: 201 });
}
