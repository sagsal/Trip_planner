import Link from 'next/link';
import type { ReactNode } from 'react';

/**
 * How it works: the guide to sharing a trip, and what the site is for.
 * (The longer guide covering My plans and Advice is in the branch snapshot/full-site-2026-11-30.)
 */
export const metadata = {
  title: 'How it works · tripshare',
  description: 'tripshare is building the largest database of real itineraries from actual trips. Here’s how to share yours in about five minutes.',
};

const MONO = 'font-mono uppercase tracking-[0.12em]';

const STEPS: { title: string; body: ReactNode }[] = [
  { title: 'Create a free account', body: <>Just your name, email and a password. No card, no ads.</> },
  {
    title: 'Give us your notes, however they are',
    body: <>
      On <Link href="/trips/import" className="underline underline-offset-2">Share a trip</Link>, paste anything you have: phone notes, an itinerary email,
      a message you sent a friend. Or upload a spreadsheet or Word document, or forward the email to <b>trips@tripshare.org</b>.
      Rather type it yourself? There’s a form for that too.
    </>,
  },
  {
    title: 'Check what AI typed up',
    body: <>AI sorts your notes into cities and days: where you stayed, where you ate and what you did. It tells you what it wasn’t sure about. Fix anything and add a line or two in your own words.</>,
  },
  {
    title: 'Publish it',
    body: <>Your trip joins the library for anyone planning the same place. Or keep it as a draft, or private, until you’re ready.</>,
  },
];

const GOOD: string[] = [
  'Where you stayed, and whether you’d stay there again',
  'One or two places to eat you’d send a friend to',
  'What you’d skip, or do differently next time',
  'Who it suits: kids, teens, a couple, grandparents',
  'Rough costs or booking tips, if you remember them',
];

export default function HowToPage() {
  return (
    <div className="min-h-screen bg-[#F8F6F1] text-[#13212B] pt-16">
      <div className="max-w-[880px] mx-auto px-5 sm:px-8 py-12 sm:py-16">
        <p className={`${MONO} text-xs text-[#1F6F78] mb-3`}>How it works</p>
        <h1 className="font-serif font-normal text-[40px] sm:text-[56px] leading-[1.04] tracking-[-0.02em] mb-5">
          Help build the largest library of real trips
        </h1>
        <p className="font-serif text-[20px] sm:text-[22px] leading-relaxed text-[#3A4A54] mb-4">
          tripshare’s goal is to be the largest database of real itineraries from actual trips: where people really stayed, ate and explored, day by day, and what they’d skip.
        </p>
        <p className="text-[17px] leading-relaxed text-[#3A4A54] mb-8">
          No ads and no sponsored top-ten lists. Just trips people actually took. Every trip someone shares makes the library more useful for the next traveler planning the same place.
        </p>
        <Link href="/trips/import" className={`${MONO} inline-flex items-center min-h-[52px] px-6 bg-[#13212B] text-[#F8F6F1] text-xs hover:bg-[#24394A]`}>
          Share a trip →
        </Link>

        <section className="mt-14">
          <div className="flex flex-wrap items-baseline justify-between gap-3 pb-3 border-b border-[#13212B]">
            <h2 className="font-serif font-normal text-[30px] sm:text-[36px]">Share a trip in about five minutes</h2>
            <span className={`${MONO} text-[11px] text-[#5B6A73]`}>4 steps</span>
          </div>
          <ol>
            {STEPS.map((s, i) => (
              <li key={s.title} className="flex flex-wrap gap-x-8 gap-y-2 py-6 border-b border-[#E2DDD5]">
                <span className="font-mono text-[13px] text-[#1F6F78] w-10 shrink-0 pt-1.5">{String(i + 1).padStart(2, '0')}</span>
                <div className="flex-[1_1_480px] min-w-0">
                  <h3 className="font-serif font-normal text-[24px] leading-tight mb-1.5">{s.title}</h3>
                  <p className="text-[16px] leading-relaxed text-[#3A4A54]">{s.body}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <section className="mt-14 flex flex-wrap gap-8">
          <div className="flex-[1_1_360px] min-w-0">
            <h2 className="font-serif font-normal text-[28px] mb-3">What makes a trip useful</h2>
            <p className="text-[16px] text-[#3A4A54] mb-3">Short notes are fine. Three honest places beat a long list. The most useful trips mention:</p>
            <ul className="border-t border-[#E2DDD5]">
              {GOOD.map((g) => (
                <li key={g} className="py-2.5 border-b border-[#E2DDD5] text-[16px]">{g}</li>
              ))}
            </ul>
          </div>
          <div className="flex-[1_1_300px] min-w-0 flex flex-col gap-6">
            <div className="border border-[#E2DDD5] bg-white p-5">
              <h2 className="font-serif font-normal text-[24px] mb-2">Your trip, your choice</h2>
              <p className="text-[15px] leading-relaxed text-[#3A4A54]">
                Your name shows on a trip only if you choose. You can keep a trip private, edit it, or delete it any time.
              </p>
            </div>
            <div className="border-2 border-[#13212B] bg-white p-5">
              <p className={`${MONO} text-[11px] text-[#1F6F78] mb-1.5`}>Founding contributors</p>
              <p className="text-[15px] leading-relaxed text-[#3A4A54]">
                The first 50 people to share a trip become founding contributors, and can show it on their trips.
              </p>
            </div>
          </div>
        </section>

        <section className="mt-14 border-t border-[#13212B] pt-6">
          <h2 className="font-serif font-normal text-[28px] mb-2">What comes next</h2>
          <p className="text-[16px] leading-relaxed text-[#3A4A54]">
            Some features only work once there are lots of trips, like asking members who’ve been somewhere for advice, or planning your next trip from other people’s.
            They’re built and waiting. We’ll open them as the library grows.
          </p>
        </section>

        <div className="mt-14 flex flex-wrap gap-3">
          <Link href="/trips/import" className={`${MONO} inline-flex items-center min-h-[52px] px-6 bg-[#13212B] text-[#F8F6F1] text-xs hover:bg-[#24394A]`}>Share a trip</Link>
          <Link href="/trips" className={`${MONO} inline-flex items-center min-h-[52px] px-6 border border-[#13212B] text-xs hover:bg-white`}>Read the trips so far</Link>
        </div>
      </div>
    </div>
  );
}
