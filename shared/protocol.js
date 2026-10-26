// Wire protocol for Tank Defenders (co-op). Shared by server and client.
//
// Transport: one WebSocket per client at path `/ws`.
// - JSON text frames for everything except world snapshots.
// - Binary frames (ArrayBuffer) for world snapshots: encodeSnapshot/decodeSnapshot.
//
// Every player in a room has a `slot` (0..11); it is the player id everywhere.
// Bots are players too (bot:true), driven by the server, with no socket.
//
// ---------------------------------------------------------------------------------
// Client -> Server (JSON)
//   { t:'join', room?:string, name:string, color:number, hat:string, cls:number, token?:string }
//        room omitted/empty => create a new room. token = reconnect token from a previous
//        'welcome' (localStorage); reclaims a disconnected slot in that room. Taken color =>
//        first free color is assigned.
//   { t:'input', ax:number, ay:number, dash:boolean }     desired move vector |a|<=1, ~20Hz
//   { t:'ability', x:number, y:number }                    use class ability aimed at world point
//   { t:'set_class', cls:number }                         only in lobby / intermission
//   { t:'set_look', color?:number, hat?:string }          only in lobby
//   { t:'vote', option:number }                           shop vote: index into shop.options
//   { t:'emote', id:number }                              index into EMOTES
//   { t:'start' }                                         host only, lobby -> countdown
//   { t:'restart' }                                       host only, gameover -> lobby
//   { t:'add_bots', count:number }                        host only, any phase but gameover
//   { t:'remove_bot', slot:number }                       host only
//   { t:'ping', ts:number }
//
// Server -> Client (JSON)
//   { t:'welcome', you:number, token:string, room:string }
//   { t:'error', message:string }                         e.g. room full / not found
//   { t:'lobby', room, hostSlot, phase,
//       players:[{ slot, name, color, hat, cls, connected:boolean, bot:boolean }] }
//       sent to everyone whenever any of this changes. phase is one of
//       'lobby'|'countdown'|'wave'|'intermission'|'gameover'.
//   { t:'countdown', seconds:number }                     sent each second (3,2,1)
//   { t:'state', phase, wave:number, waterQuality:number, credits:number,
//       enemiesLeft:number,                               remaining incl. not-yet-spawned
//       bossHp?:number,                                   0..1 when a boss is alive
//       players:[{ slot, downed:boolean, respawnIn:number, hp:number, maxHp:number,
//                  o2:number, abilityCd:number, dashCd:number,
//                  kills:number, damage:number, cleaned:number, revives:number }],
//       buffs:{ damageMult:number, hpMult:number, creditMult:number } }
//       STATE_RATE Hz in every phase after lobby.
//   { t:'wave_start', wave:number, boss?:number, newEnemies:number[] }
//       boss = ENEMY id if a boss wave. newEnemies = enemy types appearing for the first time
//       (client shows "NEW ENEMY" intro cards).
//   { t:'wave_clear', wave:number, bonus:number, interest:number }
//   { t:'shop', round:number, timeLeft:number, credits:number,
//       options:[{ kind:'item', key:string, level:number, cost:number, affordable:boolean }
//               | { kind:'save' }] }
//       start of each vote round. `level` = level after purchase (1 = new item).
//       The 'save' option is always the last one.
//   { t:'votes', timeLeft:number, votes:{ [slot:string]: number } }  on every change + 1Hz
//   { t:'shop_result', option:number, key?:string, level?:number, cost?:number,
//       credits:number, tally:number[] }                 key absent => team saved credits
//   { t:'items', items:[{ id:number, key:string, level:number, x:number }] }
//       full list whenever it changes (and on join). Items sit on the floor at y=0.
//   { t:'event', kind:'cat', x:number, width:number, warn:number }
//   { t:'event', kind:'cat_strike', x:number, width:number }
//   { t:'event', kind:'boss', type:number }               boss entered
//   { t:'event', kind:'ink', x:number, y:number, radius:number, duration:number }
//   { t:'event', kind:'slam', x:number, y:number, radius:number }
//   { t:'event', kind:'ability', slot:number, ability:string, x:number, y:number, tx:number, ty:number }
//       for VFX: everyone sees abilities. (x,y) = caster position, (tx,ty) = aim/end point.
//   { t:'feed', kind:'downed'|'revived'|'respawned'|'boss_killed', slot?:number, by?:number }
//   { t:'emote', slot:number, id:number }
//   { t:'toast', message:string }
//   { t:'gameover', wave:number, reason:'water'|'wipe',
//       stats:[{ slot, name, color, cls, bot, kills, damage, cleaned, revives, downs }],
//       awards:[{ title:string, emoji:string, slot:number, value:number|string }],
//       highscores:[{ wave:number, team:string[], date:string }], rank?:number }
//       rank = 1-based position of this game in highscores (if it made the table)
//   { t:'pong', ts:number }
//
// ---------------------------------------------------------------------------------
// Binary snapshot (little endian), SNAPSHOT_RATE Hz in countdown/wave/intermission:
//   u8  msgType = MSG_SNAPSHOT (1)
//   f32 time            server seconds since game start
//   u8  fishCount
//     per fish (12 bytes): u8 slot, u8 cls, i16 x*100, i16 y*100, u8 hpPct, u8 o2Pct,
//                          u8 flags (FISH_*), u8 revivePct (0..100 progress while downed),
//                          u8 reserved, u8 reserved
//   u16 enemyCount
//     per enemy (10 bytes): u16 id, u8 type, i16 x*100, i16 y*100, u8 hpPct, u8 flags (EN_*),
//                           u8 reserved
//   u16 projCount
//     per projectile (7 bytes): u16 id, u8 kind (PROJ), i16 x*100, i16 y*100
//   u16 grimeCount
//     per grime patch (7 bytes): u16 id, u8 amount (0..100), i16 x*100, i16 y*100
//   u16 pickupCount
//     per pickup (7 bytes): u16 id, u8 kind (PICKUP), i16 x*100, i16 y*100

export const MSG_SNAPSHOT = 1;

// Fish flags
export const FISH_FACING_LEFT = 1 << 0;
export const FISH_DASHING = 1 << 1;
export const FISH_ATTACKING = 1 << 2; // attacked since last snapshot
export const FISH_INVULNERABLE = 1 << 3;
export const FISH_HURT = 1 << 4; // took damage since last snapshot
export const FISH_DOWNED = 1 << 5;
export const FISH_CLEANING = 1 << 6; // scrubbing grime right now
export const FISH_ABILITY = 1 << 7; // ability effect active (puffed / charging)

// Enemy flags
export const EN_FACING_LEFT = 1 << 0;
export const EN_ATTACKING = 1 << 1;
export const EN_HURT = 1 << 2;
export const EN_STUNNED = 1 << 3;
export const EN_SLOWED = 1 << 4;
export const EN_CHARGING = 1 << 5; // boss special move telegraph/active

const FISH_BYTES = 12;
const ENEMY_BYTES = 10;
const SMALL_BYTES = 7;

const q = (v) => Math.max(-32768, Math.min(32767, Math.round(v * 100)));
const u8 = (v) => Math.max(0, Math.min(255, Math.round(v)));
const pct = (v) => Math.max(0, Math.min(100, Math.round(v)));

/**
 * @param {number} time
 * @param {{slot:number, cls:number, x:number, y:number, hpPct:number, o2Pct:number, flags:number, revivePct:number}[]} fish
 * @param {{id:number, type:number, x:number, y:number, hpPct:number, flags:number}[]} enemies
 * @param {{id:number, kind:number, x:number, y:number}[]} projectiles
 * @param {{id:number, amount:number, x:number, y:number}[]} grime
 * @param {{id:number, kind:number, x:number, y:number}[]} pickups
 * @returns {ArrayBuffer}
 */
export function encodeSnapshot(time, fish, enemies, projectiles, grime, pickups) {
  const size = 1 + 4 + 1 + fish.length * FISH_BYTES
    + 2 + enemies.length * ENEMY_BYTES
    + 2 + projectiles.length * SMALL_BYTES
    + 2 + grime.length * SMALL_BYTES
    + 2 + pickups.length * SMALL_BYTES;
  const buf = new ArrayBuffer(size);
  const dv = new DataView(buf);
  let o = 0;
  dv.setUint8(o, MSG_SNAPSHOT); o += 1;
  dv.setFloat32(o, time, true); o += 4;
  dv.setUint8(o, fish.length); o += 1;
  for (const f of fish) {
    dv.setUint8(o, f.slot);
    dv.setUint8(o + 1, f.cls);
    dv.setInt16(o + 2, q(f.x), true);
    dv.setInt16(o + 4, q(f.y), true);
    dv.setUint8(o + 6, pct(f.hpPct));
    dv.setUint8(o + 7, pct(f.o2Pct));
    dv.setUint8(o + 8, f.flags & 0xff);
    dv.setUint8(o + 9, pct(f.revivePct || 0));
    o += FISH_BYTES;
  }
  dv.setUint16(o, enemies.length, true); o += 2;
  for (const e of enemies) {
    dv.setUint16(o, e.id & 0xffff, true);
    dv.setUint8(o + 2, e.type);
    dv.setInt16(o + 3, q(e.x), true);
    dv.setInt16(o + 5, q(e.y), true);
    dv.setUint8(o + 7, pct(e.hpPct));
    dv.setUint8(o + 8, e.flags & 0xff);
    o += ENEMY_BYTES;
  }
  o = writeSmall(dv, o, projectiles, 'kind');
  o = writeSmall(dv, o, grime, 'amount');
  o = writeSmall(dv, o, pickups, 'kind');
  return buf;
}

function writeSmall(dv, o, list, field) {
  dv.setUint16(o, list.length, true); o += 2;
  for (const p of list) {
    dv.setUint16(o, p.id & 0xffff, true);
    dv.setUint8(o + 2, field === 'amount' ? pct(p.amount) : u8(p[field]));
    dv.setInt16(o + 3, q(p.x), true);
    dv.setInt16(o + 5, q(p.y), true);
    o += SMALL_BYTES;
  }
  return o;
}

function readSmall(dv, o, field) {
  const n = dv.getUint16(o, true); o += 2;
  const list = new Array(n);
  for (let i = 0; i < n; i++) {
    list[i] = {
      id: dv.getUint16(o, true),
      [field]: dv.getUint8(o + 2),
      x: dv.getInt16(o + 3, true) / 100,
      y: dv.getInt16(o + 5, true) / 100,
    };
    o += SMALL_BYTES;
  }
  return [list, o];
}

/** @param {ArrayBuffer} buf */
export function decodeSnapshot(buf) {
  const dv = new DataView(buf);
  let o = 0;
  if (dv.getUint8(o) !== MSG_SNAPSHOT) throw new Error('not a snapshot');
  o += 1;
  const time = dv.getFloat32(o, true); o += 4;
  const fishCount = dv.getUint8(o); o += 1;
  const fish = new Array(fishCount);
  for (let i = 0; i < fishCount; i++) {
    fish[i] = {
      slot: dv.getUint8(o),
      cls: dv.getUint8(o + 1),
      x: dv.getInt16(o + 2, true) / 100,
      y: dv.getInt16(o + 4, true) / 100,
      hpPct: dv.getUint8(o + 6),
      o2Pct: dv.getUint8(o + 7),
      flags: dv.getUint8(o + 8),
      revivePct: dv.getUint8(o + 9),
    };
    o += FISH_BYTES;
  }
  const enemyCount = dv.getUint16(o, true); o += 2;
  const enemies = new Array(enemyCount);
  for (let i = 0; i < enemyCount; i++) {
    enemies[i] = {
      id: dv.getUint16(o, true),
      type: dv.getUint8(o + 2),
      x: dv.getInt16(o + 3, true) / 100,
      y: dv.getInt16(o + 5, true) / 100,
      hpPct: dv.getUint8(o + 7),
      flags: dv.getUint8(o + 8),
    };
    o += ENEMY_BYTES;
  }
  let projectiles, grime, pickups;
  [projectiles, o] = readSmall(dv, o, 'kind');
  [grime, o] = readSmall(dv, o, 'amount');
  [pickups, o] = readSmall(dv, o, 'kind');
  return { time, fish, enemies, projectiles, grime, pickups };
}
