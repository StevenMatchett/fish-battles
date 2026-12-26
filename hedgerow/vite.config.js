import { defineConfig } from 'vite';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Served by the repo's root server.js under /hedgerow/ (ws at /hedgerow/ws).
const base = '/hedgerow/';

// A short hash of every file in public/, so its address changes only when it does and browsers can keep it for good.
const pub = fileURLToPath(new URL('./client/public', import.meta.url)), versions = {};
for (const f of fs.readdirSync(pub, { recursive: true, withFileTypes: true })) {
  if (!f.isFile()) continue;
  const file = path.join(f.parentPath, f.name);
  versions[path.relative(pub, file).split(path.sep).join('/')] = createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0, 8);
}

export default defineConfig({
  base,
  root: fileURLToPath(new URL('./client', import.meta.url)),
  publicDir: 'public',
  define: { __VERSIONS__: JSON.stringify(versions) },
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
