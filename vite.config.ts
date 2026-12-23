import { defineConfig } from 'vite';

// A relative base keeps asset links valid on GitHub Pages whatever the repo is called.
export default defineConfig({
  base: './',
  build: { target: 'es2022', chunkSizeWarningLimit: 1500 },
});
