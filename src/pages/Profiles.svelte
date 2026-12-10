<!-- "Who's watching?": choosing a profile (with its PIN, if it has one),
     and, for the owner, adding one. From a kids profile to a standard one,
     the account's login comes first; back from it, the switch goes on. -->
<script lang="ts">
  import type { Profile } from '../lib/sdk/overfin.js';
  import { explain, isError, overfin } from '../lib/client';
  import { askPin } from '../lib/dialog.svelte';
  import { t } from '../lib/i18n.svelte';
  import { go } from '../lib/router.svelte';
  import { mayAddProfile, picked, refresh, session, setPicked } from '../lib/session.svelte';
  import { forgetTabState } from '../lib/tabstate';
  import { tellArrived } from '../lib/wishlist.svelte';
  import Modal from '../components/Modal.svelte';
  import NewProfile from '../components/NewProfile.svelte';
  import PageError from '../components/PageError.svelte';

  let message = $state('');
  // The list, read again after a change: what was shown stays until the
  // new one comes (no "Loading…" in its place, the focus kept on a TV), and
  // a failed reread leaves it, rather than cover the page.
  let list = $state<Profile[] | null>(null);
  let error = $state<unknown>();
  // Only the latest read's answer counts: an earlier one arriving late
  // would put back a list from before the change.
  let reads = 0;
  function reload() {
    const mine = ++reads;
    overfin.profiles().then((l) => {
      if (mine !== reads) return;
      list = l;
      error = undefined;
    }, (err) => {
      if (mine === reads && !list) error = err;
    });
  }
  reload();

  // The profile a switch waits for the account's login to reach: kept in
  // the tab while the browser goes through the login and back.
  const switchKey = 'overfin-web-switch-to';

  async function choose(p: Profile, pin?: string) {
    message = '';
    // Leaving a kids profile for a standard one asks the account's login
    // first; the PIN, if any, after it.
    const leavingKids = session.me?.activeProfile?.kind === 'kids' && p.kind !== 'kids';
    if (p.hasPin && pin === undefined && !leavingKids) {
      const entered = await askPin(t('profiles.pinFor', { name: p.name }));
      if (entered === null) return;
      pin = entered;
    }
    try {
      await overfin.activateProfile(p.id, pin);
      // Nothing the tab kept for another profile is shown for this one.
      forgetTabState();
      setPicked(true);
      try {
        await refresh();
      } catch {
        // Chosen on the server, but the site couldn't learn it: it starts
        // over, rather than go on as the profile it had.
        location.reload();
        return;
      }
      go('/');
      // Its wishes arrived since it was last told, now that it's this one.
      tellArrived(false);
    } catch (err) {
      if (isError(err, 'step-up-required') && err.problem.stepUpUrl) {
        sessionStorage.setItem(switchKey, p.id);
        overfin.stepUp(err, '/profiles');
        return;
      }
      // The PIN, once: after the account's login, or one set since the
      // list was read (the list is read again too).
      if (isError(err, 'pin-required') && pin === undefined) {
        reload();
        const entered = await askPin(t('profiles.pinFor', { name: p.name }));
        if (entered !== null) return choose(p, entered);
        return;
      }
      message = explain(err);
    }
  }

  // Back from the account's login: the switch it was for goes on.
  const waiting = sessionStorage.getItem(switchKey);
  if (waiting) {
    sessionStorage.removeItem(switchKey);
    overfin.profiles().then((list) => {
      const p = list.find((x) => x.id === waiting);
      if (p) choose(p);
    }, () => {});
  }

  // Adding a profile, for the owner.
  let adding = $state(false);

  function startAdding() {
    message = '';
    adding = true;
  }
</script>

<!-- A new profile, in a window over the profiles. -->
{#if adding}
  <Modal title={t('profiles.new')} close={() => (adding = false)}>
    <NewProfile created={() => { adding = false; reload(); }} cancel={() => (adding = false)} />
  </Modal>
{/if}
<h1 class="center">{t('profiles.who')}</h1>
  {#if error}
    <PageError {error} />
  {:else if !list}
    <p class="center muted">{t('app.loading')}</p>
  {:else}
    <div class="profiles">
      {#each list as p (p.id)}
        <button class="profile" onclick={() => choose(p)}>
          <div class="avatar">{p.name.slice(0, 1).toUpperCase()}</div>
          {p.name}
          <div class="badge">
            {[p.kind === 'kids' ? t('profiles.kids') : '', p.hasPin ? '🔒' : ''].filter(Boolean).join(' ')}
          </div>
        </button>
      {/each}
      {#if mayAddProfile(list.length)}
        <button class="profile" disabled={session.me?.demo} onclick={startAdding}><div class="avatar">+</div>{t('profiles.add')}</button>
      {/if}
    </div>
    {#if message}<p class="center error">{message}</p>{/if}
    <!-- Managing needs a profile: shown once one is active and, with
         several, chosen in this tab (not one another tab chose). -->
    {#if session.me?.activeProfile && (list.length <= 1 || picked())}
      <p class="center">
        <a class="button" href="/manage">{session.me.activeProfile.owner ? t('profiles.manage') : t('profiles.mine')}</a>
      </p>
    {/if}
  {/if}

