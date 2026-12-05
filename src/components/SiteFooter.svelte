<!-- The bottom of every page but the player: "Powered by Overfin" under
     the operator's own banner (never under Overfin's), then, on the home
     page only, TMDB's attribution, last: its terms ask for it somewhere,
     not everywhere. -->
<script lang="ts">
  import { brand } from '../lib/brand.svelte';
  import PoweredBy from './PoweredBy.svelte';
  import TMDBNotice from './TMDBNotice.svelte';

  let { tmdb = false }: { tmdb?: boolean } = $props();
  const powered = $derived(brand.custom && !!brand.banner.dark);
</script>

{#if powered || tmdb}
  <footer class="site-foot">
    {#if powered}<PoweredBy />{/if}
    {#if tmdb}<TMDBNotice />{/if}
  </footer>
{/if}
