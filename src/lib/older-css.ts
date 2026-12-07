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
// And Chromium 79 to 83 (webOS 6) leave gap out between flex items (a
// grid's they have): words ran together, the menu's "HomeDiscover". There,
// a flex box's gap is a margin after each of its items but the last.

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

// A value split on its top-level spaces ("1rem calc(2px + 1em)").
function words(value: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let word = '';
  for (const c of value.trim()) {
    if (c === '(') depth++;
    else if (c === ')') depth--;
    if (c === ' ' && depth === 0) {
      if (word) out.push(word);
      word = '';
    } else word += c;
  }
  if (word) out.push(word);
  return out;
}

// A block's declarations, by property, the last of each.
function declarations(block: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const d of block.split(';')) {
    const colon = d.indexOf(':');
    if (colon > 0) out.set(d.slice(0, colon).trim(), d.slice(colon + 1).trim());
  }
  return out;
}

// A stylesheet's rules, each with the at-rules it is in ('' at the top),
// and where its text is.
type Rule = { context: string; selector: string; block: string; start: number; end: number };
function rules(css: string): Rule[] {
  const out: Rule[] = [];
  const contexts: string[] = [];
  let from = 0;
  for (let i = 0; i < css.length; i++) {
    if (css[i] === '{') {
      const prelude = css.slice(from, i).trim();
      if (prelude.startsWith('@')) {
        contexts.push(prelude);
        from = i + 1;
        continue;
      }
      const close = css.indexOf('}', i);
      out.push({ context: contexts.join(' '), selector: prelude, block: css.slice(i + 1, close), start: from, end: close + 1 });
      i = close;
      from = close + 1;
    } else if (css[i] === '}') {
      contexts.pop();
      from = i + 1;
    }
  }
  return out;
}

const layoutProps = ['display', 'flex-direction', 'flex-wrap', 'flex-flow'];
// A box's properties that tell it is a grid, or columns of text (whose
// column-gap is theirs).
const notFlex = /^(grid-template|grid-auto|columns$|column-count$|column-width$)/;

// flexGaps writes each flex box's gap as margins between its items. Whether
// a selector is a flex box, which way and whether it wraps comes from its
// rules at the top level, then from those in the same at-rule (a narrow
// screen's): a rule with only a gap (a narrow screen's smaller one) is
// written the way its box lays out there. A box none of whose rules says
// how it lays out (styled as another selector too: .notice.address, a
// .notice) is a flex row, unless they show it is a grid or has columns. Items get a margin after them,
// right or below, but the last element: an item's own margin on its
// left (auto, pushing it aside) stays. Bare text is an item too, which
// takes no margin: an icon's label after it is spaced when the icon has
// a sibling element, not when it is the box's only one (a button's ▶ and
// its words; CSS can't tell it from a round button's lone icon). A box
// that wraps gets the row gap below each item.
function flexGaps(css: string): string {
  const all = rules(css);
  const layout = (selector: string, context: string) => {
    const out = new Map<string, string>();
    let other = false;
    for (const r of all) {
      if ((r.context === '' || r.context === context) && selectors(r.selector).includes(selector)) {
        for (const [p, v] of declarations(r.block)) {
          if (layoutProps.includes(p)) out.set(p, v);
          if (notFlex.test(p)) other = true;
        }
      }
    }
    const flow = words(out.get('flex-flow') ?? '');
    const display = out.get('display');
    return {
      flex: display === undefined ? !other : /^(inline-)?flex$/.test(display),
      column: (out.get('flex-direction') ?? flow.find((w) => w.includes('row') || w.includes('column')) ?? '').startsWith('column'),
      reverse: (out.get('flex-direction') ?? flow.join(' ')).includes('reverse'),
      wrap: /(^| )wrap/.test(out.get('flex-wrap') ?? flow.join(' ')),
    };
  };
  let out = '';
  let at = 0;
  for (const r of all) {
    let block = r.block;
    let after = '';
    const d = declarations(block);
    if (d.has('gap') || d.has('row-gap') || d.has('column-gap')) {
      const list = selectors(r.selector);
      const boxes = list.map((sel) => layout(sel, r.context));
      if (boxes.every((b) => b.flex) && boxes.every((b) => JSON.stringify(b) === JSON.stringify(boxes[0]))) {
        const box = boxes[0];
        const gap = words(d.get('gap') ?? '');
        const row = d.get('row-gap') ?? gap[0] ?? '0';
        const column = d.get('column-gap') ?? gap[1] ?? gap[0] ?? '0';
        block = block.replace(/(^|;)\s*(row-|column-)?gap:[^;]*/g, '$1').replace(/;;+/g, ';').replace(/^;|;$/g, '');
        const side = box.column ? (box.reverse ? 'top' : 'bottom') : box.reverse ? 'left' : 'right';
        after += `${list.map((sel) => `${sel}>:not(:last-child)`).join(',')}{margin-${side}:${box.column ? row : column}}`;
        if (box.wrap && !box.column) after += `${list.map((sel) => `${sel}>*`).join(',')}{margin-bottom:${row}}`;
      }
    }
    if (block !== r.block || after) {
      out += css.slice(at, r.start) + `${r.selector}{${block}}${after}`;
      at = r.end;
    }
  }
  return out + css.slice(at);
}

// olderCSS is css as an engine without :where() and :is() reads it. Rules
// with :is() in other places, and :has(), stay as they are (dropped there).
export function olderCSS(css: string): string {
  return flexGaps(css)
    .replace(/:where\((\.svelte-[a-z0-9]+)\)/g, '$1')
    .replace(/:not\(:is\(((?:[^()]|\([^()]*\))*)\)\)/g, (_, list: string) => selectors(list).map((s) => `:not(${s})`).join(''))
    .replace(/([^{}]+)\{([^{}]*)\}/g, ring);
}
