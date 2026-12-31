// A room: players (humans + bots), teams, classes, host, reconnect tokens, the
// lobby -> playing -> gameover state machine, message handling and broadcasting.
// The match itself lives in game.js; bots are driven by botbrain.js.
import { WebSocket } from 'ws';
import { MAX_PLAYERS, MODES, DIFFICULTY, CLASSES, DEFAULT_OPTIONS, BOT_NAMES, RECONNECT_GRACE, TICK_RATE } from '../shared/constants.js';
import { Game } from './game.js';
import { Campaign } from './campaign.js';
import { BotBrain } from './botbrain.js';
import { clamp, isNum, makeToken, sanitizeName, pick } from './util.js';

export { TICK_RATE };
const RECONNECT_GRACE_MS = RECONNECT_GRACE * 1000;
export const EMPTY_ROOM_TTL_MS = 60_000;

class Player {
  constructor(slot, name, cls, team, bot = false) {
    this.slot = slot;
    this.name = name;
    this.cls = cls;
    this.team = team;
    this.bot = bot;
    this.token = makeToken();
    this.ws = null;
    this.connected = true;
    this.disconnectedAt = 0;
  }
}

export class Room {
  /** @param {{headless?:boolean}} [opts] headless: run even with no humans (sim tests) */
  constructor(code, opts = {}) {
    this.code = code;
    this.headless = !!opts.headless;
    this.players = new Array(MAX_PLAYERS).fill(null);
    this.phase = 'lobby'; // lobby | playing | gameover
    this.options = { ...DEFAULT_OPTIONS };
    this.hostSlot = -1;
    this.game = null;
    this.brains = new Map(); // slot -> BotBrain
    this.tickNo = 0;
    this.clockMs = 0;
    this.events = []; // [slot or -1, event], flushed after every tick
    this.gameoverMsg = null;
    this.lastResult = null;
    this.paused = false;
    this.emptySince = Date.now();
  }

  // ---------------------------------------------------------------- queries
  get list() { return this.players.filter(Boolean); }
  get humansConnected() { return this.list.filter((p) => !p.bot && p.connected).length; }
  get soloWithBots() { return this.list.filter((p) => !p.bot).length === 1; }
  get playerCount() { return this.list.length; }
  shouldDestroy(now) {
    if (this.headless) return false;
    return this.humansConnected === 0 && now - this.emptySince >= EMPTY_ROOM_TTL_MS;
  }
  smallerTeam(except = null) {
    const n = [0, 0];
    for (const p of this.list) if (p !== except) n[p.team]++;
    return n[0] <= n[1] ? 0 : 1;
  }

  // ---------------------------------------------------------------- sending
  send(p, obj) {
    if (!p || !p.ws || p.ws.readyState !== WebSocket.OPEN) return;
    p.ws.send(typeof obj === 'string' ? obj : JSON.stringify(obj));
  }
  toast(p, message) { this.send(p, { t: 'toast', message }); }
  broadcast(obj) {
    const s = JSON.stringify(obj);
    for (const p of this.players) if (p) this.send(p, s);
  }
  lobbyMsg() {
    return {
      t: 'lobby', room: this.code, hostSlot: this.hostSlot, phase: this.phase, options: this.options, paused: this.paused,
      players: this.list.map((p) => ({ slot: p.slot, name: p.name, cls: p.cls, team: p.team, connected: p.connected, bot: p.bot })),
    };
  }
  sendLobby() { this.broadcast(this.lobbyMsg()); }
  setPhase(phase) {
    this.phase = phase;
    this.paused = false;
    this.sendLobby();
  }
  _updateHost() {
    const h = this.list.find((p) => !p.bot && p.connected);
    if (h) this.hostSlot = h.slot;
    else if (!this.players[this.hostSlot] || this.players[this.hostSlot].bot) this.hostSlot = -1;
  }

  // ---------------------------------------------------------------- join/leave
  /** @returns {{player?:Player, error?:string}} */
  join(ws, msg) {
    const token = typeof msg.token === 'string' && msg.token.length <= 64 ? msg.token : null;
    if (token) {
      const p = this.list.find((q) => !q.bot && q.token === token);
      if (p) {
        if (p.ws && p.ws !== ws) { try { p.ws.close(4000, 'replaced by a new connection'); } catch { /* ignore */ } }
        p.ws = ws;
        p.connected = true;
        this._afterJoin(p, true);
        return { player: p };
      }
    }
    let team = this.smallerTeam();
    let slot = this.players.indexOf(null);
    if (slot < 0) {
      // full: a bot gives up its place
      const bot = this.list.filter((p) => p.bot).pop();
      if (!bot) return { error: `This room is full (${MAX_PLAYERS} players).` };
      ({ slot, team } = bot);
      this._removePlayer(bot, 'stepped aside for a human', false);
    }
    const cls = Number.isInteger(msg.cls) && CLASSES[msg.cls] ? msg.cls : 0;
    const p = new Player(slot, sanitizeName(msg.name, slot), cls, team);
    p.ws = ws;
    this.players[slot] = p;
    this._afterJoin(p, false);
    return { player: p };
  }

  _afterJoin(p, reconnect) {
    if (this.paused && !this.soloWithBots) this.paused = false;
    this._updateHost();
    console.log(`[room ${this.code}] ${reconnect ? 'reconnect' : 'join'} slot=${p.slot} "${p.name}" (${this.humansConnected} humans connected)`);
    this.send(p, { t: 'welcome', you: p.slot, token: p.token, room: this.code });
    this.sendLobby();
    if (!this.game) return;
    if (this.phase === 'playing') {
      const g = this.game.players.get(p.slot);
      if (!g) this._enter(p);
      else if (g.alive) { g.corr++; this.events.push([p.slot, { k: 'spawn', x: g.body.x, y: g.body.y, z: g.body.z, yaw: g.body.yaw, corr: g.corr, cls: g.cls }]); }
    } else if (this.gameoverMsg) this.send(p, this.gameoverMsg);
  }
  _enter(p) { this.game.bind(); this.game.addPlayer(p.slot, p); }

  onDisconnect(p, ws) {
    if (p.ws !== ws) return;
    p.ws = null;
    p.connected = false;
    p.disconnectedAt = Date.now();
    if (this.humansConnected === 0) this.emptySince = Date.now();
    this._updateHost();
    console.log(`[room ${this.code}] disconnect slot=${p.slot} "${p.name}" (${this.humansConnected} humans connected)`);
    this.sendLobby();
  }

  _removePlayer(p, why = 'expired', announce = true) {
    console.log(`[room ${this.code}] slot ${p.slot} "${p.name}" ${why}`);
    const ws = p.ws;
    this.players[p.slot] = null;
    p.ws = null;
    if (ws && ws.readyState === WebSocket.OPEN) { try { ws.close(1000, 'left'); } catch { /* ignore */ } }
    this.game?.removePlayer(p.slot);
    this.brains.delete(p.slot);
    this._updateHost();
    if (this.humansConnected === 0) this.emptySince = Date.now();
    if (announce) this.sendLobby();
  }

  destroy() {
    for (const p of this.list) if (p.ws) { try { p.ws.close(1001, 'room closed'); } catch { /* ignore */ } }
    this.players.fill(null);
    this.game = null;
  }

  addBots(count) {
    let added = 0;
    for (let i = 0; i < clamp(Math.floor(count), 1, MAX_PLAYERS); i++) {
      const slot = this.players.indexOf(null);
      if (slot < 0) break;
      const used = new Set(this.list.map((q) => q.name));
      const names = BOT_NAMES.filter((n) => !used.has(n));
      const p = new Player(slot, names.length ? pick(names) : `Bot ${slot + 1}`, slot % CLASSES.length, this.smallerTeam(), true);
      this.players[slot] = p;
      if (this.game && this.phase === 'playing') this._enter(p);
      added++;
    }
    if (added) this.sendLobby();
    return added;
  }

  // ---------------------------------------------------------------- messages
  handle(p, msg) {
    const host = p.slot === this.hostSlot;
    const g = this.phase === 'playing' ? this.game : null;
    const me = g?.players.get(p.slot);
    const act = me && !this.paused;
    if (act) g.bind();
    switch (msg.t) {
      // ---- the match (most frequent first)
      case 'mv': if (act) g.move(p.slot, msg); break;
      case 'fire': if (act) g.fire(me, msg); break;
      case 'reload': if (act) g.reload(me); break;
      case 'gun': if (act && (msg.i === 0 || msg.i === 1)) g.select(me, msg.i); break;
      case 'melee': if (act) g.melee(me); break;
      case 'nade': if (act) g.throwNade(me, msg.yaw, msg.pitch); break;
      case 'mark': if (act) g.mark(me, msg); break;
      case 'revive': if (act) g.setRevive(me, !!msg.on); break;
      case 'buy': {
        const err = act && Number.isInteger(msg.i) ? g.buy(me, msg.i) : null;
        if (err) this.toast(p, err);
        break;
      }
      case 'work': {
        const err = act ? g.work?.(me) : null;
        if (err) this.toast(p, err);
        break;
      }
      case 'pause': {
        if (!g) return;
        if (msg.on && !this.soloWithBots) return;
        this.paused = !!msg.on;
        this.sendLobby();
        break;
      }
      // ---- the lobby
      case 'set_name':
        p.name = sanitizeName(msg.name, p.slot);
        this.sendLobby();
        break;
      case 'set_class':
        if (!Number.isInteger(msg.cls) || !CLASSES[msg.cls]) return;
        p.cls = msg.cls;
        g?.setClass(p.slot, msg.cls);
        this.sendLobby();
        break;
      case 'set_team': {
        if (this.phase !== 'lobby') return this.toast(p, 'Teams are locked during a match.');
        const q = host && Number.isInteger(msg.slot) ? this.players[msg.slot] : p;
        if (!q || (msg.team !== 0 && msg.team !== 1)) return;
        q.team = msg.team;
        this.sendLobby();
        break;
      }
      case 'set_options': {
        if (!host) return this.toast(p, 'Only the host can change the settings.');
        if (this.phase !== 'lobby') return;
        const o = this.options;
        if (Object.hasOwn(MODES, msg.mode)) { o.mode = msg.mode; o.score = MODES[o.mode].score; }
        if (Object.hasOwn(DIFFICULTY, msg.difficulty)) o.difficulty = msg.difficulty;
        if (MODES[o.mode].scores.includes(msg.score)) o.score = msg.score;
        this.sendLobby();
        break;
      }
      case 'start':
        if (!host) return this.toast(p, 'Only the host can start.');
        if (this.phase === 'lobby') this.startGame();
        break;
      case 'restart':
        if (!host) return this.toast(p, 'Only the host can do that.');
        if (this.phase === 'gameover') this.toLobby();
        break;
      case 'add_bots':
        if (!host) return this.toast(p, 'Only the host can add bots.');
        if (!this.addBots(Number.isInteger(msg.count) ? msg.count : 1)) this.toast(p, 'The room is full.');
        break;
      case 'remove_bot': {
        if (!host) return this.toast(p, 'Only the host can remove bots.');
        const b = Number.isInteger(msg.slot) ? this.players[msg.slot] : null;
        if (b && b.bot) this._removePlayer(b, 'removed (bot)');
        break;
      }
      case 'leave':
        this._removePlayer(p, 'left');
        break;
      case 'ping':
        if (isNum(msg.ts)) this.send(p, { t: 'pong', ts: msg.ts });
        break;
      default:
        break;
    }
  }

  // ---------------------------------------------------------------- state machine
  startGame() {
    if (!this.playerCount) return;
    if (this.options.mode === 'tdm') {
      // nobody fights an empty team: move bots (or, failing that, the newest players) across
      for (let guard = 0; guard < MAX_PLAYERS; guard++) {
        const t = [0, 1].map((k) => this.list.filter((p) => p.team === k));
        const big = t[0].length > t[1].length ? 0 : 1;
        if (t[big].length - t[1 - big].length < 2) break;
        const mover = t[big].filter((p) => p.bot).pop() || (t[1 - big].length ? null : t[big][t[big].length - 1]);
        if (!mover) break;
        mover.team = 1 - big;
      }
    }
    if (!MODES[this.options.mode].coop && this.playerCount === 1) this.addBots(1);
    this.gameoverMsg = null;
    this.brains.clear();
    this.events.length = 0;
    this.game = new (this.options.mode === 'story' ? Campaign : Game)({
      all: (ev) => this.events.push([-1, ev]),
      to: (slot, ev) => this.events.push([slot, ev]),
      over: (result) => { this.result = result; },
    }, this.options);
    this.result = null;
    for (const p of this.list) this._enter(p);
    console.log(`[room ${this.code}] start: ${this.playerCount} players, ${JSON.stringify(this.options)}`);
    this.setPhase('playing');
  }

  endGame(result) {
    this.lastResult = result;
    this.gameoverMsg = { t: 'gameover', ...result };
    console.log(`[room ${this.code}] game over: ${result.mode} ${result.mode === 'story' ? (result.won ? 'won' : `lost at holdout ${result.wave}`) : result.mode === 'night' ? `wave ${result.wave}` : result.scores.join('-')} after ${result.time}s`);
    this.setPhase('gameover');
    this.broadcast(this.gameoverMsg);
  }

  toLobby() {
    this.game = null;
    this.gameoverMsg = null;
    this.brains.clear();
    this.setPhase('lobby');
  }

  // ---------------------------------------------------------------- tick
  tick(dt) {
    this.tickNo++;
    if (this.tickNo % TICK_RATE === 0) {
      const now = Date.now();
      for (const p of this.list) if (!p.bot && !p.connected && now - p.disconnectedAt >= RECONNECT_GRACE_MS) this._removePlayer(p, `didn't reconnect within ${RECONNECT_GRACE}s`);
    }
    if (!this.headless && this.humansConnected === 0) return; // nobody watching: freeze
    const g = this.game;
    if (!g || this.phase !== 'playing' || this.paused) return;
    g.bind();
    for (const p of this.list) {
      if (!p.bot) continue;
      let b = this.brains.get(p.slot);
      if (!b) this.brains.set(p.slot, b = new BotBrain());
      b.tick(dt, g, g.players.get(p.slot));
    }
    g.tick(dt);
    this.flush(g);
    if (this.result) { const r = this.result; this.result = null; this.endGame(r); }
  }

  flush(g) {
    const evs = this.events;
    this.events = [];
    if (this.headless) { this.onEvents?.(evs); return; }
    // the shared snapshot is serialised once; each player's own part is spliced in
    const head = JSON.stringify(g.snapshot()).slice(0, -1);
    for (const p of this.list) {
      if (!p.ws) continue;
      const me = g.players.get(p.slot);
      const ev = evs.filter(([s]) => s === -1 || s === p.slot).map(([, e]) => e);
      this.send(p, `${head},"me":${JSON.stringify(me ? g.selfState(me) : null)}${ev.length ? `,"ev":${JSON.stringify(ev)}` : ''}}`);
    }
  }
}
