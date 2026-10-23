// Small helpers shared by the server modules.
import { randomBytes } from 'node:crypto';
import { TANK, ROOM_CODE_LENGTH } from '../shared/constants.js';

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const rand = (a, b) => a + Math.random() * (b - a);
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const isNum = (v) => typeof v === 'number' && Number.isFinite(v);
export const round1 = (v) => Math.round(v * 10) / 10;

/** Remove elements failing `keep` in place (order preserved). */
export function filterInPlace(arr, keep) {
  let j = 0;
  for (let i = 0; i < arr.length; i++) {
    const v = arr[i];
    if (keep(v)) arr[j++] = v;
  }
  arr.length = j;
  return arr;
}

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

const NAME_MAX = 16;
// Control chars, zero-width / bidi overrides, BOM.
const BAD_CHARS = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2060-\u206f\ufeff]/g;

export function sanitizeName(raw, slot) {
  let s = typeof raw === 'string' ? raw.slice(0, 200) : '';
  s = s.normalize('NFC').replace(BAD_CHARS, '').replace(/\s+/g, ' ').trim();
  s = Array.from(s).slice(0, NAME_MAX).join('').trim();
  return s || `Fish ${slot + 1}`;
}

/**
 * Uniform grid over the tank (with a margin for off-screen sharks). Rebuilt every
 * tick; query() returns candidates from overlapping cells (caller checks distance).
 */
export class SpatialGrid {
  constructor(cell = 6, margin = 12) {
    this.cell = cell;
    this.minX = -TANK.W / 2 - margin;
    this.minY = -margin;
    this.cols = Math.ceil((TANK.W + margin * 2) / cell);
    this.rows = Math.ceil((TANK.H + margin * 2) / cell);
    this.cells = Array.from({ length: this.cols * this.rows }, () => []);
  }
  clear() {
    for (const c of this.cells) c.length = 0;
  }
  _cx(x) {
    return clamp(Math.floor((x - this.minX) / this.cell), 0, this.cols - 1);
  }
  _cy(y) {
    return clamp(Math.floor((y - this.minY) / this.cell), 0, this.rows - 1);
  }
  insert(o) {
    this.cells[this._cy(o.y) * this.cols + this._cx(o.x)].push(o);
  }
  query(x, y, r, out) {
    out.length = 0;
    const x0 = this._cx(x - r), x1 = this._cx(x + r);
    const y0 = this._cy(y - r), y1 = this._cy(y + r);
    for (let cy = y0; cy <= y1; cy++) {
      const row = cy * this.cols;
      for (let cx = x0; cx <= x1; cx++) {
        const c = this.cells[row + cx];
        for (let i = 0; i < c.length; i++) out.push(c[i]);
      }
    }
    return out;
  }
}
