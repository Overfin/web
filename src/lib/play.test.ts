import { describe, expect, it, vi } from 'vitest';

const went: [string, string][] = [];
let depth = 0;
vi.mock('./router.svelte', () => ({
  go: (p: string) => went.push(['go', p]), replace: (p: string) => went.push(['replace', p]), canGoBack: () => depth > 0,
}));
vi.mock('./paths', () => ({ playPath: (id: string) => `/play/${id}`, titlePath: (id: string) => `/title/${id}` }));
const { atEnd, leavePlayer, play, playInstead, takeStart } = await import('./play');

describe('where the next playback starts', () => {
  it('is the chosen start, taken once', () => {
    play('m1', 60_000);
    expect(went.at(-1)).toEqual(['go', '/play/m1']);
    expect(takeStart()).toBe(60_000);
    expect(takeStart()).toBeUndefined();
  });

  it('is none when nothing was chosen (resume where the profile left off)', () => {
    play('m1', 5);
    play('m2');
    expect(takeStart()).toBeUndefined();
  });

  it("replaces the player's place for the next episode, from 0 too", () => {
    playInstead('e2', 0);
    expect(went.at(-1)).toEqual(['replace', '/play/e2']);
    expect(takeStart()).toBe(0);
  });
});

describe('the end of a playback', () => {
  it('plays the next episode, unless cancelled', () => {
    expect(atEnd(true, false)).toBe('next');
    expect(atEnd(true, true)).toBe('leave');
  });

  it('leaves the player after a film or a last episode', () => {
    expect(atEnd(false, false)).toBe('leave');
  });

  it('leaves back where the person came from, else to the title page', () => {
    const back = vi.fn();
    vi.stubGlobal('history', { back });
    depth = 1;
    leavePlayer('title_movie_tmdb_1');
    expect(back).toHaveBeenCalledOnce();
    depth = 0;
    leavePlayer('title_movie_tmdb_1');
    expect(went.at(-1)).toEqual(['replace', '/title/title_movie_tmdb_1']);
    expect(back).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();
  });
});
