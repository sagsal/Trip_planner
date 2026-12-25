'use client';

import { SIGNUPS_OPEN } from '@/lib/launch';
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const SERIF = { fontFamily: 'var(--font-newsreader), Georgia, serif' };
const MONO = { fontFamily: 'var(--font-space-mono), ui-monospace, monospace' };
const SEEN_KEY = 'ts_welcome_seen';

// Pages where the box would get in the way: sharing a trip, signing in, accounts, admin, claim links
const SKIP = ['/trips/import', '/trips/new', '/trips/build', '/login', '/register', '/account', '/admin', '/claim', '/outreach'];

/** Counts how the box is used (shown, share tapped, closed). Counts only, nothing about the person. */
function count(event: 'welcome-shown' | 'welcome-share' | 'welcome-close') {
  try {
    fetch('/api/track', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ event }), keepalive: true }).catch(() => {});
  } catch {}
}

/**
 * A small welcome card for first-time visitors, at the bottom of the screen (never blocking the page).
 * Appears after a few seconds or a little scrolling, once per browser, and never for signed-in members.
 */
export default function WelcomeBox() {
  const pathname = usePathname() || '/';
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!SIGNUPS_OPEN) return; // before launch: nobody can sign up, so no invitation to share
    if (SKIP.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return;
    try {
      if (localStorage.getItem(SEEN_KEY) || localStorage.getItem('user')) return;
    } catch {
      return;
    }
    let done = false;
    const show = () => {
      if (done) return;
      done = true;
      cleanup();
      try {
        if (localStorage.getItem('user')) return; // signed in meanwhile
        localStorage.setItem(SEEN_KEY, '1');
      } catch {}
      setOpen(true);
      count('welcome-shown');
    };
    const onScroll = () => { if (window.scrollY > 250) show(); };
    const timer = window.setTimeout(show, 5000);
    window.addEventListener('scroll', onScroll, { passive: true });
    const cleanup = () => { window.clearTimeout(timer); window.removeEventListener('scroll', onScroll); };
    return cleanup;
  }, [pathname]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { setOpen(false); count('welcome-close'); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  if (!open) return null;
  const close = () => { setOpen(false); count('welcome-close'); };

  return (
    <aside
      aria-label="Welcome to tripshare"
      className="fixed z-50 bottom-3 left-3 right-3 sm:left-auto sm:right-5 sm:bottom-5 sm:w-[380px] bg-[#F8F6F1] text-[#13212B] border border-[#13212B] shadow-[0_10px_30px_rgba(19,33,43,0.18)] p-5 pr-11"
    >
      <button
        type="button"
        onClick={close}
        aria-label="Close"
        className="absolute top-2 right-2 w-9 h-9 inline-flex items-center justify-center text-[#5B6A73] hover:text-[#13212B]"
      >
        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"><path d="M6 6l12 12M18 6L6 18" /></svg>
      </button>
      <p style={SERIF} className="text-[24px] leading-tight mb-2">Welcome to tripshare 👋</p>
      <p className="text-[15px] leading-snug text-[#2F3E48] mb-2">
        We&rsquo;re building the largest library of real itineraries from actual trips: where people stayed, ate and explored, and what they&rsquo;d skip.
      </p>
      <p className="text-[15px] leading-snug mb-4">
        <strong>Been somewhere recently? Share one trip.</strong> Paste your notes or booking emails and AI does the typing. It takes about 5 minutes.
      </p>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <Link
          href="/trips/import"
          onClick={() => { setOpen(false); count('welcome-share'); }}
          style={MONO}
          className="min-h-[48px] px-5 bg-[#13212B] hover:bg-[#24394A] text-[#F8F6F1] text-[12px] tracking-[0.1em] inline-flex items-center justify-center"
        >
          SHARE A TRIP
        </Link>
        <button type="button" onClick={close} style={MONO} className="text-[12px] tracking-[0.1em] text-[#1F6F78] underline underline-offset-[3px] py-2">
          JUST LOOKING AROUND
        </button>
      </div>
    </aside>
  );
}
