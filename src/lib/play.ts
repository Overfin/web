// Where the next playback starts, when the person just chose (resume, or
// from the start). After a reload there's no choice, and the SDK resumes
// where the profile left off.
import { playPath, titlePath } from './paths';
import { canGoBack, go, replace } from './router.svelte';

let chosenStart: number | undefined;

/** play plays a title from positionMs; without it, where the profile left
 * off, as the server says when it starts. */
export function play(itemId: string, positionMs?: number) {
  chosenStart = positionMs;
  go(playPath(itemId));
}

/** playInstead plays another title in the player's place (the next
 * episode): Back still leads where the player was opened from. */
export function playInstead(itemId: string, positionMs: number) {
  chosenStart = positionMs;
  replace(playPath(itemId));
}

/** takeStart returns the chosen start, once. */
export function takeStart(): number | undefined {
  const start = chosenStart;
  chosenStart = undefined;
  return start;
}

/** leavePlayer leaves the player: back where the person came from, or,
 * opened from a link, to the title's page. */
export function leavePlayer(titleId: string) {
  if (canGoBack()) history.back();
  else replace(titlePath(titleId));
}

/** atEnd says what the end of a playback leads to: the next episode,
 * unless cancelled; else (a film, a series' last episode, or Cancel) out
 * of the player, whose stream is over. */
export function atEnd(hasNext: boolean, dismissed: boolean): 'next' | 'leave' {
  return hasNext && !dismissed ? 'next' : 'leave';
}
