import { describe, expect, it, vi } from 'vitest';

let answer: () => Promise<unknown> = async () => ({ items: [], on: true });
const api: Record<string, unknown> = { wishlist: () => answer() };
vi.mock('./client', () => ({ overfin: api, explain: () => '' }));
vi.mock('./dialog.svelte', () => ({ notice: () => {} }));
vi.mock('./i18n.svelte', () => ({ t: (k: string) => k }));
const session = { wishes: true, me: { activeProfile: { id: 'p1' } } };
vi.mock('./session.svelte', () => ({ session }));

const { loadWishes, toggleWish, toggleSeries, forgetWishes, seriesWished, wishes } = await import('./wishlist.svelte');

describe('wishes answered late', () => {
  it("a wish answered after another profile is chosen isn't shown on that one's", async () => {
    await loadWishes();
    let release: () => void = () => {};
    api.addToWishlist = () => new Promise<void>((r) => (release = r));
    const t = toggleWish({ id: 'adultfilm', kind: 'movie' } as never);
    // profile switch: forgetTabState
    forgetWishes();
    session.me.activeProfile.id = 'kids';
    answer = async () => ({ items: [], on: true });
    await loadWishes();
    release();
    await t;
    expect(wishes.ids).toEqual({});
  });

  it('a series wished shows at once, its reread failing', async () => {
    session.me.activeProfile.id = 'p2';
    forgetWishes();
    answer = async () => ({ items: [], on: true });
    await loadWishes();
    api.addToWishlist = async () => {};
    answer = async () => { throw new Error('blip'); };
    const seasons = [{ id: 's1', kind: 'season', seasonNumber: 1, airDate: '2000-01-01', availability: 'missing' }] as never[];
    await toggleSeries({ id: 'ser', kind: 'series' } as never, seasons);
    expect(seriesWished(seasons)).toBe(true);
  });
});
