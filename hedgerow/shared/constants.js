// Hedgerow: tuning + tables shared by the server and the client. Units are metres and seconds.
// Teams, weapons, the town and the Night Tide monsters are all this game's own inventions.
export const MAX_PLAYERS = 12;
export const NAME_MAX = 16;
export const ROOM_CODE_LENGTH = 4;
export const TICK_RATE = 20;
export const RECONNECT_GRACE = 45;
export const INTERP_MS = 110; // clients draw everyone else this far in the past
export const MAX_REWIND_MS = 450; // lag compensation limit

export const TEAMS = [
  { key: 'kestrels', name: 'Kestrels', color: '#5aa9e6', cloth: 0x4b6584, dark: 0x2f4257 },
  { key: 'foxes', name: 'Foxes', color: '#f08a4b', cloth: 0x8a5a3a, dark: 0x57371f },
];

export const MODES = {
  dm: { name: 'Deathmatch', icon: '🎯', blurb: 'Everyone for themselves. First to the kill limit wins.', scores: [15, 25, 40], score: 25, minutes: 10 },
  tdm: { name: 'Team Deathmatch', icon: '⚔️', blurb: 'Kestrels against Foxes. First team to the kill limit wins.', scores: [30, 50, 75], score: 50, minutes: 10 },
  night: { name: 'Night Tide', icon: '🌊', blurb: 'Co-op. The Drowned climb out of the canal every night. Hold the town together for as long as you can.', scores: [0], score: 0, minutes: 0, coop: true },
  story: { name: 'Upstream', icon: '🔔', blurb: 'Co-op story. Fight up the drowned valley from holdout to holdout and shut the weir before the river takes the town.', scores: [0], score: 0, minutes: 0, coop: true },
};
export const DEFAULT_OPTIONS = { mode: 'tdm', score: 50, difficulty: 'normal' };
export const DIFFICULTY = {
  easy: { name: 'Easy', react: 0.75, spread: 0.085, turn: 4, zhp: 0.75, zdmg: 0.7, zcount: 0.8 },
  normal: { name: 'Normal', react: 0.45, spread: 0.05, turn: 6.5, zhp: 1, zdmg: 1, zcount: 1 },
  hard: { name: 'Hard', react: 0.25, spread: 0.028, turn: 10, zhp: 1.25, zdmg: 1.3, zcount: 1.25 },
};

// ---------------------------------------------------------------- bodies
export const STAND = 0, CROUCH = 1, PRONE = 2;
export const STANCES = [
  { name: 'stand', h: 1.8, eye: 1.64, speed: 4.4, spread: 1 },
  { name: 'crouch', h: 1.25, eye: 1.08, speed: 2.3, spread: 0.72 },
  { name: 'prone', h: 0.62, eye: 0.42, speed: 1.0, spread: 0.5 },
];
export const PLAYER = {
  r: 0.33, sprint: 6.5, jump: 5.2, gravity: 15, step: 0.42, accel: 14, airAccel: 3,
  hp: 100, regenDelay: 5, regen: 28, wade: 0.55,
  lean: 0.5, leanRoll: 0.26, leanDrop: 0.07, leanRate: 7,
  spawnShield: 1.5, respawn: 4.5,
};
/** Marks (pings) for teammates: seconds shown, how many at once, how many come back per second. */
export const MARK = { life: 7, burst: 3, refill: 0.8, range: 140 };
export const MARK_KINDS = { place: 0, foe: 1, drowned: 2, shop: 3, fallen: 4 };
export const MELEE = { dmg: 75, range: 2.1, cooldown: 0.8 };
export const GRENADE = { fuse: 3, throw: 15, up: 3.2, radius: 6.5, dmg: 170, max: 2, cooldown: 1 };

// ---------------------------------------------------------------- weapons
// rate: shots/s · spread: radians hip / ads · zoom: fov divisor in ads
// kick: how far a shot throws the view up, in radians · pull: which way a long burst walks, as a share of kick (+ right)
// near/far: damage falls off linearly from dmg at `near` to dmg * floor at `far`
export const WEAPONS = {
  warden: { name: 'Warden', kind: 'Battle rifle', auto: false, rate: 5.5, dmg: 42, head: 2, mag: 10, reserve: 70, reload: 2.1, spread: [0.04, 0.0025], kick: 0.031, pull: 0.12, near: 35, far: 80, floor: 0.75, zoom: 1.45, adsTime: 0.22, move: 0.97, sound: 'rifle' },
  wasp: { name: 'Wasp', kind: 'Submachine gun', auto: true, rate: 11, dmg: 23, head: 1.5, mag: 32, reserve: 160, reload: 1.9, spread: [0.032, 0.009], kick: 0.0125, pull: 0.3, near: 12, far: 38, floor: 0.5, zoom: 1.25, adsTime: 0.17, move: 1.06, sound: 'smg' },
  anvil: { name: 'Anvil', kind: 'Light machine gun', auto: true, rate: 8.5, dmg: 31, head: 1.5, mag: 75, reserve: 225, reload: 4.2, spread: [0.06, 0.006], kick: 0.0165, pull: -0.28, near: 30, far: 70, floor: 0.7, zoom: 1.35, adsTime: 0.34, move: 0.86, sound: 'lmg' },
  knocker: { name: 'Knocker', kind: 'Pump shotgun', auto: false, rate: 1.35, dmg: 19, pellets: 9, head: 1.25, mag: 6, reserve: 36, reload: 2.6, spread: [0.055, 0.042], kick: 0.075, pull: 0.15, near: 9, far: 26, floor: 0.15, zoom: 1.15, adsTime: 0.2, move: 1, sound: 'shotgun' },
  heron: { name: 'Heron', kind: 'Scoped bolt-action', auto: false, rate: 0.85, dmg: 88, head: 2.5, mag: 5, reserve: 35, reload: 2.9, spread: [0.1, 0.0004], kick: 0.08, pull: 0.12, near: 80, far: 120, floor: 0.9, zoom: 4, adsTime: 0.32, move: 0.94, scope: true, sound: 'sniper' },
  pip: { name: 'Pip', kind: 'Sidearm', auto: false, rate: 6.5, dmg: 27, head: 1.7, mag: 9, reserve: 63, reload: 1.4, spread: [0.028, 0.007], kick: 0.026, pull: -0.12, near: 14, far: 40, floor: 0.5, zoom: 1.2, adsTime: 0.13, move: 1.08, sound: 'pistol' },
};
export const WEAPON_KEYS = Object.keys(WEAPONS);
export const SWAP_TIME = 0.45;

export const CLASSES = [
  { key: 'rifleman', name: 'Rifleman', icon: '🎖️', primary: 'warden', grenades: 2, blurb: 'All-rounder. Two or three taps at any range, and an extra grenade.' },
  { key: 'raider', name: 'Raider', icon: '⚡', primary: 'wasp', grenades: 1, speed: 1.06, blurb: 'Fast on foot and deadly indoors. Struggles across the canal.' },
  { key: 'gunner', name: 'Gunner', icon: '🧱', primary: 'anvil', grenades: 1, hp: 115, blurb: 'Tougher, slower, 75 rounds. Best lying down behind something.' },
  { key: 'breacher', name: 'Breacher', icon: '🚪', primary: 'knocker', grenades: 1, blurb: 'One pump per doorway. Lean, look, knock.' },
  { key: 'marksman', name: 'Marksman', icon: '🔭', primary: 'heron', grenades: 0, blurb: 'Scoped. Own the long streets, fear the stairwell.' },
];

// ---------------------------------------------------------------- Night Tide (co-op)
export const DROWNED = {
  wader: { id: 0, name: 'Wader', hp: 90, speed: 1.7, dmg: 24, rate: 1.1, reach: 1.35, scale: 1, pay: 60 },
  eel: { id: 1, name: 'Eel', hp: 55, speed: 4.9, dmg: 14, rate: 0.7, reach: 1.3, scale: 0.9, pay: 70 },
  barge: { id: 2, name: 'Barge', hp: 620, speed: 1.35, dmg: 55, rate: 1.7, reach: 1.7, scale: 1.3, pay: 250 },
  // Upstream only (server/campaign.js). Each one is there to break a habit: standing in one place (dredger),
  // shooting whatever is nearest (lamplighter), fighting too close (creel).
  lamplighter: { id: 3, name: 'Lamplighter', hp: 190, speed: 1.75, dmg: 20, rate: 1.4, reach: 1.4, scale: 1.05, pay: 160, aura: 7, ward: 0.3, keep: 9 },
  dredger: { id: 4, name: 'Dredger', hp: 230, speed: 1.55, dmg: 28, rate: 1.4, reach: 1.5, scale: 1.12, pay: 160, keep: 11, lob: 4.5 },
  creel: { id: 5, name: 'Creel', hp: 260, speed: 1.5, dmg: 26, rate: 1.3, reach: 1.5, scale: 1.15, pay: 150, brood: 5 },
  elver: { id: 6, name: 'Elver', hp: 16, speed: 5.2, dmg: 7, rate: 0.8, reach: 1.1, scale: 0.55, pay: 15 },
  keeper: { id: 7, name: 'The Keeper', hp: 5200, speed: 2.1, dmg: 45, rate: 1.5, reach: 2.1, scale: 1.55, pay: 1500 },
};
export const DROWNED_KEYS = Object.keys(DROWNED);
export const NIGHT = {
  maxAlive: 24, prep: 12, hitPay: 5, wavePay: 200, startScrap: 300,
  bleedOut: 35, reviveTime: 3, reviveRange: 2, useRange: 2.2, reviveHp: 60, vest: 75, forgeMax: 3, forgeBonus: 0.5,
  bellStun: 7, bellCooldown: 60,
};
/** Upstream. Times in seconds; what comes at each holdout is in server/campaign.js. */
export const STORY = {
  away: 45, // seconds a holdout can stand empty before it is lost
  idle: 40, // seconds a player can stand still before the bots go on without them
  tries: 3, wonPay: 400, quiet: 20, useRange: 2.4, crowd: 5, // this many Drowned inside a holdout halve the work
  slick: { r: 2.3, life: 8, slow: 0.5, dmg: 9, flight: 1.1 },
};
/** What a wave is made of. */
export function waveOf(n, players, diff) {
  const base = (6 + n * 3.2) * (0.6 + players * 0.4) * diff.zcount;
  const count = Math.min(160, Math.round(base));
  const barges = n >= 5 ? Math.floor((n - 3) / 2) : 0;
  const eels = n >= 3 ? Math.round(count * Math.min(0.45, 0.08 * (n - 1))) : 0;
  return { count: count + barges, eels, barges, hp: (1 + (n - 1) * 0.13) * diff.zhp, gap: Math.max(0.35, 1.7 - n * 0.09) };
}
/** Things you can buy. Positions are in map.js (STATIONS). */
export const SHOP = {
  ammo: { name: 'Refill ammo + grenades', icon: '📦', cost: 250 },
  vest: { name: 'Padded vest (+75 armour)', icon: '🦺', cost: 600 },
  forge: { name: 'Forge: +50% weapon damage', icon: '🔨', cost: 1000 }, // x (level + 1)
  bell: { name: 'Ring the bell: stun every Drowned', icon: '🔔', cost: 800 },
  warden: { name: 'Warden battle rifle', icon: '🔫', cost: 500 },
  wasp: { name: 'Wasp submachine gun', icon: '🔫', cost: 700 },
  anvil: { name: 'Anvil machine gun', icon: '🔫', cost: 1300 },
  knocker: { name: 'Knocker shotgun', icon: '🔫', cost: 700 },
  heron: { name: 'Heron scoped rifle', icon: '🔫', cost: 800 },
};

export const BOT_NAMES = ['Biscuit', 'Turnip', 'Marzipan', 'Clogs', 'Pudding', 'Whistler', 'Nettle', 'Buttons', 'Crumpet', 'Bramble', 'Figgy', 'Thimble', 'Moss', 'Pickle', 'Tansy', 'Rook'];

// ---------------------------------------------------------------- shots
/** Deterministic 0..1 noise, so client and server agree on each shot's spread. */
export function noise(a, b, c) {
  let t = (Math.imul(a + 1, 374761393) ^ Math.imul(b + 1, 668265263) ^ Math.imul(c + 1, 1274126177)) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}
export function dirOf(yaw, pitch) {
  const c = Math.cos(pitch);
  return { x: -Math.sin(yaw) * c, y: Math.sin(pitch), z: -Math.cos(yaw) * c };
}
/** Current spread (radians) for a body holding `w`; ads is 0..1. */
export function spreadOf(w, body, ads) {
  let s = w.spread[0] + (w.spread[1] - w.spread[0]) * ads;
  s *= STANCES[body.stance].spread;
  if (body.air) s = s * 2 + 0.02 * (w.pellets ? 0.5 : 1);
  else if (body.moving) s *= 1.35;
  return s;
}
/** Directions of every pellet of shot number `seq`. */
export function shotDirs(w, yaw, pitch, spread, slot, seq) {
  const out = [];
  const n = w.pellets || 1;
  for (let i = 0; i < n; i++) {
    const r = Math.sqrt(noise(slot, seq, i * 2)) * spread, a = noise(slot, seq, i * 2 + 1) * Math.PI * 2;
    out.push(dirOf(yaw + Math.cos(a) * r / Math.max(0.2, Math.cos(pitch)), pitch + Math.sin(a) * r));
  }
  return out;
}
export function falloff(w, d) {
  if (d <= w.near) return 1;
  if (d >= w.far) return w.floor;
  return 1 + (w.floor - 1) * ((d - w.near) / (w.far - w.near));
}
export const angDiff = (a, b) => { const d = (a - b) % (Math.PI * 2); return d > Math.PI ? d - Math.PI * 2 : d < -Math.PI ? d + Math.PI * 2 : d; };
