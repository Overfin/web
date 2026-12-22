// What the download dialog offers for a copy, and the request it hands to
// Overfin's app: the file as it is, or a conversion (a height and, always,
// a bitrate: the app reckons a conversion's size from it), the audio a
// conversion holds, and the subtitle tracks chosen (forced ones always come
// along: the app adds them).
import type { Copy, CopySubtitle, DownloadRequest, HeldTitle, Title } from './sdk/overfin.js';
import { audioMenu, subtitleMenu, subtitlesFor } from './sdk/overfin.js';

export interface Quality {
  key: string;
  delivery: 'file' | 'transcode';
  maxHeight?: DownloadRequest['maxHeight'];
  maxBitrateKbps?: number;
  /** Its size: a file's exact, a conversion's at most (as the app reckons
   * it); unknown for a conversion of a copy whose length isn't (not read yet). */
  bytes?: number;
}

// The conversions offered, by height: the video's bitrate (the audio comes
// on top).
export const CONVERSIONS: { maxHeight: 2160 | 1080 | 720 | 480; maxBitrateKbps: number }[] = [
  { maxHeight: 2160, maxBitrateKbps: 20_000 },
  { maxHeight: 1080, maxBitrateKbps: 8_000 },
  { maxHeight: 720, maxBitrateKbps: 4_000 },
  { maxHeight: 480, maxBitrateKbps: 2_000 },
];

// A conversion's upper bound, as the app reckons it: its bitrate and 512
// kb/s of audio over its length, plus 5 %.
export function conversionBytes(maxBitrateKbps: number, durationMs: number): number {
  return Math.ceil((((maxBitrateKbps + 512) * 1000) / 8) * (durationMs / 1000) * 1.05);
}

/** The qualities a copy can be downloaded in: the file as it is, where
 * the server sends it (not a copy of several parts, nor one not read yet,
 * whose picture's facts aren't known, nor this server's own copies when
 * its operator turned original files off: title.limits), then the
 * conversions below its picture and its bitrate (at least the smallest
 * one). */
export function qualities(copy: Copy, { title }: { title?: Pick<Title, 'limits' | 'peers'> } = {}): Quality[] {
  const out: Quality[] = [];
  const theirs = !!title?.peers?.includes(copy.id);
  const file = !(copy.parts && copy.parts > 1) && !!copy.video && (theirs || title?.limits?.originalFile !== false);
  if (file) out.push({ key: 'file', delivery: 'file', bytes: copy.size });
  const v = copy.video;
  const kbps = copy.durationMs ? (copy.size * 8) / copy.durationMs : 0;
  // By its height, or its width for a wide picture (1920×800 is 1080p's).
  const fits = (h: number) => !v || h <= v.height || (h * 16) / 9 <= v.width + 8;
  const shown = CONVERSIONS.filter((c) => fits(c.maxHeight) && (!kbps || c.maxBitrateKbps < kbps));
  const list = shown.length ? shown : CONVERSIONS.slice(-1);
  for (const c of list) {
    out.push({ key: `${c.maxHeight}`, delivery: 'transcode', ...c, bytes: copy.durationMs > 0 ? conversionBytes(c.maxBitrateKbps, copy.durationMs) : undefined });
  }
  return out;
}

/** The quality chosen first: the file when it fits on the device, else
 * the best conversion that does, else the smallest. */
export function firstQuality(list: Quality[], freeBytes?: number): Quality | undefined {
  if (!list.length) return undefined;
  if (freeBytes === undefined) return list[0];
  return list.find((q) => (q.bytes ?? 0) <= freeBytes) ?? list[list.length - 1];
}

/** The subtitles offered, as the player offers them: forced ones always
 * included (checked, unchangeable). */
export function subtitleChoices(copy: Copy): { track: CopySubtitle; forced: boolean }[] {
  return subtitleMenu(copy).tracks.map((track) => ({ track, forced: !!track.forced }));
}

/** The subtitles checked first: the profile's preferred language's. */
export function firstSubtitles(copy: Copy, subtitleLanguage?: string): string[] {
  if (!subtitleLanguage) return [];
  const t = subtitlesFor(copy, subtitleLanguage);
  return t && !t.forced ? [t.id] : [];
}

/** The audio a conversion holds, chosen first: the profile's language
 * (or the title's own, for "original"), else the site's, else the file's
 * default. */
export function firstAudio(copy: Copy, audioLanguage: string | undefined, siteLanguage: string): string | undefined {
  const menu = audioMenu(copy);
  const base = (tag?: string) => (tag ?? '').toLowerCase().split('-')[0];
  if (audioLanguage === 'original') {
    const own = menu.find((t) => t.original);
    if (own) return own.id;
  } else if (audioLanguage) {
    const t = menu.find((t) => base(t.language) === base(audioLanguage));
    if (t) return t.id;
  }
  const site = menu.find((t) => base(t.language) === base(siteLanguage));
  return (site ?? copy.audioTracks.find((t) => t.default) ?? copy.audioTracks[0])?.id;
}

/** The request handed to the app. */
export function downloadRequest(titleId: string, copy: Copy, q: Quality, audioTrack: string | undefined, subtitles: string[]): DownloadRequest {
  const forced = new Set(subtitleChoices(copy).filter((c) => c.forced).map((c) => c.track.id));
  const r: DownloadRequest = { titleId, versionId: copy.id, delivery: q.delivery, subtitles: subtitles.filter((s) => !forced.has(s)) };
  if (q.delivery === 'transcode') {
    if (q.maxHeight) r.maxHeight = q.maxHeight;
    r.maxBitrateKbps = q.maxBitrateKbps;
    if (audioTrack && copy.audioTracks.length > 1) r.audioTrack = audioTrack;
  }
  return r;
}

/** Whether the title is the profile's on the device or on its way: its
 * button then opens the downloads screen; refused, it can be asked again. */
export function heldNow(h?: HeldTitle): boolean {
  return !!h && h.state !== 'refused';
}

/** A size, for people: "4.2 GB", "750 MB" (in French, "4,2 Go"). */
export function bytesText(n: number, locale: string): string {
  const [g, m] = locale.toLowerCase().startsWith('fr') ? ['Go', 'Mo'] : ['GB', 'MB'];
  const gb = n / 1e9;
  if (gb >= 1) return `${gb.toLocaleString(locale, { maximumFractionDigits: 1 })} ${g}`;
  return `${Math.max(1, Math.round(n / 1e6)).toLocaleString(locale)} ${m}`;
}

/** What a title's download button says of its download: the locale key,
 * and the percent while it comes. Refused (or none), it offers to
 * download. */
export function heldLabel(h?: HeldTitle): { key: 'download.start' | 'download.done' | 'download.coming' | 'download.queued' | 'download.paused' | 'download.full' | 'download.wifi' | 'download.waiting'; percent?: number } {
  switch (h?.state) {
    case 'downloaded': return { key: 'download.done' };
    case 'downloading': return { key: 'download.coming', percent: Math.floor(h.percent || 0) };
    case 'queued': return { key: 'download.queued' };
    case 'paused': return { key: 'download.paused' };
    case 'no-space': return { key: 'download.full' };
    case 'wifi': return { key: 'download.wifi' };
    case 'watching': case 'waiting': return { key: 'download.waiting' };
    default: return h && h.state !== 'refused' ? { key: 'download.waiting' } : { key: 'download.start' };
  }
}
