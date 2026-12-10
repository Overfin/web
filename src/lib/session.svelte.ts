// Who's here: the account, its active profile, and the libraries that
// profile sees (each profile its own, kids limits included).
import type { Category, Collection, Library, Me } from './sdk/overfin.js';
import { overfin, OverfinError } from './client';

export const session = $state<{
  me: Me | null; libraries: Library[]; categories: Category[]; librariesShown: boolean;
  collections: Collection[]; discovery: boolean; wishes: boolean; kidsNeedLimits: boolean;
  // Why the libraries, or the categories, couldn't be read (none: read):
  // their pages say so, rather than "not found".
  librariesError?: unknown; categoriesError?: unknown;
}>({
  me: null, libraries: [], categories: [], librariesShown: true, collections: [], discovery: false, wishes: false,
  kidsNeedLimits: false,
});

// The latest reads: only their answers apply (one asked before a profile
// switch, or a failure answered after a retry's success, doesn't).
let librariesRead: Promise<void> | undefined;
let librariesReads = 0;
let categoriesRead: Promise<void> | undefined;
let categoriesReads = 0;

/** loadLibraries reads the libraries the profile sees; failed, none, and
 * why (librariesError). One overtaken by a later read ends with it. */
export function loadLibraries(): Promise<void> {
  const n = ++librariesReads;
  const read: Promise<void> = (async () => {
    let libraries: Library[] = [];
    let error: unknown;
    try {
      libraries = await overfin.libraries();
    } catch (err) {
      error = err;
    }
    if (n !== librariesReads) return librariesRead;
    session.libraries = libraries;
    session.librariesError = error;
  })();
  librariesRead = read;
  return read;
}

/** loadCategories reads what the menu shows: the operator's categories,
 * whether the libraries show (a server before 0.6 has no categories, and
 * shows them), and the collections the profile has films of (none before
 * 0.7: the menu leaves them out). */
export function loadCategories(): Promise<void> {
  const n = ++categoriesReads;
  const read: Promise<void> = (async () => {
    let error: unknown;
    const [c, collections] = await Promise.all([
      // A server before 0.6 has none (not found); another failure is kept.
      overfin.categories().catch((err) => {
        if (!(err instanceof OverfinError && err.status === 404)) error = err;
        return { items: [], libraries: true };
      }),
      overfin.collections().catch(() => []),
    ]);
    if (n !== categoriesReads) return categoriesRead;
    session.categories = c.items;
    session.librariesShown = c.libraries || !c.items.length;
    session.collections = collections;
    session.categoriesError = error;
  })();
  categoriesRead = read;
  return read;
}

/** loadCollections reads the profile's collections again (the Collections
 * page). A menu read started meanwhile (another profile chosen) has the last
 * word: this answer may be the profile's before. */
export async function loadCollections(): Promise<void> {
  const n = categoriesReads;
  const all = await overfin.collections();
  if (n === categoriesReads) session.collections = all;
}

/** offersDiscovery says whether the server offers discovery (with TMDB):
 * /me says so; a server before 0.5 is asked. */
export async function offersDiscovery(): Promise<boolean> {
  if (session.me?.offers) return session.me.offers.discovery;
  return overfin.discover('trending', 'movie', { limit: 1 }).then(() => true, () => false);
}

/** offersWishes says whether the server offers wishlists: /me says so
 * (since 0.8; none before). */
export function offersWishes(): boolean {
  return !!session.me?.offers?.wishes;
}

/** kidsNeedLimits says, for the owner, whether a kids profile has no
 * limits yet (it shows nothing until they're chosen). */
export async function kidsNeedLimits(): Promise<boolean> {
  if (!session.me?.activeProfile?.owner) return false;
  return overfin.profiles().then((all) => all.some((p) => p.ageNeeded), () => false);
}

/** mayAddProfile says whether the active profile may add one to the
 * account's count of profiles: the owner, under the template's limit (0
 * is none). */
export function mayAddProfile(count: number): boolean {
  const me = session.me;
  if (!me?.activeProfile?.owner) return false;
  return !(me.limits?.maxProfiles > 0 && count >= me.limits.maxProfiles);
}

/** refresh reloads who's here, after a profile change. */
export async function refresh() {
  session.me = await overfin.me();
  await loadLibraries();
  await loadCategories();
  session.discovery = await offersDiscovery();
  session.wishes = offersWishes();
  session.kidsNeedLimits = await kidsNeedLimits();
}

const pickedKey = 'overfin-web-picked';

/** picked reports whether a profile was chosen in this tab. */
export function picked(): boolean {
  return sessionStorage.getItem(pickedKey) === '1';
}

export function setPicked(on: boolean) {
  if (on) sessionStorage.setItem(pickedKey, '1');
  else sessionStorage.removeItem(pickedKey);
}
