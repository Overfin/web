// Title pages through the page cache: the title, a season's page, the
// similar titles, each kept per profile.
import type { Title, TitleSummary } from './sdk/overfin.js';
import { preload, screenWidth, sized, sizes } from './images';
import { overfin } from './client';
import { cached, prefetch } from './pagecache';
import { readAheadPaused } from './readahead';
import { session } from './session.svelte';
import { onTV } from './tv';

const who = () => session.me?.activeProfile?.id ?? '';

// An episode is kept by TMDB's ID of it alone, whichever ID asks: its
// address names it so, and lists by its whole ID (series and episode).
const keyOf = (id: string) => id.replace(/^title_series_tmdb_\d+_e(\d+)$/, 'title_episode_tmdb_$1');

/** titleOf is a title's page (a season's too). */
export function titleOf(id: string): Promise<Title> {
  return cached(`${who()}:title:${keyOf(id)}`, () => overfin.title(id));
}

/** similarOf is the titles like this one. */
export function similarOf(id: string): Promise<TitleSummary[]> {
  return cached(`${who()}:similar:${id}`, () => overfin.similar(id));
}

// The pictures already asked for, so each is only asked once.
const pictured = new Set<string>();

/** forgetPictured forgets which pictures were asked for (another profile
 * chosen). */
export function forgetPictured() {
  pictured.clear();
}

/** prefetchTitle reads a title's page ahead, for its card's link (or an
 * episode's neighbours), and the pictures its top shows (the browser keeps
 * them for the page). */
export function prefetchTitle(id: string) {
  // A cursor passing over cards would keep a TV busy; never while a
  // video plays, nor when the browser asks to save data (readahead).
  if (onTV || readAheadPaused()) return;
  prefetch(`${who()}:similar:${id}`, () => overfin.similar(id));
  if (pictured.has(id)) {
    prefetch(`${who()}:title:${keyOf(id)}`, () => overfin.title(id));
    return;
  }
  pictured.add(id);
  titleOf(id).then((title) => {
    const backdrop = title.images?.backdrops?.[0] ?? (title.kind === 'episode' ? title.images?.primary : undefined);
    // As its page shows them: the background for this screen's width, the
    // poster and the logo at the sizes the browser takes for them.
    if (backdrop) new Image().src = sized(backdrop, 'backdrop', screenWidth());
    if (title.kind !== 'episode') preload(title.images?.primary, 'poster', sizes.heroPoster);
    else preload(title.images?.primary, 'still', sizes.heroStill);
    preload(title.images?.logo, 'logo', sizes.logo);
  }, () => pictured.delete(id));
}
