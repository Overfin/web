<!-- Setting the account up: named after its owner's profile, with a PIN
     if they want one. With several languages offered, the account's is
     chosen here too; the page shows itself in it at once. -->
<script lang="ts">
  import { explain, overfin } from '../lib/client';
  import { i18n, t } from '../lib/i18n.svelte';

  let { languages, language, done }: {
    languages: { tag: string; name: string }[]; language: string; done: () => void;
  } = $props();

  // svelte-ignore state_referenced_locally
  let chosen = $state(language);

  // finish saves the language chosen, when it isn't the one the account got.
  async function finish(got: string) {
    if (languages.length > 1 && chosen && chosen !== got) await overfin.setLanguage(chosen);
    done();
  }

  let message = $state('');
  // The owner profile's name, and its PIN if they want one.
  let profileName = $state('');
  let pin = $state('');

  // The account, once made: trying again after a later step failed goes
  // on from there.
  let created: Awaited<ReturnType<typeof overfin.createAccount>> | null = null;

  async function create(event: SubmitEvent) {
    event.preventDefault();
    message = '';
    try {
      const me = created ?? (created = await overfin.createAccount());
      const owner = me.activeProfile;
      if (owner && profileName.trim() && profileName.trim() !== owner.name) {
        await overfin.updateProfile(owner.id, { name: profileName.trim() });
      }
      if (owner && pin) await overfin.setPin(owner.id, pin);
      await finish(me.language);
    } catch (err) {
      message = explain(err);
    }
  }
</script>

<div class="center setup">
  <h1>{t('setup.welcome')}</h1>
  {#if languages.length > 1}
    <label class="language">
      {t('app.language')}
      <select bind:value={chosen} onchange={() => i18n.follow(chosen)}>
        {#each languages as l (l.tag)}<option value={l.tag}>{l.name}</option>{/each}
      </select>
    </label>
  {/if}
  <div class="panel">
    <p>{t('setup.fresh')}</p>
    <form class="stack" onsubmit={create}>
      <label>{t('setup.profileName')} <input bind:value={profileName} maxlength="32" required autocomplete="nickname" /></label>
      <label>{t('setup.pin')}
        <input bind:value={pin} inputmode="numeric" pattern="[0-9]{'{'}4,8{'}'}" maxlength="8" autocomplete="off" placeholder={t('manage.pinHint')} />
      </label>
      <p class="muted small">{t('setup.pinNote')}</p>
      <button class="primary block" type="submit">{t('setup.create')}</button>
    </form>
  </div>
  {#if message}<p class="error">{message}</p>{/if}
</div>

<style>
  .language { display: flex; gap: .6rem; align-items: center; justify-content: center; margin-bottom: 1rem; }
</style>
