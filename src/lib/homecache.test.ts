import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { forgetAllHome, forgetHome, homeChanged, keepHome, keepSlideIndex, keepSlides, keptHome, keptSlides } from './homecache';

describe('home kept in the tab', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['Date'] }));
  afterEach(() => vi.useRealTimers());

  it('is each profile its own', () => {
    keepHome('a', 1);
    expect(keptHome('a')).toEqual({ data: 1, old: false });
    expect(keptHome('b')).toBeNull();
  });

  it('is old after a change, until read again', () => {
    keepHome('a', 1);
    homeChanged();
    expect(keptHome('a')?.old).toBe(true);
    vi.setSystemTime(Date.now() + 10);
    keepHome('a', 2);
    expect(keptHome('a')).toEqual({ data: 2, old: false });
  });

  it('stays old when the change came while it was read', () => {
    const asked = Date.now();
    vi.setSystemTime(asked + 10);
    homeChanged(); // a title taken out of Continue Watching meanwhile
    vi.setSystemTime(asked + 20);
    keepHome('a', 1, asked);
    expect(keptHome('a')?.old).toBe(true);
  });

  it('is old after five minutes', () => {
    vi.setSystemTime(Date.now() + 60_000);
    keepHome('a', 1);
    vi.setSystemTime(Date.now() + 5 * 60_000 + 1);
    expect(keptHome('a')?.old).toBe(true);
  });

  it("is dropped outright when the profile's limits change, its slideshow too", () => {
    vi.setSystemTime(Date.now() + 3_600_000);
    keepHome('kid', 1);
    keepSlides('kid', ['t1'], 0);
    forgetHome('kid');
    expect(keptHome('kid')).toBeNull();
    expect(keptSlides('kid')).toBeNull();
    keepSlideIndex('kid', 1); // a slideshow still on screen keeps nothing
    expect(keptSlides('kid')).toBeNull();
  });

  it('never keeps rows or slides asked for before a drop', () => {
    vi.setSystemTime(Date.now() + 3_600_000);
    const asked = Date.now();
    vi.setSystemTime(asked + 10);
    forgetHome('kid');
    vi.setSystemTime(asked + 20);
    keepHome('kid', 1, asked);
    keepSlides('kid', ['t1'], 0, asked);
    expect(keptHome('kid')).toBeNull();
    expect(keptSlides('kid')).toBeNull();
    keepHome('kid', 2);
    keepSlides('kid', ['t2'], 0);
    expect(keptHome('kid')).toEqual({ data: 2, old: false });
    expect(keptSlides('kid')).toEqual({ titles: ['t2'], index: 0 });
  });

  it("keeps other profiles' after a drop, and none after another profile is chosen", () => {
    vi.setSystemTime(Date.now() + 3_600_000);
    keepSlides('owner', ['t1'], 0);
    forgetHome('kid');
    keepSlideIndex('owner', 2);
    expect(keptSlides('owner')).toEqual({ titles: ['t1'], index: 2 });
    keepHome('owner', 1);
    vi.setSystemTime(Date.now() + 10);
    forgetAllHome();
    expect(keptHome('owner')).toBeNull();
    expect(keptSlides('owner')).toBeNull();
  });
});
