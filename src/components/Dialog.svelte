<!-- The dialog on screen, if any (see lib/dialog.svelte.ts). -->
<script lang="ts">
  import { dialog } from '../lib/dialog.svelte';
  import { t } from '../lib/i18n.svelte';

  let element = $state<HTMLDialogElement>();
  let pin = $state('');
  const pinPattern = '[0-9]{4,8}';
  // The request the dialog was opened for.
  let shown: unknown = null;

  $effect(() => {
    if (dialog.current && element && !element.open) {
      pin = '';
      shown = dialog.current;
      element.showModal();
    }
  });

  // Closed without a cancel event (Chrome skips it on a second Escape with
  // no click between): cancelled all the same, or whoever asked, and every
  // dialog after, would wait forever. Not one this page closed itself: by
  // the time that close event comes, the next request may be showing.
  function closed() {
    if (dialog.current && dialog.current === shown && !element?.open) close(null);
  }

  function close(value: string | boolean | null) {
    const request = dialog.current;
    dialog.current = null;
    element?.close();
    request?.resolve(value);
  }
</script>

<dialog bind:this={element} oncancel={() => close(null)} onclose={closed}>
  {#if dialog.current}
    {@const request = dialog.current}
    <form method="dialog" onsubmit={(event) => { event.preventDefault(); close(request.kind === 'pin' ? pin : true); }}>
      <p>{request.message}</p>
      {#if request.kind === 'pin'}
        <!-- svelte-ignore a11y_autofocus -->
        <input bind:value={pin} inputmode="numeric" autocomplete="off" pattern={pinPattern} maxlength="8" required autofocus aria-label={request.message} />
      {/if}
      <div class="actions">
        <button type="submit" class={request.danger ? 'danger' : 'primary'}>{t('common.ok')}</button>
        {#if request.kind !== 'notice'}
          <button type="button" onclick={() => close(null)}>{t('common.cancel')}</button>
        {/if}
      </div>
    </form>
  {/if}
</dialog>
