import { defineConfig } from 'vite';

// A relative base keeps asset links valid on GitHub Pages whatever the repo is called.
export default defineConfig({
  base: './',
  // Both players need the same version of the game, so each build knows its own name.
  define: { __BUILD__: JSON.stringify((globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.GITHUB_SHA?.slice(0, 10) ?? 'local') },
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
});
