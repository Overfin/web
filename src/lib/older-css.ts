// The site's CSS for engines without :where() and :is() (Chromium 79 to 87:
// webOS 6 and 7 TVs). Svelte scopes a component's selectors with
// :where(.svelte-hash), and such an engine drops a whole rule for one
// selector it doesn't know: the player's icons, among others, went
// unstyled (0 x 0) on a webOS 7 TV. The build writes a copy of each
// stylesheet (name.old.css) with :where(.svelte-hash) as .svelte-hash and
// :not(:is(a, b)) as :not(a):not(b); olderStyles (older.ts) loads it in
// the stylesheet's place on those engines. Others never see it.

// The copy's name beside a stylesheet's.
export const oldSuffix = '.old.css';

// A top-level selector list split on its commas.
function selectors(list: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < list.length; i++) {
    const c = list[i];
    if (c === '(') depth++;
    else if (c === ')') depth--;
    else if (c === ',' && depth === 0) {
      out.push(list.slice(start, i).trim());
      start = i + 1;
    }
  }
  out.push(list.slice(start).trim());
  return out;
}

// olderCSS is css as an engine without :where() and :is() reads it. Rules
// with :is() in other places, and :has(), stay as they are (dropped there).
export function olderCSS(css: string): string {
  return css
    .replace(/:where\((\.svelte-[a-z0-9]+)\)/g, '$1')
    .replace(/:not\(:is\(((?:[^()]|\([^()]*\))*)\)\)/g, (_, list: string) => selectors(list).map((s) => `:not(${s})`).join(''));
}
