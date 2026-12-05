<!-- What a profile may see besides its age: the operator's categories it
     gets, the libraries it gets, and the tags hidden from it. The library
     has hundreds of tags: those hidden show as chips, and others are found
     by typing, a few at a time. -->
<script lang="ts">
  import type { Category, Library } from '../lib/sdk/overfin.js';
  import { t } from '../lib/i18n.svelte';
  import { matchingTags, sameTag } from '../lib/tagpick';

  let {
    libraries, tags, all = $bindable(), chosen = $bindable(), hidden = $bindable(),
    categories = [], allCategories = $bindable(true), chosenCategories = $bindable([]),
  }: {
    libraries: Library[]; tags: string[]; all: boolean; chosen: string[]; hidden: string[];
    categories?: Category[]; allCategories?: boolean; chosenCategories?: string[];
  } = $props();

  let typed = $state('');
  const found = $derived(matchingTags(tags, hidden, typed));

  function hide(tag: string) {
    hidden = [...hidden, tag];
  }

  function unhide(tag: string) {
    hidden = hidden.filter((h) => !sameTag(h, tag));
  }

  // Enter hides the first tag found, instead of saving the whole form.
  function enter(e: KeyboardEvent) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (found.shown.length) hide(found.shown[0]);
  }

  function toggle(list: string[], value: string, on: boolean): string[] {
    return on ? [...list.filter((v) => v !== value), value] : list.filter((v) => v !== value);
  }
</script>

<fieldset class="access">
  {#if categories.length}
    <label class="check"><input type="checkbox" bind:checked={allCategories} /> {t('access.allCategories')}</label>
    {#if !allCategories}
      {#each categories as c (c.id)}
        <label class="check sub">
          <input type="checkbox" checked={chosenCategories.includes(c.id)}
            onchange={(e) => (chosenCategories = toggle(chosenCategories, c.id, e.currentTarget.checked))} />
          {c.name}
        </label>
      {/each}
    {/if}
  {/if}
  <label class="check"><input type="checkbox" bind:checked={all} /> {t('access.allLibraries')}</label>
  {#if !all}
    {#each libraries as lib (lib.id)}
      <label class="check sub">
        <input type="checkbox" checked={chosen.includes(lib.id)}
          onchange={(e) => (chosen = toggle(chosen, lib.id, e.currentTarget.checked))} />
        {lib.name}
      </label>
    {/each}
  {/if}
  <div class="tags">
    <span>{t('access.hiddenTags')}{hidden.length ? ` (${hidden.length})` : ''}</span>
    {#if hidden.length}
      <ul class="chips">
        {#each hidden as tag (tag)}
          <li class="chip">{tag}<button type="button" class="link" aria-label={t('access.unhideTag', { tag })}
            onclick={() => unhide(tag)}>×</button></li>
        {/each}
      </ul>
    {/if}
    {#if tags.length}
      <input type="search" bind:value={typed} onkeydown={enter} placeholder={t('access.findTag')}
        aria-label={t('access.findTag')} autocomplete="off" spellcheck="false" />
      {#if found.shown.length}
        <ul class="found">
          {#each found.shown as tag (tag)}
            <li><button type="button" class="link" onclick={() => hide(tag)}>+ {tag}</button></li>
          {/each}
        </ul>
        {#if found.total > found.shown.length}
          <p class="muted">{t('access.moreTags', { n: found.total - found.shown.length })}</p>
        {/if}
      {:else if typed.trim()}
        <p class="muted">{t('access.noTagMatch')}</p>
      {/if}
    {:else}
      <p class="muted">{t('access.noTags')}</p>
    {/if}
  </div>
</fieldset>

<style>
  .access { border: none; padding: 0; margin: 0; display: grid; }
  .sub { margin-left: 1.5rem; }
  .tags { display: grid; gap: .35rem; margin-top: .5rem; }
  .chips { list-style: none; padding: 0; margin: 0; }
  .chip { display: inline-flex; align-items: center; gap: .15rem; font-size: .85rem; color: var(--text); }
  .chip button { padding: 0 .2em; font-size: 1rem; line-height: 1; }
  .found { list-style: none; padding: 0; margin: 0; }
  .found button { padding: .2em 0; color: var(--text); text-align: left; }
  .tags p { margin: 0; }
</style>
