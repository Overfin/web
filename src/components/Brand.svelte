<!-- The site's brand, in the header: Overfin's banner, or the operator's
     (the one for dark pages, the site being dark; Overfin's while they
     uploaded none). -->
<script lang="ts">
  import { brand } from '../lib/brand.svelte';
  import OverfinBanner from './OverfinBanner.svelte';
</script>

<a class="brand" href="/" aria-label={brand.name}>
  {#if !brand.ready}
    <span class="pending"></span>
  {:else if !brand.custom || !brand.banner.dark}
    <OverfinBanner />
  {:else}
    <img src={brand.banner.dark} alt={brand.name} />
  {/if}
</a>
