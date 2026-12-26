// One Node process hosting every game (free hosting allows a single service):
//   /                 home page (site/) — pick a game
//   /<game>/          that game's built client (<game>/dist), with SPA fallback
//   /<game>/ws        that game's WebSocket server (<game>/server/app.js)
//   /health           ok
// Old Fish Battles invite links (/?room=CODE) redirect to /fish-battles/?room=CODE.
// Env: PORT, TIME_SCALE (testing), DATA_DIR (Fish Battles highscores).
import http from 'node:http';
import fs from 'node:fs';
import { promisify } from 'node:util';
import zlib from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createGameServer as fishBattles } from './fish-battles/server/app.js';
import { createGameServer as thirtyOne } from './thirty-one/server/app.js';
import { createGameServer as reefGuardians } from './reef-guardians/server/app.js';
import { createGameServer as reefSiege } from './reef-siege/server/app.js';
import { createGameServer as hedgerow } from './hedgerow/server/app.js';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const SITE = path.join(ROOT, 'site');

const GAMES = {
  'fish-battles': { dist: path.join(ROOT, 'fish-battles', 'dist'), server: fishBattles({ name: 'fish-battles' }) },
  'thirty-one': { dist: path.join(ROOT, 'thirty-one', 'dist'), server: thirtyOne({ name: 'thirty-one' }) },
  'reef-guardians': { dist: path.join(ROOT, 'reef-guardians', 'dist'), server: reefGuardians({ name: 'reef-guardians' }) },
  'reef-siege': { dist: path.join(ROOT, 'reef-siege', 'dist'), server: reefSiege({ name: 'reef-siege' }) },
  'hedgerow': { dist: path.join(ROOT, 'hedgerow', 'dist'), server: hedgerow({ name: 'hedgerow' }) },
};

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
};

// Compressible assets go out as the Brotli copy made at build time; without one they are gzipped once and kept in memory.
const GZIP_EXT = new Set(['.html', '.js', '.css', '.json', '.glb', '.svg', '.map', '.txt']);
const gzCache = new Map(); // file -> { mtimeMs, buf: Promise<Buffer> }
const gzip = promisify(zlib.gzip);

function sendText(res, code, text, headers = {}) {
  res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(text);
}

function sendFile(req, res, file, st, versioned = false) {
  const ext = path.extname(file).toLowerCase();
  const isHtml = ext === '.html';
  // hashed build assets and ?v=<content hash> URLs never change; everything else revalidates hourly
  const cache = versioned || file.includes(`${path.sep}assets${path.sep}`) ? 'public, max-age=31536000, immutable' : isHtml ? 'no-cache' : 'public, max-age=3600';
  const lastMod = st.mtime.toUTCString();
  const ims = req.headers['if-modified-since'];
  if (ims && !isHtml && Date.parse(ims) >= Math.floor(st.mtimeMs / 1000) * 1000) {
    res.writeHead(304, { 'Cache-Control': cache, 'Last-Modified': lastMod });
    return res.end();
  }
  const headers = {
    'Content-Type': MIME[ext] || 'application/octet-stream',
    'Cache-Control': cache,
    'Last-Modified': lastMod,
    'X-Content-Type-Options': 'nosniff',
    Vary: 'Accept-Encoding',
  };
  const accepts = req.headers['accept-encoding'] || '';
  const plain = () => stream(req, res, file, { ...headers, 'Content-Length': st.size });
  if (!GZIP_EXT.has(ext)) return plain();
  const gzipped = () => {
    if (!/\bgzip\b/.test(accepts) || st.size >= 32 * 1024 * 1024) return plain();
    gzipOnce(file, st.mtimeMs).then((buf) => {
      res.writeHead(200, { ...headers, 'Content-Encoding': 'gzip', 'Content-Length': buf.length });
      res.end(req.method === 'HEAD' ? undefined : buf);
    }, plain);
  };
  if (!/\bbr\b/.test(accepts)) return gzipped();
  // tools/precompress.js leaves a Brotli copy beside each built file; one older than the file itself is stale
  fs.stat(`${file}.br`, (err, br) => {
    if (err || br.mtimeMs < st.mtimeMs) return gzipped();
    stream(req, res, `${file}.br`, { ...headers, 'Content-Encoding': 'br', 'Content-Length': br.size });
  });
}

function stream(req, res, file, headers) {
  res.writeHead(200, headers);
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
}

/** Compress off the main thread, so matches keep ticking, and once however many ask at the same time. */
function gzipOnce(file, mtimeMs) {
  let c = gzCache.get(file);
  if (!c || c.mtimeMs !== mtimeMs) {
    const buf = fs.promises.readFile(file).then((raw) => gzip(raw, { level: 6 }));
    gzCache.set(file, (c = { mtimeMs, buf }));
    buf.catch(() => { if (gzCache.get(file) === c) gzCache.delete(file); });
  }
  return c.buf;
}

/** Serve `rel` from directory `dir`; unknown extension-less paths fall back to dir/index.html. */
function serveFrom(req, res, dir, rel, notBuilt, versioned = false) {
  const file = path.join(dir, path.normalize('/' + rel));
  if (file !== dir && !file.startsWith(dir + path.sep)) return sendText(res, 403, 'Forbidden');
  fs.stat(file, (err, st) => {
    if (!err && st.isFile()) return sendFile(req, res, file, st, versioned);
    if (path.extname(rel)) return sendText(res, 404, 'Not found');
    const index = path.join(dir, 'index.html');
    fs.stat(index, (e2, st2) => {
      if (e2 || !st2.isFile()) return sendText(res, 503, notBuilt);
      sendFile(req, res, index, st2);
    });
  });
}

function handleHttp(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return sendText(res, 405, 'Method not allowed', { Allow: 'GET, HEAD' });
  let url;
  try {
    url = new URL(req.url, 'http://localhost');
    url.pathname = decodeURIComponent(url.pathname);
  } catch {
    return sendText(res, 400, 'Bad request');
  }
  const p = url.pathname;
  if (p === '/health') return sendText(res, 200, 'ok');
  if (p.includes('\0') || p.split('/').some((seg) => seg.startsWith('.') && seg !== '')) return sendText(res, 404, 'Not found');
  const [, first = '', ...rest] = p.split('/');
  const game = GAMES[first];
  if (game) {
    // /thirty-one -> /thirty-one/ so relative asset URLs resolve
    if (p === '/' + first) return sendText(res, 301, 'Moved', { Location: `/${first}/${url.search}` });
    return serveFrom(req, res, game.dist, rest.join('/'), `${first} isn't built yet. Run \`npm run build\` (or use \`npm run dev:${first}\`).`, url.searchParams.has('v'));
  }
  if (p === '/' && url.searchParams.has('room')) {
    // invite links from before the games moved under their own paths were all Fish Battles
    return sendText(res, 302, 'Moved', { Location: `/fish-battles/${url.search}` });
  }
  return serveFrom(req, res, SITE, p.slice(1), 'Home page missing.');
}

const server = http.createServer(handleHttp);

server.on('upgrade', (req, socket, head) => {
  let p = '';
  try {
    p = new URL(req.url, 'http://localhost').pathname;
  } catch { /* fall through */ }
  const m = /^\/([a-z0-9-]+)\/ws\/?$/.exec(p);
  const game = m && GAMES[m[1]];
  if (!game) {
    socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
    return socket.destroy();
  }
  const { wss } = game.server;
  wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
});

server.listen(PORT, () => {
  console.log(`Game night on http://localhost:${PORT} — ${Object.keys(GAMES).map((g) => `/${g}/`).join(', ')}${process.env.TIME_SCALE ? ` TIME_SCALE=${process.env.TIME_SCALE}` : ''}`);
});

function shutdown(sig) {
  console.log(`\n${sig} received, shutting down`);
  for (const g of Object.values(GAMES)) g.server.close();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
