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
  // A page with the site's stylesheet and the server's theme.
  const page = (where: boolean) => {
    const links = ['/assets/index-ab.css', '/api/v1/theme.css'].map((href) => {
      const attrs: Record<string, string> = { href };
      return { getAttribute: (n: string) => attrs[n] ?? null, setAttribute: (n: string, v: string) => (attrs[n] = v) };
    });
    g.CSS = { supports: (s: string) => where && s === 'selector(:where(a))' };
    g.document = { querySelectorAll: (sel: string) => (sel.includes('/assets/') ? links.slice(0, 1) : links) };
    return () => links.map((l) => l.getAttribute('href'));
  };

  it("puts the copy in the stylesheet's place where :where() is unknown", () => {
    const hrefs = page(false);
    olderStyles();
    expect(hrefs()).toEqual(['/assets/index-ab.old.css', '/api/v1/theme.css']);
    olderStyles();
    expect(hrefs()).toEqual(['/assets/index-ab.old.css', '/api/v1/theme.css']);
  });

  it('changes nothing where it is known', () => {
    const hrefs = page(true);
    olderStyles();
    expect(hrefs()).toEqual(['/assets/index-ab.css', '/api/v1/theme.css']);
  });
});
