<!-- Downloading a film or an episode, in Overfin's app: the version (when
     there are several), the quality (the file as it is, or converted, each
     with its size), the audio a conversion holds, and the subtitles to
     keep with it (the profile's language checked; forced ones always
     come along). Download hands it to the app's queue (lib/downloads). -->
<script lang="ts">
  import type { Title } from '../lib/sdk/overfin.js';
  import { audioLabel, audioMenu, copyLabel, DownloadsError, subtitleLabel } from '../lib/sdk/overfin.js';
  import { untrack } from 'svelte';
  import { i18n, t } from '../lib/i18n.svelte';
  import { session } from '../lib/session.svelte';
  import { downloads, downloadsFor, sendDownload } from '../lib/downloads.svelte';
  import { bytesText, downloadRequest, firstAudio, firstQuality, firstSubtitles, qualities, subtitleChoices } from '../lib/downloadchoice';
  import Modal from './Modal.svelte';

  let { title, close }: { title: Title; close: () => void } = $props();

  const copies = $derived(title.copies ?? []);
  const profile = $derived(session.me?.activeProfile);
  // svelte-ignore state_referenced_locally
  let versionId = $state(title.copies?.[0]?.id ?? '');
  const copy = $derived(copies.find((c) => c.id === versionId) ?? copies[0]);
  const list = $derived(copy ? qualities(copy, { title }) : []);
  let qualityKey = $state('');
  let audioTrack = $state<string | undefined>();
  let subtitles = $state<string[]>([]);
  let message = $state('');
  let sending = $state(false);
  // Each version starts from its own first choices (and only a version
  // picked sets them again).
  $effect(() => {
    const c = copy;
    if (!c) return;
    untrack(() => {
      qualityKey = firstQuality(qualities(c, { title }), downloads.info?.freeBytes)?.key ?? '';
      audioTrack = firstAudio(c, profile?.audioLanguage, i18n.locale);
      subtitles = firstSubtitles(c, profile?.subtitleLanguage);
      message = '';
    });
  });
  const quality = $derived(list.find((q) => q.key === qualityKey));
  const audios = $derived(copy ? audioMenu(copy) : []);
  const choices = $derived(copy ? subtitleChoices(copy) : []);
  const size = (n: number) => bytesText(n, i18n.formats);
  const mbps = (kbps: number) => `${(kbps / 1000).toLocaleString(i18n.formats, { maximumFractionDigits: 1 })} Mb/s`;

  function toggle(id: string, on: boolean) {
    subtitles = on ? [...subtitles.filter((s) => s !== id), id] : subtitles.filter((s) => s !== id);
  }

  async function submit(event: SubmitEvent) {
    event.preventDefault();
    if (!downloadsFor() || !copy || !quality) return;
    sending = true;
    message = '';
    try {
      // Closed once the app has it (not if it was closed meanwhile).
      await sendDownload(downloadRequest(title.id, copy, quality, audioTrack, subtitles));
    } catch (err) {
      if (err instanceof DownloadsError && err.type === 'no-space') {
        message = t('download.noSpace', { need: size(Number(err.details.needBytes) || quality.bytes || 0), free: size(Number(err.details.freeBytes) || 0) });
      } else if (err instanceof DownloadsError && err.type === 'not-found') {
        message = t('download.notFound');
      } else {
        message = t('download.failed');
      }
    } finally {
      sending = false;
    }
  }
</script>

<Modal title={t('download.dialogTitle', { name: title.name })} {close}>
  <form class="stack download" onsubmit={submit}>
    {#if copies.length > 1}
      <label class="field">
        <span>{t('download.version')}</span>
        <select bind:value={versionId}>
          {#each copies as c (c.id)}<option value={c.id}>{copyLabel(c, i18n.locale, copies)}</option>{/each}
        </select>
      </label>
    {/if}
    <fieldset class="field plain">
      <h3>{t('download.quality')}</h3>
      {#each list as q (q.key)}
        <label class="check">
          <input type="radio" name="download-quality" value={q.key} bind:group={qualityKey} />
          <span>
            {q.delivery === 'file' ? t('download.asItIs') : t('download.converted', { height: q.maxHeight ?? '', rate: mbps(q.maxBitrateKbps ?? 0) })}
            {#if q.bytes !== undefined}<span class="muted small">{' · ' + (q.delivery === 'file' ? size(q.bytes) : t('download.atMost', { size: size(q.bytes) }))}</span>{/if}
          </span>
        </label>
      {/each}
    </fieldset>
    {#if quality?.delivery === 'transcode' && audios.length > 1}
      <label class="field">
        <span>{t('download.audio')}</span>
        <select bind:value={audioTrack}>
          {#each audios as a (a.id)}<option value={a.id}>{audioLabel(a, i18n.locale)}</option>{/each}
        </select>
      </label>
    {/if}
    <fieldset class="field plain">
      <h3>{t('download.subtitles')}</h3>
      {#each choices as c (c.track.id)}
        <label class="check">
          <input type="checkbox" checked={c.forced || subtitles.includes(c.track.id)} disabled={c.forced}
            onchange={(e) => toggle(c.track.id, e.currentTarget.checked)} />
          <span>{subtitleLabel(c.track, i18n.locale)}{#if c.forced}<span class="muted small">{' · ' + t('download.forcedAlways')}</span>{/if}</span>
        </label>
      {:else}
        <p class="muted small">{t('download.noSubtitles')}</p>
      {/each}
    </fieldset>
    {#if downloads.info?.wifiOnly}<p class="muted small">{t('download.wifiOnly')}</p>{/if}
    {#if message}<p class="error">{message}</p>{/if}
    <div class="actions">
      <button type="button" onclick={close}>{t('common.cancel')}</button>
      <button type="submit" class="primary" disabled={sending || !quality}>{t('download.start')}</button>
    </div>
  </form>
</Modal>

<style>
  .plain { border: none; padding: 1rem 0 0; margin: 0; min-width: 0; }
  .download .field:first-child { border-top: none; padding-top: 0; }
</style>
