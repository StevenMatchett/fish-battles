import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

// Served by the repo's root server.js under /hedgerow/ (ws at /hedgerow/ws).
const base = '/hedgerow/';

export default defineConfig({
  base,
  root: fileURLToPath(new URL('./client', import.meta.url)),
  publicDir: 'public',
  resolve: {
    alias: { '@shared': fileURLToPath(new URL('./shared', import.meta.url)) },
  },
  server: {
    port: Number(process.env.VITE_PORT) || 5177,
    host: true,
    fs: { allow: ['..'] },
    proxy: { [base + 'ws']: { target: `ws://localhost:${process.env.PORT || 3000}`, ws: true } },
  },
  build: { outDir: fileURLToPath(new URL('./dist', import.meta.url)), emptyOutDir: true, chunkSizeWarningLimit: 1200, target: 'es2022' },
});
