// What a page holds, as a class of the page (<html>), for the rules that
// depend on it: `use:pageClass={'has-slides'}` marks it while the element
// is there (several at once count as one). :has() would say it, but
// engines older than Chromium 105 (webOS TVs, Fire TV's and older Android
// WebViews) drop every rule using it.
const there = new Map<string, number>();

export function pageClass(_node: Element, name: string) {
  const root = document.documentElement;
  there.set(name, (there.get(name) ?? 0) + 1);
  root.classList.add(name);
  return {
    destroy() {
      const n = (there.get(name) ?? 1) - 1;
      if (n > 0) {
        there.set(name, n);
        return;
      }
      there.delete(name);
      root.classList.remove(name);
    },
  };
}
