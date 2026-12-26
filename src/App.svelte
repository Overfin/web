<!-- The whole site: who's here first (account setup, no access, or "Who's
     watching?"), then the screen the address names. -->
<script lang="ts">
  import { warmLater } from './lib/warm';
  import { arrows } from './lib/spatial';
  import { tabTitle } from './lib/tabtitle';
  import { brand } from './lib/brand.svelte';
  import { explain, isError, overfin } from './lib/client';
  import { i18n, t } from './lib/i18n.svelte';
  import { go, replace, router, takeScroll } from './lib/router.svelte';
  import { loadCategories, loadLibraries, offersDiscovery, offersWishes, picked, session, setPicked } from './lib/session.svelte';
  import { forgetTabState } from './lib/tabstate';
  import Brand from './components/Brand.svelte';
  import Dialog from './components/Dialog.svelte';
  import UndoBar from './components/UndoBar.svelte';
  import SiteFooter from './components/SiteFooter.svelte';
  import PageScrollbar from './components/PageScrollbar.svelte';
  import { categoryIdOf, collectionIdOf, discoverListOf, personIdOf, titleIdOf } from './lib/paths';
  import PageBackdrop from './components/PageBackdrop.svelte';
  import Header from './components/Header.svelte';
  import ConfirmAddress from './components/ConfirmAddress.svelte';
  import PageError from './components/PageError.svelte';
  import Skeleton from './components/Skeleton.svelte';
  import Account from './pages/Account.svelte';
  import History from './pages/History.svelte';
  import Discover from './pages/Discover.svelte';
  import Home from './pages/Home.svelte';
  import Library from './pages/Library.svelte';
  import Manage from './pages/Manage.svelte';
  import MyList from './pages/MyList.svelte';
  import Favorites from './pages/Favorites.svelte';
  import Collections from './pages/Collections.svelte';
  import CollectionPage from './pages/CollectionPage.svelte';
  import Player from './pages/Player.svelte';
  import PersonPage from './pages/PersonPage.svelte';
  import Profiles from './pages/Profiles.svelte';
  import Wishlist from './pages/Wishlist.svelte';
  import { tellArrived } from './lib/wishlist.svelte';
  import { asking, closeAsking, loadDownloads } from './lib/downloads.svelte';
  import DownloadDialog from './components/DownloadDialog.svelte';
  import Search from './pages/Search.svelte';
  import Setup from './pages/Setup.svelte';
  import TitlePage from './pages/TitlePage.svelte';
  import TitleList from './pages/TitleList.svelte';
  import TastesForm from './components/TastesForm.svelte';

  type Phase =
    | { kind: 'loading' }
    | { kind: 'setup'; claim?: 'copy'; languages: { tag: string; name: string }[]; language: string }
    | { kind: 'blocked'; title: string; message: string }
    | { kind: 'tastes' }
    | { kind: 'ready' };
  let phase = $state<Phase>({ kind: 'loading' });
  // How many profiles the account had when the site started.
  let profileCount = 0;

  // choosing: a profile still has to be chosen in this tab ("Who's
  // watching?"): none active, or several and none picked here.
  const choosing = () => !session.me?.activeProfile || (profileCount > 1 && !picked());

  // Going elsewhere closes a download dialog left open.
  $effect(() => {
    void router.route;
    closeAsking();
  });

  async function start() {
    phase = { kind: 'loading' };
    try {
      session.me = await overfin.me();
      i18n.follow(session.me.language);
      // In Overfin's app: whether it downloads (in a browser, nothing).
      loadDownloads();
    } catch (err) {
      if (isError(err, 'account-setup-required')) {
        if (err.problem.language) i18n.follow(err.problem.language);
        phase = { kind: 'setup', claim: err.problem.claim, languages: err.problem.languages ?? [], language: err.problem.language ?? '' };
      } else if (isError(err, 'account-not-allowed') || isError(err, 'account-expired')) phase = { kind: 'blocked', title: t('access.none'), message: explain(err) };
      else if (isError(err, 'invitation-required')) phase = { kind: 'blocked', title: t('access.invitation'), message: explain(err) };
      else phase = { kind: 'blocked', title: '', message: explain(err) };
      return;
    }
    let profiles;
    try {
      [, profiles] = await Promise.all([loadLibraries(), overfin.profiles()]);
    } catch (err) {
      phase = { kind: 'blocked', title: '', message: explain(err) };
      return;
    }
    [session.discovery] = await Promise.all([offersDiscovery(), loadCategories()]);
    session.wishes = offersWishes();
    session.kidsNeedLimits = profiles.some((p) => p.ageNeeded) && !!session.me.activeProfile?.owner;
    profileCount = profiles.length;
    // "Who's watching?" once per tab, when there's a choice.
    const where = router.route.parts[0];
    if (choosing() && where !== 'play' && where !== 'profiles') {
      go('/profiles');
    }
    // Once, on the owner profile: what the account likes, when the server
    // asks.
    const tastes = session.me.tastes;
    if (tastes?.asked && !tastes.answered && session.me.activeProfile?.owner && where !== 'play') {
      phase = { kind: 'tastes' };
      return;
    }
    phase = { kind: 'ready' };
    // Not before a profile is chosen here: they'd be the browser's last
    // profile's, told to whoever picks (and marked told). Profiles tells
    // the one chosen.
    if (session.me.activeProfile && where !== 'play' && where !== 'profiles' && !choosing()) tellArrived(where === 'wishlist');
  }
  start();

  // The profile in use is the browser's on the server, not this tab's: one
  // chosen in another tab answers for this one too. Back in view, a tab
  // that finds another profile than the one it shows asks "Who's
  // watching?" again, everything it kept dropped, rather than show one
  // profile's titles (a kids profile's) with another's answers.
  $effect(() => {
    const check = async () => {
      if (document.hidden || phase.kind !== 'ready' || !session.me?.activeProfile) return;
      const now = await overfin.me().catch(() => null);
      const shown = session.me?.activeProfile?.id;
      if (!now || !shown || now.activeProfile?.id === shown) return;
      forgetTabState();
      session.me = now;
      setPicked(false);
      if (router.route.parts[0] !== 'play') go('/profiles');
    };
    document.addEventListener('visibilitychange', check);
    return () => document.removeEventListener('visibilitychange', check);
  });

  // Until a profile is chosen in this tab, no other page is shown: Back
  // from "Who's watching?" (or an address typed) comes back to it, rather
  // than show the profile another tab chose (its PIN not asked here).
  $effect(() => {
    const where = router.route.parts[0];
    if (phase.kind === 'ready' && where !== 'play' && where !== 'profiles' && choosing()) replace('/profiles');
  });

  const route = $derived(router.route);
  // Each address is a screen of its own: shown anew when it changes.
  const key = $derived(route.parts.join('/') + '?' + route.params.toString());
  const bare = $derived(route.parts[0] === 'profiles' || route.parts[0] === 'play');

  // loadingShape is the placeholder that looks like the page at a path.
  function loadingShape(where: string | undefined): { kind: 'home' | 'title' | 'grid' | 'rows'; heading?: boolean } {
    if (!where) return { kind: 'home' };
    if (where === 'title' || where === 'person' || where === 'collection') return { kind: 'title' };
    if (where === 'library' || where === 'list' || where === 'favorites' || where === 'history' || where === 'collections' || where === 'recommended') return { kind: 'grid', heading: true };
    return { kind: 'rows', heading: true };
  }

  // A new page shows from the top; Back and Forward, where it was left
  // (once it's drawn: a kept page is drawn at once, one read again grows
  // as it loads, for a few seconds at most, unless the person scrolls).
  $effect(() => {
    void key;
    const y = takeScroll();
    window.scrollTo(0, 0);
    if (!y) return;
    const until = Date.now() + 3000;
    let frame = 0;
    const stop = () => cancelAnimationFrame(frame);
    const step = () => {
      window.scrollTo(0, y);
      if (Math.abs(window.scrollY - y) > 1 && Date.now() < until) frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    // mousedown too: grabbing the scrollbar is no pointerdown in some browsers.
    const moves = ['wheel', 'touchstart', 'keydown', 'pointerdown', 'mousedown'] as const;
    for (const move of moves) window.addEventListener(move, stop, { passive: true, once: true });
    return () => {
      stop();
      for (const move of moves) window.removeEventListener(move, stop);
    };
  });

  // The main pages read ahead a few seconds after a page opens, unless it
  // says sooner that it has what it shows (warm).
  $effect(() => {
    void key;
    if (phase.kind === 'ready') warmLater();
  });
</script>

<!-- The arrows move between items once one has the focus (a TV's remote). -->
<svelte:window onkeydown={arrows} />

{#if phase.kind === 'loading'}
  <!-- The page's own shape while the session loads, under a header with
       the brand only, so nothing moves once it's there. -->
  <header>
    <Brand />
    <nav class="placeholder" aria-hidden="true"></nav>
  </header>
  <main><Skeleton {...loadingShape(route.parts[0])} /></main>
{:else if phase.kind === 'setup'}
  <main><Setup claim={phase.claim} languages={phase.languages} language={phase.language} done={start} /></main>
{:else if phase.kind === 'tastes'}
  <main>
    <div class="center">
      <TastesForm first done={() => {
        if (session.me) session.me.tastes = { asked: true, answered: true };
        phase = { kind: 'ready' };
      }} />
    </div>
  </main>
{:else if phase.kind === 'blocked'}
  <main>
    <div class="center">
      {#if phase.title}<h1>{phase.title}</h1>{/if}
      <p>{phase.message}</p>
    </div>
  </main>
{:else}
  <PageBackdrop />
  {#if !bare}<Header />{/if}
  <main use:tabTitle={brand.name}>
    <!-- A kids profile without limits shows nothing: its owner is asked to
         choose them. -->
    {#if !bare && session.me?.activeProfile?.ageNeeded}
      <p class="notice">{t('notice.noLimits')}</p>
    {:else if !bare && session.kidsNeedLimits && route.parts[0] !== 'manage'}
      <p class="notice">{t('notice.kidsNeedLimits')} <a href="/manage">{t('notice.chooseLimits')}</a></p>
    {/if}
    {#if !bare}<ConfirmAddress />{/if}
    {#key key}
      {#if route.parts.length === 0}
        <Home />
      {:else if route.parts[0] === 'library' && route.parts[1]}
        <Library id={route.parts[1]} params={route.params} />
      {:else if route.parts[0] === 'category' && route.parts[1]}
        <Library id={categoryIdOf(route.parts[1], session.categories) ?? ''} params={route.params} category />
      {:else if route.parts[0] === 'list'}
        <MyList />
      {:else if route.parts[0] === 'favorites'}
        <Favorites />
      {:else if route.parts[0] === 'history' && route.parts.length === 1}
        <History />
      {:else if route.parts[0] === 'discover' && route.parts.length === 1}
        <Discover />
      {:else if route.parts[0] === 'discover' && discoverListOf(route.parts.slice(1), route.params)}
        <!-- One of discovery's lists, whole (lib/paths). -->
        <TitleList source={{ discover: discoverListOf(route.parts.slice(1), route.params)! }} />
      {:else if route.parts[0] === 'recommended' && (route.parts.length === 1 || (route.parts.length === 2 && route.parts[1] === 'recent'))}
        <TitleList source={{ recommended: route.parts[1] === 'recent' ? 'recent' : 'all' }} />
      {:else if route.parts[0] === 'collections'}
        <Collections />
      {:else if route.parts[0] === 'collection' && route.parts[1]}
        <CollectionPage id={collectionIdOf(route.parts[1]) ?? ''} />
      {:else if route.parts[0] === 'title' && titleIdOf(route.parts.slice(1))}
        <!-- Readable addresses (lib/paths): only the number counts. -->
        <TitlePage id={titleIdOf(route.parts.slice(1))!} params={route.params} />
      {:else if route.parts[0] === 'play' && titleIdOf(route.parts.slice(1), true)}
        <!-- A new player for each title, as the next episode replaces one. -->
        {#key titleIdOf(route.parts.slice(1), true)}<Player id={titleIdOf(route.parts.slice(1), true)!} />{/key}
      {:else if route.parts[0] === 'profiles'}
        <Profiles />
      {:else if route.parts[0] === 'manage'}
        <Manage />
      {:else if route.parts[0] === 'person' && route.parts[1]}
        <PersonPage id={personIdOf(route.parts[1]) ?? ''} />
      {:else if route.parts[0] === 'search'}
        <Search />
      {:else if route.parts[0] === 'wishlist' && session.wishes}
        <Wishlist />
      {:else if route.parts[0] === 'account'}
        <Account />
      {:else}
        <PageError notFound />
      {/if}
    {/key}
  </main>
{/if}
{#if route.parts[0] !== 'play'}<SiteFooter tmdb={route.parts.length === 0} />{/if}
<PageScrollbar />
<Dialog />
<!-- A download asked for, in Overfin's app (components/DownloadButton). -->
{#if asking.title}<DownloadDialog title={asking.title} close={closeAsking} />{/if}
<!-- Not over the player: its controls are along the bottom. -->
{#if route.parts[0] !== 'play'}<UndoBar />{/if}
