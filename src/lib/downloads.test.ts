// Downloads in Overfin's app, with a mock of its bridge (OverfinDownloads):
// when they're offered, where titles are, and a downloaded title played
// from the device by the SDK's Player.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Me, Title } from './sdk/overfin.js';
import { Overfin } from './sdk/overfin.js';

vi.mock('./client', () => ({ overfin: {}, OverfinError: class extends Error {} }));

import { session } from './session.svelte';
import { askFor, asking, canDownload, closeAsking, downloads, heldOf, loadDownloads, offered, openDownloads, sendDownload, storedCopy, watchHeld } from './downloads.svelte';

type Call = { method: string; args: Record<string, unknown> };

// app is the bridge: each method's answer, or { error }; a method missing
// gets no answer (as another page's call).
function app(answers: Record<string, (args: Record<string, unknown>) => unknown>) {
  const calls: Call[] = [];
  (globalThis as Record<string, unknown>).OverfinDownloads = {
    post(message: string) {
      const { id, method, args } = JSON.parse(message);
      calls.push({ method, args });
      const answer = answers[method];
      if (!answer) return;
      const out = answer(args) as Record<string, unknown>;
      queueMicrotask(() => (globalThis as unknown as { __overfinDownloads: (m: unknown) => void })
        .__overfinDownloads(out?.error ? { id, ...out } : { id, result: out }));
    },
  };
  return calls;
}

const me = (maxDownloads: number, profile = 'p1') => ({
  accountId: 'a', language: 'en', languages: [], home: { missingTitles: false }, tastes: { asked: false, answered: false },
  activeProfile: { id: profile, name: 'P', kind: 'standard', owner: true, hasPin: false, subtitleLanguage: 'fr' },
  limits: { maxProfiles: 5, maxStreams: 2, reservedStreams: false, sharedStreams: 2, maxDownloads, downloadsPerDay: 0 },
}) as Me;

const info = { version: 1, wifiOnly: true, freeBytes: 50e9 };
const settle = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  downloads.info = null;
  downloads.held = {};
  downloads.heldFor = '';
});
afterEach(() => {
  delete (globalThis as Record<string, unknown>).OverfinDownloads;
  vi.useRealTimers();
});

describe('downloads, offered', () => {
  it('only with an app that downloads, a template that allows some, and a profile on', () => {
    expect(offered(info, me(2))).toBe(true);
    expect(offered(null, me(2))).toBe(false);
    expect(offered(info, me(0))).toBe(false);
    expect(offered(info, { ...me(2), activeProfile: undefined })).toBe(false);
    expect(offered(info, null)).toBe(false);
  });

  it('in a browser, nothing is asked and nothing offered', async () => {
    session.me = me(2);
    await loadDownloads();
    expect(downloads.info).toBe(null);
    expect(canDownload()).toBe(false);
    expect(await storedCopy('title_movie_tmdb_1')).toBe(null);
  });

  it('the app asked once the account is known; the Downloads button opens its screen for the profile', async () => {
    session.me = me(2);
    const calls = app({ info: () => info, open: () => ({}), held: () => ({ titles: {} }) });
    await loadDownloads();
    expect(canDownload()).toBe(true);
    openDownloads();
    expect(calls.map((c) => c.method)).toEqual(['info', 'open']);
    expect(calls[1].args).toEqual({ profileId: 'p1' });
  });

  it('a template without downloads: nothing offered, the app never asked where titles shown are', async () => {
    session.me = me(0);
    const calls = app({ info: () => info, held: () => ({ titles: {} }) });
    await loadDownloads();
    expect(canDownload()).toBe(false);
    const stop = watchHeld(['title_movie_tmdb_1']);
    await settle();
    stop();
    expect(calls.map((c) => c.method)).toEqual(['info']);
  });

  it('a title downloaded before the operator stopped allowing downloads still plays from the device', async () => {
    session.me = me(0);
    app({
      info: () => info,
      held: () => ({ titles: { title_movie_tmdb_1: { state: 'downloaded', percent: 100, bytes: 1, totalBytes: 1, peer: false } } }),
      stored: () => ({ source: 'overfin-store://0123456789abcdef0123456789abcdef/file', titleId: 'title_movie_tmdb_1' }),
    });
    await loadDownloads();
    expect((await storedCopy('title_movie_tmdb_1'))?.copy.source).toBe('overfin-store://0123456789abcdef0123456789abcdef/file');
  });
});

describe('where titles are', () => {
  it('kept per profile, asked again when the app says downloads changed, and while one comes', async () => {
    session.me = me(2);
    let state = 'downloading';
    const calls = app({
      info: () => info,
      held: () => ({ titles: { title_movie_tmdb_1: { state, percent: 40, bytes: 1, totalBytes: 2, peer: false } } }),
    });
    await loadDownloads();
    vi.useFakeTimers();
    const stop = watchHeld(['title_movie_tmdb_1']);
    await vi.advanceTimersByTimeAsync(0);
    expect(heldOf('title_movie_tmdb_1')?.state).toBe('downloading');
    state = 'downloaded';
    await vi.advanceTimersByTimeAsync(3000); // under way: asked again
    expect(heldOf('title_movie_tmdb_1')?.state).toBe('downloaded');
    const asked = calls.filter((c) => c.method === 'held').length;
    await vi.advanceTimersByTimeAsync(10_000); // done: no more asking
    expect(calls.filter((c) => c.method === 'held').length).toBe(asked);
    (globalThis as unknown as { __overfinDownloads: (m: unknown) => void }).__overfinDownloads({ event: 'changed' });
    await vi.advanceTimersByTimeAsync(0);
    expect(calls.filter((c) => c.method === 'held').length).toBe(asked + 1);
    // Another profile on: not its download.
    session.me = me(2, 'p2');
    expect(heldOf('title_movie_tmdb_1')).toBeUndefined();
    stop();
  });
});

describe('where titles are, for a season\'s rows', () => {
  it('the rows shown at once are asked about in one call', async () => {
    session.me = me(2);
    const calls = app({ info: () => info, held: () => ({ titles: {} }) });
    await loadDownloads();
    const before = calls.filter((c) => c.method === 'held').length;
    const stops = Array.from({ length: 20 }, (_, i) => watchHeld([`title_series_tmdb_1_e${i + 1}`]));
    await settle();
    const held = calls.filter((c) => c.method === 'held').slice(before);
    expect(held.length).toBe(1);
    expect((held[0].args.titleIds as string[]).length).toBe(20);
    for (const stop of stops) stop();
  });
});

describe('where titles are, when the app fails to answer', () => {
  it('a download under way is asked about again after a call that failed', async () => {
    session.me = me(2);
    let fail = false;
    const calls = app({
      info: () => info,
      held: () => (fail ? { error: 'unreachable' } : { titles: { title_movie_tmdb_1: { state: 'downloading', percent: 40, bytes: 1, totalBytes: 2, peer: false } } }),
    });
    await loadDownloads();
    vi.useFakeTimers();
    const stop = watchHeld(['title_movie_tmdb_1']);
    await vi.advanceTimersByTimeAsync(0);
    fail = true;
    await vi.advanceTimersByTimeAsync(3000); // this one fails
    const asked = calls.filter((c) => c.method === 'held').length;
    fail = false;
    await vi.advanceTimersByTimeAsync(10_000);
    expect(calls.filter((c) => c.method === 'held').length).toBeGreaterThan(asked);
    stop();
  });
});

describe('playing a downloaded title', () => {
  const film = {
    id: 'title_movie_tmdb_1', kind: 'movie', name: 'Film', playable: true, userState: { positionMs: 0 },
    copies: [{ id: 'v1', etag: 'e1', durationMs: 600_000, mediaType: 'video/mp4', size: 1e9, video: { codec: 'h264', width: 1920, height: 1080 },
      audioTracks: [{ id: 'a1', codec: 'aac', language: 'en', channels: 2, default: true }], subtitleTracks: [{ id: 's2', language: 'fr', format: 'subrip' }],
      previewLayout: { tileWidth: 1, tileHeight: 1, columns: 1, rows: 1, intervalMs: 1000, tileCount: 1 } }],
  };
  const stored = {
    source: 'overfin-store://0123456789abcdef0123456789abcdef/file', titleId: film.id, versionId: 'v1', etag: 'e1', delivery: 'file',
    durationMs: 600_000, positionMs: 0, audioTracks: film.copies[0].audioTracks,
    subtitles: [{ id: 's2', form: 'text', parts: 1, track: film.copies[0].subtitleTracks[0] }],
  };

  it('streams as usual when the profile hasn’t downloaded it', async () => {
    session.me = me(2);
    const calls = app({ info: () => info, held: () => ({ titles: { [film.id]: { state: 'downloading', percent: 3, bytes: 0, totalBytes: 0, peer: false } } }) });
    await loadDownloads();
    expect(await storedCopy(film.id)).toBe(null);
    expect(calls.some((c) => c.method === 'stored')).toBe(false);
  });

  it('plays from the device: no play to the server, its progress and stop through the app', async () => {
    session.me = me(2);
    const calls = app({
      info: () => info,
      held: () => ({ titles: { [film.id]: { state: 'downloaded', percent: 100, bytes: 1, totalBytes: 1, peer: false } } }),
      stored: () => stored,
      subtitle: () => ({ vtt: 'WEBVTT\n\n' }),
      report: () => ({}),
    });
    await loadDownloads();
    const option = await storedCopy(film.id);
    expect(option?.copy.source).toBe(stored.source);
    expect(option?.profileId).toBe('p1');

    const asked: string[] = [];
    globalThis.fetch = (async (url: string, init: RequestInit = {}) => {
      asked.push(`${init.method ?? 'GET'} ${url}`);
      return { status: 200, ok: true, json: async () => film };
    }) as unknown as typeof fetch;
    const listeners: Record<string, Set<() => void>> = {};
    const tracks: unknown[] = [];
    const video = {
      currentTime: 0, paused: false, autoplay: true, src: '', startAt: 0,
      addEventListener(ev: string, fn: () => void) { (listeners[ev] ||= new Set()).add(fn); },
      removeEventListener(ev: string, fn: () => void) { listeners[ev]?.delete(fn); },
      querySelectorAll: () => tracks, append: (el: unknown) => tracks.push(el), canPlayType: () => '',
      removeAttribute() {}, load() {}, pause() { this.paused = true; },
    };
    (globalThis as Record<string, unknown>).document = {
      createElement: () => ({ dataset: {}, track: { mode: 'disabled', cues: [], addCue() {} }, dispatchEvent() {} }),
    };
    const player = await new Overfin().play(video as unknown as HTMLVideoElement, film.id, { stored: option!, startMs: 0 });
    expect(video.src).toBe(stored.source);
    expect(player.playback?.delivery.stored).toBe(true);
    expect(player.playback?.trickplay).toBeUndefined(); // no seek-bar previews
    expect(player.playback?.subtitleTracks?.map((t) => t.id)).toEqual(['s2']);
    video.currentTime = 30;
    for (const fn of listeners.timeupdate ?? []) fn();
    await player.close();
    await settle();
    expect(asked).toEqual([`GET /api/v1/titles/${film.id}`]); // the title's page, nothing else
    const reports = calls.filter((c) => c.method === 'report').map((c) => c.args);
    expect(reports.at(-1)).toEqual({ profileId: 'p1', titleId: film.id, kind: 'stop', positionMs: 30_000 });
    delete (globalThis as Record<string, unknown>).document;
  });
});

describe('the download dialog, while answers are on their way', () => {
  const title = (id: string) => ({ id, kind: 'episode', name: id, playable: true, copies: [] }) as unknown as Title;
  const later = <T,>() => {
    let resolve!: (v: T) => void;
    const promise = new Promise<T>((r) => (resolve = r));
    return { promise, resolve };
  };

  it('an episode’s details coming after the person went elsewhere open no dialog there', async () => {
    asking.title = null;
    const read = later<Title>();
    const opening = askFor(() => read.promise);
    closeAsking(); // going elsewhere (App) closes it
    read.resolve(title('e1'));
    await opening;
    expect(asking.title).toBe(null);
  });

  it('of two asks under way, the last one opens', async () => {
    asking.title = null;
    const first = later<Title>();
    const second = later<Title>();
    const a = askFor(() => first.promise);
    const b = askFor(() => second.promise);
    second.resolve(title('e2'));
    await b;
    first.resolve(title('e1'));
    await a;
    expect((asking.title as Title | null)?.id).toBe('e2');
  });

  it('a download the app took after its dialog was closed doesn’t close the dialog open since', async () => {
    session.me = me(2);
    let answer!: () => void;
    const calls: Call[] = [];
    (globalThis as Record<string, unknown>).OverfinDownloads = {
      post(message: string) {
        const { id, method, args } = JSON.parse(message);
        calls.push({ method, args });
        const reply = (result: unknown) => (globalThis as unknown as { __overfinDownloads: (m: unknown) => void }).__overfinDownloads({ id, result });
        if (method === 'info') queueMicrotask(() => reply(info));
        else if (method === 'download') answer = () => reply({ queued: true });
        else queueMicrotask(() => reply({ titles: {} }));
      },
    };
    await loadDownloads();
    await askFor(() => Promise.resolve(title('e1')));
    const sent = sendDownload({ titleId: 'e1', versionId: 'v1', delivery: 'file', subtitles: [] });
    await settle();
    closeAsking(); // Cancel, while the app hasn't answered
    await askFor(() => Promise.resolve(title('e2')));
    answer();
    await sent;
    expect(calls.some((c) => c.method === 'download')).toBe(true);
    expect((asking.title as Title | null)?.id).toBe('e2');
  });

  it('the device\'s free space is asked again as the dialog opens (the first choice fits what\'s free now)', async () => {
    session.me = me(2);
    let free = 50e9;
    app({ info: () => ({ ...info, freeBytes: free }), held: () => ({ titles: {} }) });
    await loadDownloads();
    free = 1e9; // filled since
    // The app answers a moment after the episode's details came: the dialog opens once it has.
    const bridge = (globalThis as Record<string, unknown>).OverfinDownloads as { post: (m: string) => void };
    const post = bridge.post;
    bridge.post = (m: string) => void setTimeout(() => post(m), 20);
    await askFor(() => Promise.resolve(title('e1')));
    expect((asking.title as Title | null)?.id).toBe('e1');
    expect(downloads.info?.freeBytes).toBe(1e9);
  });

  it('an app that doesn\'t say its free space holds the dialog up a second at most', async () => {
    session.me = me(2);
    const calls = app({ info: () => info, held: () => ({ titles: {} }) });
    await loadDownloads();
    // No answer from now on.
    (globalThis as Record<string, unknown>).OverfinDownloads = { post: (m: string) => void calls.push(JSON.parse(m)) };
    vi.useFakeTimers();
    asking.title = null;
    const opening = askFor(() => Promise.resolve(title('e1')));
    await vi.advanceTimersByTimeAsync(999);
    expect(asking.title).toBe(null);
    await vi.advanceTimersByTimeAsync(1);
    await opening;
    expect((asking.title as Title | null)?.id).toBe('e1');
    expect(downloads.info?.freeBytes).toBe(50e9);
  });

  it('a download the app took closes its dialog', async () => {
    session.me = me(2);
    app({ info: () => info, download: () => ({ queued: true }), held: () => ({ titles: {} }) });
    await loadDownloads();
    await askFor(() => Promise.resolve(title('e1')));
    await sendDownload({ titleId: 'e1', versionId: 'v1', delivery: 'file', subtitles: [] });
    expect(asking.title).toBe(null);
  });
});
