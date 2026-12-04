<!-- "Who's watching?": choosing a profile (with its PIN, if it has one),
     and, for the owner, adding one. -->
<script lang="ts">
  import type { Profile } from '../lib/sdk/overfin.js';
  import { explain, isError, overfin } from '../lib/client';
  import { askPin } from '../lib/dialog.svelte';
  import { t } from '../lib/i18n.svelte';
  import { go } from '../lib/router.svelte';
  import { mayAddProfile, picked, refresh, session, setPicked } from '../lib/session.svelte';
  import { forgetTabState } from '../lib/tabstate';
  import Modal from '../components/Modal.svelte';
  import NewProfile from '../components/NewProfile.svelte';
  import PageError from '../components/PageError.svelte';

  let message = $state('');
  let reload = $state(0);
  const profiles = $derived.by(() => {
    void reload;
    return overfin.profiles();
  });

  async function choose(p: Profile, pin?: string) {
    message = '';
    if (p.hasPin && pin === undefined) {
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
    } catch (err) {
      // A PIN set since the list was read: ask it, once; the list is read
      // again too.
      if (isError(err, 'pin-required') && pin === undefined) {
        reload++;
        return choose({ ...p, hasPin: true });
      }
      message = explain(err);
    }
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
    <NewProfile created={() => { adding = false; reload++; }} cancel={() => (adding = false)} />
  </Modal>
{/if}
<h1 class="center">{t('profiles.who')}</h1>
  {#await profiles}
    <p class="center muted">{t('app.loading')}</p>
  {:then list}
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
        <button class="profile" onclick={startAdding}><div class="avatar">+</div>{t('profiles.add')}</button>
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
  {:catch error}
    <PageError {error} />
  {/await}

