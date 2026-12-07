import { afterEach, describe, expect, it } from 'vitest';
import { olderCSS } from './older-css';
import { olderStyles } from './older';

describe('the CSS for engines without :where()', () => {
  it("takes Svelte's scoping out of :where()", () => {
    expect(olderCSS('.icon.svelte-15x63vr svg:where(.svelte-15x63vr){width:100%}'))
      .toBe('.icon.svelte-15x63vr svg.svelte-15x63vr{width:100%}');
    expect(olderCSS('.idle.svelte-a1 .controls:where(.svelte-a1){opacity:0}.x:where(.svelte-a1) b:where(.svelte-a1){}'))
      .toBe('.idle.svelte-a1 .controls.svelte-a1{opacity:0}.x.svelte-a1 b.svelte-a1{}');
  });

  it('writes :not(:is(a, b)) as :not(a):not(b), parentheses inside too', () => {
    expect(olderCSS('.p>:where(.svelte-q):not(:is(.video,.pictures, .captions)){display:none}'))
      .toBe('.p>.svelte-q:not(.video):not(.pictures):not(.captions){display:none}');
    expect(olderCSS('.b:not(:is(:lang(ar),:lang(he))){left:0}')).toBe('.b:not(:lang(ar)):not(:lang(he)){left:0}');
  });

  it('draws outlines as rings, which follow rounded corners there, the offset a ring of the page colour', () => {
    expect(olderCSS(':focus-visible{outline:3px solid var(--accent);outline-offset:2px}'))
      .toBe(':focus-visible,html.tv :focus-visible{outline:none;box-shadow:0 0 0 2px var(--bg),0 0 0 5px var(--accent)!important}');
    expect(olderCSS('@media (hover:none){.card:focus-visible .poster{outline:3px solid var(--accent);transform:none}}'))
      .toBe('@media (hover:none){.card:focus-visible .poster,html.tv .card:focus-visible .poster{outline:none;box-shadow:0 0 0 3px var(--accent)!important;transform:none}}');
    expect(olderCSS('.a{outline-offset:3px;outline:2px solid red}')).toBe('.a,html.tv .a{outline:none;box-shadow:0 0 0 3px var(--bg),0 0 0 5px red!important}');
  });

  it("outweighs a TV's light look, which takes every shadow away", () => {
    expect(olderCSS('html.tv .card:hover .poster{transform:none;outline:3px solid var(--accent)}.p:focus-visible .avatar,.q{outline:3px solid red}'))
      .toBe('html.tv .card:hover .poster{transform:none;outline:none;box-shadow:0 0 0 3px var(--accent)!important}.p:focus-visible .avatar,.q,html.tv .p:focus-visible .avatar,html.tv .q{outline:none;box-shadow:0 0 0 3px red!important}');
  });

  it('takes the ring away where a focus takes the outline away (a card, its poster ringed instead), not where it draws its own shadow', () => {
    expect(olderCSS('.card:focus-visible{outline:none}')).toBe('.card:focus-visible,html.tv .card:focus-visible{outline:none;box-shadow:none!important}');
    const own = 'input:focus{box-shadow:0 0 0 3px red;outline:none}';
    expect(olderCSS(own)).toBe(own);
    expect(olderCSS('.x{outline:none}')).toBe('.x{outline:none}');
  });

  it('leaves outlines it cannot draw so: unseen, inside, or in parts', () => {
    for (const css of ['.s{outline-offset:2px;outline:2px solid #0000}', '.n{outline:2px solid red;outline-offset:-2px}',
      '.c{outline-color:var(--accent)}', '.o{outline-offset:0}', '.x{outline:none}', '.y:hover{outline:0}']) expect(olderCSS(css)).toBe(css);
  });

  it("writes a flex box's gap as a margin after each item but the last, right in a row, below in a column", () => {
    expect(olderCSS('.meta{display:flex;gap:.6rem;align-items:center}'))
      .toBe('.meta{display:flex;align-items:center}.meta>:not(:last-child){margin-right:.6rem}');
    expect(olderCSS('.a,.b{display:inline-flex;flex-direction:column;row-gap:1rem}'))
      .toBe('.a,.b{display:inline-flex;flex-direction:column}.a>:not(:last-child),.b>:not(:last-child){margin-bottom:1rem}');
    expect(olderCSS('.r{display:flex;flex-flow:row-reverse;gap:2px}')).toBe('.r{display:flex;flex-flow:row-reverse}.r>:not(:last-child){margin-left:2px}');
    expect(olderCSS('.g{gap:calc(1rem + 2px) 3px;display:flex}')).toBe('.g{display:flex}.g>:not(:last-child){margin-right:3px}');
  });

  it('gives the items of a box that wraps the row gap below each', () => {
    expect(olderCSS('.tags{display:flex;flex-wrap:wrap;gap:.5rem 1rem}'))
      .toBe('.tags{display:flex;flex-wrap:wrap}.tags>:not(:last-child){margin-right:1rem}.tags>*{margin-bottom:.5rem}');
  });

  it("writes a gap alone the way its box lays out: the top level's, then its own at-rule's", () => {
    const css = '.t{display:flex;gap:1rem}@media (max-width:600px){.t{gap:.5rem}.h{flex-direction:column;gap:2px}}.h{display:flex;gap:4px}';
    expect(olderCSS(css)).toBe('.t{display:flex}.t>:not(:last-child){margin-right:1rem}'
      + '@media (max-width:600px){.t{}.t>:not(:last-child){margin-right:.5rem}.h{flex-direction:column}.h>:not(:last-child){margin-bottom:2px}}'
      + '.h{display:flex}.h>:not(:last-child){margin-right:4px}');
  });

  it("takes a box none of whose rules says how it lays out for a flex row (styled as another selector too)", () => {
    expect(olderCSS('.notice.address{flex-wrap:nowrap;gap:.75rem 1rem}')).toBe('.notice.address{flex-wrap:nowrap}.notice.address>:not(:last-child){margin-right:1rem}');
    expect(olderCSS('.menu .who{border:none;gap:.6rem}')).toBe('.menu .who{border:none}.menu .who>:not(:last-child){margin-right:.6rem}');
  });

  it("leaves a grid's gap, columns', and a list of boxes laid out otherwise", () => {
    for (const css of ['.g{display:grid;gap:1rem}', 'header{grid-template-columns:auto 1fr;gap:0 .6rem}', '.c{columns:2;column-gap:1rem}',
      '.m,.f{gap:1rem}.m{display:block}.f{display:flex}', '.b{display:block;gap:1rem}']) expect(olderCSS(css)).toBe(css);
  });

  it('leaves the rest as it is', () => {
    const css = 'html:has(.slides) .x:after{background:none}.y:is(:lang(ar),:lang(he)){right:0}:where(.other){}';
    expect(olderCSS(css)).toBe(css);
  });
});

describe('loading it', () => {
  const g = globalThis as any;
  const own = { CSS: g.CSS, document: g.document };
  afterEach(() => {
    g.CSS = own.CSS;
    g.document = own.document;
  });
  // A page with the site's stylesheet, which names its copy, and the server's theme.
  const page = (where: boolean) => {
    const sheets: Record<string, string>[] = [{ href: '/assets/index-ab.css', 'data-old': '/assets/index-ab.old-Xy12.css' }, { href: '/api/v1/theme.css' }];
    const links = sheets.map((attrs) => ({
      getAttribute: (n: string) => attrs[n] ?? null,
      setAttribute: (n: string, v: string) => (attrs[n] = v),
    }));
    g.CSS = { supports: (s: string) => where && s === 'selector(:where(a))' };
    g.document = { querySelectorAll: (sel: string) => (sel.includes('[data-old]') ? links.filter((l) => l.getAttribute('data-old')) : links) };
    return () => links.map((l) => l.getAttribute('href'));
  };

  it("puts the copy in the stylesheet's place where :where() is unknown", () => {
    const hrefs = page(false);
    olderStyles();
    expect(hrefs()).toEqual(['/assets/index-ab.old-Xy12.css', '/api/v1/theme.css']);
    olderStyles();
    expect(hrefs()).toEqual(['/assets/index-ab.old-Xy12.css', '/api/v1/theme.css']);
  });

  it('changes nothing where it is known', () => {
    const hrefs = page(true);
    olderStyles();
    expect(hrefs()).toEqual(['/assets/index-ab.css', '/api/v1/theme.css']);
  });
});
