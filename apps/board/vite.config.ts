import { svelte } from '@sveltejs/vite-plugin-svelte';
import { defineConfig } from 'vite';
import pkg from './package.json' with { type: 'json' };

export default defineConfig({
  plugins: [svelte()],
  // The running build's version, compared against Remote Config `releases` (update.svelte.ts).
  define: { __APP_VERSION__: JSON.stringify(pkg.version) },
  // The panel is a frozen Android 10 WebView (Chrome 111): JS and CSS are built down to it.
  build: {
    target: 'chrome111',
    cssTarget: 'chrome111',
    // The Firestore SDK alone is ~570 kB minified and can't be split (the board needs onSnapshot
    // and persistence, so not firestore/lite). The limit sits just above it so any other chunk
    // that grows past 600 kB still warns.
    chunkSizeWarningLimit: 600,
    rolldownOptions: {
      output: {
        // Vendor code in its own chunks, so a deploy that only changes the app re-downloads the
        // app chunk, not ~900 kB of Firebase and Svelte. All of these load at boot. Messaging is
        // left out on purpose: it stays in the phone-only `push` chunk (the board never loads FCM).
        codeSplitting: {
          groups: [
            {
              name: 'firestore',
              test: /node_modules[\\/](@firebase[\\/](firestore|webchannel-wrapper)|re2js)[\\/]/,
            },
            {
              name: 'firebase',
              test: /node_modules[\\/](firebase[\\/](app|auth|functions)|@firebase[\\/](app|auth|functions|component|logger|util))[\\/]/,
            },
            { name: 'svelte', test: /node_modules[\\/]svelte[\\/]/ },
          ],
        },
      },
    },
  },
});
