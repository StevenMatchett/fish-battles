// Headless tests: scoring unit checks, then full bot-only games at every table size and house
// rule, checking invariants every tick (every card accounted for exactly once, lives only go
// down, turns keep moving, the game ends with one survivor).
// Usage: node server/sim-test.js [--seeds N] [--quiet]
import { Room } from './room.js';
import { seedRandom } from './util.js';
import { MAX_PLAYERS, HAND_SIZE } from '../shared/constants.js';
import { evaluate, cardFace } from '../shared/cards.js';

const args = process.argv.slice(2);
const SEEDS = Number(args[args.indexOf('--seeds') + 1]) || 2;
const QUIET = args.includes('--quiet');
let failures = 0;
const fail = (msg) => { failures++; console.error('FAIL:', msg); };
const eq = (a, b, msg) => { if (a !== b) fail(`${msg}: got ${a}, want ${b}`); };

// ------------------------------------------------------------ scoring
// id = suit*13 + (rank-2); suits 0 ♠ 1 ♥ 2 ♦ 3 ♣
const C = (rank, suit) => suit * 13 + (rank - 2);
eq(evaluate([C(14, 0), C(13, 0), C(10, 0)]).total, 31, 'A K 10 same suit = 31');
eq(evaluate([C(14, 0), C(13, 1), C(10, 2)]).total, 11, 'mixed suits: best single card');
eq(evaluate([C(9, 1), C(8, 1), C(14, 3)]).total, 17, '9+8 hearts beats a lone ace');
eq(evaluate([C(5, 2), C(5, 0), C(5, 1)]).total, 30.5, 'three of a kind = 30½');
eq(evaluate([C(5, 2), C(5, 0), C(5, 1)], 30).total, 30, 'three of a kind = 30 (house rule)');
eq(evaluate([C(10, 3), C(13, 3), C(12, 3)]).total, 30, 'three ten-value cards of a suit = 30');
eq(cardFace(52 + 5), 5, 'second deck ids map to the same faces');

// ------------------------------------------------------------ full games
function runGame(players, options, seed) {
  seedRandom(seed);
  const room = new Room('TEST', { headless: true });
  room.addBots(players);
  room.options = { ...room.options, ...options };
  room.startGame();
  let ticks = 0;
  let lastTurn = -1;
  let stuck = 0;
  const reasons = {};
  const lives = new Map();
  let knockerHit = 0;
  while (room.phase === 'playing' && ticks < 400000) {
    room.tick(0.1);
    ticks++;
    const g = room.game;
    if (!g || room.phase !== 'playing') break;
    if (g.phase === 'turn' || g.phase === 'deal') {
      const cards = [...g.stock, ...g.discard, ...g.seats.flatMap((s) => s.hand)];
      if (cards.length !== g.decks * 52 && !g.seats.some((s) => s.left)) { fail(`card count ${cards.length} != ${g.decks * 52}`); break; }
      if (new Set(cards).size !== cards.length) { fail(`duplicate card ids in hand ${g.handNo}`); break; }
      for (const s of g.seats) {
        if (!s.inHand) continue;
        const want = g.turn === g.seatOf(s.slot) && g.step === 'discard' ? HAND_SIZE + 1 : HAND_SIZE;
        if (s.hand.length !== want) { fail(`seat ${s.slot} holds ${s.hand.length} cards (want ${want})`); break; }
      }
    }
    for (const s of g.seats) {
      const prev = lives.get(s.slot) ?? options.lives;
      if (s.lives > prev) fail(`lives went up for ${s.slot}`);
      lives.set(s.slot, s.lives);
    }
    if (g.phase === 'turn') {
      const key = g.turn * 2 + (g.step === 'draw' ? 0 : 1);
      if (key === lastTurn) stuck++; else { stuck = 0; lastTurn = key; }
      if (stuck > 400) { fail(`turn stuck on seat ${g.turn}`); break; }
    }
    if (g.phase === 'showdown' && g.result && !reasons[g.result.hand]) {
      reasons[g.result.hand] = g.result.reason;
      const r = g.result;
      if (r.reason === 'knock' && r.lost[r.knocker] === 2) knockerHit++;
      if (r.reason === 'knock' && r.losers.includes(r.knocker) && r.lost[r.knocker] !== 2) fail('lowest knocker should lose 2');
      if (r.reason === '31' && r.losers.length !== r.reveal.length - r.blitz.length) fail('31: everyone else should lose');
      const low = Math.min(...r.reveal.map((x) => x.total));
      if (r.reason === 'knock' && r.losers.some((sl) => r.reveal.find((x) => x.slot === sl).total !== low)) fail('a non-lowest hand lost');
    }
  }
  const r = room.lastResult;
  if (!r) { fail(`game did not finish (${players}p ${JSON.stringify(options)} seed ${seed})`); return null; }
  const alive = r.standings.filter((s) => !s.out && !s.left);
  if (alive.length > 1) fail(`${alive.length} players still alive at game over`);
  if (!r.winners.length) fail('no winner');
  const counts = {};
  for (const v of Object.values(reasons)) counts[v] = (counts[v] || 0) + 1;
  if (!QUIET) {
    const w = r.standings.filter((s) => r.winners.includes(s.slot)).map((s) => s.name).join(', ');
    console.log(`${String(players).padStart(2)}p ${JSON.stringify(options).padEnd(34)} seed ${seed}: ${String(r.hands).padStart(3)} hands, ${Math.round(r.time / 60)} min  ${JSON.stringify(counts)}  knocker-lowest ${knockerHit}  winner ${w}`);
  }
  return { r, counts };
}

const tallies = {};
for (const players of [2, 3, 5, 8, MAX_PLAYERS]) {
  for (const options of [{ lives: 3, decks: 0, trips: 30.5 }, { lives: 1, decks: 3, trips: 30 }, { lives: 5, decks: 1, trips: 30.5 }]) {
    for (let seed = 1; seed <= SEEDS; seed++) {
      const out = runGame(players, options, seed * 7919 + players);
      if (out) for (const [k, v] of Object.entries(out.counts)) tallies[k] = (tallies[k] || 0) + v;
    }
  }
}
console.log('showdown reasons across all games:', tallies);
// Removing a player mid-hand must not stall the table.
{
  seedRandom(42);
  const room = new Room('LEAV', { headless: true });
  room.addBots(4);
  room.startGame();
  for (let i = 0; i < 60; i++) room.tick(0.1);
  room._removePlayer(room.players[room.game.turnSlot >= 0 ? room.game.turnSlot : 0], 'test-left');
  for (let i = 0; i < 80000 && room.phase === 'playing'; i++) room.tick(0.1);
  if (room.phase === 'playing') fail('game stalled after a player left');
}
// Everyone but one leaving ends the game.
{
  seedRandom(7);
  const room = new Room('SOLO', { headless: true });
  room.addBots(3);
  room.startGame();
  for (let i = 0; i < 40; i++) room.tick(0.1);
  room._removePlayer(room.players[0], 'x');
  room._removePlayer(room.players[1], 'x');
  if (room.phase !== 'gameover') fail('last player left alone should win');
}
seedRandom(null);
if (failures) {
  console.error(`${failures} failure(s)`);
  process.exit(1);
}
console.log('all sim checks passed');
