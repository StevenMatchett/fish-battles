// Thirty-One server: static file server for ./dist + WebSocket game server on /ws.
// Env: PORT, STATIC_DIR, TIME_SCALE (testing only: the game clock runs N x faster).
import http from 'node:http';
import fs from 'node:fs';
import zlib from 'node:zlib';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import { Room, TICK_RATE } from './room.js';
import { makeRoomCode, ROOM_CODE_RE } from './util.js';

const PORT = Number(process.env.PORT) || 3000;
const DIST = process.env.STATIC_DIR ? path.resolve(process.env.STATIC_DIR) : path.resolve(fileURLToPath(new URL('../dist', import.meta.url)));
const TIME_SCALE = Math.min(10, Math.max(1, Number(process.env.TIME_SCALE) || 1));
const MAX_ROOMS = 200;
const MAX_SOCKETS = 1000;
const PING_INTERVAL_MS = 30_000;
// Token bucket per socket: card games are chatty only in bursts (pings, swaps, emotes).
const RATE_BURST = 40;
const RATE_PER_SEC = 20;

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.gltf': 'model/gltf+json',
  '.bin': 'application/octet-stream',
  '.wasm': 'application/wasm',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.avif': 'image/avif',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.ktx2': 'image/ktx2',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.webmanifest': 'application/manifest+json',
};

// ------------------------------------------------------------------ HTTP
function sendText(res, code, text, headers = {}) {
  res.writeHead(code, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', ...headers });
  res.end(text);
}

// Compressible assets are gzipped once and kept in memory (the GLB models shrink ~3x).
const GZIP_EXT = new Set(['.html', '.js', '.css', '.json', '.glb', '.svg', '.map', '.txt']);
const gzCache = new Map(); // file -> { mtimeMs, buf }

function sendFile(req, res, file, st, pathname) {
  const ext = path.extname(file).toLowerCase();
  const isIndex = path.basename(file) === 'index.html';
  const cache = pathname.startsWith('/assets/')
    ? 'public, max-age=31536000, immutable'
    : isIndex ? 'no-cache' : 'public, max-age=3600';
  const lastMod = st.mtime.toUTCString();
  const ims = req.headers['if-modified-since'];
  if (ims && !isIndex && Date.parse(ims) >= Math.floor(st.mtimeMs / 1000) * 1000) {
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
  if (GZIP_EXT.has(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] || '') && st.size < 32 * 1024 * 1024) {
    let c = gzCache.get(file);
    if (!c || c.mtimeMs !== st.mtimeMs) {
      try {
        c = { mtimeMs: st.mtimeMs, buf: zlib.gzipSync(fs.readFileSync(file), { level: 6 }) };
        gzCache.set(file, c);
      } catch {
        c = null;
      }
    }
    if (c) {
      res.writeHead(200, { ...headers, 'Content-Encoding': 'gzip', 'Content-Length': c.buf.length });
      return res.end(req.method === 'HEAD' ? undefined : c.buf);
    }
  }
  res.writeHead(200, { ...headers, 'Content-Length': st.size });
  if (req.method === 'HEAD') return res.end();
  fs.createReadStream(file).on('error', () => res.destroy()).pipe(res);
}

function serveIndex(req, res) {
  const file = path.join(DIST, 'index.html');
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return sendText(res, 503, 'Client not built. Run `npm run build` (or use `npm run dev`).');
    sendFile(req, res, file, st, '/index.html');
  });
}

function handleHttp(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') return sendText(res, 405, 'Method not allowed', { Allow: 'GET, HEAD' });
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch {
    return sendText(res, 400, 'Bad request');
  }
  if (pathname === '/health') return sendText(res, 200, 'ok');
  if (pathname.includes('\0') || pathname.split('/').some((seg) => seg.startsWith('.') && seg !== '')) {
    return sendText(res, 404, 'Not found');
  }
  const file = path.join(DIST, path.normalize(pathname));
  if (file !== DIST && !file.startsWith(DIST + path.sep)) return sendText(res, 403, 'Forbidden');
  fs.stat(file, (err, st) => {
    if (!err && st.isFile()) return sendFile(req, res, file, st, pathname);
    if (path.extname(pathname)) return sendText(res, 404, 'Not found');
    serveIndex(req, res); // SPA fallback (also covers "/" and directories)
  });
}

const server = http.createServer(handleHttp);

// ------------------------------------------------------------------ rooms
/** @type {Map<string, Room>} */
const rooms = new Map();

function createRoom() {
  const code = makeRoomCode((c) => rooms.has(c));
  const room = new Room(code);
  rooms.set(code, room);
  console.log(`[rooms] created ${code} (${rooms.size} rooms)`);
  return room;
}

function destroyRoom(room) {
  room.destroy();
  rooms.delete(room.code);
  console.log(`[rooms] destroyed ${room.code} (${rooms.size} rooms)`);
}

// ------------------------------------------------------------------ WebSocket
const wss = new WebSocketServer({ server, path: '/ws', perMessageDeflate: false, maxPayload: 8 * 1024 });
const ctxOf = new WeakMap();

function sendJSON(ws, obj) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(obj));
}

function handleJoin(ws, ctx, msg) {
  if (ctx.player) return; // one player per socket
  const code = typeof msg.room === 'string' ? msg.room.trim().toUpperCase() : '';
  let room;
  let created = false;
  if (code) {
    room = ROOM_CODE_RE.test(code) ? rooms.get(code) : undefined;
    if (!room) return sendJSON(ws, { t: 'error', message: `Room ${code.slice(0, 8)} not found.` });
  } else {
    if (rooms.size >= MAX_ROOMS) return sendJSON(ws, { t: 'error', message: 'Server is full, try again later.' });
    room = createRoom();
    created = true;
  }
  const r = room.join(ws, msg);
  if (r.error) {
    sendJSON(ws, { t: 'error', message: r.error });
    if (created && room.playerCount === 0) destroyRoom(room);
    return;
  }
  ctx.room = room;
  ctx.player = r.player;
}

let errorLogBudget = 20;
function onMessage(ws, ctx, data, isBinary) {
  // Rate limit (token bucket); excess messages are silently dropped.
  const now = performance.now();
  ctx.tokens = Math.min(RATE_BURST, ctx.tokens + ((now - ctx.last) / 1000) * RATE_PER_SEC);
  ctx.last = now;
  if (ctx.tokens < 1) { ctx.dropped++; return; }
  ctx.tokens -= 1;
  if (isBinary) return;
  let msg;
  try {
    msg = JSON.parse(data.toString('utf8'));
  } catch {
    return;
  }
  if (!msg || typeof msg !== 'object' || Array.isArray(msg) || typeof msg.t !== 'string') return;
  try {
    if (msg.t === 'join') return handleJoin(ws, ctx, msg);
    if (msg.t === 'ping' && !ctx.player) {
      if (typeof msg.ts === 'number' && Number.isFinite(msg.ts)) sendJSON(ws, { t: 'pong', ts: msg.ts });
      return;
    }
    if (ctx.room && ctx.player && ctx.room.players[ctx.player.slot] === ctx.player && ctx.player.ws === ws) {
      ctx.room.handle(ctx.player, msg);
    }
  } catch (e) {
    if (errorLogBudget-- > 0) console.error('[ws] error handling message', msg.t, e);
  }
}

wss.on('connection', (ws) => {
  if (wss.clients.size > MAX_SOCKETS) { ws.close(1013, 'server busy'); return; }
  const ctx = { room: null, player: null, tokens: RATE_BURST, last: performance.now(), dropped: 0, alive: true };
  ctxOf.set(ws, ctx);
  ws.on('pong', () => { ctx.alive = true; });
  ws.on('message', (data, isBinary) => onMessage(ws, ctx, data, isBinary));
  ws.on('close', () => {
    if (ctx.room && ctx.player) {
      try { ctx.room.onDisconnect(ctx.player, ws); } catch (e) { console.error('[ws] disconnect error', e); }
    }
  });
  ws.on('error', () => { /* close follows */ });
});

// Heartbeat: terminate sockets that didn't answer the last ping.
setInterval(() => {
  for (const ws of wss.clients) {
    const ctx = ctxOf.get(ws);
    if (!ctx) continue;
    if (!ctx.alive) { ws.terminate(); continue; }
    ctx.alive = false;
    try { ws.ping(); } catch { /* ignore */ }
  }
}, PING_INTERVAL_MS).unref();

// ------------------------------------------------------------------ game loop (fixed dt)
const DT = 1 / TICK_RATE;
let acc = 0;
let lastT = performance.now();
let lastSweep = Date.now();
setInterval(() => {
  const now = performance.now();
  acc += ((now - lastT) / 1000) * TIME_SCALE;
  lastT = now;
  if (acc > 0.25 * TIME_SCALE) acc = 0.25 * TIME_SCALE; // don't spiral after a stall
  while (acc >= DT) {
    acc -= DT;
    for (const room of rooms.values()) {
      try {
        room.tick(DT);
      } catch (e) {
        if (errorLogBudget-- > 0) console.error(`[room ${room.code}] tick error`, e);
      }
    }
  }
  const wall = Date.now();
  if (wall - lastSweep >= 1000) {
    lastSweep = wall;
    for (const room of [...rooms.values()]) if (room.shouldDestroy(wall)) destroyRoom(room);
  }
}, 1000 / TICK_RATE / 2);

// ------------------------------------------------------------------ start / stop
server.listen(PORT, () => {
  console.log(`Thirty-One server on http://localhost:${PORT} (ws path /ws, static ${DIST})${TIME_SCALE !== 1 ? ` TIME_SCALE=${TIME_SCALE}` : ''}`);
});

function shutdown(sig) {
  console.log(`\n${sig} received, shutting down`);
  for (const ws of wss.clients) { try { ws.close(1001, 'server shutting down'); } catch { /* ignore */ } }
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1000).unref();
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
