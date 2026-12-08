// overfin-web starts here.
import { addMissing, olderStyles } from './lib/older';
import { mount } from 'svelte';
import App from './App.svelte';
import './app.css';
import { loadBrand } from './lib/brand.svelte';
import { onTV } from './lib/tv';

// What an older browser lacks, before anything uses it.
addMissing();
olderStyles();

// A TV's light look (app.css).
if (onTV) document.documentElement.classList.add('tv');

loadBrand();

mount(App, { target: document.getElementById('app')! });
