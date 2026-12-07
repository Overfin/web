// The site's CSS for engines without :where() and :is() (Chromium 79 to 87:
// webOS 6 and 7 TVs). Svelte scopes a component's selectors with
// :where(.svelte-hash), and such an engine drops a whole rule for one
// selector it doesn't know: the player's icons, among others, went
// unstyled (0 x 0) on a webOS 7 TV. The build writes a copy of each
// stylesheet (name.old-hash.css) with :where(.svelte-hash) as .svelte-hash and
// :not(:is(a, b)) as :not(a):not(b); olderStyles (older.ts) loads it in
// the stylesheet's place on those engines. Others never see it.
// Those engines also draw an outline square around rounded corners
// (Chromium follows them from 94): there, an outline is a ring drawn with
// box-shadow, which follows them, its offset a ring of the page's colour.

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

// ring draws a rule's outline (width px, solid, a colour that shows) as a
// box-shadow ring, its offset (0 or more) a ring of the page's colour
// between; any other outline stays as it is. A TV's light look takes every
// shadow away (html.tv *, app.css): the ring is !important, and the rule
// also holds for its selectors under html.tv, which outweigh that one.
// A focus rule taking the outline away takes the ring away the same way.
function ring(rule: string, selector: string, block: string): string {
  const list = selectors(selector);
  const withTV = (sels: string[]) => [...sels, ...sels.filter((sel) => !/^html\b/.test(sel)).map((sel) => `html.tv ${sel}`)].join(',');
  // A focus that takes the outline away (a card's, whose poster is ringed
  // instead) takes the ring away too, unless it draws a shadow of its own.
  if (/(^|;)outline:(none|0)(?=;|$)/.test(block) && selector.includes(':focus') && !block.includes('box-shadow')) {
    return `${withTV(list)}{${block};box-shadow:none!important}`;
  }
  const outline = /(^|;)outline:(\d*\.?\d+)px solid ([^;]+)/.exec(block);
  if (!outline || /^(transparent|#0000|#00000000)$/.test(outline[3].trim())) return rule;
  const offset = /(^|;)outline-offset:(-?\d*\.?\d+)(px)?(?=;|$)/.exec(block);
  const gap = offset ? Number(offset[2]) : 0;
  if (gap < 0) return rule;
  const width = Number(outline[2]);
  const shadow = gap > 0 ? `0 0 0 ${gap}px var(--bg),0 0 0 ${gap + width}px ${outline[3]}` : `0 0 0 ${width}px ${outline[3]}`;
  const declarations = block
    .replace(/(^|;)outline-offset:[^;]+/, '$1')
    .replace(/(^|;)outline:[^;]+/, `$1outline:none;box-shadow:${shadow}!important`)
    .replace(/;;+/g, ';')
    .replace(/^;|;$/g, '');
  return `${withTV(list)}{${declarations}}`;
}

// olderCSS is css as an engine without :where() and :is() reads it. Rules
// with :is() in other places, and :has(), stay as they are (dropped there).
export function olderCSS(css: string): string {
  return css
    .replace(/:where\((\.svelte-[a-z0-9]+)\)/g, '$1')
    .replace(/:not\(:is\(((?:[^()]|\([^()]*\))*)\)\)/g, (_, list: string) => selectors(list).map((s) => `:not(${s})`).join(''))
    .replace(/([^{}]+)\{([^{}]*)\}/g, ring);
}
