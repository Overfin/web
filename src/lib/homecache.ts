// The home page's rows, kept for the open tab: shown at once when the
// profile comes back to it, and read again in the background once they're
// a few minutes old, or after something they show changed (a playback, a
// mark). Each profile its own; nothing is kept beyond the tab.

import { pagesChanged } from './pagecache';

/** fresh is how long kept rows are shown without reading them again. */
const fresh = 5 * 60_000;

let kept: { profile: string; at: number; data: unknown } | null = null;
let changedAt = 0;
// When a profile's kept home was dropped (its limits changed: what it may
// see), and when everyone's was (another profile chosen): rows or slides
// asked for before then are never kept, so never shown.
const dropped = new Map<string, number>();
let droppedAll = 0;
const droppedFor = (profile: string) => Math.max(droppedAll, dropped.get(profile) ?? 0);

/** keptHome returns the rows kept for the profile, and whether they should
 * be read again; null when there are none. */
export function keptHome<T>(profile: string): { data: T; old: boolean } | null {
  if (!kept || kept.profile !== profile) return null;
  return { data: kept.data as T, old: kept.at < changedAt || Date.now() - kept.at > fresh };
}

/** keepHome keeps the rows just read, as of when they were asked for (at):
 * a change while they were on their way leaves them old; a drop
 * (forgetHome) while they were, unkept. at 0 keeps them old (rows changed
 * here, from rows kept). */
export function keepHome(profile: string, data: unknown, at = Date.now()) {
  if (at !== 0 && at < droppedFor(profile)) return;
  kept = { profile, at, data };
}

/** forgetHome drops a profile's kept rows and slideshow outright, rather
 * than mark them old: its limits changed, so they may show titles it may
 * no longer see. */
export function forgetHome(profile: string) {
  dropped.set(profile, Date.now() + 1);
  if (kept?.profile === profile) kept = null;
  if (slideshow?.profile === profile) slideshow = null;
  homeChanged();
}

/** forgetAllHome drops every profile's kept rows and slideshow (another
 * profile chosen). */
export function forgetAllHome() {
  droppedAll = Date.now() + 1;
  kept = null;
  slideshow = null;
  homeChanged();
}

/** homeChanged says something the home page shows changed: it's read again
 * the next time it's shown. */
export function homeChanged() {
  // A tick later than anything asked for until now, even within the same
  // millisecond.
  changedAt = Date.now() + 1;
  pagesChanged();
}

// The slideshow, kept the same way: its titles and the one it was on, so
// coming back shows it as it was left.
let slideshow: { profile: string; titles: unknown[]; index: number } | null = null;

/** keptSlides returns the profile's slideshow, null when there's none. */
export function keptSlides<T>(profile: string): { titles: T[]; index: number } | null {
  return slideshow && slideshow.profile === profile ? { titles: slideshow.titles as T[], index: slideshow.index } : null;
}

/** keepSlides keeps the slideshow, and which slide shows; its titles as
 * of when they were picked (at): not if the profile's home was dropped
 * since. */
export function keepSlides(profile: string, titles: unknown[], index: number, at = Date.now()) {
  if (at < droppedFor(profile)) return;
  slideshow = { profile, titles, index };
}

/** keepSlideIndex notes which slide of the kept slideshow shows (none
 * kept, or dropped: nothing). */
export function keepSlideIndex(profile: string, index: number) {
  if (slideshow?.profile === profile) slideshow.index = index;
}
