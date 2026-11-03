// Headless tests: scoring unit checks, then full bot-only games at every table size and house
// rule, checking invariants every tick (every card accounted for exactly once, lives only go
// down, turns keep moving, the game ends with one survivor).
// Usage: node server/sim-test.js [--seeds N] [--quiet]
import { Room } from './room.js';
import { seedRandom } from './util.js';
import { MAX_PLAYERS, HAND_SIZE, RECONNECT_GRACE } from '../shared/constants.js';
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

// ------------------------------------------------------------ late joiners & disconnects
const fakeWs = () => ({ readyState: 1, send() {}, close() {} });
// Joining lives: the lowest at the table, but at least 1.
{
  seedRandom(11);
  const room = new Room('LIVE', { headless: true });
  room.addBots(4);
  room.options.lives = 3;
  room.startGame();
  const g = room.game;
  g.seats[0].lives = 2;
  g.seats[1].lives = 1;
  eq(g.joinLives(), 1, 'join with the lowest lives at the table');
  g.seats[1].lives = 0; // never happens in play (0 lives = out), but the floor holds
  eq(g.joinLives(), 1, 'never join with fewer than 1 life');
  g.seats[1].out = true; // someone out
  g.seats[0].lives = 3; g.seats[2].lives = 2; g.seats[3].lives = 3;
  eq(g.joinLives(), 2, 'players who are out don\'t count');
}
// Hands stay secret until you're out: then you see every hand still in play, and only then.
{
  seedRandom(21);
  const room = new Room('PEEK', { headless: true });
  room.addBots(5);
  room.options.lives = 1;
  room.startGame();
  let sawOut = false;
  for (let i = 0; i < 60000 && room.phase === 'playing'; i++) {
    room.tick(0.1);
    const g = room.game;
    if (!g || room.phase !== 'playing') break;
    for (const s of g.seats) {
      const view = g.stateFor(s.slot);
      if (!s.out) {
        if (view.peek) fail(`seat ${s.slot} is still playing but can see other hands`);
        continue;
      }
      sawOut = true;
      const want = g.seats.filter((q) => q.inHand);
      eq(view.peek.length, want.length, 'an eliminated player sees every hand in play');
      for (const p of view.peek) eq(p.hand.join(), g.seat(p.slot).hand.join(), `peek at seat ${p.slot} shows their real hand`);
    }
  }
  if (!sawOut) fail('peek test: nobody was ever eliminated');
  const g = new Room('PEEK2', { headless: true });
  g.addBots(3);
  g.startGame();
  const w = g.join(fakeWs(), { name: 'Latecomer', avatar: {} });
  if (g.game.stateFor(w.player.slot).peek) fail('a player waiting to be dealt in must not see hands');
  if (g.game.stateFor(-1).peek) fail('someone at the bar must not see hands');
}
// A late joiner sits down at once and is dealt in at the next hand with joinLives().
{
  seedRandom(12);
  const room = new Room('LATE', { headless: true });
  room.addBots(3);
  room.options.lives = 3;
  room.startGame();
  for (let i = 0; i < 4000 && !(room.game.result && room.game.phase === 'showdown'); i++) room.tick(0.1); // after a hand's losses
  const handBefore = room.game.handNo;
  const r = room.join(fakeWs(), { name: 'Latecomer', avatar: {} });
  const slot = r.player.slot;
  const seat = room.game.seat(slot);
  if (!seat || !seat.joining || seat.inHand) fail('late joiner should be seated and waiting for the next hand');
  if (!room.lobbyMsg().players.find((p) => p.slot === slot).seated) fail('late joiner should show as seated');
  let want = null;
  for (let i = 0; i < 2000 && room.game.handNo === handBefore; i++) {
    want = room.game.joinLives();
    room.tick(0.1);
  }
  const s2 = room.game.seat(slot);
  if (!s2 || s2.joining || !s2.inHand) fail('late joiner should be dealt in at the next hand');
  else eq(s2.lives, want, 'late joiner lives');
  // a bot added mid-game is seated the same way
  room.addBots(1);
  const bot = room.players.find((p) => p && p.bot && !room.game.seat(p.slot)?.inHand && room.game.seat(p.slot)?.joining);
  if (!bot) fail('a bot added mid-game should be waiting for the next hand');
}
// Disconnect: their turn waits (no auto-play), then after the grace period they're removed and play goes on.
{
  seedRandom(13);
  const room = new Room('GONE', { headless: true });
  const human = room.join(fakeWs(), { name: 'Flaky', avatar: {} }).player;
  room.addBots(3);
  room.startGame();
  for (let i = 0; i < 3000 && room.game.turnSlot !== human.slot; i++) room.tick(0.1);
  if (room.game.turnSlot !== human.slot) fail('never reached the human\'s turn');
  room.onDisconnect(human, human.ws);
  const t0 = room.clockMs;
  let held = 0;
  while (room.players[human.slot] && room.clockMs - t0 < (RECONNECT_GRACE + 5) * 1000) {
    room.tick(0.1);
    if (room.players[human.slot] && room.game.turnSlot === human.slot) held = room.clockMs - t0;
  }
  if (room.players[human.slot]) fail('disconnected player should be removed after the grace period');
  if (held < (RECONNECT_GRACE - 1) * 1000) fail(`their turn should wait ~${RECONNECT_GRACE}s, waited ${(held / 1000).toFixed(1)}s`);
  const removedAt = (room.clockMs - t0) / 1000;
  if (removedAt > RECONNECT_GRACE + 1.5) fail(`removed after ${removedAt}s (grace ${RECONNECT_GRACE}s)`);
  const turnBefore = room.game.turnSlot;
  for (let i = 0; i < 100; i++) room.tick(0.1);
  if (room.phase === 'playing' && room.game.phase === 'turn' && room.game.turnSlot === human.slot) fail('turn still on a removed player');
  if (turnBefore === human.slot) fail('turn should move on after removal');
}
// Reconnecting within the grace period keeps the seat and the turn.
{
  seedRandom(14);
  const room = new Room('BACK', { headless: true });
  const human = room.join(fakeWs(), { name: 'Wifi', avatar: {} }).player;
  room.addBots(2);
  room.startGame();
  for (let i = 0; i < 3000 && room.game.turnSlot !== human.slot; i++) room.tick(0.1);
  room.onDisconnect(human, human.ws);
  for (let i = 0; i < 150; i++) room.tick(0.1); // 15 s away
  const r = room.join(fakeWs(), { name: 'Wifi', avatar: {}, token: human.token });
  if (r.player !== human) fail('reconnect with token should reclaim the seat');
  if (room.game.turnSlot !== human.slot) fail('reconnected player should still have their turn');
}
// Location voting: most votes wins, ties keep the current spot, bots don't vote, leaving drops your vote.
{
  seedRandom(15);
  const room = new Room('VOTE', { headless: true });
  const a = room.join(fakeWs(), { name: 'A', avatar: {} }).player;
  const b = room.join(fakeWs(), { name: 'B', avatar: {} }).player;
  room.addBots(2);
  const bot = room.players.find((p) => p && p.bot);
  eq(room.options.location, 'lounge', 'everyone starts in the lounge');
  room.handle(a, { t: 'vote_location', location: 'lounge' });
  eq(room.options.location, 'lounge', 'the lounge itself can\'t be voted for');
  room.handle(a, { t: 'vote_location', location: 'kitchen' });
  eq(room.options.location, 'kitchen', 'one vote and nobody else voted: kitchen');
  room.handle(b, { t: 'vote_location', location: 'bar' });
  eq(room.options.location, 'kitchen', '1-1 tie keeps the current location');
  room.handle(bot, { t: 'vote_location', location: 'bar' });
  eq(room.options.location, 'kitchen', 'bots can\'t vote');
  const c = room.join(fakeWs(), { name: 'C', avatar: {} }).player;
  room.handle(c, { t: 'vote_location', location: 'bar' });
  eq(room.options.location, 'bar', '2-1 for the bar');
  room._removePlayer(c, 'left');
  room._removePlayer(b, 'left');
  eq(room.options.location, 'kitchen', 'votes leave with their voters');
  room.handle(a, { t: 'set_options', location: 'bar' });
  eq(room.options.location, 'kitchen', 'the host can\'t override the vote via set_options');
  room.handle(a, { t: 'vote_location', location: 'bar' });
  eq(room.options.location, 'bar', 'a lone human just picks');
}
// Dealing from the lounge (nobody voted) goes somewhere random, never the lounge.
{
  seedRandom(16);
  const room = new Room('LNGE', { headless: true });
  room.addBots(3);
  room.startGame();
  if (room.options.location === 'lounge' || !room.options.location) fail('dealing from the lounge should pick a real location');
}
seedRandom(null);
if (failures) {
  console.error(`${failures} failure(s)`);
  process.exit(1);
}
console.log('all sim checks passed');
