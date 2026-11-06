// Central client state + a tiny event bus + localStorage prefs.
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
  screen: 'boot', // boot | join | lobby | game
  phase: 'lobby', // server room phase: lobby | playing | gameover
  paused: false, // the lone human at a table of bots stopped the clock
  you: -1,
  room: '',
  hostSlot: -1,
  options: null,
  locVotes: {}, // slot -> location key (lobby vote)
  players: new Map(), // slot -> { slot, name, avatar, connected, bot, seated }
  lobbyAt: 0, // performance.now() when the last 'lobby' message arrived (reconnect countdowns)
  table: null, // last 'table' message
  tableAt: 0, // performance.now() when it arrived
  gameover: null,
  ping: 0,
  connected: false,
};

/** Seconds a disconnected player has left to reconnect (null if they're connected or a bot). */
export function graceLeft(slot) {
  const p = state.players.get(slot);
  if (!p || p.bot || p.connected || p.graceLeft == null) return null;
  return Math.max(0, Math.ceil(p.graceLeft - (performance.now() - state.lobbyAt) / 1000));
}

export const isHost = () => state.you >= 0 && state.you === state.hostSlot;
export const me = () => state.players.get(state.you) || null;
export const playerName = (slot) => state.players.get(slot)?.name ?? 'Someone';
/** You're the only human here (everyone else is a bot) and a game is on: you may pause it. */
export const canPause = () => state.phase === 'playing' && [...state.players.values()].filter((p) => !p.bot).length === 1;
/** Seconds the turn clock has run since the last table update (stopped while paused). */
export const turnElapsed = () => (state.paused ? 0 : (performance.now() - state.tableAt) / 1000);
export const myTurn = () => !!state.table && state.table.phase === 'turn' && state.table.turn === state.you;

/** Slots sitting at the table, in seat order. */
export function seatOrder() {
  if (state.table && state.phase !== 'lobby') return state.table.seats.map((s) => s.slot);
  return [...state.players.values()].filter((p) => p.seated).map((p) => p.slot).sort((a, b) => a - b);
}

const LS = 'thirtyone.';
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
