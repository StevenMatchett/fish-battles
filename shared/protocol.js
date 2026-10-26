// Wire protocol shared by server and client.
//
// Transport: one WebSocket per client at path `/ws`.
// - JSON text frames for everything except world snapshots.
// - Binary frames (ArrayBuffer) for world snapshots, see encodeSnapshot/decodeSnapshot.
//
// Player identity: every player in a room has a `slot` (0..11). The slot is used as
// `ownerIdx` in snapshots and as the player id in every JSON message.
//
// ---------------------------------------------------------------------------------
// Client -> Server (JSON)
//   { t:'join', room?:string, name:string, color:number, hat:string, token?:string }
//        room omitted/empty => server creates a new room. token = reconnect token from a
//        previous 'welcome' (stored in localStorage); if it matches a disconnected player
//        in that room the slot is reclaimed. If the requested color is taken the server
//        assigns the first free one.
//   { t:'input', ax:number, ay:number, dash:boolean }  desired move vector, |a|<=1. ~20Hz
//   { t:'buy', unit:number }                           FISH_TYPE id 1..4
//   { t:'cmd', mode:'follow'|'attack', x?:number, y?:number }  army command
//   { t:'ally_request', to:number }                    slot
//   { t:'ally_respond', from:number, accept:boolean }
//   { t:'ally_leave' }                                 betrayal!
//   { t:'emote', id:number }                           index into EMOTES
//   { t:'start', roundLength:number }                  host only, from lobby
//   { t:'restart' }                                    host only, from 'ended' -> lobby
//   { t:'add_bots', count:number, difficulty:'easy'|'normal'|'hard' }
//        host only, any state. Adds up to `count` server-controlled AI players (capped by
//        free slots). Bots get fun fish-pun names, free colors and random hats.
//   { t:'remove_bot', slot:number }                    host only, any state
//   { t:'ping', ts:number }
//
// Server -> Client (JSON)
//   { t:'welcome', you:number, token:string, room:string }
//   { t:'error', message:string }                      e.g. room full / not found
//   { t:'lobby', room, hostSlot, state:'lobby'|'countdown'|'playing'|'ended',
//       settings:{ roundLength }, players:[{ slot, name, color, hat, connected,
//                  bot:boolean, difficulty?:'easy'|'normal'|'hard' }] }
//       sent to everyone whenever any of this changes
//   { t:'countdown', seconds:number, roundLength:number }
//   { t:'go' }                                         round begins
//   { t:'scores', timeLeft:number, frenzy:boolean,
//       players:[{ slot, food, score, kills, deaths, alive:boolean, respawnIn:number,
//                  army:number, foodEaten:number, allianceId:number|null,
//                  betrayCooldown:number, dashCooldown:number, mode:'follow'|'attack',
//                  bot:boolean }],
//       alliances:[{ id:number, members:number[] }] }  SCORES_RATE Hz while playing
//   { t:'event', kind:EVENT.*, ...data }
//       feeding_time: { duration }
//       cat:          { x, width, warn }      warn = seconds until the paw strikes
//       cat_strike:   { x, width }            the moment of the swipe
//       shark:        { dir: 1|-1, y }        shark fish appears in snapshots
//       bubble_rush:  { duration }
//       golden_flake: { x }
//       frenzy:       {}                       final frenzy started
//       fish_for_itself: {}                    alliances dissolved
//   { t:'feed', killer:number, victim:number, victimType:number, cause?:'cat'|'shark' }
//       killer/victim are slots (NEUTRAL=255 for NPC). Sent for leader kills only.
//   { t:'zone', zone:number, owner:number, prev:number }   zone changed hands
//   { t:'ally_request', from:number }
//   { t:'ally', kind:'formed'|'declined'|'betrayal'|'dissolved'|'expired', a:number, b?:number }
//       formed: a and b allied. betrayal: a left their alliance. declined/expired: b
//       declined a's request.
//   { t:'emote', slot:number, id:number }
//   { t:'toast', message:string }                      personal info/error messages
//   { t:'end', ranking:[{ slot, name, color, score, kills, foodEaten }],
//       awards:[{ title:string, slot:number, value:number|string }] }
//   { t:'pong', ts:number }
//
// ---------------------------------------------------------------------------------
// Binary snapshot (little endian), SNAPSHOT_RATE Hz while countdown/playing:
//   u8  msgType = MSG_SNAPSHOT (1)
//   f32 time            seconds since round start (server clock)
//   u16 fishCount
//     per fish (12 bytes):
//       u16 id
//       u8  ownerIdx    slot, or NEUTRAL (255) for NPCs
//       u8  type        FISH_TYPE
//       i16 x * 100
//       i16 y * 100
//       u8  hpPct       0..100
//       u8  flags       FLAG_*
//       u8  radius * 20
//       u8  reserved (0)
//   u16 foodCount
//     per food (7 bytes): u16 id, u8 kind, i16 x*100, i16 y*100
//   u8  zoneCount
//     per zone (4 bytes): u8 owner, u8 capturer, u8 progress(0..100), u8 contested(0|1)
//       owner = NEUTRAL if unowned. While owner==NEUTRAL `progress` belongs to
//       `capturer`; while owned, progress is the owner's hold strength (decays when an
//       enemy team stands in it alone).

export const MSG_SNAPSHOT = 1;

export const FLAG_FACING_LEFT = 1 << 0;
export const FLAG_DASHING = 1 << 1;
export const FLAG_ATTACKING = 1 << 2; // attacked during the last snapshot interval
export const FLAG_INVULNERABLE = 1 << 3; // spawn protection
export const FLAG_HURT = 1 << 4; // took damage during the last snapshot interval

const FISH_BYTES = 12;
const FOOD_BYTES = 7;
const ZONE_BYTES = 4;

const q = (v) => Math.max(-32768, Math.min(32767, Math.round(v * 100)));

/**
 * @param {number} time
 * @param {{id:number, ownerIdx:number, type:number, x:number, y:number, hpPct:number, flags:number, radius:number}[]} fish
 * @param {{id:number, kind:number, x:number, y:number}[]} food
 * @param {{owner:number, capturer:number, progress:number, contested:boolean}[]} zones
 * @returns {ArrayBuffer}
 */
export function encodeSnapshot(time, fish, food, zones) {
  const size = 1 + 4 + 2 + fish.length * FISH_BYTES + 2 + food.length * FOOD_BYTES + 1 + zones.length * ZONE_BYTES;
  const buf = new ArrayBuffer(size);
  const dv = new DataView(buf);
  let o = 0;
  dv.setUint8(o, MSG_SNAPSHOT); o += 1;
  dv.setFloat32(o, time, true); o += 4;
  dv.setUint16(o, fish.length, true); o += 2;
  for (const f of fish) {
    dv.setUint16(o, f.id & 0xffff, true);
    dv.setUint8(o + 2, f.ownerIdx);
    dv.setUint8(o + 3, f.type);
    dv.setInt16(o + 4, q(f.x), true);
    dv.setInt16(o + 6, q(f.y), true);
    dv.setUint8(o + 8, Math.max(0, Math.min(100, Math.round(f.hpPct))));
    dv.setUint8(o + 9, f.flags & 0xff);
    dv.setUint8(o + 10, Math.max(0, Math.min(255, Math.round(f.radius * 20))));
    dv.setUint8(o + 11, 0);
    o += FISH_BYTES;
  }
  dv.setUint16(o, food.length, true); o += 2;
  for (const p of food) {
    dv.setUint16(o, p.id & 0xffff, true);
    dv.setUint8(o + 2, p.kind);
    dv.setInt16(o + 3, q(p.x), true);
    dv.setInt16(o + 5, q(p.y), true);
    o += FOOD_BYTES;
  }
  dv.setUint8(o, zones.length); o += 1;
  for (const z of zones) {
    dv.setUint8(o, z.owner);
    dv.setUint8(o + 1, z.capturer);
    dv.setUint8(o + 2, Math.max(0, Math.min(100, Math.round(z.progress))));
    dv.setUint8(o + 3, z.contested ? 1 : 0);
    o += ZONE_BYTES;
  }
  return buf;
}

/** @param {ArrayBuffer} buf */
export function decodeSnapshot(buf) {
  const dv = new DataView(buf);
  let o = 0;
  const msgType = dv.getUint8(o); o += 1;
  if (msgType !== MSG_SNAPSHOT) throw new Error('not a snapshot');
  const time = dv.getFloat32(o, true); o += 4;
  const fishCount = dv.getUint16(o, true); o += 2;
  const fish = new Array(fishCount);
  for (let i = 0; i < fishCount; i++) {
    fish[i] = {
      id: dv.getUint16(o, true),
      ownerIdx: dv.getUint8(o + 2),
      type: dv.getUint8(o + 3),
      x: dv.getInt16(o + 4, true) / 100,
      y: dv.getInt16(o + 6, true) / 100,
      hpPct: dv.getUint8(o + 8),
      flags: dv.getUint8(o + 9),
      radius: dv.getUint8(o + 10) / 20,
    };
    o += FISH_BYTES;
  }
  const foodCount = dv.getUint16(o, true); o += 2;
  const food = new Array(foodCount);
  for (let i = 0; i < foodCount; i++) {
    food[i] = {
      id: dv.getUint16(o, true),
      kind: dv.getUint8(o + 2),
      x: dv.getInt16(o + 3, true) / 100,
      y: dv.getInt16(o + 5, true) / 100,
    };
    o += FOOD_BYTES;
  }
  const zoneCount = dv.getUint8(o); o += 1;
  const zones = new Array(zoneCount);
  for (let i = 0; i < zoneCount; i++) {
    zones[i] = {
      owner: dv.getUint8(o),
      capturer: dv.getUint8(o + 1),
      progress: dv.getUint8(o + 2),
      contested: dv.getUint8(o + 3) === 1,
    };
    o += ZONE_BYTES;
  }
  return { time, fish, food, zones };
}
