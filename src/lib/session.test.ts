import { describe, expect, it, vi } from 'vitest';

const answers: Array<(v: unknown) => void> = [];
const failures: Array<(e: unknown) => void> = [];
vi.mock('./client', () => ({
  overfin: {
    libraries: () => new Promise((resolve, reject) => { answers.push(resolve); failures.push(reject); }),
    categories: () => new Promise((resolve, reject) => { answers.push(resolve); failures.push(reject); }),
    collections: async () => [],
  },
  OverfinError: class extends Error { status = 0; },
}));

const { loadCategories, loadLibraries, session } = await import('./session.svelte');
const tick = () => new Promise((r) => setTimeout(r));

describe('the libraries and categories read again', () => {
  it('apply only the latest answer; one overtaken ends with it', async () => {
    answers.length = failures.length = 0;
    const first = loadLibraries(); // asked for the profile before
    const second = loadLibraries();
    let firstDone = false;
    first.then(() => (firstDone = true));
    answers[1]([{ id: 'now' }]);
    await second;
    failures[0](new Error('down')); // the old one, answered last
    await tick();
    expect(session.libraries).toEqual([{ id: 'now' }]);
    expect(session.librariesError).toBeUndefined();
    expect(firstDone).toBe(true);
  });

  it("keep the categories' failure until an answer says otherwise", async () => {
    answers.length = failures.length = 0;
    const failed = loadCategories();
    failures[0](new Error('down'));
    await failed;
    expect(session.categoriesError).toBeDefined();
    const retry = loadCategories();
    expect(session.categoriesError).toBeDefined(); // while asking again
    answers[1]({ items: [{ id: 'c' }], libraries: false });
    await retry;
    expect(session.categoriesError).toBeUndefined();
    expect(session.categories).toEqual([{ id: 'c' }]);
  });
});
