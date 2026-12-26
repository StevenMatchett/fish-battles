// After the clients are built: store a Brotli copy (file.br) beside everything that shrinks, for server.js to send.
// Lossless, and it means the live server never spends its small CPU on compressing during a match.
//   node tools/precompress.js
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import zlib from 'node:zlib';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXT = new Set(['.html', '.js', '.css', '.json', '.glb', '.svg', '.txt']);
const brotli = promisify(zlib.brotliCompress), { constants: Z } = zlib;
const jobs = [];
for (const game of await fs.readdir(ROOT)) {
  const dist = path.join(ROOT, game, 'dist');
  const files = await fs.readdir(dist, { recursive: true, withFileTypes: true }).catch(() => []);
  for (const f of files) if (f.isFile() && EXT.has(path.extname(f.name).toLowerCase())) jobs.push(path.join(f.parentPath, f.name));
}
let before = 0, after = 0;
const work = async () => {
  for (let file; (file = jobs.pop());) {
    const raw = await fs.readFile(file);
    // 10: within a few percent of 11 in half the time
    const out = await brotli(raw, { params: { [Z.BROTLI_PARAM_QUALITY]: 10, [Z.BROTLI_PARAM_LGWIN]: 22, [Z.BROTLI_PARAM_SIZE_HINT]: raw.length } });
    if (out.length > raw.length * 0.97) { await fs.rm(`${file}.br`, { force: true }); continue; }
    await fs.writeFile(`${file}.br`, out);
    before += raw.length; after += out.length;
  }
};
await Promise.all(Array.from({ length: 4 }, work)); // zlib has four threads
console.log(`precompressed: ${(before / 1048576).toFixed(1)} MB -> ${(after / 1048576).toFixed(1)} MB`);
