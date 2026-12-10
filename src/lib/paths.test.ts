import { describe, expect, it } from 'vitest';
import { pathParts, categoryIdOf, categoryPath, collectionIdOf, collectionPath, discoverListOf, discoverListPath, personIdOf, personPath, recommendedPath, slug, playPath, titleIdOf, titlePath } from './paths';

describe('slug', () => {
  it('keeps letters and digits, drops accents, dashes the rest', () => {
    expect(slug("L'homme libre")).toBe('l-homme-libre');
    expect(slug('19-2')).toBe('19-2');
    expect(slug('Amélie & Co.')).toBe('amelie-co');
    expect(slug('  ')).toBe('');
    expect(slug('東京')).toBe('');
    expect(slug('a'.repeat(30) + ' ' + 'b'.repeat(40)).length).toBeLessThanOrEqual(60);
  });
});

describe('titles', () => {
  it('reads and writes films, series, seasons and episodes', () => {
    expect(titlePath('title_movie_tmdb_550988', 'Free Guy')).toBe('/title/m550988/free-guy');
    expect(titlePath('title_series_tmdb_38527_s1_e3', '19-2')).toBe('/title/s38527/19-2/season-1/episode-3');
    expect(titlePath('title_series_tmdb_38527_s2')).toBe('/title/s38527/season-2');
    // A name that looks like an episode or a season stays a name.
    for (const name of ['E5', 'Season 1', 'Episode 2']) {
      const parts = titlePath('title_series_tmdb_38527', name).split('/').slice(2);
      expect(titleIdOf(parts)).toBe('title_series_tmdb_38527');
    }
    expect(titlePath('title_series_tmdb_38527_e63056', '19-2')).toBe('/title/e63056/19-2');
    expect(titlePath('title_series_tmdb_48866_e1158146', 'Les 100', { name: 'Le treizième clan', seasonNumber: 3, episodeNumber: 3 }))
      .toBe('/title/e1158146/les-100-s3e3-le-treizieme-clan');
    expect(titlePath('title_item_0123abc', 'x')).toBe('/title/title_item_0123abc');
    for (const id of ['title_movie_tmdb_550988', 'title_series_tmdb_38527', 'title_series_tmdb_38527_s1', 'title_series_tmdb_38527_s0_e12']) {
      expect(titleIdOf(titlePath(id, 'Some name').split('/').slice(2))).toBe(id);
    }
  });
  it('reads only the number: any name, none, or an old address', () => {
    expect(titleIdOf(['m550988', 'wrong-name'])).toBe('title_movie_tmdb_550988');
    expect(titleIdOf(['m550988'])).toBe('title_movie_tmdb_550988');
    expect(titleIdOf(['title_movie_tmdb_550988'])).toBe('title_movie_tmdb_550988');
    expect(titleIdOf(['s38527', '19-2', 'e63056'])).toBe('title_series_tmdb_38527_e63056');
    expect(titleIdOf(['e1158146', 'les-100-s3e3-le-treizieme-clan'])).toBe('title_episode_tmdb_1158146');
    expect(titleIdOf(['m550988', 'e63056'])).toBe('title_movie_tmdb_550988');
    expect(titleIdOf(['s38527', 'episode-3'])).toBe('title_series_tmdb_38527');
    expect(titleIdOf(['m550988', 'season-1'])).toBe('title_movie_tmdb_550988');
    expect(titleIdOf(['x550988'])).toBeNull();
    expect(titleIdOf(['m0'])).toBeNull();
    expect(titleIdOf([])).toBeNull();
  });
});

describe('people and collections', () => {
  it('reads and writes', () => {
    expect(personPath('person_tmdb_1245', 'Scarlett Johansson')).toBe('/person/1245/scarlett-johansson');
    expect(personIdOf('1245')).toBe('person_tmdb_1245');
    expect(personIdOf('person_tmdb_1245')).toBe('person_tmdb_1245');
    expect(collectionPath('collection_645', 'Collection James Bond')).toBe('/collection/645/collection-james-bond');
    expect(collectionIdOf('645')).toBe('collection_645');
  });
});

describe('categories', () => {
  const all = [{ id: 'cat_a', name: 'Films' }, { id: 'cat_b', name: 'Séries' }, { id: 'cat_c', name: 'Kids' }, { id: 'cat_d', name: 'Kids' }] as never[];
  it('goes by name, by ID when two share it', () => {
    expect(categoryPath(all[0], all)).toBe('/category/films');
    expect(categoryPath(all[1], all)).toBe('/category/series');
    expect(categoryPath(all[2], all)).toBe('/category/cat_c');
    expect(categoryIdOf('films', all)).toBe('cat_a');
    expect(categoryIdOf('cat_b', all)).toBe('cat_b');
    expect(categoryIdOf('kids', all)).toBe('kids');
  });
  it('gives the player the title\'s address under /play/', () => {
    expect(playPath('title_movie_tmdb_1465063', 'Free Guy')).toBe('/play/m1465063/free-guy');
    expect(playPath('title_series_tmdb_38527_s1_e3', '19-2')).toBe('/play/s38527/19-2/season-1/episode-3');
    expect(playPath('title_movie_tmdb_550988')).toBe('/play/m550988');
    expect(titleIdOf(['s38527', '19-2', 'season-1', 'episode-3'])).toBe('title_series_tmdb_38527_s1_e3');
  });
  it('gives an episode\'s player its own ID alone, then its series, numbers and name', () => {
    const ep = { name: 'Le treizième clan', seasonNumber: 3, episodeNumber: 3 };
    expect(playPath('title_series_tmdb_48866_e1158146', 'Les 100', ep)).toBe('/play/e1158146/les-100-s3e3-le-treizieme-clan');
    expect(playPath('title_series_tmdb_48866_e1158146', 'Les 100')).toBe('/play/e1158146/les-100');
    expect(playPath('title_series_tmdb_48866_e1158146')).toBe('/play/e1158146');
    // Read back: the episode alone, which the API takes for its page.
    expect(titleIdOf(['e1158146', 'les-100-s3e3-le-treizieme-clan'], true)).toBe('title_episode_tmdb_1158146');
    // Older addresses still work.
    expect(titleIdOf(['s48866', 'les-100', 'e1158146'], true)).toBe('title_series_tmdb_48866_e1158146');
    expect(titleIdOf(['e1158146'])).toBe('title_episode_tmdb_1158146'); // title pages too, since episodes' addresses are the player's
  });
});

describe('whole lists', () => {
  it('give a discovery list an address and read it back', () => {
    expect(discoverListPath('trending', 'movie', 'missing')).toBe('/discover/trending/films');
    expect(discoverListPath('trending', 'series', 'library')).toBe('/discover/trending/series?availability=library');
    for (const [list, kind, availability] of [['popular', 'movie', 'missing'], ['trending', 'series', 'all'], ['upcoming', 'series', 'library']] as const) {
      const url = new URL(discoverListPath(list, kind, availability), 'https://example.org');
      expect(discoverListOf(url.pathname.split('/').slice(2), url.searchParams)).toEqual({ list, kind, availability });
    }
  });
  it('refuse what is no list', () => {
    expect(discoverListOf(['trending'], new URLSearchParams())).toBeNull();
    expect(discoverListOf(['soon', 'films'], new URLSearchParams())).toBeNull();
    expect(discoverListOf(['trending', 'movie'], new URLSearchParams())).toBeNull();
    expect(discoverListOf(['trending', 'films'], new URLSearchParams('availability=any'))).toBeNull();
  });
  it('give the recommendations an address', () => {
    expect(recommendedPath()).toBe('/recommended');
    expect(recommendedPath(true)).toBe('/recommended/recent');
  });
});

describe('pathParts', () => {
  it('decodes each part, and keeps one with broken escapes as it is (a link cut off after a %)', () => {
    expect(pathParts('/title/m550988/fight-club')).toEqual(['title', 'm550988', 'fight-club']);
    expect(pathParts('/search/caf%C3%A9')).toEqual(['search', 'café']);
    expect(pathParts('/title/m550988/x%E0')).toEqual(['title', 'm550988', 'x%E0']);
    expect(pathParts('/title/100%')).toEqual(['title', '100%']);
  });
});
