<!-- A film's or an episode's download, in Overfin's app (lib/downloads):
     Download opens the dialog; once asked, the button says where it is
     (downloaded, coming, its percent, waiting) and opens the app's
     downloads screen, where it's paused or deleted. icon: the small
     round button of an episode's row. Nothing unless downloads are
     offered. -->
<script lang="ts">
  import type { Title, TitleSummary } from '../lib/sdk/overfin.js';
  import { t } from '../lib/i18n.svelte';
  import { notice } from '../lib/dialog.svelte';
  import { explain } from '../lib/client';
  import { titleOf } from '../lib/titlecache';
  import { askFor, canDownload, heldOf, openDownloads, watchHeld } from '../lib/downloads.svelte';
  import { session } from '../lib/session.svelte';
  import { heldLabel, heldNow } from '../lib/downloadchoice';
  import ButtonIcon from './ButtonIcon.svelte';
  import { onTV } from '../lib/tv';

  let { item, icon = false }: { item: TitleSummary; icon?: boolean } = $props();

  const shown = $derived(canDownload() && !!item.playable && (item.kind === 'movie' || item.kind === 'episode'));
  // Watched while shown, asked again for another profile.
  $effect(() => {
    void session.me?.activeProfile?.id;
    if (shown) return watchHeld([item.id]);
  });
  const held = $derived(heldOf(item.id));
  const label = $derived(heldLabel(held));
  const text = $derived(label.percent !== undefined ? t(label.key, { percent: label.percent }) : t(label.key));

  async function act() {
    if (heldNow(held)) {
      openDownloads();
      return;
    }
    try {
      // The dialog needs the copies and their tracks: an episode's row has none.
      const have = 'copies' in item && (item as Title).copies ? (item as Title) : null;
      await askFor(() => (have ? Promise.resolve(have) : titleOf(item.id)));
    } catch (err) {
      await notice(explain(err));
    }
  }
</script>

{#if shown}
  {#if icon}
    <!-- On a TV, after the row's own stop along the arrows, as the
         watched mark beside it (lib/spatial). -->
    <button class="toggle" class:on={label.key === 'download.done'} type="button" aria-label={`${text} : ${item.name}`} title={text}
      data-arrows={onTV ? 'after' : undefined} onclick={act}>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        {#if label.key === 'download.done'}
          <path class="fill" d="M9.6 15.4 5.3 11.1l1.4-1.4 2.9 2.9 7.7-7.7 1.4 1.4zM5 18h14v2H5z" />
        {:else}
          <path class="fill" d="M11 4h2v8.2l3.1-3.1 1.4 1.4-5.5 5.5-5.5-5.5 1.4-1.4 3.1 3.1zM5 18h14v2H5z" />
        {/if}
      </svg>
    </button>
  {:else}
    <button type="button" onclick={act}>
      <ButtonIcon name={label.key === 'download.done' ? 'downloaded' : 'download'}>{text}</ButtonIcon>
    </button>
  {/if}
{/if}

<style>
  /* The tray's shapes are filled, where the marks beside it are drawn. */
  .toggle svg .fill { fill: currentColor; stroke: none; }
</style>
