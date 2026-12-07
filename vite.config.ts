import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import type { Plugin } from 'vite';
import { createHash } from 'node:crypto';
import { olderCSS } from './src/lib/older-css.ts';

// Beside each stylesheet, its copy for engines without :where()
// (src/lib/older-css.ts), named by its own content: assets are cached for
// good, and the copy changes when only the conversion does. index.html's
// link to the stylesheet names its copy (data-old) for olderStyles.
function olderStylesheets(): Plugin {
  return {
    name: 'overfin-older-css',
    apply: 'build',
    enforce: 'post',
    generateBundle(_, bundle) {
      const copies: Record<string, string> = {};
      for (const a of Object.values(bundle)) {
        if (a.type !== 'asset' || !a.fileName.endsWith('.css')) continue;
        const source = olderCSS(String(a.source));
        const hash = createHash('sha256').update(source).digest('base64url').slice(0, 8);
        const fileName = `${a.fileName.slice(0, -'.css'.length)}.old-${hash}.css`;
        this.emitFile({ type: 'asset', fileName, source });
        copies[a.fileName] = fileName;
      }
      const html = bundle['index.html'];
      if (!html || html.type !== 'asset') throw new Error('overfin-older-css: no index.html to name the copies in');
      let text = String(html.source);
      for (const [sheet, copy] of Object.entries(copies)) {
        const link = `href="/${sheet}"`;
        if (!text.includes(link)) throw new Error(`overfin-older-css: index.html has no link to ${sheet}`);
        text = text.replace(link, `${link} data-old="/${copy}"`);
      }
      html.source = text;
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
