// What the tab keeps for the profile in use (pages, lists, home rows, the
// slideshow, the wishlist, pictures asked for, an Undo offer), all dropped
// when another profile is chosen: kept keys carry the profile, but answers
// on their way, or read before the site knew of the change, would land
// under the old one's.

import { forgetAllHome } from './homecache';
import { forgetPages } from './pagecache';
import { forgetPictured } from './titlecache';
import { dropUndo } from './undo.svelte';
import { forgetWishes } from './wishlist.svelte';

/** forgetTabState drops everything kept for a profile in this tab. */
export function forgetTabState() {
  forgetPages();
  forgetAllHome();
  forgetWishes();
  forgetPictured();
  dropUndo();
}
