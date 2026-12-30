/**
 * Feature switches. The site is focused on one thing for now: people sharing the trips they've taken.
 * Features that need lots of trips and members to be useful are switched off, not deleted: their pages,
 * code and saved data all stay. To bring one back, change its false to true and deploy.
 * A full copy of the site before this change is kept in the branch snapshot/full-site-2026-11-30.
 */
export const FEATURES = {
  /** Advice: ask members who've been there (top-bar button, homepage band, trip-page asks, /feedback, weekly digest) */
  advice: false,
  /** My plans (the old Sandbox): planned trips, "Save ideas" buttons, /sandbox, "Back from your trip?" emails */
  plans: false,
  /** The "ask the AI" part of Find a trip (plain search and filters stay) */
  aiFinder: false,
  /** The guided tour with voiceover */
  tour: false,
  /** "Email your trip to trips@tripshare.org": switch on once inbound email (MX, Resend receiving, webhook) is set up */
  emailIn: false,
  /** "Paste your notes" / upload a file, read by AI. Off: trips come from the app, from photos, or the form */
  notesImport: false,
  /** Destinations in the menu (the pages stay live for search engines) */
  destinationsInMenu: false,
} as const;

/** Pages of switched-off features; visitors are sent to the homepage */
export function hiddenPath(pathname: string): boolean {
  if (!FEATURES.advice && (pathname === '/feedback' || pathname.startsWith('/feedback/'))) return true;
  if (!FEATURES.plans && (pathname === '/sandbox' || pathname.startsWith('/sandbox/') || pathname.startsWith('/trips/build'))) return true;
  return false;
}
