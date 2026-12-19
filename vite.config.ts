import { copyFileSync, existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Plugin } from 'vite';
import preact from '@preact/preset-vite';
import tailwindcss from '@tailwindcss/vite';

/**
 * GitHub Pages only serves real files. The Spotify redirect (/callback) and deep links
 * therefore get copies of index.html.
 */
function spaFallback(): Plugin {
  return {
    name: 'spa-fallback',
    apply: 'build',
    closeBundle() {
      const dist = fileURLToPath(new URL('./dist', import.meta.url));
      const index = resolve(dist, 'index.html');
      if (!existsSync(index)) return;
      copyFileSync(index, resolve(dist, 'callback.html'));
      copyFileSync(index, resolve(dist, '404.html'));
    },
  };
}

export default defineConfig({
  base: process.env.VITE_BASE || '/',
  build: {
    rolldownOptions: { input: ['index.html', 'privacy.html', 'terms.html'] },
  },
  plugins: [preact(), tailwindcss(), spaFallback()],
});
