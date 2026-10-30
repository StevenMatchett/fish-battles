// A room: players/slots (humans + buddy bots), host, reconnect tokens, the phase state
// machine (lobby -> countdown -> wave/intermission... -> gameover), message handling and
// broadcasting. The simulation itself lives in game.js.
import { WebSocket } from 'ws';
import {
  MAX_PLAYERS, COLORS, HATS, COUNTDOWN, TICK_RATE, SNAPSHOT_RATE, STATE_RATE, TANK, EMOTES,
  EMOTE_COOLDOWN, CLASS, CLASSES, BOT_NAMES, BOT_TUNING, ITEMS, DIFFICULTY, DEFAULT_DIFFICULTY,
} from '../shared/constants.js';
import { Game } from './game.js';
import { BotBrain } from './botbrain.js';
import { defaultHighscores } from './highscores.js';
import { clamp, isNum, makeToken, sanitizeName, pick } from './util.js';

export const RECONNECT_GRACE_MS = 60_000; // keep a disconnected player's slot this long
export const EMPTY_ROOM_TTL_MS = 60_000; // destroy rooms with no connected human after this
const SNAPSHOT_EVERY = Math.max(1, Math.round(TICK_RATE / SNAPSHOT_RATE));
const STATE_EVERY = Math.max(1, Math.round(TICK_RATE / STATE_RATE));
const THINK_EVERY = Math.max(1, Math.round(TICK_RATE / BOT_TUNING.thinkHz));
const MAX_BUFFERED = 256 * 1024; // skip snapshots to sockets that can't keep up
const HALF_W = TANK.W / 2;
const CLASS_IDS = Object.keys(CLASSES).map(Number);
// Role preference for bots joining a team that lacks it.
const BOT_ROLE_ORDER = [CLASS.GOLDFISH, CLASS.PUFFER, CLASS.PLECO, CLASS.EEL, CLASS.SWORDFISH];
const IN_GAME = new Set(['countdown', 'wave', 'intermission']);

const newStats = () => ({ kills: 0, damage: 0, cleaned: 0, revives: 0, downs: 0, damageTaken: 0, o2Gulped: 0, rescues: 0 });

class Player {
  constructor(slot, name, color, hat, cls, bot = false) {
    this.slot = slot;
    this.name = name;
    this.color = color;
    this.hat = hat;
    this.cls = cls;
    this.bot = bot;
    this.token = makeToken();
    this.ws = null;
    this.connected = true;
    this.disconnectedAt = 0;
    this.input = { ax: 0, ay: 0 };
    this.dashQueued = false;
    this.abilityReq = null;
    this.emoteAt = -1e9;
    this.stats = newStats();
    this.brain = null;
  }
}

export class Room {
  /**
   * @param {string} code
   * @param {{headless?:boolean, highscores?:import('./highscores.js').HighscoreStore}} [opts]
   *   headless: simulate even with no humans connected (in-process sim tests).
   */
  constructor(code, opts = {}) {
    this.code = code;
    this.headless = !!opts.headless;
    this.highscores = opts.highscores || defaultHighscores();
    this.players = new Array(MAX_PLAYERS).fill(null);
    this.phase = 'lobby';
    this.difficulty = DEFAULT_DIFFICULTY;
    this.hostSlot = -1;
    this.game = null;
    this.countdownLeft = 0;
    this.lastCountdownSent = 0;
    this.tickNo = 0;
    this.clockMs = 0; // simulated milliseconds (emote cooldowns, bot timers)
    this.gameoverMsg = null;
    this.lastResult = null; // summary of the last finished game (sim test)
    this.emptySince = Date.now();
    this.createdAt = Date.now();
  }

  // ---------------------------------------------------------------- queries
  get humansConnected() {
    let n = 0;
    for (const p of this.players) if (p && !p.bot && p.connected) n++;
    return n;
  }
  get connectedCount() { return this.humansConnected; }
  get playerCount() {
    let n = 0;
    for (const p of this.players) if (p) n++;
    return n;
  }
  get humanCount() {
    let n = 0;
    for (const p of this.players) if (p && !p.bot) n++;
    return n;
  }
  shouldDestroy(now) {
    if (this.headless) return false;
    return this.humansConnected === 0 && now - this.emptySince >= EMPTY_ROOM_TTL_MS;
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
  _hasSockets() {
    for (const p of this.players) if (p && p.ws && p.ws.readyState === WebSocket.OPEN) return true;
    return false;
  }
  broadcastBinary(buf) {
    for (const p of this.players) {
      if (!p || !p.ws || p.ws.readyState !== WebSocket.OPEN) continue;
      if (p.ws.bufferedAmount > MAX_BUFFERED) continue;
      p.ws.send(buf, { binary: true });
    }
  }
  lobbyMsg() {
    return {
      t: 'lobby', room: this.code, hostSlot: this.hostSlot, phase: this.phase, difficulty: this.difficulty,
      players: this.players.filter(Boolean).map((p) => ({
        slot: p.slot, name: p.name, color: p.color, hat: p.hat, cls: p.cls, connected: p.connected, bot: p.bot,
      })),
    };
  }
  sendLobby() {
    this.broadcast(this.lobbyMsg());
  }
  setPhase(phase) {
    if (this.phase === phase) return;
    this.phase = phase;
    this.sendLobby();
  }
  _updateHost() {
    let h = -1;
    for (const p of this.players) if (p && !p.bot && p.connected) { h = p.slot; break; }
    if (h === -1) {
      const cur = this.players[this.hostSlot];
      h = cur && !cur.bot ? this.hostSlot : -1; // nobody connected: keep until someone is
    }
    const changed = h !== this.hostSlot;
    this.hostSlot = h;
    return changed;
  }

  // ---------------------------------------------------------------- join/leave
  _freeColor(wanted) {
    const used = new Set(this.players.filter(Boolean).map((q) => q.color));
    if (Number.isInteger(wanted) && wanted >= 0 && wanted < COLORS.length && !used.has(wanted)) return wanted;
    const free = COLORS.findIndex((_, i) => !used.has(i));
    return free >= 0 ? free : 0;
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
        p.input.ax = p.input.ay = 0;
        this._afterJoin(p, true);
        return { player: p };
      }
    }
    const slot = this.players.indexOf(null);
    if (slot < 0) return { error: 'Room is full.' };
    const color = this._freeColor(msg.color);
    const hat = typeof msg.hat === 'string' && HATS.includes(msg.hat) ? msg.hat : 'none';
    const cls = Number.isInteger(msg.cls) && CLASSES[msg.cls] ? msg.cls : CLASS.GOLDFISH;
    const p = new Player(slot, sanitizeName(msg.name, slot), color, hat, cls);
    p.ws = ws;
    this.players[slot] = p;
    if (this.game && IN_GAME.has(this.phase)) this.game.addFish(p); // mid-game: spawn at the castle
    this._afterJoin(p, false);
    return { player: p };
  }

  _afterJoin(p, reconnect) {
    this._updateHost();
    console.log(`[room ${this.code}] ${reconnect ? 'reconnect' : 'join'} slot=${p.slot} "${p.name}" (${this.humansConnected} humans connected)`);
    this.send(p, { t: 'welcome', you: p.slot, token: p.token, room: this.code });
    this.sendLobby();
    if (this.game && IN_GAME.has(this.phase)) {
      this.send(p, this.game.itemsMsg());
      this.send(p, this.game.stateMsg(this.phase));
      if (this.phase === 'countdown') this.send(p, { t: 'countdown', seconds: Math.max(1, Math.ceil(this.countdownLeft)) });
      if (this.phase === 'intermission' && this.game.shop.stage === 'voting') {
        this.send(p, this.game.shop.shopMsg());
        this.send(p, this.game.shop.votesMsg());
      }
    } else if (this.phase === 'gameover' && this.gameoverMsg) {
      this.send(p, this.gameoverMsg);
    }
  }

  onDisconnect(p, ws) {
    if (p.ws !== ws) return; // already replaced by a reconnect
    p.ws = null;
    p.connected = false;
    p.disconnectedAt = Date.now();
    p.input.ax = p.input.ay = 0;
    p.dashQueued = false;
    p.abilityReq = null;
    if (this.humansConnected === 0) this.emptySince = Date.now();
    this._updateHost();
    console.log(`[room ${this.code}] disconnect slot=${p.slot} "${p.name}" (${this.humansConnected} humans connected)`);
    this.sendLobby();
    if (this.game && this.game.shop.stage === 'voting') this.broadcast(this.game.shop.votesMsg());
  }

  _removePlayer(p, why = 'expired') {
    console.log(`[room ${this.code}] slot ${p.slot} "${p.name}" ${why}`);
    if (this.game) this.game.removeFish(p.slot);
    this.players[p.slot] = null;
    this._updateHost();
    this.sendLobby();
  }

  destroy() {
    for (const p of this.players) if (p && p.ws) { try { p.ws.close(1001, 'room closed'); } catch { /* ignore */ } }
    this.players.fill(null);
    this.game = null;
  }

  // ---------------------------------------------------------------- bots
  _pickBotClass() {
    const counts = new Map(CLASS_IDS.map((c) => [c, 0]));
    for (const p of this.players) if (p) counts.set(p.cls, (counts.get(p.cls) || 0) + 1);
    const missing = BOT_ROLE_ORDER.find((c) => counts.get(c) === 0);
    if (missing !== undefined) return missing;
    let best = BOT_ROLE_ORDER[0];
    for (const c of BOT_ROLE_ORDER) if (counts.get(c) < counts.get(best)) best = c;
    return best;
  }

  /** @returns {number} bots added */
  addBots(count) {
    if (this.phase === 'gameover') return 0;
    let added = 0;
    const n = clamp(Math.floor(count), 1, MAX_PLAYERS);
    for (let i = 0; i < n; i++) {
      const slot = this.players.indexOf(null);
      if (slot < 0) break;
      const usedNames = new Set(this.players.filter(Boolean).map((q) => q.name));
      const free = BOT_NAMES.filter((nm) => !usedNames.has(nm));
      const name = free.length ? pick(free) : `Bot ${slot + 1}`;
      const p = new Player(slot, name, this._freeColor(-1), pick(HATS), this._pickBotClass(), true);
      p.brain = new BotBrain(this, p);
      this.players[slot] = p;
      if (this.game && IN_GAME.has(this.phase)) this.game.addFish(p);
      added++;
    }
    if (added) {
      console.log(`[room ${this.code}] +${added} bots (${this.playerCount} players)`);
      this.sendLobby();
      if (this.game && this.game.shop.stage === 'voting') this.broadcast(this.game.shop.votesMsg());
    }
    return added;
  }

  removeBot(slot) {
    const p = this.players[slot];
    if (!p || !p.bot) return false;
    this._removePlayer(p, 'removed (bot)');
    return true;
  }

  // ---------------------------------------------------------------- messages
  handle(p, msg) {
    switch (msg.t) {
      case 'input': {
        let ax = isNum(msg.ax) ? clamp(msg.ax, -1, 1) : 0;
        let ay = isNum(msg.ay) ? clamp(msg.ay, -1, 1) : 0;
        const m = Math.hypot(ax, ay);
        if (m > 1) { ax /= m; ay /= m; }
        p.input.ax = ax;
        p.input.ay = ay;
        if (msg.dash === true) p.dashQueued = true;
        break;
      }
      case 'ability': {
        if (!this.game || (this.phase !== 'wave' && this.phase !== 'intermission')) return;
        if (!isNum(msg.x) || !isNum(msg.y)) return;
        p.abilityReq = { x: clamp(msg.x, -HALF_W - 20, HALF_W + 20), y: clamp(msg.y, -20, TANK.H + 20) };
        break;
      }
      case 'set_class': {
        if (!Number.isInteger(msg.cls) || !CLASSES[msg.cls]) return;
        if (this.phase !== 'lobby' && this.phase !== 'intermission') return this.toast(p, 'You can change class in the lobby or between waves.');
        if (p.cls === msg.cls) return;
        p.cls = msg.cls;
        if (this.game && this.phase === 'intermission') this.game.setClass(p, msg.cls);
        this.sendLobby();
        break;
      }
      case 'set_look': {
        if (this.phase !== 'lobby') return;
        let changed = false;
        if (Number.isInteger(msg.color) && msg.color >= 0 && msg.color < COLORS.length && msg.color !== p.color) {
          if (this.players.some((q) => q && q !== p && q.color === msg.color)) this.toast(p, 'That color is taken.');
          else { p.color = msg.color; changed = true; }
        }
        if (typeof msg.hat === 'string' && HATS.includes(msg.hat) && msg.hat !== p.hat) { p.hat = msg.hat; changed = true; }
        if (changed) this.sendLobby();
        break;
      }
      case 'vote': {
        if (!this.game || this.phase !== 'intermission') return;
        const err = this.game.shop.vote(p, msg.option);
        if (err) this.toast(p, err);
        break;
      }
      case 'emote': {
        if (!Number.isInteger(msg.id) || msg.id < 0 || msg.id >= EMOTES.length) return;
        if (this.clockMs - p.emoteAt < EMOTE_COOLDOWN * 1000) return;
        p.emoteAt = this.clockMs;
        this.broadcast({ t: 'emote', slot: p.slot, id: msg.id });
        break;
      }
      case 'start': {
        if (this.phase !== 'lobby') return;
        if (p.slot !== this.hostSlot) return this.toast(p, 'Only the host can start the game.');
        this.startGame();
        break;
      }
      case 'set_difficulty': {
        if (this.phase !== 'lobby') return;
        if (p.slot !== this.hostSlot) return this.toast(p, 'Only the host can change the difficulty.');
        if (typeof msg.difficulty !== 'string' || !Object.hasOwn(DIFFICULTY, msg.difficulty)) return;
        if (this.difficulty === msg.difficulty) return;
        this.difficulty = msg.difficulty;
        this.sendLobby();
        break;
      }
      case 'restart': {
        if (this.phase !== 'gameover') return;
        if (p.slot !== this.hostSlot) return this.toast(p, 'Only the host can restart.');
        this.toLobby();
        break;
      }
      case 'add_bots': {
        if (p.slot !== this.hostSlot) return this.toast(p, 'Only the host can add bots.');
        if (this.phase === 'gameover') return;
        const n = Number.isInteger(msg.count) ? msg.count : 1;
        if (n < 1) return;
        if (!this.addBots(n)) this.toast(p, 'The room is full.');
        break;
      }
      case 'remove_bot': {
        if (p.slot !== this.hostSlot) return this.toast(p, 'Only the host can remove bots.');
        if (!Number.isInteger(msg.slot) || msg.slot < 0 || msg.slot >= MAX_PLAYERS) return;
        this.removeBot(msg.slot);
        break;
      }
      case 'ping':
        if (isNum(msg.ts)) this.send(p, { t: 'pong', ts: msg.ts });
        break;
      default:
        break; // unknown / duplicate join: ignore
    }
  }

  // ---------------------------------------------------------------- state machine
  startGame() {
    if (this.phase !== 'lobby') return;
    this.game = new Game(this);
    this.gameoverMsg = null;
    for (const p of this.players) {
      if (!p) continue;
      p.stats = newStats();
      p.dashQueued = false;
      p.abilityReq = null;
      if (p.brain) p.brain.reset();
      this.game.addFish(p);
    }
    this.countdownLeft = COUNTDOWN;
    this.lastCountdownSent = COUNTDOWN;
    console.log(`[room ${this.code}] countdown, ${this.playerCount} players (${this.humanCount} human)`);
    this.setPhase('countdown');
    this.broadcast(this.game.itemsMsg());
    this.broadcast({ t: 'countdown', seconds: COUNTDOWN });
  }

  endGame(reason) {
    const g = this.game;
    if (!g) return;
    if (this._hasSockets()) {
      this.broadcastBinary(g.snapshot());
      this.broadcast(g.stateMsg('gameover'));
    }
    const list = this.players.filter(Boolean);
    const stats = list.map((p) => ({
      slot: p.slot, name: p.name, color: p.color, cls: p.cls, bot: p.bot,
      kills: p.stats.kills, damage: Math.round(p.stats.damage), cleaned: Math.round(p.stats.cleaned),
      revives: p.stats.revives, downs: p.stats.downs, rescues: p.stats.rescues,
      damageTaken: Math.round(p.stats.damageTaken), o2Gulped: Math.round(p.stats.o2Gulped),
    }));
    const awards = [];
    const award = (title, emoji, get) => {
      let best = null, bv = 0;
      for (const p of list) { const v = get(p); if (v > bv) { bv = v; best = p; } }
      if (best) awards.push({ title, emoji, slot: best.slot, value: Math.round(bv) });
    };
    award('Top Chomper', '🦈', (p) => p.stats.kills);
    award('Mr. Clean', '🧽', (p) => p.stats.cleaned);
    award('Guardian Angel', '😇', (p) => p.stats.revives);
    award('Damage Sponge', '🛡️', (p) => p.stats.damageTaken);
    award('Bubble Lover', '🫧', (p) => p.stats.o2Gulped);
    award('Lifeguard', '🛟', (p) => p.stats.rescues);
    const wave = g.wave;
    const won = reason === 'victory';
    const eggsSaved = g.eggsAlive();
    const rank = wave > 0
      ? this.highscores.add({ won, eggs: won ? eggsSaved : 0, wave, difficulty: g.difficulty, team: list.map((p) => p.name) })
      : undefined;
    this.gameoverMsg = {
      t: 'gameover', wave, reason, won, eggsSaved, eggsTotal: g.eggs.length, difficulty: g.difficulty,
      stats, awards, highscores: this.highscores.top,
      wavesCleared: won ? wave : Math.max(0, wave - 1), credits: Math.floor(g.credits),
      items: g.items.map((i) => ({ key: i.key, level: i.level })),
    };
    if (rank !== undefined) this.gameoverMsg.rank = rank;
    this.lastResult = {
      wave, reason, won, eggsSaved, difficulty: g.difficulty, credits: Math.floor(g.credits), purchases: [...g.purchases], log: g.log,
      items: g.items.map((i) => `${ITEMS[i.key].emoji}${i.key}${i.level}`), stats, awards, time: g.time,
    };
    console.log(`[room ${this.code}] ${won ? `VICTORY with ${eggsSaved} eggs` : `game over at wave ${wave} (${reason})`} [${g.difficulty}]${rank ? `, highscore #${rank}` : ''}`);
    this.setPhase('gameover');
    this.broadcast(this.gameoverMsg);
  }

  toLobby() {
    this.game = null;
    this.gameoverMsg = null;
    for (const p of this.players) {
      if (!p) continue;
      p.stats = newStats();
      p.abilityReq = null;
      p.dashQueued = false;
      if (p.brain) p.brain.reset();
    }
    console.log(`[room ${this.code}] back to lobby`);
    this.setPhase('lobby');
  }

  // ---------------------------------------------------------------- tick
  tick(dt) {
    this.tickNo++;
    if (!this.headless && this.tickNo % TICK_RATE === 0) {
      const now = Date.now();
      for (const p of this.players) {
        if (p && !p.bot && !p.connected && now - p.disconnectedAt >= RECONNECT_GRACE_MS) this._removePlayer(p);
      }
    }
    if (!this.headless && this.humansConnected === 0) return; // nobody watching: freeze
    this.clockMs += dt * 1000;
    if (!this.game || !IN_GAME.has(this.phase)) return;

    for (const p of this.players) {
      if (p && p.brain && (this.tickNo + p.slot) % THINK_EVERY === 0) p.brain.think(this.game);
    }

    if (this.phase === 'countdown') {
      this.game.tick(dt);
      this.countdownLeft -= dt;
      const s = Math.ceil(this.countdownLeft - 1e-6);
      if (s < this.lastCountdownSent && s > 0) {
        this.lastCountdownSent = s;
        this.broadcast({ t: 'countdown', seconds: s });
      }
      if (this.countdownLeft <= 1e-6) {
        console.log(`[room ${this.code}] wave 1`);
        this.game.begin();
      }
    } else {
      this.game.tick(dt);
      if (this.phase === 'gameover') return;
    }
    if (!this.game || !this._hasSockets()) return;
    if (this.tickNo % SNAPSHOT_EVERY === 0) this.broadcastBinary(this.game.snapshot());
    if (this.tickNo % STATE_EVERY === 0) this.broadcast(this.game.stateMsg(this.phase));
  }
}

