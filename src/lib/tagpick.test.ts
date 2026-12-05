import { describe, expect, it } from 'vitest';
import { matchingTags, sameTag } from './tagpick';

describe('matchingTags', () => {
  const tags = ['zombie', 'Gore', 'body horror', 'horror comedy', 'Horror', 'romance'];

  it('lists nothing before something is typed', () => {
    expect(matchingTags(tags, [], '  ')).toEqual({ shown: [], total: 0 });
  });

  it('puts tags starting with the words first, case aside', () => {
    expect(matchingTags(tags, [], 'HOR').shown).toEqual(['Horror', 'horror comedy', 'body horror']);
  });

  it('leaves out tags already hidden, whatever their case', () => {
    expect(matchingTags(tags, ['horror'], 'hor').shown).toEqual(['horror comedy', 'body horror']);
  });

  it('shows at most the limit, and counts them all', () => {
    expect(matchingTags(tags, [], 'o', 2)).toEqual({ shown: ['body horror', 'Gore'], total: 6 });
  });

  it('compares tags case aside', () => {
    expect(sameTag('Gore', 'gore')).toBe(true);
    expect(sameTag('Gore', 'gored')).toBe(false);
  });
});
