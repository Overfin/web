<!-- Discover: what's trending, popular and upcoming, films and series, that
     isn't available yet: neither this server's libraries nor a paired
     server has it (what's available is in Films, Series and the
     categories); no filter, only what is missing is asked for. -->
<script lang="ts">
  import { t } from '../lib/i18n.svelte';
  import DiscoverRow from '../components/DiscoverRow.svelte';
  import PageError from '../components/PageError.svelte';
  import Skeleton from '../components/Skeleton.svelte';
  import { discoverRows, landed } from '../lib/warm';
  import { discoverListPath } from '../lib/paths';


  const rows = discoverRows;

  // How many rows answered, and whether any had titles: "nothing here"
  // only once they all have; when they all failed, the failure.
  let answered = $state(0);
  let any = $state(false);
  let failed = $state(0);
  let error = $state<unknown>();
  function found(has: boolean, err?: unknown) {
    answered++;
    any ||= has;
    if (err !== undefined) {
      failed++;
      error = err;
    }
    if (answered === rows.length) landed();
  }
</script>

<h1>{t('discover.title')}</h1>

{#if answered < rows.length && !any}
  <Skeleton />
{:else if answered === rows.length && !any && failed === rows.length}
  <PageError {error} />
{:else if answered === rows.length && !any}
  <p class="muted">{t('common.nothingYet')}</p>
{/if}
{#each rows as row (row.key)}
  <DiscoverRow title={t(row.key)} list={row.list} kind={row.kind} availability="missing" flags={false} {found}
    href={discoverListPath(row.list, row.kind, 'missing')} />
{/each}
