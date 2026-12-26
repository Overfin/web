<!-- The profile's history: each playback of a film or an episode, by day
     (today, yesterday, then the date), the last watched first, each line a
     small picture, the title, its episode or year and the time it was last
     watched, loaded page by page as the person scrolls. A line's × removes
     it at once; Remove all asks first, in a window. Removing changes
     nothing else (what was watched stays marked). A kids profile has
     neither: its account's owner checks what it watched. A title the
     profile may no longer see is listed without its page. Read afresh each
     time. -->
<script lang="ts">
  import { onDestroy, tick } from 'svelte';
  import type { PlaybackEvent, PlaybackPage } from '../lib/sdk/overfin.js';
  import { explain, overfin } from '../lib/client';
  import { confirm, notice } from '../lib/dialog.svelte';
  import { i18n, t, timeOfDay } from '../lib/i18n.svelte';
  import { titlePathOf } from '../lib/paths';
  import { session } from '../lib/session.svelte';
  import { visible } from '../lib/visible';
  import { landed } from '../lib/warm';
  import PageError from '../components/PageError.svelte';
  import Skeleton from '../components/Skeleton.svelte';

  const kids = session.me?.activeProfile?.kind === 'kids';

  async function* read(): AsyncGenerator<PlaybackPage> {
    let cursor: string | undefined;
    do {
      const page = await overfin.playbacks({ limit: 50, cursor });
      yield page;
      cursor = page.nextCursor;
    } while (cursor);
  }

  let items = $state<PlaybackEvent[]>([]);
  let finished = $state(false);
  let error = $state<unknown>();
  let sentinel = $state<HTMLElement>();
  let loading = false;
  let pages: AsyncGenerator<PlaybackPage> | undefined;
  let left = false;
  onDestroy(() => (left = true));

  async function more() {
    if (loading || finished) return;
    pages ??= read();
    loading = true;
    try {
      const { value: page, done } = await pages.next();
      if (left) return;
      if (done) {
        finished = true;
      } else {
        const shown = new Set(items.map((i) => i.id));
        items.push(...page.items.filter((i) => !shown.has(i.id)));
        if (!page.nextCursor) finished = true;
      }
    } catch (err) {
      if (left) return;
      error = err;
      finished = true;
    } finally {
      loading = false;
    }
    await tick();
    if (!left && !finished && sentinel && sentinel.getBoundingClientRect().top < innerHeight * 2) more();
  }
  more().then(landed);

  // The days, in the device's own time: today, yesterday, then the date
  // (the year only when it isn't this one's).
  function dayOf(d: Date): string {
    return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
  }
  function dayLabel(d: Date): string {
    const now = new Date();
    if (dayOf(d) === dayOf(now)) return t('history.today');
    const before = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
    if (dayOf(d) === dayOf(before)) return t('history.yesterday');
    return d.toLocaleDateString(i18n.formats, { weekday: 'long', month: 'long', day: 'numeric', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' });
  }
  const days = $derived.by(() => {
    const out: { key: string; label: string; lines: PlaybackEvent[] }[] = [];
    for (const it of items) {
      const at = new Date(it.at);
      const key = dayOf(at);
      if (out.at(-1)?.key !== key) out.push({ key, label: dayLabel(at), lines: [] });
      out.at(-1)!.lines.push(it);
    }
    return out;
  });

  function name(it: PlaybackEvent): string {
    const title = it.title;
    return title.kind === 'episode' && title.series ? `${title.series.name} · ${title.name}` : title.name;
  }
  function sub(it: PlaybackEvent): string {
    const title = it.title;
    if (title.kind === 'episode') return t('item.seasonEpisodeShort', { season: title.seasonNumber ?? '?', episode: title.episodeNumber ?? '?' });
    return title.year ? String(title.year) : '';
  }
  function picture(it: PlaybackEvent) {
    const images = it.title.images;
    return images?.thumb ?? images?.backdrops?.[0] ?? images?.primary;
  }

  // Removed at once; the focus goes to the line after it (else the one
  // before), not to the top of the page.
  async function remove(it: PlaybackEvent, e: MouseEvent) {
    const line = (e.currentTarget as HTMLElement).closest('li');
    const next = (line?.nextElementSibling ?? line?.previousElementSibling)?.querySelector<HTMLElement>('a, button');
    try {
      await overfin.removePlaybacks(it.id);
    } catch (err) {
      await notice(explain(err));
      return;
    }
    items = items.filter((i) => i.id !== it.id);
    if (next) requestAnimationFrame(() => next.focus());
  }

  async function removeAll() {
    if (!(await confirm(t('history.removeAllConfirm'), true))) return;
    try {
      await overfin.removePlaybacks();
    } catch (err) {
      await notice(explain(err));
      return;
    }
    items = [];
    finished = true;
  }
</script>

<div class="head">
  <h1>{t('history.title')}</h1>
  {#if !kids && items.length}
    <button class="all" onclick={removeAll}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3" /></svg>
      {t('history.removeAll')}
    </button>
  {/if}
</div>
{#each days as day (day.key)}
  <section>
    <h2>{day.label}</h2>
    <ul>
      {#each day.lines as it (it.id)}
        <li>
          <svelte:element this={it.linked ? 'a' : 'div'} class="line" href={it.linked ? titlePathOf(it.title) : undefined}>
            <span class="thumb">
              {#if picture(it)}<img src={overfin.imageUrl(picture(it)!, 'small')} alt="" loading="lazy" />{/if}
            </span>
            <span class="text">
              <span class="name">{name(it)}</span>
              <span class="sub">{sub(it)}</span>
            </span>
            <span class="time">{timeOfDay(new Date(it.at))}</span>
          </svelte:element>
          {#if !kids}
            <button class="remove" aria-label={t('history.remove')} title={t('history.remove')} onclick={(e) => remove(it, e)}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </button>
          {/if}
        </li>
      {/each}
    </ul>
  </section>
{/each}
{#if !items.length && !finished}
  <Skeleton kind="grid" />
{/if}
{#if finished && !items.length && !error}
  <p class="muted">{t('history.empty')}</p>
{/if}
{#if error}
  <PageError {error} />
{:else if !finished}
  <div bind:this={sentinel} use:visible={more}></div>
{/if}

<style>
  .head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 16px;
    flex-wrap: wrap;
    max-width: 860px;
    margin-inline: auto;
  }
  section, .muted {
    max-width: 860px;
    margin-inline: auto;
  }
  section {
    margin-bottom: 28px;
  }
  h2 {
    margin: 0 0 8px;
    font-size: 15px;
    font-weight: 600;
    color: var(--muted);
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    background: var(--panel);
    border: 1px solid var(--border);
    border-radius: var(--radius);
    overflow: hidden;
  }
  li {
    display: flex;
    align-items: center;
    gap: 4px;
    padding-right: 8px;
  }
  li + li {
    border-top: 1px solid var(--border);
  }
  .line {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 16px;
    padding: 10px 8px 10px 16px;
    min-height: 64px;
    color: var(--text);
    text-decoration: none;
    border-radius: var(--radius-s);
  }
  a.line:hover .name, a.line:focus-visible .name {
    color: var(--accent-hover);
  }
  .thumb {
    width: 96px;
    height: 54px;
    flex: none;
    border-radius: var(--radius-s);
    background: var(--panel-3);
    overflow: hidden;
  }
  .thumb img {
    width: 100%;
    height: 100%;
    object-fit: cover;
    display: block;
  }
  .text {
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .name {
    font-size: 16px;
    font-weight: 600;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .sub, .time {
    font-size: 14px;
    color: var(--muted);
  }
  .time {
    flex: none;
  }
  .remove {
    width: 44px;
    height: 44px;
    flex: none;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    border: 0;
    border-radius: var(--radius-s);
    background: transparent;
    box-shadow: none;
    color: var(--muted);
  }
  .remove:hover, .remove:focus-visible {
    background: var(--panel-3);
    color: var(--text);
  }
  .all {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  svg {
    width: 20px;
    height: 20px;
    fill: none;
    stroke: currentColor;
    stroke-width: 2;
    stroke-linecap: round;
    stroke-linejoin: round;
  }
  .all svg {
    width: 18px;
    height: 18px;
  }
  @media (max-width: 520px) {
    .thumb {
      width: 72px;
      height: 40px;
    }
    .line {
      gap: 12px;
      padding-left: 12px;
    }
  }
</style>
