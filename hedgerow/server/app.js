// Hedgerow game server, attachable to any HTTP server: rooms, the WebSocket protocol and the
// fixed-step game loop. The repo's root server.js mounts it under /hedgerow/ (static files + ws).
// Env: TIME_SCALE (testing only: the game clock runs N x faster).
import { WebSocketServer, WebSocket } from 'ws';
import { Room, TICK_RATE } from './room.js';
import { makeRoomCode, ROOM_CODE_RE } from './util.js';

/**
 * Starts the game loop and returns a WebSocketServer (noServer mode) to hand upgrades to.
 * @param {{ name?: string, timeScale?: number }} [opts]
 * @returns {{ wss: WebSocketServer, rooms: Map<string, Room>, close: () => void }}
 */
export function createGameServer({ name = 'hedgerow', timeScale = Number(process.env.TIME_SCALE) || 1 } = {}) {
  const TIME_SCALE = Math.min(10, Math.max(1, timeScale));
  const MAX_ROOMS = 200;
  const MAX_SOCKETS = 1000;
  const PING_INTERVAL_MS = 30_000;
  // Token bucket per socket: movement streams at 30/s and automatic fire adds up to 11/s.
  const RATE_BURST = 120 * TIME_SCALE; // sped-up test clocks send proportionally more
  const RATE_PER_SEC = 70 * TIME_SCALE;


  // ------------------------------------------------------------------ rooms
  /** @type {Map<string, Room>} */
  const rooms = new Map();

  function createRoom() {
    const code = makeRoomCode((c) => rooms.has(c));
    const room = new Room(code);
    rooms.set(code, room);
    console.log(`[${name}] [rooms] created ${code} (${rooms.size} rooms)`);
    return room;
  }

  function destroyRoom(room) {
    room.destroy();
    rooms.delete(room.code);
    console.log(`[${name}] [rooms] destroyed ${room.code} (${rooms.size} rooms)`);
  }

  // ------------------------------------------------------------------ WebSocket
  const wss = new WebSocketServer({ noServer: true, perMessageDeflate: false, maxPayload: 8 * 1024 });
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
  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      const ctx = ctxOf.get(ws);
      if (!ctx) continue;
      if (!ctx.alive) { ws.terminate(); continue; }
      ctx.alive = false;
      try { ws.ping(); } catch { /* ignore */ }
    }
  }, PING_INTERVAL_MS);
  heartbeat.unref();

  // ------------------------------------------------------------------ game loop (fixed dt)
  const DT = 1 / TICK_RATE;
  let acc = 0;
  let lastT = performance.now();
  let lastSweep = Date.now();
  const loop = setInterval(() => {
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
          if (errorLogBudget-- > 0) console.error(`[${name}] [room ${room.code}] tick error`, e);
        }
      }
    }
    const wall = Date.now();
    if (wall - lastSweep >= 1000) {
      lastSweep = wall;
      for (const room of [...rooms.values()]) if (room.shouldDestroy(wall)) destroyRoom(room);
    }
  }, 1000 / TICK_RATE / 2);

  function close() {
    clearInterval(loop);
    clearInterval(heartbeat);
    for (const ws of wss.clients) { try { ws.close(1001, 'server shutting down'); } catch { /* ignore */ } }
  }
  return { wss, rooms, close };
}
