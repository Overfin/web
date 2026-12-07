import { describe, expect, it } from 'vitest';
import { pageClass } from './pageclass';

describe('page classes', () => {
  it('mark the page while one of their elements is there', () => {
    const classes = new Set<string>();
    const root = { classList: { add: (c: string) => classes.add(c), remove: (c: string) => classes.delete(c), contains: (c: string) => classes.has(c) } };
    (globalThis as any).document = { documentElement: root };
    const a = pageClass({} as Element, 'has-x');
    const b = pageClass({} as Element, 'has-x');
    expect(root.classList.contains('has-x')).toBe(true);
    a.destroy();
    expect(root.classList.contains('has-x')).toBe(true);
    b.destroy();
    expect(root.classList.contains('has-x')).toBe(false);
    delete (globalThis as any).document;
  });

  // Older engines drop a rule using :has() whole: page classes instead.
  it('stand in for :has() in every stylesheet', () => {
    // Node's own (this project has no types for it); stylesheets read
    // through Vite come out empty in tests.
    const fs = (globalThis as any).process.getBuiltinModule('node:fs');
    const files = (fs.readdirSync('src', { recursive: true }) as string[]).filter((f) => /\.(css|svelte)$/.test(f));
    expect(files).toContain('app.css');
    const using = files.filter((f) => fs.readFileSync('src/' + f, 'utf8').includes(':has('));
    expect(using).toEqual([]);
  });
});
