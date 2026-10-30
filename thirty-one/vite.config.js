import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

// Served by the repo's root server.js under /thirty-one/ (ws at /thirty-one/ws).
const base = '/thirty-one/';

export default defineConfig({
  base,
  root: fileURLToPath(new URL('./client', import.meta.url)),
  publicDir: 'public',
  resolve: {
    alias: { '@shared': fileURLToPath(new URL('./shared', import.meta.url)) },
  },
  server: {
    port: 5174,
    host: true,
    fs: { allow: ['..'] },
    proxy: { [base + 'ws']: { target: 'ws://localhost:3000', ws: true } },
  },
  build: { outDir: fileURLToPath(new URL('./dist', import.meta.url)), emptyOutDir: true, chunkSizeWarningLimit: 1000 },
});
