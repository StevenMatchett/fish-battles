// Central client state + a tiny event bus.
import { COLORS, NEUTRAL, MAX_ALLIANCE, EVERY_FISH_FOR_ITSELF } from '@shared/constants.js';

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
  phase: 'boot', // boot | join | lobby | countdown | playing | ended
  you: -1,
  room: '',
  token: '',
  hostSlot: -1,
  serverState: 'lobby',
  settings: { roundLength: 300 },
  players: new Map(), // slot -> { slot, name, color, hat, connected }
  scores: null, // last scores message
  scoreBySlot: new Map(),
  alliances: [],
  timeLeft: 0,
  timeLeftAt: 0, // performance.now() when timeLeft was received
  frenzy: false,
  ping: 0,
  end: null,
  mock: false,
  connected: false,
};

export function isHost() {
  return state.you >= 0 && state.you === state.hostSlot;
}

export function playerColorHex(slot) {
  if (slot === NEUTRAL || slot == null) return '#9aa7b0';
  const p = state.players.get(slot);
  const idx = p ? p.color : slot % COLORS.length;
  return COLORS[idx] ?? '#cccccc';
}

export function playerName(slot) {
  if (slot === NEUTRAL) return 'The Shark';
  const p = state.players.get(slot);
  return p ? p.name : `Fish ${slot + 1}`;
}

export function myScore() {
  return state.scoreBySlot.get(state.you) || null;
}

export function allianceOf(slot) {
  const s = state.scoreBySlot.get(slot);
  if (!s || s.allianceId == null) return null;
  return state.alliances.find((a) => a.id === s.allianceId) || null;
}

export function areAllies(a, b) {
  if (a === b) return false;
  const sa = state.scoreBySlot.get(a);
  const sb = state.scoreBySlot.get(b);
  return !!(sa && sb && sa.allianceId != null && sa.allianceId === sb.allianceId);
}

/** Estimated seconds left in the round, counting down locally between score updates. */
export function liveTimeLeft() {
  if (state.phase === 'countdown' || !state.scores) return state.settings.roundLength;
  const dt = (performance.now() - state.timeLeftAt) / 1000;
  return Math.max(0, state.timeLeft - dt);
}

/** Can I propose an alliance to `slot`? Returns { ok, reason }. */
export function canPropose(slot) {
  if (slot === state.you) return { ok: false, reason: "That's you!" };
  const p = state.players.get(slot);
  if (!p || !p.connected) return { ok: false, reason: 'Not connected' };
  if (state.phase !== 'playing') return { ok: false, reason: 'Only during a round' };
  if (liveTimeLeft() <= EVERY_FISH_FOR_ITSELF) return { ok: false, reason: 'Every fish for itself!' };
  const me = myScore();
  if (!me) return { ok: false, reason: '' };
  if (me.betrayCooldown > 0) return { ok: false, reason: `Traitor cooldown ${Math.ceil(me.betrayCooldown)}s` };
  if (areAllies(state.you, slot)) return { ok: false, reason: 'Already allies' };
  const mine = allianceOf(state.you);
  const theirs = allianceOf(slot);
  const size = (mine ? mine.members.length : 1) + (theirs ? theirs.members.length : 1);
  if (size > MAX_ALLIANCE) return { ok: false, reason: `Max ${MAX_ALLIANCE} per alliance` };
  return { ok: true, reason: 'Propose alliance' };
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
