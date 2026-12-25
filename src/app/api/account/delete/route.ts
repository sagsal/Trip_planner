import { NextRequest, NextResponse } from 'next/server';
import bcrypt from 'bcryptjs';
import { prisma } from '@/lib/prisma';
import { requireUser, clearSessionCookie } from '@/lib/session';

/*
 * POST /api/account/delete { password } → deletes the signed-in member's account and everything it holds
 * (trips, places, photos records, Sandbox plans, comments). Works from the site (cookie) and the app (Bearer token).
 * The password is asked again so a phone left unlocked can't delete someone's account.
 */
export async function POST(request: NextRequest) {
  const auth = requireUser(request);
  if ('error' in auth) return auth.error;
  const body = await request.json().catch(() => ({}));
  const password = typeof body?.password === 'string' ? body.password : '';
  if (!password) return NextResponse.json({ error: 'Enter your password to confirm.' }, { status: 400 });

  const user = await prisma.user.findUnique({ where: { id: auth.userId }, select: { id: true, password: true } });
  if (!user) return NextResponse.json({ error: 'Account not found.' }, { status: 404 });
  if (!(await bcrypt.compare(password, user.password))) {
    return NextResponse.json({ error: 'That password isn’t right.' }, { status: 403 });
  }
  await prisma.user.delete({ where: { id: user.id } });
  const res = NextResponse.json({ ok: true, deleted: true });
  clearSessionCookie(res);
  return res;
}
