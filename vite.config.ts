import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import type { Plugin } from 'vite';
import { oldSuffix, olderCSS } from './src/lib/older-css.ts';

// Beside each stylesheet, its copy for engines without :where()
// (src/lib/older-css.ts).
function olderStylesheets(): Plugin {
  return {
    name: 'overfin-older-css',
    apply: 'build',
    generateBundle(_, bundle) {
      const sheets = Object.values(bundle).filter((a) => a.type === 'asset' && a.fileName.endsWith('.css') && !a.fileName.endsWith(oldSuffix));
      for (const a of sheets) {
        if (a.type !== 'asset') continue;
        this.emitFile({ type: 'asset', fileName: a.fileName.slice(0, -'.css'.length) + oldSuffix, source: olderCSS(String(a.source)) });
      }
    },
  };
}

export default defineConfig({
  plugins: [svelte(), olderStylesheets()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    // Old enough for TV browsers (webOS 6 is Chromium 79).
    target: ['es2020', 'chrome79', 'safari14', 'firefox78'],
    // Assets stay files, never inlined: everything comes from the site.
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false },
    // hls.js alone is about 580 kB; it loads only when something plays.
    chunkSizeWarningLimit: 700,
    sourcemap: false,
  },
});
