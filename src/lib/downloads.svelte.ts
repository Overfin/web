// Downloads, in Overfin's app: the site asks the app (the SDK's
// appDownloads) to download a title for the profile, opens the app's own
// downloads screen, and shows where each title shown is. All of it only
// where an app says it downloads and the account's template allows
// downloads (limits.maxDownloads above 0); in a browser, nothing.
import type { DownloadRequest, DownloadsBridge, DownloadsInfo, HeldTitle, Me, PlayerOptions, Title } from './sdk/overfin.js';
import { appDownloads } from './sdk/overfin.js';
import { session } from './session.svelte';

// held: the watched titles' states, for the profile heldFor.
export const downloads = $state<{ info: DownloadsInfo | null; held: Record<string, HeldTitle>; heldFor: string }>({ info: null, held: {}, heldFor: '' });

// The title whose download dialog is open (App shows it, over the page:
// not inside the buttons' row, whose styles would reach it).
export const asking = $state<{ title: Title | null }>({ title: null });

// asks counts the dialog's openings and closings: an answer that comes
// after a newer one (going elsewhere, Cancel, another title asked) is
// left alone.
let asks = 0;

/** askFor opens the download dialog for a title once its details are
 * read (an episode's row has no copies); closed, gone elsewhere or asked
 * again meanwhile, nothing opens (and a failure isn't told). */
export async function askFor(read: () => Promise<Title>): Promise<void> {
  const n = ++asks;
  // The device's free space as it is now, for the first choice (a moment
  // at most: the app answers at once).
  const space = freshInfo();
  try {
    const title = await read();
    await Promise.race([space, new Promise((resolve) => setTimeout(resolve, SPACE_WAIT))]);
    if (n === asks) asking.title = title;
  } catch (err) {
    if (n === asks) throw err;
  }
}

const SPACE_WAIT = 1000;

// freshInfo asks the app again how it downloads (its free space): kept
// only when it answers.
async function freshInfo(): Promise<void> {
  const bridge = appDownloads();
  if (!bridge || !downloads.info) return;
  try {
    downloads.info = await bridge.info();
  } catch {
    // The last answer stays.
  }
}

/** closeAsking closes the download dialog, and drops an ask under way. */
export function closeAsking(): void {
  asks++;
  asking.title = null;
}

/** sendDownload hands the dialog's request to the app's queue, then closes
 * the dialog, unless it was closed meanwhile (another may be open since).
 * The app's refusal is thrown (a DownloadsError). */
export async function sendDownload(request: DownloadRequest): Promise<void> {
  const on = downloadsFor();
  if (!on) return;
  const n = asks;
  await on.bridge.download(on.profileId, request);
  refreshHeld();
  if (n === asks) closeAsking();
}

/** heldOf is where the active profile's download of a title is, if it asked for one. */
export function heldOf(titleId: string): HeldTitle | undefined {
  return downloads.heldFor && downloads.heldFor === session.me?.activeProfile?.id ? downloads.held[titleId] : undefined;
}

/** offered says whether downloads are offered: an app that downloads, the
 * account's template allowing some, a profile on. */
export function offered(info: DownloadsInfo | null, me: Me | null): boolean {
  return !!info && !!me?.activeProfile && (me.limits?.maxDownloads ?? 0) > 0;
}

/** canDownload: offered now. */
export function canDownload(): boolean {
  return offered(downloads.info, session.me);
}

/** The app's bridge and the profile's ID, when downloads are offered. */
export function downloadsFor(): { bridge: DownloadsBridge; profileId: string } | null {
  const bridge = appDownloads();
  const profileId = session.me?.activeProfile?.id;
  return bridge && profileId && canDownload() ? { bridge, profileId } : null;
}

let listened: DownloadsBridge | null = null;
let infoRead: Promise<void> = Promise.resolve();

/** loadDownloads asks the app whether it downloads (once the account is
 * known); in a browser, nothing. */
export function loadDownloads(): Promise<void> {
  infoRead = readInfo();
  return infoRead;
}

async function readInfo(): Promise<void> {
  const bridge = appDownloads();
  if (!bridge) return;
  try {
    downloads.info = await bridge.info();
  } catch {
    downloads.info = null;
    return;
  }
  if (listened !== bridge) {
    listened = bridge;
    bridge.onEvent((event) => {
      if (event === 'changed') refreshHeld();
    });
  }
  refreshHeld();
}

// The titles shown that say where their download is, each counted once per
// page part showing it; their state asked again when the app says
// downloads changed, and every few seconds while one is under way (the app
// doesn't tell progress).
const watched = new Map<string, number>();
const POLL = 3000;
let poll: ReturnType<typeof setTimeout> | undefined;
let reads = 0;
let queued = false;

/** watchHeld keeps the titles' download states in downloads.held while
 * they're shown; returns how to stop. */
export function watchHeld(ids: string[]): () => void {
  for (const id of ids) watched.set(id, (watched.get(id) ?? 0) + 1);
  // Asked once for every title shown at once (a season's rows).
  if (!queued) {
    queued = true;
    queueMicrotask(() => {
      queued = false;
      refreshHeld();
    });
  }
  return () => {
    for (const id of ids) {
      const n = (watched.get(id) ?? 1) - 1;
      if (n > 0) watched.set(id, n);
      else watched.delete(id);
    }
  };
}

const moving = (h: HeldTitle) => h.state === 'downloading' || h.state === 'queued';

/** refreshHeld asks the app again where the watched titles are. */
export async function refreshHeld(): Promise<void> {
  clearTimeout(poll);
  const on = downloadsFor();
  const ids = [...watched.keys()];
  if (!on || !ids.length) return;
  const n = ++reads;
  let got: Record<string, HeldTitle>;
  try {
    got = await on.bridge.held(on.profileId, ids.slice(0, 500));
  } catch {
    // Not answered (the app busy): asked again while one was under way.
    if (n === reads && downloads.heldFor === on.profileId && Object.values(downloads.held).some(moving)) poll = setTimeout(refreshHeld, POLL);
    return;
  }
  if (n !== reads || on.profileId !== session.me?.activeProfile?.id) return;
  downloads.held = got;
  downloads.heldFor = on.profileId;
  if (Object.values(got).some(moving)) poll = setTimeout(refreshHeld, POLL);
}

/** openDownloads opens the app's downloads screen for the profile. */
export function openDownloads(): void {
  const on = downloadsFor();
  on?.bridge.open(on.profileId).catch(() => {});
}

/** storedCopy is what the player needs to play a title from the device
 * (the SDK Player's stored option), when the profile has it downloaded;
 * else null, and it streams as usual. A copy downloaded plays from the
 * device whether or not the account's template still allows downloads
 * (no revocation: it plays offline anyway). */
export async function storedCopy(titleId: string): Promise<NonNullable<PlayerOptions['stored']> | null> {
  if (!appDownloads()) return null;
  // The app answers at once, or plays wait for nothing: past a few
  // seconds, it streams.
  let late: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => (late = setTimeout(() => resolve(null), STORED_WAIT)));
  try {
    return await Promise.race([timeout, (async () => {
      await infoRead; // the player opened straight away (a reload): the app answers first
      const bridge = appDownloads();
      const profileId = session.me?.activeProfile?.id;
      if (!bridge || !downloads.info || !profileId) return null;
      const held = (await bridge.held(profileId, [titleId]))[titleId];
      if (held?.state !== 'downloaded') return null;
      return { copy: await bridge.stored(profileId, titleId), downloads: bridge, profileId };
    })().catch(() => null)]);
  } finally {
    clearTimeout(late);
  }
}

const STORED_WAIT = 3000;
