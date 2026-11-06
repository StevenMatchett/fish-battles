// A room: players (humans + bots), host, reconnect tokens, the lobby -> playing -> gameover
// state machine, message handling and broadcasting. The card game lives in game.js.
import { WebSocket } from 'ws';
import { MAX_PLAYERS, OPTIONS, DEFAULT_OPTIONS, EMOTES, EMOTE_COOLDOWN, BOT_NAMES, RECONNECT_GRACE, WIN_EMOTES, LOSE_EMOTES, PODIUM_EMOTE_COUNT, LOBBY_LOCATION } from '../shared/constants.js';
import { sanitizeAvatar, randomAvatar } from '../shared/avatar.js';
import { Game } from './game.js';
import { botMove, makePersona } from './bot.js';
import { clamp, isNum, makeToken, sanitizeName, pick, random } from './util.js';

export const TICK_RATE = 10;
// A disconnected player's seat (and turn) is held this long, on the room clock (so it pauses
// while nobody at all is connected, and TIME_SCALE speeds it up in tests).
export const RECONNECT_GRACE_MS = RECONNECT_GRACE * 1000;
export const EMPTY_ROOM_TTL_MS = 60_000; // destroy rooms with no connected human after this
const SYNC_EVERY = TICK_RATE; // resend table state once a second (turn timer drift)

class Player {
  constructor(slot, name, avatar, bot = false) {
    this.slot = slot;
    this.name = name;
    this.avatar = avatar;
    this.bot = bot;
    this.token = makeToken();
    this.ws = null;
    this.connected = true;
    this.disconnectedAt = 0;
    this.emoteAt = -1e9;
    this.persona = bot ? makePersona() : null;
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
    this.seated = new Set(); // slots playing the current game
    this.locVotes = new Map(); // human slot -> location key they voted for
    this.dirty = false;
    this.tickNo = 0;
    this.clockMs = 0;
    this.gameoverMsg = null;
    this.lastResult = null;
    this.paused = false; // the lone human at a table of bots can stop the clock
    this.emptySince = Date.now();
  }

  // ---------------------------------------------------------------- queries
  get humansConnected() {
    let n = 0;
    for (const p of this.players) if (p && !p.bot && p.connected) n++;
    return n;
  }
  /** Exactly one human at the table, the rest bots: they're allowed to pause. */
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
      locVotes: Object.fromEntries(this.locVotes),
      players: this.players.filter(Boolean).map((p) => ({
        slot: p.slot, name: p.name, avatar: p.avatar, connected: p.connected, bot: p.bot,
        seated: this.phase === 'lobby' || this.seated.has(p.slot),
        graceLeft: !p.bot && !p.connected ? this.graceLeft(p) : undefined,
      })),
    };
  }
  /** Seconds a disconnected player has left to come back. */
  graceLeft(p) {
    return Math.max(0, Math.ceil((RECONNECT_GRACE_MS - (this.clockMs - p.disconnectedAt)) / 1000));
  }

  sendLobby() {
    this.broadcast(this.lobbyMsg());
  }
  sendTables() {
    if (!this.game) return;
    for (const p of this.players) if (p && p.ws) this.send(p, this.game.stateFor(p.slot));
    this.dirty = false;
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
    const slot = this.players.indexOf(null);
    if (slot < 0) return { error: 'This table is full (12 players).' };
    const p = new Player(slot, sanitizeName(msg.name, slot), sanitizeAvatar(msg.avatar));
    p.ws = ws;
    this.players[slot] = p;
    this._seatLate(p);
    this._afterJoin(p, false);
    return { player: p };
  }

  _afterJoin(p, reconnect) {
    if (this.paused && !this.soloWithBots) this.paused = false; // someone else sat down: play on
    this._updateHost();
    console.log(`[room ${this.code}] ${reconnect ? 'reconnect' : 'join'} slot=${p.slot} "${p.name}" (${this.humansConnected} humans connected)`);
    this.send(p, { t: 'welcome', you: p.slot, token: p.token, room: this.code });
    this.sendLobby();
    if (this.game && this.phase === 'playing') this.send(p, this.game.stateFor(p.slot));
    else if (this.phase === 'gameover' && this.gameoverMsg) {
      if (this.game) this.send(p, this.game.stateFor(p.slot));
      this.send(p, this.gameoverMsg);
    }
  }

  /** Someone arriving mid-game takes a seat now and is dealt in at the next hand. */
  _seatLate(p) {
    if (!this.game || this.phase !== 'playing' || this.seated.has(p.slot)) return;
    if (this.game.addPlayer(p.slot)) {
      this.seated.add(p.slot);
      console.log(`[room ${this.code}] slot ${p.slot} "${p.name}" joins mid-game (next hand, ${this.game.joinLives()} lives)`);
    }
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

  /**
   * The location with the most votes wins (bots don't vote, so a lone human just picks).
   * Ties keep the current location if it's among them, otherwise one of the tied at random.
   * No votes: stay put.
   */
  _tallyLocation() {
    const counts = new Map();
    for (const [slot, loc] of this.locVotes) {
      const q = this.players[slot];
      if (!q || q.bot) continue;
      counts.set(loc, (counts.get(loc) || 0) + 1);
    }
    if (!counts.size) return;
    const top = Math.max(...counts.values());
    const leaders = [...counts].filter(([, n]) => n === top).map(([loc]) => loc);
    if (!leaders.includes(this.options.location)) this.options.location = pick(leaders);
  }

  _removePlayer(p, why = 'expired') {
    console.log(`[room ${this.code}] slot ${p.slot} "${p.name}" ${why}`);
    if (this.locVotes.delete(p.slot) && this.phase !== 'playing') this._tallyLocation();
    if (p.ws && p.ws.readyState === WebSocket.OPEN) { try { p.ws.close(1000, 'left'); } catch { /* ignore */ } }
    this.players[p.slot] = null;
    if (this.game && this.seated.has(p.slot)) {
      this.seated.delete(p.slot);
      this.game.removePlayer(p.slot);
    }
    this._updateHost();
    this.sendLobby();
    if (this.humansConnected === 0) this.emptySince = Date.now();
  }

  destroy() {
    for (const p of this.players) if (p && p.ws) { try { p.ws.close(1001, 'room closed'); } catch { /* ignore */ } }
    this.players.fill(null);
    this.game = null;
  }

  // ---------------------------------------------------------------- bots
  addBots(count) {
    let added = 0;
    const n = clamp(Math.floor(count), 1, MAX_PLAYERS);
    for (let i = 0; i < n; i++) {
      const slot = this.players.indexOf(null);
      if (slot < 0) break;
      const used = new Set(this.players.filter(Boolean).map((q) => q.name));
      const free = BOT_NAMES.filter((nm) => !used.has(nm));
      const p = new Player(slot, free.length ? pick(free) : `Bot ${slot + 1}`, randomAvatar(random), true);
      this.players[slot] = p;
      this._seatLate(p);
      added++;
    }
    if (added) {
      console.log(`[room ${this.code}] +${added} bots (${this.playerCount} players)`);
      this.sendLobby();
    }
    return added;
  }

  // ---------------------------------------------------------------- messages
  handle(p, msg) {
    const host = p.slot === this.hostSlot;
    switch (msg.t) {
      case 'set_look': {
        if (msg.avatar) p.avatar = sanitizeAvatar(msg.avatar);
        if (typeof msg.name === 'string') p.name = sanitizeName(msg.name, p.slot);
        this.sendLobby();
        break;
      }
      case 'set_options': {
        if (!host) return this.toast(p, 'Only the host can change the house rules.');
        if (this.phase !== 'lobby') return;
        // the location is voted on by everyone (vote_location), not set by the host
        for (const k of Object.keys(OPTIONS)) if (k !== 'location' && OPTIONS[k].includes(msg[k])) this.options[k] = msg[k];
        this.sendLobby();
        break;
      }
      case 'vote_location': {
        if (p.bot || this.phase === 'playing') return;
        if (!OPTIONS.location.includes(msg.location) || msg.location === LOBBY_LOCATION) return;
        this.locVotes.set(p.slot, msg.location);
        this._tallyLocation();
        this.sendLobby();
        break;
      }
      case 'start': {
        if (!host) return this.toast(p, 'Only the host can deal.');
        if (this.phase !== 'lobby') return;
        if (this.playerCount < 2) return this.toast(p, 'You need at least 2 players — add a bot!');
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
        if (!this.addBots(Number.isInteger(msg.count) && msg.count > 0 ? msg.count : 1)) this.toast(p, 'The table is full.');
        break;
      }
      case 'remove_bot': {
        if (!host) return this.toast(p, 'Only the host can remove bots.');
        const b = Number.isInteger(msg.slot) ? this.players[msg.slot] : null;
        if (b && b.bot) this._removePlayer(b, 'removed (bot)');
        break;
      }
      case 'pause': {
        if (this.phase !== 'playing' || !this.game) return;
        const on = !!msg.on;
        if (on && !this.soloWithBots) return this.toast(p, 'You can only pause when everyone else is a bot.');
        if (on === this.paused) return;
        this.paused = on;
        console.log(`[room ${this.code}] ${on ? 'paused' : 'resumed'}`);
        this.sendTables(); // fresh turn clocks
        this.sendLobby();
        break;
      }
      case 'draw':
      case 'discard':
      case 'knock': {
        if (!this.game || this.phase !== 'playing') return;
        if (this.paused) return this.toast(p, 'The game is paused.');
        const a = msg.t === 'draw' ? { type: 'draw', from: msg.from } : msg.t === 'discard' ? { type: 'discard', hi: msg.hi } : { type: 'knock' };
        const err = this.game.act(p.slot, a);
        if (err) {
          this.toast(p, err);
          this.send(p, this.game.stateFor(p.slot)); // resync an optimistic client
        }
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
    if (this.options.location === LOBBY_LOCATION) {
      // nobody voted: off to somewhere random
      this.options.location = pick(OPTIONS.location.filter((l) => l !== LOBBY_LOCATION));
      console.log(`[room ${this.code}] no location vote, picked ${this.options.location}`);
    }
    const slots = this.players.filter(Boolean).map((p) => p.slot);
    this.seated = new Set(slots);
    this.gameoverMsg = null;
    this.game = new Game({
      emit: (ev) => this.broadcast({ t: 'ev', ...ev }),
      changed: () => { this.dirty = true; },
      isBot: (slot) => !!this.players[slot]?.bot,
      isAway: (slot) => { const q = this.players[slot]; return !q || (!q.bot && !q.connected); },
      move: (game, slot, auto) => botMove(game, slot, auto ? null : this.players[slot]?.persona || makePersona()),
      over: (result) => this.endGame(result),
    }, slots, this.options);
    console.log(`[room ${this.code}] deal: ${slots.length} players, ${JSON.stringify(this.options)}`);
    this.setPhase('playing');
    this.game.start();
    this.sendTables();
  }

  endGame(result) {
    const named = result.standings.map((s) => ({ ...s, name: this.players[s.slot]?.name ?? 'Someone', bot: !!this.players[s.slot]?.bot }));
    // a few random funny emotes per player for the podium (indexes into WIN_/LOSE_EMOTES),
    // dealt from one shuffled deck per pool so different players get different lines
    const fun = {};
    const decks = new Map();
    const deal = (pool) => {
      let d = decks.get(pool);
      if (!d || !d.length) {
        d = pool.map((_, i) => i).sort(() => random() - 0.5);
        decks.set(pool, d);
      }
      return d.pop();
    };
    for (const s of named) {
      if (s.left) continue;
      const pool = result.winners.includes(s.slot) ? WIN_EMOTES : LOSE_EMOTES;
      const picks = [];
      for (let k = 0; k < PODIUM_EMOTE_COUNT * 3 && picks.length < PODIUM_EMOTE_COUNT; k++) {
        const i = deal(pool);
        if (!picks.includes(i)) picks.push(i);
      }
      fun[s.slot] = picks;
    }
    this.gameoverMsg = { t: 'gameover', hands: result.hands, standings: named, winners: result.winners, fun };
    this.lastResult = { ...result, standings: named, time: this.game.time };
    console.log(`[room ${this.code}] game over after ${result.hands} hands, winner(s): ${result.winners.map((s) => this.players[s]?.name).join(', ')}`);
    this.sendTables();
    this.setPhase('gameover');
    this.broadcast(this.gameoverMsg);
  }

  toLobby() {
    this.game = null;
    this.gameoverMsg = null;
    this.seated.clear();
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
    if (!this.game || this.phase !== 'playing') return;
    if (this.paused) return; // the turn clock and the bots wait
    this.game.tick(dt);
    if (this.game && (this.dirty || this.tickNo % SYNC_EVERY === 0)) this.sendTables();
  }
}
