// A remote's or a keyboard's media keys, as the player acts on them: by
// their names, or by the numbers a TV sends with no name (webOS 7: Play
// 415, Pause 19, Stop 413, Rewind 412, Fast-forward 417, seen 2026-12-06).
// Play and Pause are each one way, never a toggle, so that a browser that
// also hands its media keys to the Media Session doesn't act twice.

export type MediaKey = 'play' | 'pause' | 'stop' | 'rewind' | 'forward';

const byName: Record<string, MediaKey> = {
  MediaPlay: 'play', MediaPause: 'pause', MediaStop: 'stop', MediaRewind: 'rewind', MediaFastForward: 'forward',
};
const byNumber: Record<number, MediaKey> = { 415: 'play', 19: 'pause', 413: 'stop', 412: 'rewind', 417: 'forward' };

/** mediaKey is what a key does in the player, or null for a key that isn't one. */
export function mediaKey(event: { key: string; keyCode?: number }): MediaKey | null {
  return byName[event.key] ?? (event.keyCode !== undefined ? byNumber[event.keyCode] : undefined) ?? null;
}
