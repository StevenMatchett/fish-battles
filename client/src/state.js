// Central client state + a tiny event bus.
import { COLORS, CLASSES, ENEMIES } from '@shared/constants.js';

const listeners = new Map();

export function on(evt, fn) {
  if (!listeners.has(evt)) listeners.set(evt, new Set());
  listeners.get(evt).add(fn);
  return () => listeners.get(evt).delete(fn);
}

export function emit(evt, data) {
  const set = listeners.get(evt);
  if (!set) return;
  for (const fn of [...set]) {
    try {
      fn(data);
    } catch (err) {
      console.error(`[bus] handler for ${evt} failed`, err);
    }
  }
}

export const state = {
  phase: 'boot', // client screen: boot | join | lobby | game | gameover
  serverPhase: 'lobby', // lobby | countdown | wave | intermission | gameover
  you: -1,
  room: '',
  token: '',
  hostSlot: -1,
  players: new Map(), // slot -> { slot, name, color, hat, cls, connected, bot }
  game: null, // last 'state' message
  stats: new Map(), // slot -> per-player entry of the last 'state'
  stateAt: 0, // performance.now() when `game` arrived
  wave: 0,
  bossType: null,
  items: [], // [{id,key,level,x}]
  shop: null, // { round, timeLeft, at, credits, options }
  votes: {}, // slot(string) -> option index
  votesAt: 0,
  votesTimeLeft: 0,
  shopResult: null,
  gameover: null,
  practice: false, // started via Play Solo
  ping: 0,
  mock: false,
  connected: false,
};

export function isHost() {
  return state.you >= 0 && state.you === state.hostSlot;
}

export function playerColorHex(slot) {
  if (slot == null || slot < 0) return '#9aa7b0';
  const p = state.players.get(slot);
  const idx = p ? p.color : slot % COLORS.length;
  return COLORS[idx] ?? '#cccccc';
}

export function playerName(slot) {
  const p = state.players.get(slot);
  return p ? p.name : `Fish ${slot + 1}`;
}

export function playerCls(slot) {
  return state.players.get(slot)?.cls ?? 0;
}

export function classDef(cls) {
  return CLASSES[cls] || CLASSES[0];
}

export function enemyDef(type) {
  return ENEMIES[type] || ENEMIES[0];
}

export function myStats() {
  return state.stats.get(state.you) || null;
}

/** Seconds since the last 'state' message arrived. */
export function stateAge() {
  return (performance.now() - state.stateAt) / 1000;
}

// ---- persistence ----
const LS = 'fishbattles.';
export const prefs = {
  get(key, def) {
    try {
      const v = localStorage.getItem(LS + key);
      return v == null ? def : JSON.parse(v);
    } catch {
      return def;
    }
  },
  set(key, val) {
    try {
      localStorage.setItem(LS + key, JSON.stringify(val));
    } catch {
      /* ignore */
    }
  },
  del(key) {
    try {
      localStorage.removeItem(LS + key);
    } catch {
      /* ignore */
    }
  },
};
