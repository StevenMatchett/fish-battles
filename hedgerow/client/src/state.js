// Central client state + a tiny event bus + localStorage prefs.
import { DEFAULT_OPTIONS, MODES } from '@shared/constants.js';

const listeners = new Map();
export function on(evt, fn) {
  if (!listeners.has(evt)) listeners.set(evt, new Set());
  listeners.get(evt).add(fn);
}
export function emit(evt, data) {
  for (const fn of listeners.get(evt) || []) {
    try { fn(data); } catch (err) { console.error(`[bus] handler for ${evt} failed`, err); }
  }
}

export const state = {
  screen: 'join', // join | lobby | game | over
  phase: 'lobby',
  paused: false,
  you: -1,
  room: '',
  hostSlot: -1,
  options: { ...DEFAULT_OPTIONS },
  players: new Map(), // slot -> { slot, name, cls, team, connected, bot }
  snap: null, // latest snapshot
  me: null, // latest private state
  gameover: null,
  ping: 0,
  connected: false,
};
export const isHost = () => state.you >= 0 && state.you === state.hostSlot;
export const myInfo = () => state.players.get(state.you) || null;
export const nameOf = (slot) => state.players.get(slot)?.name ?? 'Someone';
export const canPause = () => [...state.players.values()].filter((p) => !p.bot).length === 1;
/** Everyone against the Drowned. */
export const isCoop = () => !!MODES[state.options.mode]?.coop;
export const isStory = () => state.options.mode === 'story';
export const isMate = (slot) => slot === state.you || isCoop()
  || (state.options.mode === 'tdm' && state.players.get(slot)?.team === myInfo()?.team);

const LS = 'hedgerow.';
export const prefs = {
  get(key, def) {
    try { const v = localStorage.getItem(LS + key); return v == null ? def : JSON.parse(v); } catch { return def; }
  },
  set(key, val) { try { localStorage.setItem(LS + key, JSON.stringify(val)); } catch { /* ignore */ } },
  del(key) { try { localStorage.removeItem(LS + key); } catch { /* ignore */ } },
};
export const settings = {
  sens: 1, touchSens: 1, adsSens: 0.75, fov: 75, volume: 0.7, voice: 1, invert: false, toggleAds: false, toggleLean: false, shadows: true, quality: 'auto', aimBlur: true, perf: false, killcam: true,
  ...prefs.get('settings', {}),
};
export const saveSettings = () => prefs.set('settings', settings);
