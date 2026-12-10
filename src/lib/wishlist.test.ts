import { describe, expect, it, vi } from 'vitest';

let answer: () => Promise<unknown> = async () => ({ items: [], on: true });
vi.mock('./client', () => ({ overfin: { wishlist: () => answer() }, explain: () => '' }));
vi.mock('./dialog.svelte', () => ({ notice: () => {} }));
vi.mock('./i18n.svelte', () => ({ t: (k: string) => k }));
vi.mock('./session.svelte', () => ({ session: { wishes: true, me: { activeProfile: { id: 'p1' } } } }));

const { loadWishes, wishes } = await import('./wishlist.svelte');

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
