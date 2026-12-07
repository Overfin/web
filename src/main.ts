// overfin-web starts here.
import { addMissing, olderStyles } from './lib/older';
import { mount } from 'svelte';
import App from './App.svelte';
import './app.css';
import { loadBrand } from './lib/brand.svelte';
import { applyTheme, rememberedTheme } from './lib/theme';
import { onTV } from './lib/tv';

// What an older browser lacks, before anything uses it.
addMissing();
olderStyles();

// A TV's light look (app.css).
if (onTV) document.documentElement.classList.add('tv');

// The look this browser last had, until the profile is known.
applyTheme(rememberedTheme());
loadBrand();

mount(App, { target: document.getElementById('app')! });
