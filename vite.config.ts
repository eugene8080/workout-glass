import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';

// Relative asset URLs, because the Even app serves the packaged files from its own local origin.
// The third-party notice ships inside the package next to the code it covers.
export default defineConfig({
  base: './',
  server: { host: '127.0.0.1', port: 5190, strictPort: true },
  build: {
    // No inline scripts or styles: the CSP allows 'self' only.
    assetsInlineLimit: 0,
    modulePreload: { polyfill: false },
    sourcemap: false,
  },
  plugins: [{
    name: 'include-third-party-notices',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'THIRD-PARTY-NOTICES.txt',
        source: readFileSync(new URL('./THIRD-PARTY-NOTICES.md', import.meta.url), 'utf8') });
      this.emitFile({ type: 'asset', fileName: 'LICENSE.txt',
        source: readFileSync(new URL('./LICENSE', import.meta.url), 'utf8') });
    },
  }],
});
