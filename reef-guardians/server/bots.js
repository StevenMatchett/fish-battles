// External websocket test harness: N fake *human* clients join a room, the host adds server
// bots to the free roles, starts, and everyone plays crudely (builds its role's towers on
// random valid tiles, upgrades, fires abilities, picks power-ups, votes, readies up) until
// game over.
//
//   node reef-guardians/server/bots.js [url] [humans] [room|-] [serverBots]
//   e.g. node reef-guardians/server/bots.js ws://localhost:3210/reef-guardians/ws 2         2 humans + server bots
//        node reef-guardians/server/bots.js ws://localhost:3210/reef-guardians/ws 8 - 0     8 humans: 2 co-pilots
//
// The first client creates the room (unless one is given) and prints its code so a real
// person can join with ?room=CODE. With humans >= 2, client #2 sends junk and drops + rejoins
// with its token mid-game. Every server message is checked against the expected shapes.
// Exits after game over (exit code 1 if anything looked wrong).
import WebSocket from 'ws';
import { ROLES, TOWERS, MAX_PLAYERS, NUM_ROLES } from '../shared/constants.js';
import { buildMap, tileAt, TILE } from '../shared/rules.js';

const URL_ = process.argv[2] || 'ws://localhost:3000/reef-guardians/ws';
const HUMANS = Math.max(1, Math.min(MAX_PLAYERS, parseInt(process.argv[3], 10) || 1));
const ROOM_ARG = process.argv[4] && process.argv[4] !== '-' ? process.argv[4].toUpperCase() : '';
const SERVER_BOTS = process.argv[5] !== undefined ? Math.max(0, parseInt(process.argv[5], 10) || 0) : NUM_ROLES;
const MAX_RUNTIME_MS = Number(process.env.MAX_RUNTIME_MS) || 45 * 60_000;

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const isInt = Number.isInteger;
const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
const isStr = (v) => typeof v === 'string';
const isBool = (v) => typeof v === 'boolean';
const violations = {};
const errors = [];
const seen = {};
const CHECKS = {
  welcome: (m) => isInt(m.you) && isStr(m.token) && isStr(m.room),
  error: (m) => isStr(m.message),
  toast: (m) => isStr(m.message),
  pong: () => true,
  lobby: (m) => isStr(m.room) && isInt(m.hostSlot) && ['lobby', 'playing', 'gameover'].includes(m.phase) && Array.isArray(m.players)
    && m.players.every((p) => isInt(p.slot) && isStr(p.name) && isInt(p.role) && p.role >= 0 && p.role < NUM_ROLES && isBool(p.connected) && isBool(p.bot)),
  state: (m) => ['build', 'wave', 'over'].includes(m.phase) && isInt(m.wave) && isNum(m.timer) && isNum(m.heart) && isNum(m.heartMax)
    && Array.isArray(m.seats) && m.seats.every((s) => isInt(s.role) && isNum(s.pearls) && isNum(s.cd) && isBool(s.ready))
    && Array.isArray(m.enemies) && m.enemies.every((e) => e.length === 6 && e.every(isNum)) && Array.isArray(m.fx) && Array.isArray(m.walls),
  towers: (m) => Array.isArray(m.towers) && m.towers.every((t) => isInt(t.id) && TOWERS[t.key] && isInt(t.role) && isInt(t.x) && isInt(t.y) && isInt(t.level)) && m.team && m.mods,
  draft: (m) => isInt(m.role) && Array.isArray(m.cards) && m.cards.length >= 1 && m.cards.length <= 3,
  ev: (m) => isStr(m.k),
  gameover: (m) => isBool(m.win) && isInt(m.wave) && Array.isArray(m.seats) && m.names,
  emote: (m) => isInt(m.slot) && isInt(m.id),
  mark: (m) => isInt(m.slot) && isNum(m.x) && isNum(m.y),
};

let roomCode = ROOM_ARG;
let done = 0;
const clients = [];

class Client {
  constructor(i) {
    this.i = i;
    this.name = `Tester ${i + 1}`;
    this.token = null;
    this.you = -1;
    this.role = -1;
    this.state = null;
    this.towers = [];
    this.phase = 'lobby';
    this.host = false;
    this.over = false;
    this.map = null;
    this.connect();
  }

  connect() {
    this.ws = new WebSocket(URL_);
    this.ws.on('open', () => this.send({ t: 'join', name: this.name, room: roomCode || undefined, token: this.token || undefined, role: this.i % NUM_ROLES }));
    this.ws.on('message', (data) => this.onMsg(JSON.parse(data.toString())));
    this.ws.on('close', () => { if (!this.over && !this.reconnecting) errors.push(`client ${this.i} closed unexpectedly`); });
  }

  send(m) {
    if (this.ws.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify(m));
  }

  onMsg(m) {
    seen[m.t] = (seen[m.t] || 0) + 1;
    const check = CHECKS[m.t];
    if (!check) violations[`unknown:${m.t}`] = (violations[`unknown:${m.t}`] || 0) + 1;
    else if (!check(m)) violations[m.t] = (violations[m.t] || 0) + 1;
    switch (m.t) {
      case 'welcome':
        this.you = m.you;
        this.token = m.token;
        if (!roomCode) {
          roomCode = m.room;
          console.log(`room ${roomCode} — join at ?room=${roomCode}`);
          for (let i = 1; i < HUMANS; i++) setTimeout(() => clients.push(new Client(i)), i * 150);
          if (HUMANS === 1) setTimeout(() => this.setup(), 300);
        }
        break;
      case 'error':
        errors.push(`client ${this.i}: ${m.message}`);
        break;
      case 'lobby': {
        this.host = m.hostSlot === this.you;
        const me = m.players.find((p) => p.slot === this.you);
        if (me) this.role = me.role;
        this.phase = m.phase;
        this.mapKey = m.options.map;
        if (this.i === HUMANS - 1 && this.i > 0 && m.phase === 'lobby' && m.players.filter((p) => !p.bot).length === HUMANS && !this.signalled) {
          this.signalled = true;
          setTimeout(() => clients[0].setup(), 300);
        }
        break;
      }
      case 'state':
        this.state = m;
        break;
      case 'towers':
        this.towers = m.towers;
        break;
      case 'draft':
        setTimeout(() => this.send({ t: 'pick', i: Math.floor(Math.random() * m.cards.length) }), 300 + Math.random() * 1500);
        break;
      case 'gameover':
        if (!this.over) {
          this.over = true;
          if (this.i === 0) console.log(`game over: ${m.win ? 'WIN' : 'loss'} on wave ${m.wave}, heart ${m.heart}/${m.heartMax}, ${Math.round(m.time)}s`);
          if (++done === HUMANS) finish();
        }
        break;
      default:
        break;
    }
  }

  setup() {
    // co-pilot check: past 6 humans, everyone still has a role and roles are shared
    if (SERVER_BOTS) this.send({ t: 'add_bots', count: SERVER_BOTS });
    this.send({ t: 'set_options', difficulty: 'easy', map: pick(['shallows', 'twin', 'grotto']) });
    setTimeout(() => this.send({ t: 'start' }), 400);
    setInterval(() => { for (const c of clients) c.play(); }, 400);
  }

  play() {
    const s = this.state;
    if (!s || this.over || this.role < 0) return;
    this.map ||= buildMap(this.mapKey || 'shallows');
    const seat = s.seats.find((x) => x.role === this.role);
    if (!seat) return;
    // junk + reconnect chaos from client #2, once
    if (this.i === 1 && s.wave === 2 && !this.chaos) {
      this.chaos = true;
      this.ws.send('not json');
      this.send({ t: 'build', key: 'nope', x: -5, y: 'a' });
      this.send({ t: 'ability', x: NaN });
      this.reconnecting = true;
      this.ws.close();
      setTimeout(() => { this.reconnecting = false; this.connect(); }, 1500);
      return;
    }
    const r = ROLES[this.role];
    const key = pick(r.towers);
    const def = TOWERS[key];
    if (seat.pearls >= def.cost) {
      for (let tries = 0; tries < 20; tries++) {
        const x = Math.floor(Math.random() * this.map.w), y = Math.floor(Math.random() * this.map.h);
        const t = tileAt(this.map, x, y);
        if (def.onPath ? t !== TILE.PATH : t !== TILE.SAND) continue;
        if (this.towers.some((tw) => tw.x === x && tw.y === y)) continue;
        this.send({ t: 'build', key, x, y });
        break;
      }
    } else if (Math.random() < 0.3) {
      const mine = this.towers.filter((t) => t.role === this.role && t.level < 3);
      if (mine.length) this.send({ t: 'upgrade', id: pick(mine).id });
    }
    if (s.phase === 'wave' && seat.cd <= 0 && s.enemies.length) {
      const e = pick(s.enemies);
      this.send({ t: 'ability', x: e[2], y: e[3] });
    }
    if (s.phase === 'build') {
      if (s.boons && Math.random() < 0.5) this.send({ t: 'vote', i: Math.floor(Math.random() * s.boons.length) });
      if (!seat.ready && Math.random() < 0.3) this.send({ t: 'ready', on: true });
    }
    this.send({ t: 'cursor', x: Math.random() * 24, y: Math.random() * 14 });
    if (Math.random() < 0.02) this.send({ t: 'emote', id: 0 });
  }
}

function finish() {
  const bad = Object.keys(violations).length || errors.length;
  console.log(`messages: ${JSON.stringify(seen)}`);
  if (Object.keys(violations).length) console.log(`protocol violations: ${JSON.stringify(violations)}`);
  if (errors.length) console.log(`errors:\n  ${errors.slice(0, 20).join('\n  ')}`);
  const roles = new Map();
  for (const c of clients) roles.set(c.role, (roles.get(c.role) || 0) + 1);
  console.log(`roles held by test clients: ${[...roles].map(([r, n]) => `${ROLES[r]?.key}${n > 1 ? ` x${n}` : ''}`).join(', ')}`);
  if (HUMANS > NUM_ROLES && roles.size !== NUM_ROLES) { console.log('expected every role to be held once there are more humans than roles'); process.exit(1); }
  process.exit(bad ? 1 : 0);
}

setTimeout(() => { errors.push('timed out before game over'); finish(); }, MAX_RUNTIME_MS).unref();
clients.push(new Client(0));
