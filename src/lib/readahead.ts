// What the site reads ahead, and when it doesn't. Only the home page's
// slideshow loads pictures ahead (lib/warm), with one written exception:
// a card hovered or focused reads its title's page and the pictures its
// top shows, and an episode's page its previous and next episodes'
// (lib/titlecache). Neither while a video plays, nor when the browser
// asks to save data; nor on a TV, where each caller checks.
import { router } from './router.svelte';

/** saveData says the browser asks to save data (Save-Data). */
function saveData(): boolean {
  return !!(navigator as { connection?: { saveData?: boolean } }).connection?.saveData;
}

/** readAheadPaused says nothing is to be read ahead now: a video plays,
 * or the browser asks to save data. */
export function readAheadPaused(): boolean {
  return saveData() || router.route.parts[0] === 'play';
}
