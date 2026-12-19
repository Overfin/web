<!-- The bar on top of every screen except the profile picker, account setup
     and the player: home, discovery, the operator's categories, and the
     libraries unless the operator took them out (one item, however
     many there are), then a menu for who's watching (the profile's list, its favorites,
     in Overfin's app its downloads, switching, managing profiles, the account, logging out).
     On phones the sections open from a button on the left, as a list under
     the header; it closes with a tap outside, Escape, or going somewhere. -->
<script lang="ts">
  import { tick } from 'svelte';
  import { isError, leave, overfin, stay } from '../lib/client';
  import { notice } from '../lib/dialog.svelte';
  import { t } from '../lib/i18n.svelte';
  import { librariesHref } from '../lib/lastlibrary';
  import { categoryIdOf, categoryPath } from '../lib/paths';
  import Brand from './Brand.svelte';
  import { router } from '../lib/router.svelte';
  import { session, setPicked } from '../lib/session.svelte';
  import { canDownload, openDownloads } from '../lib/downloads.svelte';
  import { startHere } from '../lib/spatial';

  const here = $derived(router.route.parts);
  // On a TV, the home page starts the remote on Home.
  let homeLink: HTMLAnchorElement | undefined = $state();
  $effect(() => {
    if (here.length === 0) startHere(homeLink);
  });
  const name = $derived(session.me?.activeProfile?.name ?? t('nav.chooseProfile'));
  // Where Libraries leads: read again as the address changes.
  const libraries = $derived((void router.route, librariesHref(session.libraries)));

  let open = $state(false);
  let sections = $state<HTMLElement>();
  // Whether the sections' line has more to either side (phones).
  let moreLeft = $state(false);
  let moreRight = $state(false);

  function edges() {
    if (!sections) return;
    moreLeft = sections.scrollLeft > 1;
    moreRight = sections.scrollLeft + sections.clientWidth < sections.scrollWidth - 1;
  }

  // The open section in view, as the address or the sections change.
  $effect(() => {
    void router.route;
    void session.categories;
    void session.libraries;
    void session.collections;
    tick().then(() => {
      const active = sections?.querySelector<HTMLElement>('a.active');
      if (sections && active && sections.scrollWidth > sections.clientWidth) {
        sections.scrollLeft = active.offsetLeft - sections.offsetLeft - (sections.clientWidth - active.offsetWidth) / 2;
      }
      edges();
    });
  });
  // Scrolled from the top: the veil behind the header then reaches further
  // down, over what passes under it (app.css).
  let scrolled = $state(typeof window !== 'undefined' && window.scrollY > 0);
  function scrolling() {
    const now = window.scrollY > 0;
    if (now !== scrolled) scrolled = now;
  }
  let menu: HTMLDivElement;
  let toggle: HTMLButtonElement;
  // The sections' list, on phones.
  let sectionsOpen = $state(false);
  let sectionsToggle = $state<HTMLButtonElement>();

  // The menus close when the address changes.
  $effect(() => {
    void router.route;
    open = false;
    sectionsOpen = false;
  });

  // Opened, the list takes the focus on its first section, so Tab and
  // Shift+Tab go through it at once (Escape gives it back to the button).
  async function toggleSections() {
    sectionsOpen = !sectionsOpen;
    if (!sectionsOpen) return;
    await tick();
    sections?.querySelector<HTMLElement>('a')?.focus();
  }

  function outside(event: MouseEvent) {
    const target = event.target as Node;
    if (open && !menu.contains(target)) open = false;
    if (sectionsOpen && !sections?.contains(target) && !sectionsToggle?.contains(target)) sectionsOpen = false;
  }

  function keydown(event: KeyboardEvent) {
    if (event.key !== 'Escape') return;
    if (open) {
      open = false;
      toggle.focus();
    } else if (sectionsOpen) {
      sectionsOpen = false;
      sectionsToggle?.focus();
    }
  }

  // Signed out only once the server says so: failed (offline, the server
  // down), the session is still there, and the page says so and stays.
  async function logout() {
    leave();
    let out: { logoutUrl?: string } = {};
    try {
      out = await overfin.logout();
    } catch (err) {
      // Already signed out (the session gone): as good as done.
      if (!isError(err, 'not-authenticated')) {
        stay();
        notice(t('nav.logoutFailed'));
        return;
      }
    }
    setPicked(false);
    try {
      sessionStorage.removeItem('overfin-web-search');
    } catch {
      // nothing kept
    }
    location.href = out.logoutUrl || '/';
  }

  // The search icon, from another page, starts a new search: the words of
  // the last one are forgotten (Back to the search keeps them, in its
  // address; on the search page, nothing changes).
  function newSearch(event: MouseEvent) {
    if (here[0] === 'search') {
      // A new tab still opens one, empty.
      if (!(event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)) event.preventDefault();
      return;
    }
    try {
      sessionStorage.removeItem('overfin-web-search');
    } catch {
      // nothing kept
    }
  }
</script>

<svelte:window onclick={outside} onkeydown={keydown} onresize={edges} onscroll={scrolling} />

<header class:scrolled>
  <!-- Phones: the sections behind a button. -->
  <button class="sections-toggle" type="button" bind:this={sectionsToggle} aria-expanded={sectionsOpen} aria-controls="sections"
    aria-label={t('nav.sections')} title={t('nav.sections')} onclick={toggleSections}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d={sectionsOpen ? 'M6 6l12 12M18 6L6 18' : 'M4 7h16M4 12h16M4 17h16'} /></svg>
  </button>
  <Brand />
  <nav id="sections" bind:this={sections} class:open={sectionsOpen} class:more-left={moreLeft} class:more-right={moreRight} onscroll={edges}>
    <a href="/" bind:this={homeLink} data-text={t('nav.home')} class:active={here.length === 0} aria-current={here.length === 0 ? 'page' : undefined}>{t('nav.home')}</a>
    {#if session.discovery}
      <a href="/discover" data-text={t('nav.discover')} class:active={here[0] === 'discover'} aria-current={here[0] === 'discover' ? 'page' : undefined}>{t('nav.discover')}</a>
    {/if}
    {#each session.categories as c (c.id)}
      {@const on = here[0] === 'category' && categoryIdOf(here[1], session.categories) === c.id}
      <a href={categoryPath(c, session.categories)} data-text={c.name} class:active={on} aria-current={on ? 'page' : undefined}>{c.name}</a>
    {/each}
    {#if !session.librariesShown}
      <!-- The operator's categories alone. -->
    {:else if session.libraries.length === 1}
      <a href="/library/{session.libraries[0].id}" data-text={session.libraries[0].name} class:active={here[0] === 'library'}>{session.libraries[0].name}</a>
    {:else if libraries}
      <a href={libraries} data-text={t('nav.libraries')} class:active={here[0] === 'library'}>{t('nav.libraries')}</a>
    {/if}
    {#if session.collections.length}
      <!-- Last: series of films, from TMDB. -->
      <a href="/collections" data-text={t('nav.collections')} class:active={here[0] === 'collections' || here[0] === 'collection'}
        aria-current={here[0] === 'collections' ? 'page' : undefined}>{t('nav.collections')}</a>
    {/if}
  </nav>
  <a class="search-link" href="/search" aria-label={t('search.label')} title={t('search.label')} class:active={here[0] === 'search'}
    onclick={newSearch}>
    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 4a6 6 0 1 0 3.9 10.6l4.2 4.2 1.4-1.4-4.2-4.2A6 6 0 0 0 10 4m0 2a4 4 0 1 1 0 8 4 4 0 0 1 0-8" /></svg>
  </a>
  <div class="menu" bind:this={menu}>
    <button class="who" type="button" bind:this={toggle} aria-expanded={open} aria-label={t('nav.menu')}
      onclick={() => (open = !open)}>
      <span class="avatar small" aria-hidden="true">{name.slice(0, 1).toUpperCase()}</span>
      <span class="name">{name}</span>
    </button>
    {#if open}
      <div class="dropdown">
        <a href="/list">{t('nav.list')}</a>
        <a href="/favorites">{t('nav.favorites')}</a>
        <a href="/history">{t('nav.history')}</a>
        {#if session.wishes}<a href="/wishlist">{t('nav.wishlist')}</a>{/if}
        <!-- The app's own downloads screen (the one shown offline). -->
        {#if canDownload()}<button type="button" onclick={() => { open = false; openDownloads(); }}>{t('nav.downloads')}</button>{/if}
        <a href="/profiles">{t('nav.switchProfile')}</a>
        <a href="/manage">{t('nav.profiles')}</a>
        <a href="/account">{t('nav.account')}</a>
        <button type="button" onclick={logout}>{t('nav.logout')}</button>
      </div>
    {/if}
  </div>
</header>
