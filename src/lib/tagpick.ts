// Finding tags to hide from a profile: the library has hundreds (TMDB's
// keywords), so the picker lists only those matching what's typed.

/** sameTag compares tags as the server does: case aside. */
export function sameTag(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

/** matchingTags are the tags holding the words typed, not already hidden:
 * those starting with them first, then the others, each alphabetically;
 * at most limit, with how many matched in all. Nothing typed, none. */
export function matchingTags(tags: string[], hidden: string[], typed: string, limit = 12): { shown: string[]; total: number } {
  const q = typed.trim().toLowerCase();
  if (!q) return { shown: [], total: 0 };
  const starts: string[] = [];
  const holds: string[] = [];
  for (const tag of tags) {
    const l = tag.toLowerCase();
    if (!l.includes(q) || hidden.some((h) => sameTag(h, tag))) continue;
    (l.startsWith(q) ? starts : holds).push(tag);
  }
  const byName = (a: string, b: string) => a.localeCompare(b);
  const all = [...starts.sort(byName), ...holds.sort(byName)];
  return { shown: all.slice(0, limit), total: all.length };
}
