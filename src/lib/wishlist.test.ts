import { describe, expect, it, vi } from 'vitest';

let answer: () => Promise<unknown> = async () => ({ items: [], on: true });
vi.mock('./client', () => ({ overfin: { wishlist: () => answer() }, explain: () => '' }));
vi.mock('./dialog.svelte', () => ({ notice: () => {} }));
vi.mock('./i18n.svelte', () => ({ t: (k: string) => k }));
vi.mock('./session.svelte', () => ({ session: { wishes: true, me: { activeProfile: { id: 'p1' } } } }));

const { loadWishes, toggleWish, wishes } = await import('./wishlist.svelte');

describe('the wishlist read again', () => {
  it("keeps the profile's marks when that read fails", async () => {
    answer = async () => ({ items: [{ title: { id: 'a' } }], on: true });
    await loadWishes();
    expect(wishes.ids).toEqual({ a: true });
    answer = async () => { throw new Error('down'); };
    await loadWishes(true);
    expect(wishes.ids).toEqual({ a: true });
    expect(wishes.loaded).toBe(true);
  });
});

describe('a wish made while the list is being read', () => {
  it('keeps its mark when the read, sent before it, answers', async () => {
    let release: (v: unknown) => void = () => {};
    answer = () => new Promise((r) => (release = r));
    const client = await import('./client');
    Object.assign(client.overfin, { addToWishlist: async () => {}, removeFromWishlist: async () => {} });
    wishes.ids = { gone: true };
    const reading = loadWishes(true);
    await toggleWish({ id: 'x', kind: 'movie' } as never);
    await toggleWish({ id: 'gone', kind: 'movie' } as never);
    release({ items: [{ title: { id: 'gone' } }, { title: { id: 'y' } }], on: true });
    await reading;
    expect(wishes.ids).toEqual({ x: true, y: true });
  });
});
