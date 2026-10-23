// Load / integration test: N bot clients play a round together.
//
//   node server/bots.js [url] [count] [room|-] [roundLength]
//   e.g. node server/bots.js ws://localhost:3000/ws 11 - 180
//
// The first bot creates a room (unless one is given) and prints its code so a human can
// join with ?room=CODE. When it is host it starts the round once everyone is in.
// Bot 2 is a "chaos" bot that also sends malformed / flood traffic. The last bot joins
// mid-round, and bot 1 disconnects and reconnects with its token, to exercise those paths.
import WebSocket from 'ws';
import { decodeSnapshot } from '../shared/protocol.js';
import { FISH_TYPE, UNITS, ZONES, EMOTES, HATS, COLORS, FOOD } from '../shared/constants.js';

const URL_ = process.argv[2] || 'ws://localhost:3000/ws';
const COUNT = Math.max(1, Math.min(12, parseInt(process.argv[3], 10) || 11));
const ROOM_ARG = process.argv[4] && process.argv[4] !== '-' ? process.argv[4].toUpperCase() : '';
const ROUND = parseInt(process.argv[5], 10) || 180;
const STATS_EVERY = 10_000;

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const UNIT_IDS = Object.keys(UNITS).map(Number);

const stats = {
  started: Date.now(),
  snapBytes: 0, snapCount: 0, jsonBytes: 0, jsonCount: 0, decodeErrors: 0,
  types: {}, events: {}, zones: 0, ally: {}, feed: {}, toasts: 0, errors: [], emotes: 0,
  lastSnap: null, lastSnapBytes: 0, maxSnapBytes: 0, lastScores: null, lastAlliances: [],
  window: { bytes: 0, msgs: 0, t: Date.now() },
};
const bump = (o, k) => (o[k] = (o[k] || 0) + 1);

let roomCode = ROOM_ARG;
let roundStarted = false;
let roundStartAt = 0;
const bots = [];

class Bot {
  constructor(i) {
    this.i = i;
    this.name = `Bot ${i + 1}`;
    this.chaos = i === 2;
    this.lateJoin = COUNT > 3 && i === COUNT - 1;
    this.reconnectTest = COUNT > 2 && i === 1;
    this.you = -1;
    this.token = null;
    this.snap = null;
    this.scores = null;
    this.lobby = null;
    this.ended = false;
    this.goal = null;
    this.goalUntil = 0;
    this.nextCmd = Date.now() + rnd(4000, 9000);
    this.nextAlly = Date.now() + rnd(3000, 8000);
    this.didReconnect = false;
    this.ws = null;
  }

  connect() {
    const ws = new WebSocket(URL_, { perMessageDeflate: false });
    ws.binaryType = 'arraybuffer';
    this.ws = ws;
    ws.on('open', () => {
      this.send({ t: 'join', room: roomCode || undefined, name: this.name, color: this.i % COLORS.length, hat: HATS[this.i % HATS.length], token: this.token || undefined });
    });
    ws.on('message', (data, isBinary) => this.onMessage(data, isBinary));
    ws.on('close', () => { if (this.ws === ws) this.ws = null; });
    ws.on('error', (e) => stats.errors.push(`bot${this.i} socket: ${e.message}`));
  }

  send(obj) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send(typeof obj === 'string' ? obj : JSON.stringify(obj));
  }

  onMessage(data, isBinary) {
    const isMain = this.i === 0;
    if (isBinary) {
      const len = data.byteLength;
      stats.snapBytes += len; stats.snapCount++;
      stats.window.bytes += len; stats.window.msgs++;
      try {
        this.snap = decodeSnapshot(data);
        if (isMain) { stats.lastSnap = this.snap; stats.lastSnapBytes = len; stats.maxSnapBytes = Math.max(stats.maxSnapBytes, len); }
      } catch { stats.decodeErrors++; }
      return;
    }
    const text = data.toString();
    stats.jsonBytes += text.length; stats.jsonCount++;
    stats.window.bytes += text.length; stats.window.msgs++;
    let m;
    try { m = JSON.parse(text); } catch { stats.errors.push('bad json from server'); return; }
    if (isMain) bump(stats.types, m.t);
    switch (m.t) {
      case 'welcome':
        this.you = m.you; this.token = m.token;
        if (!roomCode) {
          roomCode = m.room;
          console.log(`\n=== Room code: ${roomCode}  (humans: open http://localhost:3000/?room=${roomCode}) ===\n`);
          for (const b of bots) if (b !== this && !b.lateJoin) b.connect();
        }
        break;
      case 'error':
        stats.errors.push(`bot${this.i} error: ${m.message}`);
        break;
      case 'lobby':
        this.lobby = m;
        if (isMain && m.state === 'lobby' && m.hostSlot === this.you && !this.startTimer) {
          const expected = COUNT - bots.filter((b) => b.lateJoin).length;
          const t0 = Date.now();
          this.startTimer = setInterval(() => {
            const n = this.lobby.players.length;
            if (this.lobby.state !== 'lobby') { clearInterval(this.startTimer); return; }
            if (n >= expected || Date.now() - t0 > 8000) {
              clearInterval(this.startTimer);
              console.log(`[bots] host starting ${ROUND}s round with ${n} players`);
              this.send({ t: 'start', roundLength: ROUND });
            }
          }, 250);
        }
        break;
      case 'go':
        if (isMain) {
          roundStarted = true; roundStartAt = Date.now();
          const late = bots.find((b) => b.lateJoin);
          if (late) setTimeout(() => { console.log('[bots] late joiner connecting mid-round'); late.connect(); }, 12_000);
        }
        break;
      case 'scores':
        this.scores = m;
        if (isMain) { stats.lastScores = m; stats.lastAlliances = m.alliances; }
        break;
      case 'event':
        if (isMain) { bump(stats.events, m.kind); console.log(`[event] ${m.kind} ${JSON.stringify(m)}`); }
        break;
      case 'zone':
        if (isMain) { stats.zones++; }
        break;
      case 'ally':
        if (isMain || m.kind === 'declined' || m.kind === 'expired') {
          if (isMain || m.a === this.you) bump(stats.ally, m.kind);
        }
        if (isMain && (m.kind === 'formed' || m.kind === 'betrayal')) console.log(`[ally] ${m.kind} a=${m.a}${m.b !== undefined ? ` b=${m.b}` : ''}`);
        break;
      case 'ally_request':
        setTimeout(() => this.send({ t: 'ally_respond', from: m.from, accept: Math.random() < 0.65 }), rnd(400, 2500));
        break;
      case 'feed':
        if (isMain) bump(stats.feed, m.cause || 'player');
        break;
      case 'toast':
        stats.toasts++;
        break;
      case 'emote':
        if (isMain) stats.emotes++;
        break;
      case 'end':
        this.ended = true;
        if (isMain) printEnd(m);
        checkDone();
        break;
    }
  }

  myScore() {
    return this.scores?.players.find((p) => p.slot === this.you);
  }

  think() {
    if (!this.snap || this.you < 0 || this.ended) return;
    const me = this.snap.fish.find((f) => f.ownerIdx === this.you && f.type === FISH_TYPE.LEADER);
    if (!me) return;
    const now = Date.now();
    if (!this.goal || now > this.goalUntil || Math.hypot(this.goal.x - me.x, this.goal.y - me.y) < 1) {
      let best = null, bs = 0;
      for (const fd of this.snap.food) {
        const d = Math.hypot(fd.x - me.x, fd.y - me.y);
        const s = FOOD[fd.kind].value / (d + 4);
        if (s > bs) { bs = s; best = fd; }
      }
      if (best && (Math.random() < 0.6 || (me.y > 15 && Math.random() < 0.8))) this.goal = { x: best.x, y: best.y };
      else { const z = pick(ZONES); this.goal = { x: z.x + rnd(-3, 3), y: z.y + rnd(0, 3) }; }
      this.goalUntil = now + rnd(800, 2500);
    }
    let ax = this.goal.x - me.x, ay = this.goal.y - me.y;
    const d = Math.hypot(ax, ay) || 1;
    ax = ax / d + rnd(-0.15, 0.15); ay = ay / d + rnd(-0.15, 0.15);
    const m = Math.hypot(ax, ay) || 1;
    this.send({ t: 'input', ax: ax / m, ay: ay / m, dash: d > 10 && Math.random() < 0.03 });
  }

  slowThink() {
    if (this.you < 0 || this.ended || !roundStarted) return;
    const me = this.myScore();
    if (!me) return;
    const now = Date.now();
    // Buy
    if (me.alive && me.army < 20 && Math.random() < 0.6) {
      const affordable = UNIT_IDS.filter((u) => UNITS[u].cost <= me.food);
      if (affordable.length) this.send({ t: 'buy', unit: pick(affordable) });
    }
    // Army commands
    if (now > this.nextCmd) {
      this.nextCmd = now + rnd(6000, 14000);
      if (Math.random() < 0.75) { const z = pick(ZONES); this.send({ t: 'cmd', mode: 'attack', x: z.x + rnd(-2, 2), y: z.y + rnd(-1, 2) }); }
      else this.send({ t: 'cmd', mode: 'follow' });
    }
    // Diplomacy
    if (now > this.nextAlly) {
      this.nextAlly = now + rnd(4000, 9000);
      if (me.allianceId !== null && Math.random() < 0.12) this.send({ t: 'ally_leave' });
      else if (Math.random() < 0.3 && this.scores) {
        const others = this.scores.players.filter((p) => p.slot !== this.you && (me.allianceId === null || p.allianceId !== me.allianceId));
        if (others.length) this.send({ t: 'ally_request', to: pick(others).slot });
      }
    }
    if (Math.random() < 0.04) this.send({ t: 'emote', id: Math.floor(Math.random() * EMOTES.length) });
    if (Math.random() < 0.05) this.send({ t: 'ping', ts: Date.now() });
    // Reconnect test
    if (this.reconnectTest && !this.didReconnect && now - roundStartAt > 20_000) {
      this.didReconnect = true;
      console.log(`[bots] bot${this.i} disconnecting to test reconnect (slot ${this.you})`);
      const slot = this.you;
      this.you = -1;
      this.ws.close();
      setTimeout(() => {
        this.connect();
        const chk = setInterval(() => { if (this.you >= 0 && this.ws?.readyState === WebSocket.OPEN) { clearInterval(chk); console.log(`[bots] bot${this.i} reconnected: slot ${slot} -> ${this.you} ${slot === this.you ? 'OK' : 'MISMATCH'}`); } }, 200);
      }, 3000);
    }
    if (this.chaos) this.sendChaos();
  }

  sendChaos() {
    const junk = [
      'not json', '{', '[]', 'null', '42', '"str"', '{"t":5}', '{"t":"__proto__"}', '{"t":"constructor"}', '{"t":"toString"}',
      { t: 'input', ax: 'x', ay: null, dash: 'yes' }, { t: 'input', ax: 1e308, ay: -1e308, dash: 1 }, { t: 'input' },
      { t: 'buy', unit: 99 }, { t: 'buy', unit: '1' }, { t: 'buy', unit: 0 }, { t: 'buy', unit: 5 }, { t: 'buy', unit: 1.5 },
      { t: 'cmd', mode: 'attack', x: 'a' }, { t: 'cmd', mode: 'attack', x: 1e9, y: -1e9 }, { t: 'cmd', mode: 'nope' },
      { t: 'ally_request', to: -1 }, { t: 'ally_request', to: 'x' }, { t: 'ally_request', to: this.you }, { t: 'ally_request', to: 11.5 },
      { t: 'ally_respond', from: 99, accept: 'yes' }, { t: 'ally_respond' }, { t: 'ally_leave', extra: [1, 2, 3] },
      { t: 'emote', id: 99 }, { t: 'emote', id: -1 }, { t: 'emote', id: '0' },
      { t: 'start', roundLength: 'x' }, { t: 'restart' }, { t: 'join', room: 'ZZZZ', name: 'x'.repeat(500) },
      { t: 'ping', ts: 'abc' }, { t: 'ping' }, '{"t":"input","__proto__":{"ax":1}}',
    ];
    const j = pick(junk);
    this.send(j);
    if (Math.random() < 0.15 && this.ws?.readyState === WebSocket.OPEN) this.ws.send(new Uint8Array([1, 2, 3, 255]));
    if (Math.random() < 0.05) for (let k = 0; k < 150; k++) this.send({ t: 'input', ax: Math.random(), ay: 0, dash: true }); // flood
  }
}

function printStats() {
  const now = Date.now();
  const w = stats.window;
  const secs = (now - w.t) / 1000;
  const live = bots.filter((b) => b.ws).length || 1;
  const s = stats.lastSnap;
  const sc = stats.lastScores;
  const top = sc ? [...sc.players].sort((a, b) => b.score - a.score).slice(0, 3).map((p) => `slot${p.slot}:${p.score}`).join(' ') : '-';
  const zoneOwners = s ? s.zones.map((z) => (z.owner === 255 ? '-' : z.owner)).join(',') : '-';
  console.log(
    `[stats t+${Math.round((now - stats.started) / 1000)}s] timeLeft=${sc?.timeLeft ?? '-'} perClient=${(w.bytes / secs / live / 1024).toFixed(1)}KB/s ${(w.msgs / secs / live).toFixed(1)}msg/s ` +
      `snap=${stats.lastSnapBytes}B (max ${stats.maxSnapBytes}B, avg ${stats.snapCount ? Math.round(stats.snapBytes / stats.snapCount) : 0}B) fish=${s?.fish.length ?? 0} food=${s?.food.length ?? 0} ` +
      `zones=[${zoneOwners}] alliances=${stats.lastAlliances.length} top=${top}`,
  );
  console.log(
    `         zoneChanges=${stats.zones} events=${JSON.stringify(stats.events)} ally=${JSON.stringify(stats.ally)} feed=${JSON.stringify(stats.feed)} emotes=${stats.emotes} toasts=${stats.toasts} decodeErr=${stats.decodeErrors} errors=${stats.errors.length}`,
  );
  w.bytes = 0; w.msgs = 0; w.t = now;
}

function printEnd(m) {
  console.log('\n=== ROUND OVER ===');
  m.ranking.forEach((r, i) => console.log(`  ${i + 1}. ${r.name.padEnd(8)} slot=${r.slot} score=${r.score} kills=${r.kills} foodEaten=${r.foodEaten}`));
  console.log('  Awards:');
  for (const a of m.awards) console.log(`   - ${a.title}: slot ${a.slot} (${a.value})`);
}

function checkDone() {
  const waiting = bots.filter((b) => b.ws && !b.ended);
  if (waiting.length) return;
  printStats();
  const elapsed = (Date.now() - stats.started) / 1000;
  console.log(`\n[bots] done. total recv: snapshots ${stats.snapCount} (${(stats.snapBytes / 1024).toFixed(0)}KB), json ${stats.jsonCount} (${(stats.jsonBytes / 1024).toFixed(0)}KB) over ${elapsed.toFixed(0)}s`);
  console.log(`[bots] msg types seen by bot0: ${JSON.stringify(stats.types)}`);
  if (stats.errors.length) console.log(`[bots] errors:\n  ${[...new Set(stats.errors)].join('\n  ')}`);
  for (const b of bots) if (b.ws) b.ws.close();
  setTimeout(() => process.exit(0), 200);
}

for (let i = 0; i < COUNT; i++) bots.push(new Bot(i));
console.log(`[bots] ${COUNT} bots -> ${URL_} ${ROOM_ARG ? `room ${ROOM_ARG}` : '(new room)'} round=${ROUND}s`);
if (ROOM_ARG) { for (const b of bots) if (!b.lateJoin) b.connect(); } else bots[0].connect();

setInterval(() => { for (const b of bots) b.think(); }, 100);
setInterval(() => { for (const b of bots) b.slowThink(); }, 1000);
setInterval(printStats, STATS_EVERY);
setTimeout(() => { console.log('[bots] timeout waiting for round end'); process.exit(1); }, (ROUND + 90) * 1000).unref();
process.on('SIGINT', () => { printStats(); process.exit(0); });
