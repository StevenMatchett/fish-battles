// Small helpers shared by the server modules.
import { randomBytes } from 'node:crypto';
import { ROOM_CODE_LENGTH, NAME_MAX } from '../shared/constants.js';

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

// Seedable RNG (the headless sim test seeds it; the live server uses Math.random).
let rng = Math.random;
export const random = () => rng();
/** mulberry32; pass null to restore Math.random. */
export function seedRandom(seed) {
  if (seed == null) { rng = Math.random; return; }
  let a = seed >>> 0;
  rng = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const rand = (a, b) => a + rng() * (b - a);
export const pick = (arr) => arr[Math.floor(rng() * arr.length)];
export const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
// No I, L, O (look like 1 / 0).
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ';
export const ROOM_CODE_RE = new RegExp(`^[A-Z]{${ROOM_CODE_LENGTH}}$`);

export function makeRoomCode(taken) {
  for (let tries = 0; tries < 1000; tries++) {
    let s = '';
    for (let i = 0; i < ROOM_CODE_LENGTH; i++) s += CODE_ALPHABET[Math.floor(Math.random() * CODE_ALPHABET.length)];
    if (!taken(s)) return s;
  }
  throw new Error('could not allocate room code');
}

export const makeToken = () => randomBytes(16).toString('hex');

// Control chars, zero-width / bidi overrides, BOM.
const BAD_CHARS = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g;

export function sanitizeName(raw, slot) {
  let s = typeof raw === 'string' ? raw.slice(0, 200) : '';
  s = s.normalize('NFC').replace(BAD_CHARS, '').replace(/\s+/g, ' ').trim();
  s = Array.from(s).slice(0, NAME_MAX).join('').trim();
  return s || `Player ${slot + 1}`;
}

/** Fisher-Yates on a copy, using the seedable RNG. */
export function shuffled(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
