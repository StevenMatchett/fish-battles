import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

// Served by the repo's root server.js under /reef-guardians/ (ws at /reef-guardians/ws).
const base = '/reef-guardians/';

export default defineConfig({
  base,
  root: fileURLToPath(new URL('./client', import.meta.url)),
  publicDir: 'public',
  resolve: {
    alias: { '@shared': fileURLToPath(new URL('./shared', import.meta.url)) },
  },
  server: {
    port: 5175,
    host: true,
    fs: { allow: ['..'] },
    proxy: { [base + 'ws']: { target: 'ws://localhost:3000', ws: true } },
  },
  build: { outDir: fileURLToPath(new URL('./dist', import.meta.url)), emptyOutDir: true, chunkSizeWarningLimit: 1000 },
});
