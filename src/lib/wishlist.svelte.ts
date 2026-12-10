// The profile's wishlist, as the pages show it: which titles are on it
// (loaded once, kept up to date here), putting one on or taking it off.
import type { TitleSummary } from './sdk/overfin.js';
import { explain, overfin } from './client';
import { notice } from './dialog.svelte';
import { t } from './i18n.svelte';
import { session } from './session.svelte';

export const wishes = $state<{ ids: Record<string, true>; loaded: boolean; on: boolean }>({ ids: {}, loaded: false, on: true });

let loading: Promise<void> | null = null;
// The wishes made or taken back here, in order: a read sent before one
// answers with the list from before it, which they're put back over.
let edits: { id: string; on: boolean }[] = [];
// The profile they were read for: another one reads its own.
let loadedFor = '';
// Counts forgetWishes: a wish answered after another profile was chosen
// isn't shown on that one's.
let generation = 0;

/** loadWishes reads which titles are on the active profile's wishlist,
 * once per profile (again with fresh). */
export function loadWishes(fresh = false): Promise<void> {
  const profile = session.me?.activeProfile?.id ?? '';
  if (!session.wishes || !profile) return Promise.resolve();
  if (loading && loadedFor === profile && !fresh) return loading;
  // Another profile's: forgotten at once. The same profile's read again
  // keeps what it had until the answer (a failure then leaves it as it was).
  if (loadedFor !== profile) {
    wishes.ids = {};
    wishes.loaded = false; // the previous profile's no longer
    wishes.on = true;
  }
  loadedFor = profile;
  const from = edits.length;
  const reading: Promise<void> = overfin.wishlist().then((w) => {
    if (loading !== reading) return; // forgotten, or read again, since
    const ids: Record<string, true> = Object.fromEntries(w.items.map((i) => [i.title.id, true as const]));
    for (const e of edits.slice(from)) {
      if (e.on) ids[e.id] = true;
      else delete ids[e.id];
    }
    edits = [];
    wishes.ids = ids;
    wishes.on = w.on;
    wishes.loaded = true;
  }, () => {
    // Failed: the next page asks again, rather than keep the failure.
    if (loading === reading) loading = null;
  });
  loading = reading;
  return loading;
}

/** forgetWishes forgets the wishlist read (another profile chosen): the
 * next page reads the new profile's. */
export function forgetWishes() {
  generation++;
  loading = null;
  loadedFor = '';
  edits = [];
  wishes.ids = {};
  wishes.loaded = false;
  wishes.on = true;
}

/** wishable says whether x can go on the wishlist: offered, and a film
 * not here, a season not here whole, or a series with such seasons
 * (seasons): never an episode. */
export function wishable(x: TitleSummary, seasons?: TitleSummary[]): boolean {
  // Off for this profile (its owner's choice): nothing offered.
  if (!session.wishes || (wishes.loaded && !wishes.on) || x.availability === 'available') return false;
  switch (x.kind) {
    case 'movie':
      return !x.playable;
    case 'season':
      return true;
    case 'series':
      return wishableSeasons(seasons ?? []).length > 0;
  }
  return false;
}

/** wishableSeasons are a series' seasons a wish for it adds: out now
 * (specials aside) and not here whole. */
export function wishableSeasons(seasons: TitleSummary[]): TitleSummary[] {
  const today = new Date().toISOString().slice(0, 10);
  return seasons.filter((s) => (s.seasonNumber ?? 0) > 0 && !!s.airDate && s.airDate <= today && s.availability !== 'available');
}

/** seriesWished says whether all of a series' seasons a wish adds are on
 * the wishlist. */
export function seriesWished(seasons: TitleSummary[]): boolean {
  const all = wishableSeasons(seasons);
  return all.length > 0 && all.every((s) => wishes.ids[s.id]);
}

/** toggleSeries puts a series' seasons on the wishlist, or takes them all
 * off. */
export async function toggleSeries(series: TitleSummary, seasons: TitleSummary[]): Promise<void> {
  const gen = generation;
  const on = seriesWished(seasons);
  try {
    if (on) await overfin.removeFromWishlist(series.id);
    else await overfin.addToWishlist(series.id);
    // Shown at once, as toggleWish does: a reread that fails (or answers
    // with the list from before) doesn't undo it.
    if (gen === generation) {
      for (const s of wishableSeasons(seasons)) {
        if (on) delete wishes.ids[s.id];
        else wishes.ids[s.id] = true;
        if (loading) edits.push({ id: s.id, on: !on });
      }
    }
  } catch (err) {
    await notice(explain(err));
  }
  if (gen === generation) await loadWishes(true);
}

/** toggleWish puts x on the wishlist, or takes it off; the person is told
 * when that fails. */
export async function toggleWish(x: TitleSummary): Promise<void> {
  const gen = generation;
  const on = !!wishes.ids[x.id];
  try {
    if (on) await overfin.removeFromWishlist(x.id);
    else await overfin.addToWishlist(x.id);
    if (gen !== generation) return; // another profile's now
    if (on) delete wishes.ids[x.id];
    else wishes.ids[x.id] = true;
    if (loading) edits.push({ id: x.id, on: !on });
  } catch (err) {
    await notice(explain(err));
  }
}

/** tellArrived says, once, which wished titles arrived since the profile
 * was last told (they're on its watchlist now), unless it's on the
 * wishlist page, which lists them itself. */
export async function tellArrived(onWishlistPage: boolean): Promise<void> {
  if (!session.wishes || onWishlistPage) return;
  const w = await overfin.wishlist().catch(() => null);
  if (!w?.arrived.length) return;
  await overfin.wishesSeen().catch(() => {});
  await notice(w.arrived.length === 1 ? t('wish.arrivedNotice', { name: w.arrived[0].name })
    : t('wish.arrivedManyNotice', { count: w.arrived.length }));
}
