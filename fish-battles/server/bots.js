// External websocket test harness: N fake *human* clients join a room, the host adds
// server buddy bots, starts, and everyone plays crudely + votes until game over.
//
//   node fish-battles/server/bots.js [url] [humans] [room|-] [serverBots]
//   e.g. node fish-battles/server/bots.js ws://localhost:3210/fish-battles/ws 2          2 humans + 2 server bots
//        node fish-battles/server/bots.js ws://localhost:3210/fish-battles/ws 3 ABCD     join an existing room
//
// The first client creates the room (unless one is given) and prints its code so a real
// person can join with ?room=CODE. Extra coverage when humans >= 2: client #2 sends junk /
// flood traffic and disconnects + reconnects with its token mid-game; with humans >= 3 the
// last client joins late (mid-wave). The host removes and re-adds a server bot mid-game.
// Every server message is checked against the documented shapes (protocol violations are
// counted and printed). Exits after game over (exit code 1 if anything looked wrong).
import WebSocket from 'ws';
import { decodeSnapshot, MSG_SNAPSHOT, FISH_DOWNED } from '../shared/protocol.js';
import { COLORS, HATS, CLASSES, EMOTES, TANK, MAX_PLAYERS, EGGS } from '../shared/constants.js';

const URL_ = process.argv[2] || 'ws://localhost:3000/fish-battles/ws';
const HUMANS = Math.max(1, Math.min(MAX_PLAYERS, parseInt(process.argv[3], 10) || 1));
const ROOM_ARG = process.argv[4] && process.argv[4] !== '-' ? process.argv[4].toUpperCase() : '';
const SERVER_BOTS = process.argv[5] !== undefined ? Math.max(0, parseInt(process.argv[5], 10) || 0) : Math.max(0, 4 - HUMANS);
const STATS_EVERY = 10_000;
const MAX_RUNTIME_MS = Number(process.env.MAX_RUNTIME_MS) || 45 * 60_000;

const rnd = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const CLASS_IDS = Object.keys(CLASSES).map(Number);
const HALF_W = TANK.W / 2;

const stats = {
  started: Date.now(),
  snapBytes: 0, snapCount: 0, maxSnap: 0, jsonBytes: 0, jsonCount: 0, decodeErrors: 0,
  types: {}, events: {}, feed: {}, toasts: {}, errors: [], violations: {},
  window: { bytes: 0, msgs: 0, t: Date.now() },
  lastState: null, lastSnap: null, waveStarts: [], purchases: [],
};
const bump = (o, k) => (o[k] = (o[k] || 0) + 1);
const violation = (what) => { bump(stats.violations, what); };

// ------------------------------------------------------------------ protocol checks
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isInt = (v) => Number.isInteger(v);
const isStr = (v) => typeof v === 'string';
const isBool = (v) => typeof v === 'boolean';
const PHASES = new Set(['lobby', 'countdown', 'wave', 'intermission', 'gameover']);
const DIFFS = new Set(['easy', 'normal', 'hard']);
const CHECKS = {
  welcome: (m) => isInt(m.you) && isStr(m.token) && isStr(m.room),
  error: (m) => isStr(m.message),
  lobby: (m) => isStr(m.room) && isInt(m.hostSlot) && PHASES.has(m.phase) && DIFFS.has(m.difficulty) && Array.isArray(m.players)
    && m.players.every((p) => isInt(p.slot) && isStr(p.name) && isInt(p.color) && isStr(p.hat) && isInt(p.cls) && isBool(p.connected) && isBool(p.bot)),
  countdown: (m) => isInt(m.seconds),
  state: (m) => PHASES.has(m.phase) && isInt(m.wave) && isInt(m.finalWave) && isInt(m.eggsAlive) && isInt(m.eggsTotal)
    && isNum(m.waterQuality) && isInt(m.credits) && isInt(m.enemiesLeft)
    && (m.bossHp === undefined || (isNum(m.bossHp) && m.bossHp >= 0 && m.bossHp <= 1))
    && Array.isArray(m.players) && m.players.every((p) => isInt(p.slot) && isBool(p.downed) && isNum(p.respawnIn) && isNum(p.hp)
      && isNum(p.maxHp) && isNum(p.o2) && isNum(p.abilityCd) && isNum(p.dashCd) && isInt(p.kills) && isNum(p.damage)
      && isNum(p.cleaned) && isInt(p.revives) && isBool(p.caught) && isBool(p.scooped) && isInt(p.rescues))
    && m.buffs && isNum(m.buffs.damageMult) && isNum(m.buffs.hpMult) && isNum(m.buffs.creditMult),
  wave_start: (m) => isInt(m.wave) && Array.isArray(m.newEnemies) && (m.boss === undefined || isInt(m.boss))
    && isBool(m.final) && isInt(m.nets),
  wave_clear: (m) => isInt(m.wave) && isNum(m.bonus) && isNum(m.interest),
  shop: (m) => isInt(m.round) && isNum(m.timeLeft) && isInt(m.credits) && Array.isArray(m.options) && m.options.length > 0
    && m.options[m.options.length - 1].kind === 'save'
    && m.options.every((o) => o.kind === 'save' || (o.kind === 'item' && isStr(o.key) && isInt(o.level) && isInt(o.cost) && isBool(o.affordable))),
  votes: (m) => isNum(m.timeLeft) && m.votes && typeof m.votes === 'object' && Object.values(m.votes).every(isInt),
  shop_result: (m) => isInt(m.option) && isInt(m.credits) && Array.isArray(m.tally) && (m.key === undefined || (isStr(m.key) && isInt(m.level) && isInt(m.cost))),
  items: (m) => Array.isArray(m.items) && m.items.every((i) => isInt(i.id) && isStr(i.key) && isInt(i.level) && isNum(i.x)),
  event: (m) => {
    switch (m.kind) {
      case 'cat': return isNum(m.x) && isNum(m.width) && isNum(m.warn);
      case 'cat_strike': return isNum(m.x) && isNum(m.width);
      case 'boss': return isInt(m.type);
      case 'ink': return isNum(m.x) && isNum(m.y) && isNum(m.radius) && isNum(m.duration);
      case 'slam': return isNum(m.x) && isNum(m.y) && isNum(m.radius);
      case 'egg_alarm': return isInt(m.egg);
      case 'ability': return isInt(m.slot) && isStr(m.ability) && isNum(m.x) && isNum(m.y) && isNum(m.tx) && isNum(m.ty);
      default: return false;
    }
  },
  feed: (m) => ['downed', 'revived', 'respawned', 'boss_killed', 'caught', 'rescued', 'scooped'].includes(m.kind)
    || (m.kind === 'egg_lost' && isInt(m.egg)),
  emote: (m) => isInt(m.slot) && isInt(m.id) && m.id >= 0 && m.id < EMOTES.length,
  toast: (m) => isStr(m.message),
  gameover: (m) => isInt(m.wave) && ['water', 'wipe', 'eggs', 'victory'].includes(m.reason) && isBool(m.won)
    && isInt(m.eggsSaved) && isInt(m.eggsTotal) && DIFFS.has(m.difficulty) && Array.isArray(m.stats) && Array.isArray(m.awards)
    && Array.isArray(m.highscores) && m.awards.every((a) => isStr(a.title) && isStr(a.emoji) && isInt(a.slot))
    && m.highscores.every((h) => isInt(h.wave) && isBool(h.won) && isInt(h.eggs) && DIFFS.has(h.difficulty) && Array.isArray(h.team) && isStr(h.date)) && (m.rank === undefined || isInt(m.rank)),
  pong: (m) => isNum(m.ts),
};

// ------------------------------------------------------------------ clients
let roomCode = ROOM_ARG;
let gameOverMsg = null;
const clients = [];

class Client {
  constructor(i) {
    this.i = i;
    this.name = `Tester ${i + 1}`;
    this.chaos = HUMANS >= 2 && i === 1;
    this.lateJoin = HUMANS >= 3 && i === HUMANS - 1;
    this.reconnectTest = this.chaos;
    this.didReconnect = false;
    this.cls = CLASS_IDS[i % CLASS_IDS.length];
    this.you = -1;
    this.token = null;
    this.ws = null;
    this.lobby = null;
    this.state = null;
    this.snap = null;
    this.shop = null;
    this.myVote = -1;
    this.voteAt = 0;
    this.nextEmote = Date.now() + rnd(5000, 20000);
    this.botTestDone = false;
    this.started = false;
  }

  get isHost() { return this.lobby && this.lobby.hostSlot === this.you; }

  connect() {
    const ws = new WebSocket(URL_, { perMessageDeflate: false });
    ws.binaryType = 'arraybuffer';
    this.ws = ws;
    ws.on('open', () => {
      this.send({
        t: 'join', room: roomCode || undefined, name: this.name, color: this.i % COLORS.length,
        hat: HATS[this.i % HATS.length], cls: this.cls, token: this.token || undefined,
      });
    });
    ws.on('message', (data, isBinary) => this.onMessage(data, isBinary));
    ws.on('close', () => { if (this.ws === ws) this.ws = null; });
    ws.on('error', (e) => stats.errors.push(`client${this.i} socket: ${e.message}`));
  }

  send(obj) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) this.ws.send(typeof obj === 'string' ? obj : JSON.stringify(obj));
  }

  onMessage(data, isBinary) {
    const main = this.i === 0;
    if (isBinary) {
      const len = data.byteLength;
      if (main) {
        stats.snapBytes += len; stats.snapCount++; stats.maxSnap = Math.max(stats.maxSnap, len);
        stats.window.bytes += len; stats.window.msgs++;
      }
      try {
        if (new DataView(data).getUint8(0) !== MSG_SNAPSHOT) violation('binary:type');
        this.snap = decodeSnapshot(data);
        if (this.snap.eggs.length !== EGGS.positions.length) violation('binary:eggs');
        if (main) stats.lastSnap = this.snap;
      } catch {
        stats.decodeErrors++;
      }
      return;
    }
    const text = data.toString();
    let m;
    try { m = JSON.parse(text); } catch { violation('json:parse'); return; }
    if (main) {
      stats.jsonBytes += text.length; stats.jsonCount++;
      stats.window.bytes += text.length; stats.window.msgs++;
      bump(stats.types, m.t);
    }
    const check = CHECKS[m.t];
    if (!check) violation(`unknown:${m.t}`);
    else if (!check(m)) { violation(`shape:${m.t}${m.kind ? `:${m.kind}` : ''}`); if (stats.violations[`shape:${m.t}`] === 1) console.log('  bad shape', text.slice(0, 300)); }
    switch (m.t) {
      case 'welcome':
        this.you = m.you; this.token = m.token;
        if (!roomCode) {
          roomCode = m.room;
          console.log(`[harness] room ${roomCode} (join with ?room=${roomCode})`);
        }
        break;
      case 'error':
        stats.errors.push(`client${this.i}: ${m.message}`);
        break;
      case 'lobby':
        this.lobby = m;
        break;
      case 'state':
        this.state = m;
        if (main) stats.lastState = m;
        break;
      case 'shop':
        this.shop = m; this.myVote = -1; this.voteAt = Date.now() + rnd(1000, 5000);
        break;
      case 'shop_result':
        this.shop = null;
        if (main) stats.purchases.push(m.key ? `${m.key}${m.level}` : 'save');
        break;
      case 'wave_start':
        if (main) {
          stats.waveStarts.push(m.wave);
          console.log(`[harness] wave ${m.wave}${m.boss !== undefined ? ` BOSS ${m.boss}` : ''}${m.newEnemies.length ? ` new enemies [${m.newEnemies}]` : ''}`);
        }
        break;
      case 'wave_clear':
        if (main) console.log(`[harness] wave ${m.wave} cleared (+${m.bonus}, interest ${m.interest})`);
        break;
      case 'event':
        if (main) bump(stats.events, m.kind);
        break;
      case 'feed':
        if (main) bump(stats.feed, m.kind);
        break;
      case 'toast':
        if (main) bump(stats.toasts, m.message);
        break;
      case 'gameover':
        if (main && !gameOverMsg) { gameOverMsg = m; finish(); }
        break;
      default:
        break;
    }
  }

  myFish() {
    if (!this.snap) return null;
    return this.snap.fish.find((f) => f.slot === this.you) || null;
  }

  // ~10 Hz crude play
  step() {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN || this.you < 0 || !this.lobby) return;
    const now = Date.now();
    const phase = this.lobby.phase;

    // Host: add server bots, start, mid-game bot remove/re-add test.
    if (this.isHost && phase === 'lobby' && !this.started) {
      const humansIn = this.lobby.players.filter((p) => !p.bot).length;
      const botsIn = this.lobby.players.filter((p) => p.bot).length;
      const wantHumans = HUMANS - clients.filter((c) => c.lateJoin).length;
      if (humansIn >= wantHumans) {
        if (botsIn < SERVER_BOTS) this.send({ t: 'add_bots', count: SERVER_BOTS - botsIn });
        else { this.started = true; setTimeout(() => this.send({ t: 'start' }), 500); }
      }
    }
    if (this.isHost && phase === 'wave' && !this.botTestDone && this.state && this.state.wave >= 2) {
      this.botTestDone = true;
      const bot = this.lobby.players.find((p) => p.bot);
      if (bot) {
        console.log(`[harness] host removes bot slot ${bot.slot} and adds one back`);
        this.send({ t: 'remove_bot', slot: bot.slot });
        setTimeout(() => this.send({ t: 'add_bots', count: 1 }), 1500);
      }
    }

    // Chaos client: junk + flood, then disconnect / reconnect mid-game.
    if (this.chaos && Math.random() < 0.05) {
      const junk = [
        '{"t":"input","ax":"x","ay":null}', '{"t":"vote","option":99}', '{"t":"ability","x":1e308,"y":-1e308}',
        '{"t":"set_class","cls":-3}', '{"t":"remove_bot","slot":0}', '{"t":"start"}', 'not json', '[]', 'null',
        '{"t":"emote","id":1.5}', '{"t":"add_bots","count":1000}', '{"t":"set_look","color":99,"hat":"<script>"}',
        JSON.stringify({ t: 'input', ax: 0, ay: 0, dash: 'yes' }), JSON.stringify({ t: 'join', room: 'ZZZZ' }),
      ];
      this.send(pick(junk));
      if (Math.random() < 0.1) for (let k = 0; k < 120; k++) this.send({ t: 'input', ax: Math.random() * 2 - 1, ay: 0 });
    }
    if (this.reconnectTest && !this.didReconnect && phase === 'wave' && this.state && this.state.wave >= 2) {
      this.didReconnect = true;
      console.log(`[harness] client${this.i} drops connection and reconnects with its token`);
      this.ws.terminate();
      this.ws = null;
      setTimeout(() => this.connect(), 3000);
      return;
    }

    if (phase === 'intermission') this.vote(now);
    if (phase === 'intermission' && Math.random() < 0.002) this.send({ t: 'set_class', cls: pick(CLASS_IDS) });
    if (now > this.nextEmote) { this.nextEmote = now + rnd(8000, 30000); this.send({ t: 'emote', id: Math.floor(Math.random() * EMOTES.length) }); }
    if (Math.random() < 0.02) this.send({ t: 'ping', ts: now });

    const f = this.myFish();
    if (!f || !this.snap) return;
    if (f.flags & FISH_DOWNED) { this.send({ t: 'input', ax: 0, ay: 0, dash: false }); return; }
    let tx = 0, ty = 14;
    const enemies = this.snap.enemies;
    let ne = null, nd = Infinity;
    for (const e of enemies) {
      const d = Math.hypot(e.x - f.x, e.y - f.y);
      if (d < nd) { nd = d; ne = e; }
    }
    const downed = this.snap.fish.find((o) => o.slot !== this.you && (o.flags & FISH_DOWNED));
    if (f.o2Pct < 30) { tx = f.x; ty = TANK.H; }
    else if (downed && Math.hypot(downed.x - f.x, downed.y - f.y) < 50) { tx = downed.x; ty = downed.y; }
    else if (ne) { tx = ne.x; ty = ne.y; if (f.cls === 0 && nd < 8) { tx = f.x - (ne.x - f.x); ty = f.y - (ne.y - f.y); } }
    else if (this.snap.grime.length) { const g = this.snap.grime[0]; tx = g.x; ty = g.y; }
    tx = Math.max(-HALF_W, Math.min(HALF_W, tx));
    const dx = tx - f.x, dy = ty - f.y;
    const d = Math.hypot(dx, dy) || 1;
    const m = Math.min(1, d / 3);
    this.send({ t: 'input', ax: (dx / d) * m, ay: (dy / d) * m, dash: ne && nd < 4 && Math.random() < 0.05 });
    const me = this.state && this.state.players.find((p) => p.slot === this.you);
    if (ne && nd < 14 && me && me.abilityCd <= 0 && me.o2 > 40 && Math.random() < 0.3) this.send({ t: 'ability', x: ne.x, y: ne.y });
  }

  vote(now) {
    if (!this.shop || now < this.voteAt) return;
    const opts = this.shop.options;
    const ok = opts.map((o, i) => (o.kind === 'save' || o.affordable ? i : -1)).filter((i) => i >= 0);
    if (this.myVote < 0 || Math.random() < 0.01) {
      const prefer = ok.filter((i) => opts[i].kind === 'item');
      const choice = prefer.length && Math.random() < 0.85 ? pick(prefer) : pick(ok);
      if (choice !== this.myVote) { this.myVote = choice; this.send({ t: 'vote', option: choice }); }
      // also try an unaffordable option sometimes (must be rejected)
      const bad = opts.findIndex((o) => o.kind === 'item' && !o.affordable);
      if (bad >= 0 && Math.random() < 0.2) this.send({ t: 'vote', option: bad });
    }
  }
}

function printStats(final = false) {
  const now = Date.now();
  const secs = (now - stats.window.t) / 1000;
  const s = stats.lastState;
  const snap = stats.lastSnap;
  console.log(`\n[harness ${((now - stats.started) / 1000).toFixed(0)}s] ${final ? 'FINAL' : ''}`);
  if (s) {
    console.log(`  phase ${s.phase} wave ${s.wave} WQ ${s.waterQuality} credits ${s.credits} enemiesLeft ${s.enemiesLeft}${s.bossHp !== undefined ? ` bossHp ${s.bossHp}` : ''} buffs ${JSON.stringify(s.buffs)}`);
    console.log(`  players: ${s.players.map((p) => `${p.slot}:${p.downed ? 'DOWN' : `${p.hp}/${p.maxHp}`} o2 ${p.o2} k${p.kills} c${p.cleaned} r${p.revives}`).join(' | ')}`);
  }
  if (snap) console.log(`  snapshot: ${snap.fish.length} fish, ${snap.enemies.length} enemies, ${snap.projectiles.length} proj, ${snap.grime.length} grime, ${snap.pickups.length} pickups`);
  console.log(`  client0 in: ${(stats.window.bytes / 1024 / secs).toFixed(1)} KB/s, ${(stats.window.msgs / secs).toFixed(1)} msg/s; snapshots ${stats.snapCount} avg ${(stats.snapBytes / Math.max(1, stats.snapCount)).toFixed(0)} B max ${stats.maxSnap} B; json ${stats.jsonCount}`);
  console.log(`  types ${JSON.stringify(stats.types)}`);
  console.log(`  events ${JSON.stringify(stats.events)} feed ${JSON.stringify(stats.feed)}`);
  if (Object.keys(stats.toasts).length) console.log(`  toasts ${JSON.stringify(stats.toasts)}`);
  if (Object.keys(stats.violations).length) console.log(`  PROTOCOL VIOLATIONS ${JSON.stringify(stats.violations)}`);
  if (stats.decodeErrors) console.log(`  snapshot decode errors: ${stats.decodeErrors}`);
  if (stats.errors.length) console.log(`  errors (${stats.errors.length}): ${stats.errors.slice(-5).join(' / ')}`);
  stats.window = { bytes: 0, msgs: 0, t: now };
}

let finished = false;
function finish() {
  if (finished) return;
  finished = true;
  setTimeout(() => {
    printStats(true);
    const g = gameOverMsg;
    if (g) {
      console.log(`\n[harness] GAME OVER at wave ${g.wave} (${g.reason})${g.rank ? `, highscore rank #${g.rank}` : ''}`);
      console.log(`  bought: ${stats.purchases.join(' ')}`);
      for (const p of g.stats) console.log(`  ${p.name.padEnd(18)} ${CLASSES[p.cls].key.padEnd(10)} ${p.bot ? 'bot ' : 'human'} kills ${p.kills} dmg ${p.damage} cleaned ${p.cleaned} revives ${p.revives} downs ${p.downs}`);
      for (const a of g.awards) console.log(`  ${a.emoji} ${a.title}: slot ${a.slot} (${a.value})`);
      console.log(`  highscores: ${g.highscores.map((h) => `w${h.wave} ${h.team.join('/')}`).join(' | ')}`);
    }
    const bad = Object.keys(stats.violations).length > 0 || stats.decodeErrors > 0 || !g;
    for (const c of clients) { try { c.ws && c.ws.close(); } catch { /* ignore */ } }
    setTimeout(() => process.exit(bad ? 1 : 0), 200);
  }, 1500);
}

// ------------------------------------------------------------------ main
console.log(`[harness] ${HUMANS} test client(s) + ${SERVER_BOTS} server bots -> ${URL_}${ROOM_ARG ? ` room ${ROOM_ARG}` : ''}`);
for (let i = 0; i < HUMANS; i++) clients.push(new Client(i));
clients[0].connect();
const waitRoom = setInterval(() => {
  if (!roomCode) return;
  clearInterval(waitRoom);
  clients.forEach((c, i) => { if (i > 0 && !c.lateJoin) setTimeout(() => c.connect(), 100 * i); });
}, 50);
// Late joiner: joins once wave 2 is underway.
const late = clients.find((c) => c.lateJoin);
if (late) {
  const t = setInterval(() => {
    const s = stats.lastState;
    if (s && s.phase === 'wave' && s.wave >= 2) { clearInterval(t); console.log('[harness] late client joins mid-wave'); late.connect(); }
  }, 500);
}
setInterval(() => { for (const c of clients) c.step(); }, 100);
setInterval(() => printStats(), STATS_EVERY);
setTimeout(() => { console.log('[harness] max runtime reached'); finish(); }, MAX_RUNTIME_MS).unref();
process.on('SIGINT', () => { printStats(true); process.exit(0); });
