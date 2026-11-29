import { NextRequest, NextResponse } from 'next/server';
import { hiddenPath } from '@/lib/features';

/** Pages of features that are switched off for now (see src/lib/features.ts) go to the homepage */
export function middleware(request: NextRequest) {
  if (hiddenPath(request.nextUrl.pathname)) {
    const url = request.nextUrl.clone();
    url.pathname = '/';
    url.search = '';
    return NextResponse.redirect(url, 307);
  }
  return NextResponse.next();
}

export const config = { matcher: ['/feedback/:path*', '/sandbox/:path*', '/trips/build/:path*'] };
