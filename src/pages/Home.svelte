<!-- Home: a slideshow of featured titles, what to continue (next episodes
     included), what's trending (among the library's titles,
     or all of them when the operator says so), what's new in each of the
     operator's home categories, and in each library while the menu shows
     them (films and series only). -->
<script lang="ts">
  import { explain, overfin } from '../lib/client';
  import { notice } from '../lib/dialog.svelte';
  import { t } from '../lib/i18n.svelte';
  import { homeChanged, keepHome, keptHome } from '../lib/homecache';
  import { homeAvailability, loadHome, type HomeData } from '../lib/homeload';
  import { session } from '../lib/session.svelte';
  import { slideSources } from '../lib/slides';
  import { offerUndo } from '../lib/undo.svelte';
  import type { TitleSummary } from '../lib/sdk/overfin.js';
  import { landed } from '../lib/warm';
  import { discoverListPath, recommendedPath } from '../lib/paths';
  import PageError from '../components/PageError.svelte';
  import DiscoverRow from '../components/DiscoverRow.svelte';
  import Row from '../components/Row.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import Slides from '../components/Slides.svelte';

  // Titles no library has, among what's trending and in the slideshow,
  // when the operator wants them there.
  const availability = $derived(homeAvailability());

  // What was read last for this profile, in this tab, shows at once; it's
  // read again in the background once a few minutes old, or after a
  // playback or a mark (homecache). The slideshow keeps its picks
  // meanwhile.
  const profile = session.me?.activeProfile?.id ?? '';
  const kept = keptHome<HomeData>(profile);
  let home = $state<HomeData | null>(kept?.data ?? null);
  let slides = $state<HomeData | null>(kept?.data ?? null);
  let error = $state<unknown>();
  async function read() {
    const asked = Date.now();
    try {
      const data = await loadHome();
      home = data;
      slides ??= data;
      keepHome(profile, data, asked);
    } catch (err) {
      if (!home) error = err;
    }
    landed();
  }
  if (!kept || kept.old) read();
  else landed();

  // A title taken out of the rows here stays out of the rows kept for the
  // tab too: coming back (Back from a title page) shows them without it,
  // before they're read again.
  function prune(id: string) {
    if (!home) return;
    const out = (list: TitleSummary[]) => list.filter((i) => i.id !== id);
    home = { ...home, resume: out(home.resume), recommended: out(home.recommended), recent: out(home.recent) };
    if (keptHome(profile)) keepHome(profile, home, 0); // not once dropped (forgetHome)
  }

  // Titles the profile isn't interested in, said here: out of its
  // recommendations at once, back with Undo.
  let unwanted = $state<string[]>([]);
  async function notInterested(item: TitleSummary) {
    homeChanged();
    unwanted = [...unwanted, item.id];
    const back = async () => {
      homeChanged();
      unwanted = unwanted.filter((id) => id !== item.id);
      try {
        await overfin.setNotInterested(item.id, false);
        homeChanged(); // again: a read meanwhile had it as it was
        await read();
      } catch (err) {
        // Still not interested, as the server says: out again.
        unwanted = [...unwanted, item.id];
        await notice(explain(err));
      }
    };
    try {
      await overfin.setNotInterested(item.id);
      homeChanged(); // again: a read meanwhile had it as it was
      prune(item.id);
      offerUndo(t('item.notInterestedDone', { name: item.name }), back);
    } catch (err) {
      unwanted = unwanted.filter((id) => id !== item.id);
      await notice(explain(err));
    }
  }

  // Titles taken out of Continue Watching here, hidden at once.
  let removed = $state<string[]>([]);
  async function forget(item: { id: string }) {
    homeChanged();
    removed = [...removed, item.id];
    try {
      await overfin.forgetProgress(item.id);
      homeChanged(); // again: a read meanwhile had it as it was
      prune(item.id);
    } catch (err) {
      removed = removed.filter((id) => id !== item.id);
      await notice(explain(err));
    }
  }
</script>

{#if home && slides}
  <!-- Nothing yet: no row at all, trending ones included. -->
  {@const empty = !home.resume.length && home.latest.every((l) => !l.items.length)
    && !home.trending.movie.length && !home.trending.series.length}
  <!-- Without discovery, the slideshow shows the newest, from every
       library in turn. -->
  <Slides {...slideSources(slides)} {profile} />
  <!-- The rows scroll up over the slideshow's backdrop. -->
  <div class="sheet">
  {#if empty}
    <p class="muted">{t('common.nothingYet')}</p>
  {/if}
  <!-- Started titles and next episodes together; any can be taken out
       (a series' until it's watched again). -->
  <Row title={t('home.lastChance')} items={home.leaving} help={t('home.lastChanceHelp')} />
  <Row title={t('home.continue')} items={home.resume.filter((i) => !removed.includes(i.id))} wide remove={forget} />
  <Row title={t('home.recommended')} items={home.recommended.filter((i) => !unwanted.includes(i.id))}
    remove={notInterested} removeLabel={t('item.notInterested')} href={recommendedPath()} />
  <Row title={t('home.recentForYou')} items={home.recent.filter((i) => !unwanted.includes(i.id))}
    remove={notInterested} removeLabel={t('item.notInterested')} href={recommendedPath(true)} />
  {#if session.discovery}
    <DiscoverRow title={t('home.trendingMovies')} list="trending" kind="movie" {availability} flags={availability === 'all'}
      items={home.trending.movie} href={discoverListPath('trending', 'movie', availability)} />
    <DiscoverRow title={t('home.trendingSeries')} list="trending" kind="series" {availability} flags={availability === 'all'}
      items={home.trending.series} href={discoverListPath('trending', 'series', availability)} />
  {/if}
  {#each home.latest as { section, items, total } (section.id)}
    <Row title={t('home.latest', { library: section.name })} {items} href={section.path} count={total} />
  {/each}
  </div>
{:else if error}
  <PageError {error} />
{:else}
  <Skeleton kind="home" />
{/if}
