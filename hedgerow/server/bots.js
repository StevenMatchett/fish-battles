// External websocket test: N fake *human* clients join a room, the host picks a mode, adds server
// bots and starts; everyone walks (with the real movement code), leans, changes stance, aims at the
// nearest enemy and shoots until the match is over.
//
//   node hedgerow/server/bots.js [url] [mode] [humans] [serverBots]
//   e.g. node hedgerow/server/bots.js ws://localhost:3210/hedgerow/ws tdm 3 5
//
// Every server message is checked against the expected shape, and client #2 sends junk, then drops and
// comes back with its token mid-match. TIME_SCALE is read from the environment: pass the server's.
// Exits 1 if anything looked wrong.
import WebSocket from 'ws';
import { MODES, STANCES, PLAYER, WEAPONS, CLASSES, WEAPON_KEYS, angDiff } from '../shared/constants.js';
import { makeBody, stepBody, setStance, eyeOf, canSee, setGates } from '../shared/physics.js';
import { getNav } from '../shared/nav.js';
import { MAP, useMap, mapOf } from '../shared/map.js';

const URL_ = process.argv[2] || 'ws://localhost:3000/hedgerow/ws';
const MODE = process.argv[3] || 'tdm';
const HUMANS = Math.max(1, parseInt(process.argv[4], 10) || 2);
const BOTS = parseInt(process.argv[5], 10) || 0;
const SCALE = Number(process.env.TIME_SCALE) || 1;
const MAX_RUNTIME_MS = Number(process.env.MAX_RUNTIME_MS) || 15 * 60_000;
useMap(mapOf(MODE));
const COOP = !!MODES[MODE].coop;
const nav = getNav();
const errors = [], seen = {}, stats = { shots: 0, hits: 0, kills: 0, corrections: 0, moves: 0, rejoined: 0, marks: 0 };
const num = (v) => typeof v === 'number' && Number.isFinite(v);
const CHECKS = {
  welcome: (m) => Number.isInteger(m.you) && typeof m.token === 'string' && /^[A-Z]{4}$/.test(m.room),
  error: () => true, toast: (m) => typeof m.message === 'string', pong: () => true,
  lobby: (m) => MODES[m.options.mode] && m.players.every((p) => typeof p.name === 'string' && CLASSES[p.cls] && (p.team === 0 || p.team === 1)),
  s: (m) => num(m.ts) && m.p.every((p) => p.length === 15 && p.every(num)) && (!COOP ? num(m.left) && m.sc.every(num) : m.z.every((z) => z.length === (MODE === 'story' ? 8 : 7) && z.every(num)) && m.n.every(num) && (MODE !== 'story' || (m.c.length === 8 && m.c.every(num))))
    && (!m.me || (num(m.me.hp) && m.me.gu.every(([k, a, r]) => WEAPONS[k] && a >= 0 && r >= 0))),
  gameover: (m) => m.mode === MODE && m.players.length === HUMANS + BOTS,
};
let room = '', over = 0;
const clients = [];

class Client {
  constructor(i) { this.i = i; this.seq = 0; this.body = null; this.team = 0; this.next = 0; this.connect(); }
  connect() {
    const ws = this.ws = new WebSocket(URL_);
    ws.on('open', () => this.send({ t: 'join', name: `Tester ${this.i + 1}`, cls: this.i % CLASSES.length, room: room || undefined, token: this.token }));
    ws.on('message', (d) => this.on(JSON.parse(d.toString())));
    ws.on('close', () => { if (this.ws === ws && !this.dropping && !this.over) errors.push(`client ${this.i} was disconnected`); });
    ws.on('error', (e) => errors.push(`client ${this.i}: ${e.message}`));
  }
  send(m) { if (this.ws.readyState === WebSocket.OPEN) this.ws.send(typeof m === 'string' ? m : JSON.stringify(m)); }
  on(m) {
    seen[m.t] = (seen[m.t] || 0) + 1;
    if (!CHECKS[m.t]?.(m)) errors.push(`bad ${m.t}: ${JSON.stringify(m).slice(0, 160)}`);
    if (m.t === 'welcome') {
      if (this.token) { stats.rejoined++; if (m.you !== this.you) errors.push('rejoined in a different seat'); }
      this.you = m.you; this.token = m.token;
      if (!room) { room = m.room; for (let i = 1; i < HUMANS; i++) clients.push(new Client(i)); }
    } else if (m.t === 'error') errors.push(`client ${this.i}: ${m.message}`);
    else if (m.t === 'lobby') {
      this.teams = new Map(m.players.map((p) => [p.slot, p.team]));
      if (this.i === 0 && m.phase === 'lobby' && !this.started && m.players.length === HUMANS) {
        this.started = true;
        this.send({ t: 'set_options', mode: MODE, difficulty: 'hard' });
        this.send({ t: 'set_options', score: MODES[MODE].scores[0] });
        if (BOTS) this.send({ t: 'add_bots', count: BOTS });
        this.send({ t: 'start' });
      }
    } else if (m.t === 's') this.snap(m);
    else if (m.t === 'gameover' && !this.over) {
      this.over = true;
      if (this.i === 0) console.log(`${MODE} over: ${MODE === 'story' ? (m.won ? 'won' : `lost at holdout ${m.wave}`) : MODE === 'night' ? `night ${m.wave}` : m.scores.join('-')} after ${m.time}s; best: ${m.players.slice(0, 3).map((p) => `${p.name} ${p.kills}/${p.deaths}`).join(', ')}`);
      if (++over === HUMANS) finish();
    }
  }
  snap(m) {
    for (const e of m.ev || []) {
      if (e.k === 'spawn') { this.body = makeBody(e.x, e.y, e.z, e.yaw); this.corr = e.corr; }
      if (e.k === 'corr') { stats.corrections++; if (this.body) Object.assign(this.body, { x: e.x, y: e.y, z: e.z }); this.corr = e.corr; }
      if (e.k === 'mark') {
        stats.marks++;
        if (![e.x, e.y, e.z].every(num) || MODE === 'dm' || (MODE === 'tdm' && this.teams.get(e.s) !== this.teams.get(this.you))) errors.push(`bad mark: ${JSON.stringify(e)}`);
      }
      if (e.k === 'hit') { stats.hits++; if (e.kill) stats.kills++; }
    }
    if (this.i === 1 && !this.chaos && m.ts > 8000 && m.me?.al && !m.me.dn && m.me.corr === this.corr) {
      this.chaos = true;
      for (const j of ['nope', '[]', { t: 'mv', x: 'a' }, { t: 'fire', seq: 1.5, yaw: null }, { t: 'buy', i: -1 }, { t: 'mark' }, { t: 'mark', yaw: 'x', pitch: null }, { t: 'set_options', mode: '__proto__' }, { t: 'mv', corr: this.corr, x: 40, y: 0, z: 30, yaw: 0, pitch: 0, lean: 0 }]) this.send(j);
      setTimeout(() => { // long enough for the refusals to come back
        this.dropping = true;
        this.ws.close();
        setTimeout(() => { this.dropping = false; this.connect(); }, 500);
      }, 400);
      return;
    }
    const b = this.body, me = m.me;
    if (!b || !me || !me.al || me.dn || this.over) return;
    const dt = Math.min(0.2, (m.ts - (this.ts || m.ts)) / 1000);
    this.ts = m.ts;
    // nearest enemy, alive and up
    let foe = null, fd = Infinity;
    const consider = (x, y, z, eye) => { const d = Math.hypot(x - b.x, z - b.z); if (d < fd) { fd = d; foe = { x, y, z, eye }; } };
    for (const p of m.p) if (!COOP && p[0] !== this.you && p[8] & 1 && !(p[8] & 64) && (MODE === 'dm' || this.teams.get(p[0]) !== this.teams.get(this.you))) consider(p[1], p[2], p[3], STANCES[p[6]].eye - 0.3);
    for (const z of m.z || []) if (!(z[7] & 1)) consider(z[2], z[3], z[4], 1.2);
    if (m.c) { // the campaign: with nobody in sight, go and work the winch, and stay by it
      setGates(m.c[4]);
      const s = MAP.STAGES[m.c[0]], d = s.devices?.[m.c[6]] || s.device, by = Math.hypot(d.x - b.x, d.z - b.z);
      if (by < 2.4 && m.c[1] === 0) this.send({ t: 'work' });
      if (!foe || fd > 30 || !canSee(eyeOf(b), { x: foe.x, y: foe.y + 1.2, z: foe.z })) { foe = { x: d.x + (d.kind === 'wheel' ? 1.2 : 0), y: d.y, z: d.z + (d.kind === 'wheel' ? 0 : 1.2), eye: 1.2, place: true }; fd = 99; }
    }
    let wish = { x: 0, z: 0 }, stance = 0, lean = 0, sprint = false;
    if (foe) {
      const e = eyeOf(b), to = { x: foe.x, y: foe.y + foe.eye, z: foe.z };
      const yaw = Math.atan2(-(to.x - e.x), -(to.z - e.z)), pitch = Math.atan2(to.y - e.y, Math.hypot(to.x - e.x, to.z - e.z));
      if (foe.place && Math.hypot(foe.x - b.x, foe.z - b.z) < 1) { /* here */ } else if (fd < 35 && canSee(e, to)) {
        b.yaw = yaw; b.pitch = pitch;
        stance = fd > 15 ? 1 + (this.i % 2) : 0; lean = this.i % 2 ? 1 : -1;
        const [key, ammo, reserve] = me.gu[me.cur];
        if (!ammo && !reserve) this.send({ t: 'gun', i: 1 - me.cur });
        else if (!ammo) { if (!me.rl) this.send({ t: 'reload' }); } else if (m.ts >= this.next) {
          this.next = m.ts + 1100 / WEAPONS[key].rate;
          stats.shots++;
          this.send({ t: 'fire', seq: this.seq++, yaw, pitch, sp: 0.03, rt: m.ts, o: [e.x, e.y, e.z] });
          if (Math.random() < 0.02) this.send({ t: 'nade', yaw, pitch: 0.3 });
          if (Math.random() < 0.05) this.send({ t: 'mark', yaw, pitch, rt: m.ts });
        }
      } else if (dt > 0) {
        if (m.ts > (this.flowAt || 0)) { this.flowAt = m.ts + 1500; this.flow = nav.field([nav.nodeAt(foe.x, foe.y, foe.z)]); }
        const n = nav.nodeAt(b.x, b.y, b.z);
        if (n >= 0) { const a = nav.ahead(this.flow, n, 3), dx = nav.X[a] - b.x, dz = nav.Z[a] - b.z, l = Math.hypot(dx, dz) || 1; wish = { x: dx / l, z: dz / l }; if (l > 0.05) b.yaw += angDiff(Math.atan2(-dx, -dz), b.yaw); sprint = true; }
      }
    }
    setStance(b, stance);
    const w = WEAPONS[me.gu[me.cur][0]], c = CLASSES[this.i % CLASSES.length];
    for (let t = dt; t > 1e-4; t -= 0.02) stepBody(b, wish, (sprint && b.stance === 0 ? PLAYER.sprint : STANCES[b.stance].speed) * w.move * (c.speed || 1), false, lean, Math.min(t, 0.02));
    stats.moves++;
    this.send({ t: 'mv', corr: this.corr, x: b.x, y: b.y, z: b.z, yaw: b.yaw, pitch: b.pitch, st: b.stance, lean, sp: sprint, ads: false, air: b.air });
  }
}

function finish() {
  // the deliberate teleport must be refused, honest walking almost never
  if (HUMANS > 1 && !stats.corrections) errors.push('the server accepted a teleport');
  if (stats.corrections > 3 + stats.moves * 0.02) errors.push(`too many corrections: ${stats.corrections} of ${stats.moves} moves`);
  if (HUMANS > 1 && !stats.rejoined) errors.push('client 2 never got back in');
  if (MODE !== 'dm' && stats.shots > 200 && !stats.marks) errors.push('no mark ever arrived');
  if (stats.shots > 50 && !stats.hits) errors.push('no shot ever hit');
  console.log(`${JSON.stringify(stats)} messages ${JSON.stringify(seen)} (${WEAPON_KEYS.length} weapons, x${SCALE})`);
  if (errors.length) console.log(`errors:\n  ${[...new Set(errors)].slice(0, 15).join('\n  ')}`);
  process.exit(errors.length ? 1 : 0);
}
setTimeout(() => { errors.push('timed out before the match ended'); finish(); }, MAX_RUNTIME_MS).unref();
clients.push(new Client(0));
