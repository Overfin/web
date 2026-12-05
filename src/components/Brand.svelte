<!-- The site's brand, in the header: Overfin's banner, or the operator's
     (the one for dark pages, as the header is; Overfin's while they
     uploaded none). The light one, when there's one, is there hidden, for
     an operator's own stylesheet. -->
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
    <img class:dark={!!brand.banner.light} src={brand.banner.dark} alt={brand.name} />
    {#if brand.banner.light}<img class="light" src={brand.banner.light} alt={brand.name} />{/if}
  {/if}
</a>
