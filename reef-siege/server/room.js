// A room: players (humans + bots), their roles, host, reconnect tokens, the
// lobby -> playing -> gameover state machine, message handling and broadcasting.
// The tower defense itself lives in game.js; bots are driven by botbrain.js.
import { WebSocket } from 'ws';
import {
  MAX_PLAYERS, NUM_ROLES, ROLES, DIFFICULTY, MAPS, DEFAULT_OPTIONS, EMOTES, EMOTE_COOLDOWN, BOT_NAMES, RECONNECT_GRACE,
  TICK_RATE, STATE_EVERY,
} from '../shared/constants.js';
import { Game } from './game.js';
import { BotBrain } from './botbrain.js';
import { clamp, isNum, makeToken, sanitizeName, pick } from './util.js';

export { TICK_RATE };
const RECONNECT_GRACE_MS = RECONNECT_GRACE * 1000;
export const EMPTY_ROOM_TTL_MS = 60_000;
const TOWER_HP_SYNC_TICKS = 5; // tower hp-only changes go out at most 4x a second

class Player {
  constructor(slot, name, role, bot = false) {
    this.slot = slot;
    this.name = name;
    this.role = role;
    this.bot = bot;
    this.token = makeToken();
    this.ws = null;
    this.connected = true;
    this.disconnectedAt = 0;
    this.emoteAt = -1e9;
    this.markAt = -1e9;
  }
}

export class Room {
  /**
   * @param {string} code
   * @param {{headless?:boolean}} [opts] headless: run even with no humans (sim tests)
   */
  constructor(code, opts = {}) {
    this.code = code;
    this.headless = !!opts.headless;
    this.players = new Array(MAX_PLAYERS).fill(null);
    this.phase = 'lobby'; // lobby | playing | gameover
    this.options = { ...DEFAULT_OPTIONS };
    this.hostSlot = -1;
    this.game = null;
    this.brains = new Map(); // role -> BotBrain
    this.tickNo = 0;
    this.clockMs = 0;
    this.towersDirty = 0; // 0 clean, 1 hp-only, 2 structural
    this.gameoverMsg = null;
    this.lastResult = null;
    this.paused = false;
    this.emptySince = Date.now();
  }

  // ---------------------------------------------------------------- queries
  get humansConnected() {
    let n = 0;
    for (const p of this.players) if (p && !p.bot && p.connected) n++;
    return n;
  }
  get soloWithBots() {
    return this.players.filter((p) => p && !p.bot).length === 1;
  }
  get playerCount() {
    return this.players.filter(Boolean).length;
  }
  shouldDestroy(now) {
    if (this.headless) return false;
    return this.humansConnected === 0 && now - this.emptySince >= EMPTY_ROOM_TTL_MS;
  }
  playersOf(role) {
    return this.players.filter((p) => p && p.role === role);
  }
  /** Roles nobody holds. */
  freeRoles() {
    const held = new Set(this.players.filter(Boolean).map((p) => p.role));
    return ROLES.map((_, i) => i).filter((r) => !held.has(r));
  }
  /** A seat someone is actually at (a bot, or a connected human). */
  attended(role) {
    return this.players.some((p) => p && p.role === role && (p.bot || p.connected));
  }

  // ---------------------------------------------------------------- sending
  send(p, obj) {
    if (!p || !p.ws || p.ws.readyState !== WebSocket.OPEN) return;
    p.ws.send(JSON.stringify(obj));
  }
  toast(p, message) {
    this.send(p, { t: 'toast', message });
  }
  broadcast(obj) {
    let s = null;
    for (const p of this.players) {
      if (!p || !p.ws || p.ws.readyState !== WebSocket.OPEN) continue;
      if (s === null) s = JSON.stringify(obj);
      p.ws.send(s);
    }
  }
  lobbyMsg() {
    return {
      t: 'lobby', room: this.code, hostSlot: this.hostSlot, phase: this.phase, options: this.options, paused: this.paused,
      players: this.players.filter(Boolean).map((p) => ({
        slot: p.slot, name: p.name, role: p.role, connected: p.connected, bot: p.bot,
        graceLeft: !p.bot && !p.connected ? this.graceLeft(p) : undefined,
      })),
    };
  }
  graceLeft(p) {
    return Math.max(0, Math.ceil((RECONNECT_GRACE_MS - (this.clockMs - p.disconnectedAt)) / 1000));
  }
  sendLobby() {
    this.broadcast(this.lobbyMsg());
  }
  setPhase(phase) {
    if (this.phase === phase) return;
    this.phase = phase;
    this.paused = false;
    this.sendLobby();
  }
  _updateHost() {
    let h = -1;
    for (const p of this.players) if (p && !p.bot && p.connected) { h = p.slot; break; }
    if (h === -1) {
      const cur = this.players[this.hostSlot];
      h = cur && !cur.bot ? this.hostSlot : -1;
    }
    this.hostSlot = h;
  }

  // ---------------------------------------------------------------- join/leave
  /**
   * Role for a newcomer: a free role (their preferred one if free), else a bot's seat
   * (the bot steps aside), else co-pilot on the seat with the fewest players.
   */
  _roleForNewcomer(pref) {
    const free = this.freeRoles();
    if (free.length) return free.includes(pref) ? pref : free[0];
    const bots = this.players.filter((p) => p && p.bot);
    if (bots.length) {
      const b = bots.find((q) => q.role === pref) || bots[bots.length - 1];
      const role = b.role;
      this._removePlayer(b, 'stepped aside for a human', false);
      return role;
    }
    let best = 0, bestN = Infinity;
    for (let r = 0; r < NUM_ROLES; r++) {
      const n = this.playersOf(r).length;
      if (n < bestN || (n === bestN && r === pref)) { best = r; bestN = n; }
    }
    return best;
  }

  /** @returns {{player?:Player, error?:string}} */
  join(ws, msg) {
    const token = typeof msg.token === 'string' && msg.token.length <= 64 ? msg.token : null;
    if (token) {
      const p = this.players.find((q) => q && !q.bot && q.token === token);
      if (p) {
        if (p.ws && p.ws !== ws) { try { p.ws.close(4000, 'replaced by a new connection'); } catch { /* ignore */ } }
        p.ws = ws;
        p.connected = true;
        p.disconnectedAt = 0;
        this._afterJoin(p, true);
        return { player: p };
      }
    }
    if (this.playerCount >= MAX_PLAYERS && !this.players.some((p) => p && p.bot)) return { error: `This reef is full (${MAX_PLAYERS} players).` };
    const pref = Number.isInteger(msg.role) ? msg.role : -1;
    const role = this._roleForNewcomer(pref);
    const slot = this.players.indexOf(null);
    if (slot < 0) return { error: `This reef is full (${MAX_PLAYERS} players).` };
    const p = new Player(slot, sanitizeName(msg.name, slot), role);
    p.ws = ws;
    this.players[slot] = p;
    this._seatInGame(p);
    this._afterJoin(p, false);
    return { player: p };
  }

  _afterJoin(p, reconnect) {
    if (this.paused && !this.soloWithBots) this.paused = false;
    this._updateHost();
    console.log(`[room ${this.code}] ${reconnect ? 'reconnect' : 'join'} slot=${p.slot} "${p.name}" role=${ROLES[p.role].key} (${this.humansConnected} humans connected)`);
    this.send(p, { t: 'welcome', you: p.slot, token: p.token, room: this.code });
    this.sendLobby();
    if (this.game && this.phase !== 'lobby') {
      this.send(p, this.game.towersMsg());
      const d = this.game.draftMsg(p.role);
      if (d) this.send(p, d);
      if (this.phase === 'gameover' && this.gameoverMsg) this.send(p, this.gameoverMsg);
    }
  }

  /** Late joiners: make sure their role has a seat in the running game, and give them a body. */
  _seatInGame(p) {
    if (!this.game || this.phase !== 'playing') return;
    if (this.game.addSeat(p.role)) {
      console.log(`[room ${this.code}] new seat mid-game: ${ROLES[p.role].key}`);
      this.towersDirty = 2;
    }
    this.game.addPlayer(p.slot, p.role, p.bot);
  }

  onDisconnect(p, ws) {
    if (p.ws !== ws) return;
    p.ws = null;
    p.connected = false;
    p.disconnectedAt = this.clockMs;
    if (this.humansConnected === 0) this.emptySince = Date.now();
    this._updateHost();
    console.log(`[room ${this.code}] disconnect slot=${p.slot} "${p.name}" (${this.humansConnected} humans connected)`);
    this.sendLobby();
  }

  _removePlayer(p, why = 'expired', announce = true) {
    console.log(`[room ${this.code}] slot ${p.slot} "${p.name}" ${why}`);
    if (p.ws && p.ws.readyState === WebSocket.OPEN) { try { p.ws.close(1000, 'left'); } catch { /* ignore */ } }
    this.players[p.slot] = null;
    this.game?.removePlayer(p.slot);
    if (p.bot) this.brains.delete(p.role);
    this._updateHost();
    if (announce) this.sendLobby();
    if (this.humansConnected === 0) this.emptySince = Date.now();
  }

  destroy() {
    for (const p of this.players) if (p && p.ws) { try { p.ws.close(1001, 'room closed'); } catch { /* ignore */ } }
    this.players.fill(null);
    this.game = null;
  }

  // ---------------------------------------------------------------- bots
  /** Bots only ever take free roles (they never double up). */
  addBots(count) {
    let added = 0;
    const n = clamp(Math.floor(count), 1, NUM_ROLES);
    for (let i = 0; i < n; i++) {
      const free = this.freeRoles();
      const slot = this.players.indexOf(null);
      if (!free.length || slot < 0) break;
      const used = new Set(this.players.filter(Boolean).map((q) => q.name));
      const names = BOT_NAMES.filter((nm) => !used.has(nm));
      const p = new Player(slot, names.length ? pick(names) : `Bot ${slot + 1}`, free[0], true);
      this.players[slot] = p;
      this._seatInGame(p);
      added++;
    }
    if (added) {
      console.log(`[room ${this.code}] +${added} bots (${this.playerCount} players)`);
      this.sendLobby();
    }
    return added;
  }

  _brain(role) {
    let b = this.brains.get(role);
    if (!b) { b = new BotBrain(role); this.brains.set(role, b); }
    return b;
  }

  // ---------------------------------------------------------------- messages
  handle(p, msg) {
    const host = p.slot === this.hostSlot;
    const g = this.game;
    const live = g && this.phase === 'playing';
    const act = (err) => { if (err) this.toast(p, err); };
    switch (msg.t) {
      case 'set_name': {
        if (typeof msg.name === 'string') p.name = sanitizeName(msg.name, p.slot);
        this.sendLobby();
        break;
      }
      case 'set_role': {
        const r = msg.role;
        if (!Number.isInteger(r) || r < 0 || r >= NUM_ROLES || r === p.role) return;
        if (this.phase !== 'lobby') return this.toast(p, 'Roles are locked once the game starts.');
        const holders = this.playersOf(r);
        const bot = holders.find((q) => q.bot);
        if (bot) {
          bot.role = p.role; // swap with the bot
        } else if (holders.length && this.freeRoles().length) {
          return this.toast(p, `${holders[0].name} is the ${ROLES[r].name}. Pick a free role!`);
        }
        p.role = r;
        this.sendLobby();
        break;
      }
      case 'set_options': {
        if (!host) return this.toast(p, 'Only the host can change the settings.');
        if (this.phase !== 'lobby') return;
        if (DIFFICULTY[msg.difficulty]) this.options.difficulty = msg.difficulty;
        if (MAPS[msg.map]) this.options.map = msg.map;
        this.sendLobby();
        break;
      }
      case 'start': {
        if (!host) return this.toast(p, 'Only the host can start.');
        if (this.phase !== 'lobby') return;
        this.startGame();
        break;
      }
      case 'restart': {
        if (!host) return this.toast(p, 'Only the host can start a new game.');
        if (this.phase !== 'gameover') return;
        this.toLobby();
        break;
      }
      case 'add_bots': {
        if (!host) return this.toast(p, 'Only the host can add bots.');
        if (!this.addBots(Number.isInteger(msg.count) && msg.count > 0 ? msg.count : 1)) this.toast(p, 'Every role is taken.');
        break;
      }
      case 'remove_bot': {
        if (!host) return this.toast(p, 'Only the host can remove bots.');
        const b = Number.isInteger(msg.slot) ? this.players[msg.slot] : null;
        if (b && b.bot) this._removePlayer(b, 'removed (bot)');
        break;
      }
      case 'pause': {
        if (!live) return;
        const on = !!msg.on;
        if (on && !this.soloWithBots) return this.toast(p, 'You can only pause when everyone else is a bot.');
        this.paused = on;
        this.sendLobby();
        break;
      }
      case 'build':
        if (live) act(g.build(p.role, msg.key, msg.x, msg.y, p.slot));
        break;
      case 'upgrade':
        if (live) act(g.upgrade(p.role, msg.id));
        break;
      case 'sell':
        if (live) act(g.sell(p.role, msg.id));
        break;
      case 'ability':
        if (live && !this.paused) act(g.ability(p.role, msg.x, msg.y));
        break;
      case 'pick':
        if (live) act(g.pick(p.role, msg.i));
        break;
      case 'vote':
        if (live) act(g.vote(p.role, msg.i));
        break;
      case 'ready':
        if (live) g.setReady(p.role, msg.on);
        break;
      case 'pos':
        if (live && !this.paused) g.playerPos(p.slot, msg.x, msg.y, msg.yaw, msg.pitch);
        break;
      case 'shoot':
        if (live && !this.paused) g.shoot(p.slot, msg.yaw, msg.pitch, msg.hits);
        break;
      case 'mark': {
        if (!isNum(msg.x) || !isNum(msg.y)) return;
        if (this.clockMs - p.markAt < 600) return;
        p.markAt = this.clockMs;
        this.broadcast({ t: 'mark', slot: p.slot, x: clamp(msg.x, 0, 24), y: clamp(msg.y, 0, 14) });
        break;
      }
      case 'emote': {
        if (!Number.isInteger(msg.id) || msg.id < 0 || msg.id >= EMOTES.length) return;
        if (this.clockMs - p.emoteAt < EMOTE_COOLDOWN * 1000) return;
        p.emoteAt = this.clockMs;
        this.broadcast({ t: 'emote', slot: p.slot, id: msg.id });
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
    const roles = [...new Set(this.players.filter(Boolean).map((p) => p.role))].sort((a, b) => a - b);
    if (!roles.length) return;
    this.gameoverMsg = null;
    this.brains.clear();
    this.game = new Game({
      emit: (ev) => this.broadcast({ t: 'ev', ...ev }),
      over: (result) => this.endGame(result),
      towersChanged: (hpOnly) => { this.towersDirty = Math.max(this.towersDirty, hpOnly ? 1 : 2); },
      draft: (role) => { for (const q of this.playersOf(role)) { const d = this.game?.draftMsg(role); if (d) this.send(q, d); } },
    }, { map: this.options.map, difficulty: this.options.difficulty, roles });
    for (const p of this.players) if (p) this.game.addPlayer(p.slot, p.role, p.bot);
    console.log(`[room ${this.code}] start: ${roles.length} seats (${roles.map((r) => ROLES[r].key).join(', ')}), ${JSON.stringify(this.options)}`);
    this.setPhase('playing');
    this.broadcast(this.game.towersMsg());
    this.broadcast(this.game.stateMsg());
  }

  endGame(result) {
    const names = {};
    for (const s of result.seats) names[s.role] = this.playersOf(s.role).map((p) => ({ name: p.name, bot: p.bot }));
    const playerNames = Object.fromEntries(result.players.map((q) => [q.slot, { name: this.players[q.slot]?.name ?? 'Someone', bot: !!this.players[q.slot]?.bot }]));
    this.gameoverMsg = { t: 'gameover', ...result, names, playerNames };
    this.lastResult = result;
    console.log(`[room ${this.code}] game over: ${result.win ? 'WIN' : 'loss'} on wave ${result.wave}, heart ${result.heart}/${result.heartMax}`);
    this.broadcast(this.game.stateMsg());
    this.setPhase('gameover');
    this.broadcast(this.gameoverMsg);
  }

  toLobby() {
    this.game = null;
    this.gameoverMsg = null;
    this.brains.clear();
    console.log(`[room ${this.code}] back to lobby`);
    this.setPhase('lobby');
  }

  // ---------------------------------------------------------------- tick
  tick(dt) {
    this.tickNo++;
    if (this.tickNo % TICK_RATE === 0) {
      for (const p of this.players) {
        if (p && !p.bot && !p.connected && this.clockMs - p.disconnectedAt >= RECONNECT_GRACE_MS) this._removePlayer(p, `didn't reconnect within ${RECONNECT_GRACE}s`);
      }
    }
    if (!this.headless && this.humansConnected === 0) return; // nobody watching: freeze
    this.clockMs += dt * 1000;
    const g = this.game;
    if (!g || this.phase !== 'playing' || this.paused) return;
    for (const p of this.players) if (p && p.bot) this._brain(p.role).tick(dt, g, g.players.get(p.slot));
    g.tick(dt, (role) => this.attended(role));
    if (this.headless) { g.fx.length = 0; return; }
    if (this.game !== g) return;
    if (this.towersDirty === 2 || (this.towersDirty === 1 && this.tickNo % TOWER_HP_SYNC_TICKS === 0)) {
      this.towersDirty = 0;
      this.broadcast(g.towersMsg());
    }
    if (this.tickNo % STATE_EVERY === 0 && this.phase === 'playing') {
      this.broadcast(g.stateMsg());
    }
  }
}

