// A room: players/slots, lobby state machine, message handling, broadcasting.
import { WebSocket } from 'ws';
import {
  MAX_PLAYERS, COLORS, HATS, DEFAULT_ROUND_LENGTH, COUNTDOWN, TICK_RATE, SNAPSHOT_RATE, SCORES_RATE,
  UNITS, TANK, EMOTES, EMOTE_COOLDOWN, FRENZY_TIME, EVERY_FISH_FOR_ITSELF,
} from '../shared/constants.js';
import { World } from './sim.js';
import { Alliances } from './alliances.js';
import { BotBrain, makeBotIdentity, normalizeDifficulty } from './ai.js';
import { clamp, isNum, makeToken, sanitizeName, round1 } from './util.js';

export const RECONNECT_GRACE_MS = 60_000; // keep a disconnected player's slot this long
export const EMPTY_ROOM_TTL_MS = 60_000; // destroy rooms with nobody connected after this
export const ROUND_MIN = 30;
export const ROUND_MAX = 900;
const SNAPSHOT_EVERY = Math.max(1, Math.round(TICK_RATE / SNAPSHOT_RATE));
const SCORES_EVERY = Math.max(1, Math.round(TICK_RATE / SCORES_RATE));
const MAX_BUFFERED = 256 * 1024; // skip snapshots to sockets that can't keep up
const HALF_W = TANK.W / 2;

class Player {
  constructor(slot, name, color, hat) {
    this.slot = slot;
    this.name = name;
    this.color = color;
    this.hat = hat;
    this.token = makeToken();
    this.ws = null;
    this.connected = true;
    this.disconnectedAt = 0;
    this.bot = false; // server-controlled AI player (no socket, always connected)
    this.difficulty = null;
    this.brain = null;
    this.input = { ax: 0, ay: 0 };
    this.dashQueued = false;
    this.emoteAt = 0;
    this.resetRound();
  }

  resetRound() {
    this.food = 0;
    this.score = 0;
    this.kills = 0;
    this.unitKills = 0;
    this.deaths = 0;
    this.foodEaten = 0;
    this.betrayals = 0;
    this.zoneSeconds = 0;
    this.unitsBought = 0;
    this.allianceId = null;
    this.betrayCd = 0;
    this.dashCd = 0;
    this.mode = 'follow';
    this.cmdX = 0;
    this.cmdY = 0;
    this.holdX = 0;
    this.holdY = 0;
    this.leader = null;
    this.army = [];
    this.respawnT = 0;
    this.dashQueued = false;
  }
}

export class Room {
  constructor(code) {
    this.code = code;
    this.players = new Array(MAX_PLAYERS).fill(null);
    this.state = 'lobby';
    this.settings = { roundLength: DEFAULT_ROUND_LENGTH };
    this.hostSlot = -1;
    this.world = null;
    this.alliances = new Alliances(this);
    this.countdownLeft = 0;
    this.lastCountdownSent = 0;
    this.tickNo = 0;
    this.frenzy = false;
    this.fishForItself = false;
    this.endMsg = null;
    this.emptySince = Date.now();
    this.createdAt = Date.now();
    this.botSocial = { last: new Map() }; // shared bot diplomacy throttling (per round)
  }

  // ---------------------------------------------------------------- queries
  /** Connected humans (bots don't count: a room with only bots is "empty"). */
  get connectedCount() {
    let n = 0;
    for (const p of this.players) if (p && p.connected && !p.bot) n++;
    return n;
  }
  get playerCount() {
    let n = 0;
    for (const p of this.players) if (p) n++;
    return n;
  }
  /** Players that count for food spawn scaling (all occupied slots). */
  get activeCount() {
    return this.playerCount;
  }
  get timeLeft() {
    if (!this.world || this.state === 'countdown') return this.settings.roundLength;
    return Math.max(0, this.settings.roundLength - this.world.time);
  }
  get clock() {
    if (this.state === 'countdown') return -this.countdownLeft;
    return this.world ? this.world.time : 0;
  }
  shouldDestroy(now) {
    return this.connectedCount === 0 && now - this.emptySince >= EMPTY_ROOM_TTL_MS;
  }

  // ---------------------------------------------------------------- sending
  send(p, obj) {
    if (p && p.bot) { if (p.brain) p.brain.onMessage(obj); return; }
    if (!p || !p.ws || p.ws.readyState !== WebSocket.OPEN) return;
    p.ws.send(JSON.stringify(obj));
  }
  toast(p, message) {
    this.send(p, { t: 'toast', message });
  }
  broadcast(obj) {
    const s = JSON.stringify(obj);
    for (const p of this.players) {
      if (!p) continue;
      if (p.bot) { if (p.brain) p.brain.onMessage(obj); }
      else if (p.ws && p.ws.readyState === WebSocket.OPEN) p.ws.send(s);
    }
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
      t: 'lobby', room: this.code, hostSlot: this.hostSlot, state: this.state,
      settings: { roundLength: this.settings.roundLength },
      players: this.players.filter(Boolean).map((p) => {
        const o = { slot: p.slot, name: p.name, color: p.color, hat: p.hat, connected: p.connected, bot: p.bot };
        if (p.bot) o.difficulty = p.difficulty;
        return o;
      }),
    };
  }
  sendLobby() {
    this.broadcast(this.lobbyMsg());
  }
  _updateHost() {
    let h = -1;
    for (const p of this.players) if (p && p.connected && !p.bot) { h = p.slot; break; }
    if (h === -1) { // no human connected: keep until someone is (but never a bot)
      const cur = this.players[this.hostSlot];
      h = cur && !cur.bot ? this.hostSlot : -1;
    }
    const changed = h !== this.hostSlot;
    this.hostSlot = h;
    return changed;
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
        p.input.ax = p.input.ay = 0;
        this._afterJoin(p, true);
        return { player: p };
      }
    }
    const slot = this.players.indexOf(null);
    if (slot < 0) return { error: 'Room is full.' };
    const used = new Set(this.players.filter(Boolean).map((q) => q.color));
    let color = Number.isInteger(msg.color) && msg.color >= 0 && msg.color < COLORS.length ? msg.color : -1;
    if (color < 0 || used.has(color)) color = COLORS.findIndex((_, i) => !used.has(i));
    const hat = typeof msg.hat === 'string' && HATS.includes(msg.hat) ? msg.hat : 'none';
    const p = new Player(slot, sanitizeName(msg.name, slot), color, hat);
    p.ws = ws;
    this.players[slot] = p;
    if (this.world && (this.state === 'countdown' || this.state === 'playing')) this.world.spawnLeader(p); // mid-round: fresh
    this._afterJoin(p, false);
    return { player: p };
  }

  _afterJoin(p, reconnect) {
    this._updateHost();
    console.log(`[room ${this.code}] ${reconnect ? 'reconnect' : 'join'} slot=${p.slot} "${p.name}" (${this.connectedCount} connected)`);
    this.send(p, { t: 'welcome', you: p.slot, token: p.token, room: this.code });
    this.sendLobby();
    if (this.state === 'countdown') this.send(p, { t: 'countdown', seconds: Math.max(1, Math.ceil(this.countdownLeft)), roundLength: this.settings.roundLength });
    else if (this.state === 'ended' && this.endMsg) this.send(p, this.endMsg);
    if (this.state === 'playing') this.send(p, this.scoresMsg());
  }

  onDisconnect(p, ws) {
    if (p.ws !== ws) return; // already replaced by a reconnect
    p.ws = null;
    p.connected = false;
    p.disconnectedAt = Date.now();
    p.input.ax = p.input.ay = 0;
    p.dashQueued = false;
    if (this.connectedCount === 0) this.emptySince = Date.now();
    this._updateHost();
    console.log(`[room ${this.code}] disconnect slot=${p.slot} "${p.name}" (${this.connectedCount} connected)`);
    this.sendLobby();
  }

  _removePlayer(p) {
    console.log(`[room ${this.code}] slot ${p.slot} "${p.name}" ${p.bot ? 'removed (bot)' : 'expired'}`);
    this.alliances.removeSlot(p.slot);
    if (this.world) this.world.removePlayer(p);
    this.players[p.slot] = null;
    p.brain = null;
    if (this.connectedCount === 0 && !p.bot) this.emptySince = Date.now();
    this._updateHost();
    this.sendLobby();
  }

  /** Add up to `count` AI players (capped by free slots). @returns number added */
  addBots(count, difficulty, requester = null) {
    const free = this.players.reduce((n, q) => n + (q ? 0 : 1), 0);
    const n = Math.min(count, free);
    if (n <= 0) { if (requester) this.toast(requester, 'The room is full.'); return 0; }
    for (let i = 0; i < n; i++) {
      const slot = this.players.indexOf(null);
      const id = makeBotIdentity(this);
      const b = new Player(slot, id.name, id.color, id.hat);
      b.bot = true;
      b.difficulty = difficulty;
      b.connected = true;
      b.brain = new BotBrain(this, b, difficulty);
      this.players[slot] = b;
      if (this.world && (this.state === 'countdown' || this.state === 'playing')) this.world.spawnLeader(b); // mid-round: fresh
    }
    if (requester && n < count) this.toast(requester, `Only room for ${n} more bot${n === 1 ? '' : 's'}.`);
    console.log(`[room ${this.code}] +${n} ${difficulty} bot(s) (${this.playerCount} players)`);
    this.sendLobby();
    return n;
  }

  destroy() {
    for (const p of this.players) if (p && p.ws) { try { p.ws.close(1001, 'room closed'); } catch { /* ignore */ } }
    this.players.fill(null);
    this.world = null;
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
      case 'buy': {
        if (this.state !== 'playing' || !this.world) return;
        if (!Number.isInteger(msg.unit) || !UNITS[msg.unit]) return;
        const err = this.world.buyUnit(p, msg.unit);
        if (err) this.toast(p, err);
        break;
      }
      case 'cmd': {
        if (!this.world || (this.state !== 'playing' && this.state !== 'countdown')) return;
        if (msg.mode === 'follow') this.world.command(p, 'follow');
        else if (msg.mode === 'attack' && isNum(msg.x) && isNum(msg.y)) {
          this.world.command(p, 'attack', clamp(msg.x, -HALF_W, HALF_W), clamp(msg.y, 0, TANK.H));
        }
        break;
      }
      case 'ally_request':
        this.alliances.request(p, msg.to);
        break;
      case 'ally_respond':
        this.alliances.respond(p, msg.from, msg.accept === true);
        break;
      case 'ally_leave':
        this.alliances.leave(p);
        break;
      case 'emote': {
        if (!Number.isInteger(msg.id) || msg.id < 0 || msg.id >= EMOTES.length) return;
        const now = Date.now();
        if (now - p.emoteAt < EMOTE_COOLDOWN * 1000) return;
        p.emoteAt = now;
        this.broadcast({ t: 'emote', slot: p.slot, id: msg.id });
        break;
      }
      case 'start': {
        if (this.state !== 'lobby') return;
        if (p.slot !== this.hostSlot) return this.toast(p, 'Only the host can start the round.');
        const rl = isNum(msg.roundLength) ? Math.round(clamp(msg.roundLength, ROUND_MIN, ROUND_MAX)) : this.settings.roundLength;
        this._startCountdown(rl);
        break;
      }
      case 'restart': {
        if (this.state !== 'ended') return;
        if (p.slot !== this.hostSlot) return this.toast(p, 'Only the host can restart.');
        this._toLobby();
        break;
      }
      case 'add_bots': {
        if (p.bot || p.slot !== this.hostSlot) return this.toast(p, 'Only the host can add bots.');
        const want = Number.isInteger(msg.count) ? clamp(msg.count, 1, MAX_PLAYERS) : 1;
        this.addBots(want, normalizeDifficulty(msg.difficulty), p);
        break;
      }
      case 'remove_bot': {
        if (p.bot || p.slot !== this.hostSlot) return this.toast(p, 'Only the host can remove bots.');
        const b = Number.isInteger(msg.slot) && msg.slot >= 0 && msg.slot < MAX_PLAYERS ? this.players[msg.slot] : null;
        if (!b || !b.bot) return this.toast(p, 'That player is not a bot.');
        this._removePlayer(b);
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
  _startCountdown(roundLength) {
    this.settings.roundLength = roundLength;
    this.world = new World(this);
    this.alliances.reset();
    this.botSocial.last.clear();
    this.frenzy = false;
    this.fishForItself = false;
    this.endMsg = null;
    for (const p of this.players) {
      if (!p) continue;
      p.resetRound();
      this.world.spawnLeader(p);
    }
    this.state = 'countdown';
    this.countdownLeft = COUNTDOWN;
    this.lastCountdownSent = COUNTDOWN;
    console.log(`[room ${this.code}] countdown, round ${roundLength}s, ${this.playerCount} players`);
    this.broadcast({ t: 'countdown', seconds: COUNTDOWN, roundLength });
    this.sendLobby();
  }

  _go() {
    this.state = 'playing';
    for (const p of this.players) if (p) p.dashQueued = false;
    console.log(`[room ${this.code}] go`);
    this.broadcast({ t: 'go' });
    this.sendLobby();
  }

  _endRound() {
    this.state = 'ended';
    const w = this.world;
    this.broadcastBinary(w.snapshot(w.time));
    this.broadcast(this.scoresMsg());
    const list = this.players.filter(Boolean);
    list.sort((a, b) => b.score - a.score || b.kills - a.kills || b.foodEaten - a.foodEaten || a.slot - b.slot);
    const ranking = list.map((p) => ({ slot: p.slot, name: p.name, color: p.color, score: Math.floor(p.score), kills: p.kills, foodEaten: p.foodEaten }));
    const awards = [];
    const award = (title, get, fmt = (v) => v) => {
      let best = null, bv = 0;
      for (const p of list) { const v = get(p); if (v > bv) { bv = v; best = p; } }
      if (best) awards.push({ title, slot: best.slot, value: fmt(bv) });
    };
    award('Most Food Eaten', (p) => p.foodEaten);
    award('Most Kills', (p) => p.kills);
    award('Biggest Traitor', (p) => p.betrayals);
    award('Zone Hog', (p) => Math.round(p.zoneSeconds), (v) => `${v}s`);
    award('Fish Food', (p) => p.deaths);
    award('Army General', (p) => p.unitsBought);
    this.endMsg = { t: 'end', ranking, awards };
    this.alliances.requests = [];
    console.log(`[room ${this.code}] ended; winner ${ranking[0] ? `"${ranking[0].name}" ${ranking[0].score}` : '-'}`);
    this.broadcast(this.endMsg);
    this.sendLobby();
  }

  _toLobby() {
    this.state = 'lobby';
    this.world = null;
    this.endMsg = null;
    this.alliances.reset();
    this.frenzy = false;
    this.fishForItself = false;
    for (const p of this.players) if (p) p.resetRound();
    console.log(`[room ${this.code}] back to lobby`);
    this.sendLobby();
  }

  _tickBots(dt) {
    for (const p of this.players) {
      if (!p || !p.bot || !p.brain) continue;
      try {
        p.brain.update(dt);
      } catch (e) {
        if (!p.brain.errLogged) { p.brain.errLogged = true; console.error(`[room ${this.code}] bot ${p.slot} error`, e); }
      }
    }
  }

  scoresMsg() {
    return {
      t: 'scores',
      timeLeft: round1(this.timeLeft),
      frenzy: this.frenzy,
      players: this.players.filter(Boolean).map((p) => ({
        slot: p.slot,
        food: Math.floor(p.food),
        score: Math.floor(p.score),
        kills: p.kills,
        deaths: p.deaths,
        alive: !!p.leader,
        respawnIn: p.leader ? 0 : round1(Math.max(0, p.respawnT)),
        army: p.army.length,
        foodEaten: p.foodEaten,
        allianceId: p.allianceId,
        betrayCooldown: round1(p.betrayCd),
        dashCooldown: round1(p.dashCd),
        mode: p.mode,
        unitKills: p.unitKills,
        connected: p.connected,
        bot: p.bot,
      })),
      alliances: this.alliances.list(),
    };
  }

  // ---------------------------------------------------------------- tick
  tick(dt) {
    this.tickNo++;
    if (this.tickNo % TICK_RATE === 0) {
      const now = Date.now();
      for (const p of this.players) {
        if (p && !p.connected && now - p.disconnectedAt >= RECONNECT_GRACE_MS) this._removePlayer(p);
      }
    }
    if (this.connectedCount === 0) return; // nobody watching: freeze

    if (this.state === 'countdown') {
      this.countdownLeft -= dt;
      const s = Math.ceil(this.countdownLeft - 1e-6);
      if (s < this.lastCountdownSent && s > 0) {
        this.lastCountdownSent = s;
        this.broadcast({ t: 'countdown', seconds: s, roundLength: this.settings.roundLength });
      }
      if (this.countdownLeft <= 1e-6) this._go();
    } else if (this.state === 'playing') {
      this.world.tick(dt);
      this.alliances.update();
      this._tickBots(dt);
      if (this.state !== 'playing') return;
      const left = this.timeLeft;
      if (!this.frenzy && left <= FRENZY_TIME) {
        this.frenzy = true;
        this.broadcast({ t: 'event', kind: 'frenzy' });
      }
      if (!this.fishForItself && left <= EVERY_FISH_FOR_ITSELF) {
        this.fishForItself = true;
        this.alliances.dissolveAll();
        this.broadcast({ t: 'event', kind: 'fish_for_itself' });
      }
      if (left <= 0) { this._endRound(); return; }
    } else {
      return;
    }

    if (this.tickNo % SNAPSHOT_EVERY === 0) this.broadcastBinary(this.world.snapshot(this.clock));
    if (this.tickNo % SCORES_EVERY === 0) this.broadcast(this.scoresMsg());
  }
}
