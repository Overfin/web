import { describe, expect, it } from 'vitest';
import { mediaKey } from './mediakeys';

describe('media keys', () => {
  it("reads a webOS remote's numbers, which come with no name", () => {
    expect([415, 19, 413, 412, 417].map((keyCode) => mediaKey({ key: 'Unidentified', keyCode }))).toEqual(['play', 'pause', 'stop', 'rewind', 'forward']);
    expect(mediaKey({ key: '', keyCode: 19 })).toBe('pause');
  });

  it('reads the keys by their names', () => {
    expect(['MediaPlay', 'MediaPause', 'MediaStop', 'MediaRewind', 'MediaFastForward'].map((key) => mediaKey({ key, keyCode: 0 })))
      .toEqual(['play', 'pause', 'stop', 'rewind', 'forward']);
  });

  it('leaves other keys alone, Play/Pause as one key too (the Media Session has it)', () => {
    expect(mediaKey({ key: 'ArrowLeft', keyCode: 37 })).toBeNull();
    expect(mediaKey({ key: 'Enter', keyCode: 13 })).toBeNull();
    expect(mediaKey({ key: 'MediaPlayPause', keyCode: 179 })).toBeNull();
  });
});
