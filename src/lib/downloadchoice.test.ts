import { describe, expect, it } from 'vitest';
import type { Copy } from './sdk/overfin.js';
import { bytesText, conversionBytes, downloadRequest, firstAudio, firstQuality, firstSubtitles, heldLabel, heldNow, qualities, subtitleChoices } from './downloadchoice';

// A 1080p film of two hours, 8 GB (about 8.9 Mb/s), English and French
// audio, French and English subtitles, English forced ones.
function film(more: Partial<Copy> = {}): Copy {
  return {
    id: 'v1', etag: 'e', durationMs: 7_200_000, mediaType: 'video/x-matroska', size: 8e9,
    video: { codec: 'h264', width: 1920, height: 1080 },
    audioTracks: [{ id: 'a1', codec: 'ac3', language: 'en', channels: 6, default: true, original: true }, { id: 'a2', codec: 'aac', language: 'fr', channels: 2 }],
    subtitleTracks: [
      { id: 's3', language: 'fr', format: 'subrip' },
      { id: 's4', language: 'en', format: 'hdmv_pgs_subtitle' },
      { id: 's5', language: 'en', format: 'subrip', forced: true },
      { id: 's6', language: 'de', format: 'dvd_subtitle' },
    ],
    ...more,
  } as Copy;
}

describe('the download dialog', () => {
  it('offers the file, then conversions below its picture and its bitrate, each with its size', () => {
    const list = qualities(film());
    expect(list.map((q) => q.key)).toEqual(['file', '1080', '720', '480']);
    expect(list[0]).toEqual({ key: 'file', delivery: 'file', bytes: 8e9 });
    expect(list[1]).toMatchObject({ delivery: 'transcode', maxHeight: 1080, maxBitrateKbps: 8000 });
    // As the app reckons it: the bitrate and 512 kb/s of audio over its length, plus 5 %.
    expect(list[1].bytes).toBe(conversionBytes(8000, 7_200_000));
    expect(conversionBytes(8000, 1000)).toBe(Math.ceil(8512 * 125 * 1.05));
  });

  it('every conversion asks a bitrate; a wide picture counts by its width; a copy of parts only converts', () => {
    const wide = qualities(film({ video: { codec: 'h264', width: 1920, height: 800 } }));
    expect(wide.map((q) => q.key)).toContain('1080');
    const parts = qualities(film({ parts: 2 }));
    expect(parts[0].delivery).toBe('transcode');
    expect(parts.every((q) => q.delivery === 'file' || (q.maxBitrateKbps ?? 0) >= 1000)).toBe(true);
    // A small file: only what's below its bitrate, else the smallest.
    const small = qualities(film({ size: 1e8, video: { codec: 'h264', width: 640, height: 360 } }));
    expect(small.map((q) => q.key)).toEqual(['file', '480']);
  });

  it('no file as it is where the server won\'t send it: the operator\'s original files off (its own copies), a copy not read yet', () => {
    const off = { title: { limits: { originalFile: false } } };
    expect(qualities(film(), off).map((q) => q.key)).toEqual(['1080', '720', '480']);
    // A paired server's copy: that server decides.
    expect(qualities(film(), { title: { limits: { originalFile: false }, peers: ['v1'] } })[0].key).toBe('file');
    expect(qualities(film(), { title: { limits: { originalFile: true } } })[0].key).toBe('file');
    // Not read yet (no facts of its picture): converted only.
    expect(qualities(film({ video: undefined })).map((q) => q.delivery)).not.toContain('file');
  });

  it('a conversion\'s size unknown when the copy\'s length is (not read yet): none said, rather than "up to 1 MB"', () => {
    const unread = qualities(film({ video: undefined, durationMs: 0 }));
    expect(unread.length).toBeGreaterThan(0);
    expect(unread.every((q) => q.bytes === undefined)).toBe(true);
    expect(firstQuality(unread, 1e6)?.key).toBe(unread[0].key);
  });

  it('starts on the file when it fits on the device, else the best conversion that does', () => {
    const list = qualities(film());
    expect(firstQuality(list, 50e9)?.key).toBe('file');
    expect(firstQuality(list, 6e9)?.key).toBe('720');
    expect(firstQuality(list, 1e6)?.key).toBe('480');
    expect(firstQuality(list)?.key).toBe('file');
  });

  it('lists the subtitles the player shows, forced ones always kept, the profile’s language checked', () => {
    const choices = subtitleChoices(film());
    expect(choices.map((c) => [c.track.id, c.forced])).toEqual([['s3', false], ['s4', false], ['s5', true]]);
    expect(firstSubtitles(film(), 'fr-CA')).toEqual(['s3']);
    expect(firstSubtitles(film(), undefined)).toEqual([]);
  });

  it('picks a conversion’s audio by the profile, the title’s own, or the site’s language', () => {
    expect(firstAudio(film(), 'fr', 'en')).toBe('a2');
    expect(firstAudio(film(), 'original', 'fr')).toBe('a1');
    expect(firstAudio(film(), undefined, 'fr')).toBe('a2');
    expect(firstAudio(film(), 'ja', 'es')).toBe('a1');
  });

  it('hands the app the file as it is, or a conversion with its height, bitrate and audio', () => {
    const [file, hd] = qualities(film());
    expect(downloadRequest('title_movie_tmdb_1', film(), file, 'a2', ['s3', 's5']))
      .toEqual({ titleId: 'title_movie_tmdb_1', versionId: 'v1', delivery: 'file', subtitles: ['s3'] });
    expect(downloadRequest('title_movie_tmdb_1', film(), hd, 'a2', []))
      .toEqual({ titleId: 'title_movie_tmdb_1', versionId: 'v1', delivery: 'transcode', maxHeight: 1080, maxBitrateKbps: 8000, audioTrack: 'a2', subtitles: [] });
  });

  it('says where a download is; refused, it can be asked again', () => {
    const h = (state: string, percent = 0) => ({ state, percent, bytes: 0, totalBytes: 0, peer: false });
    expect(heldLabel(undefined).key).toBe('download.start');
    expect(heldLabel(h('refused')).key).toBe('download.start');
    expect(heldLabel(h('downloaded')).key).toBe('download.done');
    expect(heldLabel(h('downloading', 42.7))).toEqual({ key: 'download.coming', percent: 42 });
    expect(heldLabel(h('wifi')).key).toBe('download.wifi');
    expect(heldNow(h('refused'))).toBe(false);
    expect(heldNow(h('queued'))).toBe(true);
    expect(heldNow(undefined)).toBe(false);
  });

  it('writes sizes for people', () => {
    expect(bytesText(4.24e9, 'en')).toBe('4.2 GB');
    expect(bytesText(7.5e8, 'en')).toBe('750 MB');
    expect(bytesText(4.24e9, 'fr-CA')).toBe('4,2 Go');
  });
});
