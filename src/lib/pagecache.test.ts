import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cached, forgetPages, keepList, keptList, pagesChanged } from './pagecache';

let n = 0;
const key = () => `test:${++n}`;
const settle = () => new Promise((resolve) => setTimeout(resolve));
// Each test an hour after the last, so their changes don't meet.
let now = Date.now();

describe('page cache', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime((now += 3_600_000));
  });
  afterEach(() => vi.useRealTimers());

  it('keeps an answer while it is fresh', async () => {
    const k = key();
    const read = vi.fn(async () => 1);
    expect(await cached(k, read)).toBe(1);
    expect(await cached(k, read)).toBe(1);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('shows an old answer at once and reads it again for next time', async () => {
    const k = key();
    let value = 1;
    const read = vi.fn(async () => value);
    await cached(k, read);
    vi.setSystemTime(Date.now() + 6 * 60_000);
    value = 2;
    expect(await cached(k, read)).toBe(1);
    await settle();
    expect(await cached(k, read)).toBe(2);
  });

  it('reads an old answer again once at a time', async () => {
    const k = key();
    await cached(k, async () => 1);
    vi.setSystemTime(Date.now() + 6 * 60_000);
    let answer!: (v: number) => void;
    const read = vi.fn(() => new Promise<number>((resolve) => (answer = resolve)));
    expect(await cached(k, read)).toBe(1);
    expect(await cached(k, read)).toBe(1);
    expect(read).toHaveBeenCalledTimes(1);
    answer(2);
    await settle();
    expect(await cached(k, read)).toBe(2);
  });

  it('reads an old answer again after a background read failed', async () => {
    const k = key();
    await cached(k, async () => 1);
    vi.setSystemTime(Date.now() + 6 * 60_000);
    expect(await cached(k, async () => Promise.reject(new Error('offline')))).toBe(1);
    await settle();
    const read = vi.fn(async () => 2);
    expect(await cached(k, read)).toBe(1);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('reads an old answer again when a background read never answers', async () => {
    const k = key();
    await cached(k, async () => 1);
    vi.setSystemTime(Date.now() + 6 * 60_000);
    let late!: (v: number) => void;
    expect(await cached(k, () => new Promise<number>((resolve) => (late = resolve)))).toBe(1);
    const read = vi.fn(async () => 2);
    vi.setSystemTime(Date.now() + 10_000);
    expect(await cached(k, read)).toBe(1);
    expect(read).toHaveBeenCalledTimes(0);
    vi.setSystemTime(Date.now() + 30_000);
    expect(await cached(k, read)).toBe(1);
    expect(read).toHaveBeenCalledTimes(1);
    await settle();
    expect(await cached(k, read)).toBe(2);
    // The stuck one answering at last doesn't put an older answer back.
    late(0);
    await settle();
    expect(await cached(k, read)).toBe(2);
  });

  it('reads again before showing after a playback or a mark', async () => {
    const k = key();
    let value = 1;
    await cached(k, async () => value);
    vi.setSystemTime(Date.now() + 1000);
    pagesChanged();
    value = 2;
    expect(await cached(k, async () => value)).toBe(2);
  });

  it('counts a background read as of when it was asked', async () => {
    const k = key();
    await cached(k, async () => 1);
    vi.setSystemTime(Date.now() + 6 * 60_000);
    let answer!: (v: number) => void;
    cached(k, () => new Promise<number>((resolve) => (answer = resolve)));
    vi.setSystemTime(Date.now() + 1000);
    pagesChanged(); // while the background read is on its way
    vi.setSystemTime(Date.now() + 1000);
    answer(2);
    await settle();
    expect(await cached(k, async () => 3)).toBe(3);
  });

  it('reads again an answer asked before a change, still on its way', async () => {
    const k = key();
    let answer!: (v: number) => void;
    const first = cached(k, () => new Promise<number>((resolve) => (answer = resolve)));
    vi.setSystemTime(Date.now() + 1000);
    pagesChanged();
    vi.setSystemTime(Date.now() + 1000);
    expect(await cached(k, async () => 2)).toBe(2);
    answer(1);
    expect(await first).toBe(1);
  });

  it('counts a list as of when its first page was asked', () => {
    const k = key();
    const asked = Date.now();
    vi.setSystemTime(asked + 1000);
    pagesChanged(); // while the first page is on its way
    vi.setSystemTime(asked + 2000);
    keepList(k, { items: [1] }, asked);
    expect(keptList(k)).toBeNull();
  });

  it('drops a kept list after a change', () => {
    const k = key();
    keepList(k, { items: [1] });
    expect(keptList(k)).toEqual({ items: [1] });
    vi.setSystemTime(Date.now() + 1000);
    pagesChanged();
    expect(keptList(k)).toBeNull();
  });

  it('forgets everything when another profile is chosen, answers on their way too', async () => {
    const k = key();
    const l = key();
    await cached(k, async () => 1);
    keepList(l, { items: [1] });
    // Old: shown, and read again in the background, which lands after.
    vi.setSystemTime(Date.now() + 6 * 60_000);
    let answer: (v: number) => void = () => {};
    expect(await cached(k, () => new Promise<number>((r) => (answer = r)))).toBe(1);
    forgetPages();
    answer(2);
    await settle();
    expect(keptList(l)).toBeNull();
    expect(await cached(k, async () => 3)).toBe(3);
  });
});
