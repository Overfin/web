<!-- A library, or one of the operator's categories: its titles, sorted
     and filtered (genre, decade, what the profile watched) as the person
     chooses, loaded page by page as they scroll. Choices live in the
     address, a shuffle's seed too, so a reload shows the same page. -->
<script module lang="ts">
  // The filter just changed with the keyboard: the page is shown anew
  // for its address, and its select gets the focus back (else it falls to
  // the page, and the next arrow scrolls instead of choosing).
  let refocus = '';
  let refocusAt = 0;
</script>

<script lang="ts">
  import { onDestroy, tick } from 'svelte';
  import type { Genre, TitleQuery, TitlePage, TitleSummary } from '../lib/sdk/overfin.js';
  import { overfin } from '../lib/client';
  import { forgetList, keepList, keptList } from '../lib/pagecache';
  import { t, tn, type Key } from '../lib/i18n.svelte';
  import { lastSort, rememberLibrary, rememberSort } from '../lib/lastlibrary';
  import { listKey as keyOf, listQuery, listSort, listSorts, type ListKept } from '../lib/lists';
  import { go } from '../lib/router.svelte';
  import { loadCategories, loadLibraries, session } from '../lib/session.svelte';
  import { categoryIdOf, categoryPath, correct } from '../lib/paths';
  import { visible } from '../lib/visible';
  import { landed } from '../lib/warm';
  import Card from '../components/Card.svelte';
  import GenreMenu from '../components/GenreMenu.svelte';
  import GenreRows from '../components/GenreRows.svelte';
  import PageError from '../components/PageError.svelte';
  import Skeleton from '../components/Skeleton.svelte';

  let { id, params, category = false }: { id: string; params: URLSearchParams; category?: boolean } = $props();

  // What the profile did with the titles, as a filter.
  const shows = ['all', 'unwatched', 'watched', 'inProgress', 'favorites'] as const;
  type Show = (typeof shows)[number];
  const thisDecade = Math.floor(new Date().getFullYear() / 10) * 10;
  const decades = Array.from({ length: 8 }, (_, i) => thisDecade - 10 * i);

  // What's listed: a library, or a category (films and series alike).
  const library = $derived(category ? session.categories.find((c) => c.id === id) : session.libraries.find((l) => l.id === id));
  const siblings = $derived(category ? session.categories : session.libraries);
  // A category's address is its name (lib/paths); a library's, its ID.
  const base = $derived.by(() => {
    const c = category ? session.categories.find((x) => x.id === id) : undefined;
    return c ? categoryPath(c, session.categories) : `/${category ? 'category' : 'library'}/${id}`;
  });
  // Opened by its ID (an old address): its name instead.
  $effect(() => {
    if (category) correct(base, (parts) => categoryIdOf(parts[0], session.categories) === id);
  });
  // svelte-ignore state_referenced_locally
  if (!category) rememberLibrary(id);
  // The libraries, or the categories, failed to read: asked again here.
  // svelte-ignore state_referenced_locally
  if (category ? session.categoriesError !== undefined : session.librariesError !== undefined) {
    // svelte-ignore state_referenced_locally
    (category ? loadCategories() : loadLibraries()).then(() => more());
  }
  // The page is shown anew for another library or sort (App keys it on the
  // address).
  // Without one in the address, the sort the profile last chose.
  const profile = $derived(session.me?.activeProfile?.id);
  const sort = $derived.by(() => {
    const value = params.get('sort') || lastSort(profile) || 'name';
    return listSort(value);
  });
  const seed = $derived(params.get('seed') || undefined);
  const genre = $derived(params.get('genre') || '');
  const show = $derived<Show>(shows.includes(params.get('show') as Show) ? (params.get('show') as Show) : 'all');
  // A decade, or "older" (before the last one listed).
  const decade = $derived(params.get('decade') || '');
  const filtered = $derived(!!genre || show !== 'all' || !!decade);
  // A category opens on its genres to browse; its whole list, sorted and
  // filtered, is a choice away.
  const browsing = $derived(category && !filtered && !params.get('sort') && params.get('view') !== 'all');

  let genres = $state<Genre[]>([]);
  $effect(() => {
    // Only the answer for the one shown now: the page made with no ID
    // (the categories not read yet) asked for every genre, maybe
    // answered after the category's own.
    const asked = id;
    (category ? overfin.genres(undefined, asked) : overfin.genres(asked)).then((all) => {
      if (asked === id) genres = all;
    }, () => {});
  });

  /** change goes to this library with one choice changed (a new shuffle). */
  function change(name: string, value: string) {
    refocus = name;
    refocusAt = Date.now();
    const next = new URLSearchParams(params);
    next.delete('seed');
    if (name === 'sort') rememberSort(profile, value);
    if (value && value !== 'all' && !(name === 'sort' && value === 'name')) next.set(name, value);
    else next.delete(name);
    // Changed from a category's list: its list still, not its genre rows,
    // once nothing else is left in the address (a sort back to name).
    if (category) next.set('view', 'all');
    const q = next.toString();
    go(`${base}${q ? '?' + q : ''}`);
  }

  $effect(() => {
    // The genres' select shows once its genres are read: tried again then.
    void genres.length;
    if (!refocus || Date.now() - refocusAt > 5000) return;
    const select = document.querySelector<HTMLSelectElement>(`select[data-filter="${refocus}"]`);
    if (!select) return;
    refocus = '';
    select.focus({ preventScroll: true });
  });

  // What was read of this list in this tab, as far as it was scrolled,
  // shows at once when it's opened again (pagecache).
  // svelte-ignore state_referenced_locally
  let shuffle = $state(seed ?? '');
  const listKey = $derived(keyOf(profile, base, params, sort, shuffle));
  // svelte-ignore state_referenced_locally
  const kept = keptList<ListKept>(listKey);
  let items = $state<TitleSummary[]>(kept?.items ?? []);
  let total = $state<number | undefined>(kept?.total);
  let finished = $state(kept?.finished ?? false);
  let error = $state<unknown>();
  let sentinel = $state<HTMLElement>();
  let loading = false;
  let pages: AsyncGenerator<TitlePage> | undefined = kept?.pages;
  function keepIt() {
    keepList(listKey, { items: $state.snapshot(items), total, finished, pages });
  }
  // Left while a page is on its way: that page would land in this list,
  // gone, and the kept reader would go on after it, a page of titles
  // missing from the list shown next. Read again from the start then.
  let left = false;
  onDestroy(() => {
    left = true;
    if (loading) forgetList(listKey);
  });

  function query(): TitleQuery {
    return listQuery(id, category, library && 'kind' in library ? library.kind : undefined, {
      sort, seed, genre, show,
      ...(decade === 'older' ? { yearTo: decades[decades.length - 1] - 1 }
        : decade ? { yearFrom: +decade, yearTo: +decade + 9 } : {}),
    });
  }

  async function more() {
    if (loading || finished || !library) return;
    pages ??= overfin.pages(query());
    loading = true;
    try {
      const { value: page, done } = await pages.next();
      if (left) return;
      if (done) {
        finished = true;
        keepIt();
        return;
      }
      // A title already here (one added or removed on the server between
      // two pages shifts them) isn't shown twice: the grid is keyed by ID.
      const shown = new Set(items.map((i) => i.id));
      items.push(...page.items.filter((i) => !shown.has(i.id)));
      if (page.totalCount !== undefined) total = page.totalCount;
      if (page.seed && !seed) {
        const next = new URLSearchParams(params);
        next.set('seed', page.seed);
        shuffle = page.seed;
        history.replaceState(history.state, '', `${base}?${next}`);
      }
      if (!page.nextCursor) finished = true;
      keepIt();
    } catch (err) {
      if (left) return;
      error = err;
      finished = true;
      // Its reader is spent: kept, the list would come back as if whole.
      forgetList(listKey);
    } finally {
      loading = false;
    }
    // Still room on screen: the next page right away.
    await tick();
    if (!left && !finished && sentinel && sentinel.getBoundingClientRect().top < innerHeight * 2) more();
  }
  // The first page as the page opens: the end of the list may be out of
  // reach under a tall placeholder (two columns on a phone).
  // svelte-ignore state_referenced_locally
  if (!items.length && !finished) more().then(landed);
  else landed();
</script>

{#if !library}
  <!-- Not there, or not read (the failure in words, not "not found"). -->
  {@const why = category ? session.categoriesError : session.librariesError}
  {#if why !== undefined}
    <PageError error={why} />
  {:else}
    <PageError notFound />
  {/if}
{:else}
  <!-- With several libraries, their names on top: this one marked. A
       category's are in the menu already. -->
  {#if !category && siblings.length > 1}
    <nav class="pills" aria-label={t('nav.libraries')}>
      {#each siblings as l (l.id)}
        <a href="/library/{l.id}" class:active={l.id === id} aria-current={l.id === id ? 'page' : undefined}>{l.name}</a>
      {/each}
    </nav>
    <h1 class="sr-only">{library.name}</h1>
  {:else if category && genres.length}
    <div class="title-row">
      <h1>{library.name}</h1>
      <GenreMenu {base} {genres} {genre} />
    </div>
  {:else}
    <h1>{library.name}</h1>
  {/if}
  {#if browsing}
    <GenreRows category={id} {base} {genres} />
    <p class="everything"><a href="{base}?view=all">{t('genres.everything', { count: total ?? '' })}</a></p>
  {:else}
  <div class="toolbar">
    <select aria-label={t('library.sort')} value={sort} data-filter="sort" onchange={(event) => change('sort', event.currentTarget.value)}>
      {#each listSorts as value (value)}
        <option {value}>{t(`library.sort.${value}` as Key)}</option>
      {/each}
    </select>
    {#if genres.length && !category}
      <select aria-label={t('library.genre')} value={genre} data-filter="genre" onchange={(event) => change('genre', event.currentTarget.value)}>
        <option value="">{t('library.genre.all')}</option>
        {#each genres as g (g.name)}
          <option value={g.name}>{g.name}</option>
        {/each}
      </select>
    {/if}
    <select aria-label={t('library.decade')} value={decade} data-filter="decade" onchange={(event) => change('decade', event.currentTarget.value)}>
      <option value="">{t('library.decade.all')}</option>
      {#each decades as d (d)}
        <option value={String(d)}>{t('library.decade.one', { decade: d })}</option>
      {/each}
      <option value="older">{t('library.decade.older', { year: decades[decades.length - 1] })}</option>
    </select>
    <select aria-label={t('library.show')} value={show} data-filter="show" onchange={(event) => change('show', event.currentTarget.value)}>
      {#each shows as value (value)}
        <option {value}>{t(`library.show.${value}` as Key)}</option>
      {/each}
    </select>
    {#if filtered}
      <!-- Back to the whole list, not to a category's genre rows. -->
      <button class="link" type="button" onclick={() => {
        const keep = new URLSearchParams();
        if (sort !== 'name') keep.set('sort', sort);
        if (category) keep.set('view', 'all');
        go(keep.size ? `${base}?${keep}` : base);
      }}>{t('library.clear')}</button>
    {/if}
    {#if total !== undefined}
      <span class="muted count">{tn('library.count', total)}</span>
    {/if}
  </div>
  <div class="grid">
    {#each items as item (item.id)}
      <Card {item} />
    {/each}
  </div>
  {#if !items.length && !finished}
    <Skeleton kind="grid" />
  {/if}
  {#if finished && !items.length && !error}
    <p class="muted">{filtered ? t('library.noMatch') : t('common.nothingYet')}</p>
  {/if}
  {#if error}
    <PageError {error} />
  {:else if !finished}
    <div bind:this={sentinel} use:visible={more}></div>
  {/if}
  {/if}
{/if}
