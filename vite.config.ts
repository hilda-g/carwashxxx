import { defineConfig } from 'vite';

// base './' so the same build runs from itch.io, any sub-path, and inside Electron (file://)
export default defineConfig({
  base: './',
  build: { target: 'es2022', assetsInlineLimit: 0 },
});
