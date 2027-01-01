// Fake human players over real WebSockets: the first creates a table, the rest join with the
// code, the host adds server bots and deals; everyone plays (random legal moves) until game
// over. Exits non-zero on protocol problems. Also exercises reconnect-by-token.
// Usage: node thirty-one/server/bots.js [ws://localhost:3000/thirty-one/ws] [humans=2] [serverBots=2] [lives=1]
import { WebSocket } from 'ws';
import { randomAvatar } from '../shared/avatar.js';
import { evaluate } from '../shared/cards.js';

const URL = process.argv[2] || 'ws://localhost:3000/thirty-one/ws';
const HUMANS = Number(process.argv[3] || 2);
const SERVER_BOTS = Number(process.argv[4] || 2);
const LIVES = Number(process.argv[5] || 1);
const MAX_MS = Number(process.env.MAX_RUNTIME_MS || 240000);
let failed = false;
const fail = (m) => { failed = true; console.error('FAIL:', m); };

function client(name, room) {
  return new Promise((resolve) => {
    const ws = new WebSocket(URL);
    const c = { name, ws, you: -1, room: null, token: null, table: null, lobby: null, gameover: null, events: 0, acted: 0, msgs: [] };
    ws.on('open', () => ws.send(JSON.stringify({ t: 'join', name, avatar: randomAvatar(), room })));
    ws.on('message', (data) => {
      const m = JSON.parse(data.toString());
      c.msgs.push(m.t);
      if (m.t === 'welcome') { c.you = m.you; c.room = m.room; c.token = m.token; resolve(c); }
      else if (m.t === 'error') fail(`${name}: server error ${m.message}`);
      else if (m.t === 'lobby') c.lobby = m;
      else if (m.t === 'ev') c.events++;
      else if (m.t === 'gameover') c.gameover = m;
      else if (m.t === 'table') {
        c.table = m;
        watchTurns(c, m);
        const mine = m.seats.find((x) => x.slot === c.you);
        if (mine) c.seenSeated = true;
        if (mine && mine.inHand) c.dealtIn = true;
        const seat = m.seats.find((s) => s.slot === c.you);
        const want = m.phase === 'turn' && m.turn === c.you && m.step === 'discard' ? 4 : 3;
        if (seat && seat.inHand && m.phase !== 'showdown' && (!m.you || m.you.hand.length !== want)) fail(`${name}: in hand but got ${m.you?.hand?.length} cards (want ${want})`);
        if (m.phase !== 'showdown' && m.result) fail('result leaked outside showdown');
        if (m.phase === 'turn' && m.turn === c.you && !c.pending) {
          c.pending = true;
          setTimeout(() => { c.pending = false; act(c); }, 30 + Math.random() * 80);
        }
      }
    });
    ws.on('error', (e) => fail(`${name}: ${e.message}`));
  });
}

/**
 * Everyone dealt into a hand gets a turn before anyone gets a second one, and before the hand ends. The one exception is
 * a 31, which ends the hand on the spot: with one life each, that can be the whole game before the last player's turn.
 */
function watchTurns(c, m) {
  const mine = m.seats.find((s) => s.slot === c.you);
  if (c.watch?.hand !== m.hand) c.watch = { hand: m.hand, whole: m.phase === 'deal' && !!mine?.inHand, turns: new Map(), last: -1 };
  const w = c.watch;
  if (m.phase === 'turn' && m.turn !== w.last) {
    w.last = m.turn;
    w.turns.set(m.turn, (w.turns.get(m.turn) || 0) + 1);
    if (m.turn === c.you) c.turns = (c.turns || 0) + 1;
  }
  if (!w.whole || w.turns.has(c.you)) return;
  if (w.turns.get(m.turn) > 1) { w.whole = false; fail(`${c.name} was passed over in hand ${m.hand}`); }
  if (m.phase === 'showdown' && m.result && m.result.reason !== '31') { w.whole = false; fail(`hand ${m.hand} ended (${m.result.reason}) before ${c.name} had a turn`); }
}

function act(c) {
  const t = c.table;
  if (!t || t.phase !== 'turn' || t.turn !== c.you || c.ws.readyState !== WebSocket.OPEN) return;
  c.acted++;
  const send = (o) => c.ws.send(JSON.stringify(o));
  if (t.step === 'discard') {
    // sometimes try the illegal move (throwing back the card just taken) — the server must refuse
    if (t.you.took != null && Math.random() < 0.3) send({ t: 'discard', hi: t.you.hand.indexOf(t.you.took) });
    const ok = t.you.hand.map((c, i) => i).filter((i) => t.you.hand[i] !== t.you.took);
    return send({ t: 'discard', hi: ok[rnd(ok.length)] });
  }
  const total = evaluate(t.you.hand, t.trips).total;
  if (t.knocker < 0 && (total >= 24 || Math.random() < 0.08)) return send({ t: 'knock' });
  send({ t: 'draw', from: Math.random() < 0.5 ? 'stock' : 'discard' });
}
const rnd = (n) => Math.floor(Math.random() * n);

const timer = setTimeout(() => { fail('timed out before game over'); finish(); }, MAX_MS);

const host = await client('Host Bot', '');
console.log(`table ${host.room}`);
const others = [];
for (let i = 1; i < HUMANS; i++) others.push(await client(`Guest ${i}`, host.room));
const all = [host, ...others];
const hs = (o) => host.ws.send(JSON.stringify(o));
hs({ t: 'add_bots', count: SERVER_BOTS });
hs({ t: 'set_options', lives: LIVES, decks: 0, trips: Math.random() < 0.5 ? 30 : 30.5 });
// everyone votes on the location
const PLACES = ['bar', 'kitchen', 'bbq', 'pirate', 'space', 'cabin', 'casino'];
for (const c of all) if (Math.random() < 0.7) c.ws.send(JSON.stringify({ t: 'vote_location', location: PLACES[Math.floor(Math.random() * PLACES.length)] }));
await new Promise((r) => setTimeout(r, 300));
if (host.lobby?.players.length !== HUMANS + SERVER_BOTS) fail(`lobby has ${host.lobby?.players.length} players`);
// non-host can't start
if (others[0]) others[0].ws.send(JSON.stringify({ t: 'start' }));
await new Promise((r) => setTimeout(r, 200));
if (host.table) fail('a non-host started the game');
hs({ t: 'start' });

// reconnect test: a guest drops mid-game and comes back with its token
if (others[0]) {
  setTimeout(async () => {
    const g = others[0];
    const token = g.token;
    g.watch = null; // it will miss some of this hand
    g.ws.close();
    await new Promise((r) => setTimeout(r, 300));
    const ws = new WebSocket(URL);
    ws.on('open', () => ws.send(JSON.stringify({ t: 'join', name: g.name, avatar: randomAvatar(), room: host.room, token })));
    ws.on('message', (data) => {
      const m = JSON.parse(data.toString());
      if (m.t === 'welcome' && m.you !== g.you) fail('reconnect got a different seat');
      if (m.t === 'table') {
        g.table = m;
        watchTurns(g, m);
        if (m.phase === 'turn' && m.turn === g.you && !g.pending) { g.pending = true; setTimeout(() => { g.pending = false; act(g); }, 50); }
      }
      if (m.t === 'gameover') g.gameover = m;
    });
    g.ws = ws;
    console.log('guest reconnected');
  }, 1500);
}

// a latecomer walks in mid-game: seated at once, dealt in at the next hand with the lowest
// life count at the table (at least 1)
let late = null;
setTimeout(async () => {
  if (host.gameover) return;
  late = await client('Latecomer', host.room);
  all.push(late);
  console.log('latecomer joined mid-game');
}, 2500);

const poll = setInterval(() => { if (all.every((c) => c.gameover)) finish(); }, 200);

function finish() {
  clearInterval(poll);
  clearTimeout(timer);
  const g = host.gameover;
  if (g) {
    const alive = g.standings.filter((s) => !s.out && !s.left);
    if (alive.length > 1) fail(`${alive.length} players alive at game over`);
    if (!g.winners.length) fail('no winner');
    console.log(`game over after ${g.hands} hands: ${g.standings.map((s) => `${s.name} ${s.out ? 'out' : s.lives + '♥'}`).join(', ')}`);
  }
  for (const c of all) if (c.turns && c.acted === 0) fail(`${c.name} had a turn and never acted`);
  if (late) {
    const st = late.gameover?.standings.find((x) => x.slot === late.you);
    if (!late.seenSeated) fail('latecomer was never seated at the table');
    else console.log(`latecomer: seated, dealt in=${late.dealtIn}, acted ${late.acted}x${st ? `, finished ${st.out ? 'out' : st.lives + '♥'}` : ''}`);
  }
  for (const c of all) c.ws.close();
  console.log(failed ? 'FAILED' : 'OK');
  process.exit(failed ? 1 : 0);
}
