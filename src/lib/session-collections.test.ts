import { describe, expect, it, vi } from 'vitest';

const collections: Array<(v: unknown) => void> = [];
vi.mock('./client', () => ({
  overfin: {
    libraries: async () => [],
    categories: async () => ({ items: [], libraries: true }),
    collections: () => new Promise((resolve) => collections.push(resolve)),
  },
  OverfinError: class extends Error { status = 0; },
}));

const { loadCategories, loadCollections, session } = await import('./session.svelte');

describe("the Collections page's read", () => {
  it("doesn't overwrite the menu's read for the profile chosen since", async () => {
    const page = loadCollections(); // the profile before
    const menu = loadCategories(); // another profile chosen
    collections[1]([{ id: 'now' }]);
    await menu;
    collections[0]([{ id: 'before' }]); // the old one, answered last
    await page;
    expect(session.collections).toEqual([{ id: 'now' }]);
  });

  it('is shown when nothing was asked since', async () => {
    collections.length = 0;
    const page = loadCollections();
    collections[0]([{ id: 'one' }]);
    await page;
    expect(session.collections).toEqual([{ id: 'one' }]);
  });
});
