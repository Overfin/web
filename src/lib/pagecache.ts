// Pages' answers, kept for the open tab so going back, or opening a title
// whose card was hovered, shows at once. A kept answer is used as it is
// for a few minutes; older, it's shown at once and read again in the
// background for next time. After a playback or a mark (pagesChanged),
// kept answers are read again before they show: a title page coming back
// from the player says where it stopped. Each profile its own; nothing is
// kept beyond the tab.

/** fresh is how long a kept answer is used as it is. */
const fresh = 5 * 60_000;
/** stuck is how long a background read is waited for before another
 * goes: requests have no time limit, and one that never answers mustn't
 * hold the answer old for good. */
const stuck = 30_000;
/** most is how many answers are kept; the least recently used go first. */
const most = 40;

interface Entry {
  at: number;
  value: Promise<unknown>;
  done: boolean;
  /** refreshing: when a read again in the background left, on its way
   * still (0: none). */
  refreshing?: number;
}

const entries = new Map<string, Entry>();
let changedAt = 0;
// Counts forgetPages(): a read in the background from before keeps nothing.
let generation = 0;

function keep(key: string, value: Promise<unknown>, at = Date.now()) {
  const entry: Entry = { at, value, done: false };
  entries.delete(key);
  entries.set(key, entry);
  value.then(() => (entry.done = true), () => entries.get(key) === entry && entries.delete(key));
  while (entries.size > most) entries.delete(entries.keys().next().value!);
}

/** cached answers read() for key: kept when fresh; kept and read again in
 * the background when old; read now when something changed since, or when
 * there's none. */
export function cached<T>(key: string, read: () => Promise<T>): Promise<T> {
  const entry = entries.get(key);
  // One asked before a change is read again, on its way still or not.
  if (entry && entry.at >= changedAt) {
    entries.delete(key);
    entries.set(key, entry); // the most recently used
    if (!entry.done || Date.now() - entry.at <= fresh) return entry.value as Promise<T>;
    // Once at a time: a page asking again meanwhile gets the old answer.
    if (entry.refreshing && Date.now() - entry.refreshing < stuck) return entry.value as Promise<T>;
    entry.refreshing = Date.now();
    // Kept as of when it was asked: a change meanwhile makes it old.
    const at = Date.now();
    const gen = generation;
    read().then(
      // Only over the answer it was to replace: one that answered after a
      // later read (gone past stuck) is older than that one's.
      (value) => gen === generation && entries.get(key) === entry && keep(key, Promise.resolve(value), at),
      () => (entry.refreshing = 0),
    );
    return entry.value as Promise<T>;
  }
  const value = read();
  keep(key, value);
  return value;
}

/** prefetch reads key ahead, to show it at once when it's opened. */
export function prefetch<T>(key: string, read: () => Promise<T>) {
  cached(key, read).catch(() => {});
}

/** pagesChanged says something pages show changed: every kept answer is
 * read again the next time it's shown. */
export function pagesChanged() {
  changedAt = Date.now();
}

/** forgetPages drops every kept answer and list (another profile chosen):
 * nothing read before shows again. */
export function forgetPages() {
  generation++;
  entries.clear();
  lists.clear();
  changedAt = Date.now();
}

// Lists (a library's, a category's) as far as they were scrolled, kept the
// same way: used as they are while fresh and nothing changed, else read
// again from the start.
const lists = new Map<string, { at: number; state: unknown }>();

/** keptList returns a list's kept state, null when there's none or it's
 * old. */
export function keptList<T>(key: string): T | null {
  const entry = lists.get(key);
  if (!entry) return null;
  if (Date.now() - entry.at > fresh || entry.at < changedAt) {
    lists.delete(key);
    return null;
  }
  return entry.state as T;
}

/** forgetList drops a list's kept state: read again from the start. */
export function forgetList(key: string) {
  lists.delete(key);
}

/** keepList keeps a list's state (what it read, and how to read on); a new
 * one as of when its first page was asked (at), so a change meanwhile
 * makes it old. */
export function keepList(key: string, state: unknown, asked = Date.now()) {
  const at = lists.get(key)?.at ?? asked;
  lists.delete(key);
  lists.set(key, { at, state });
  while (lists.size > 10) lists.delete(lists.keys().next().value!);
}
