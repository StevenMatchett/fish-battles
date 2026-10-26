// Integration test for in-process AI bots. One websocket "human" creates a room, fills
// it with bots and passively watches a round.
//
//   PORT=3210 node server/index.js &            (optionally FB_EVENT_INTERVAL=15 FB_EVENT_FIRST_DELAY=8)
//   node server/test-bots.js [ws://localhost:3210/ws] [roundLength=90] [difficulty=normal] [serverPid]
//
// Exits 0 if every check passes. If serverPid is given, reports server CPU usage.
import fs from 'node:fs';
import WebSocket from 'ws';
import { decodeSnapshot } from '../shared/protocol.js';
import { FISH_TYPE, CAT } from '../shared/constants.js';

const URL_ = process.argv[2] || 'ws://localhost:3210/ws';
const ROUND = parseInt(process.argv[3], 10) || 90;
const DIFF = process.argv[4] || 'normal';
const PID = parseInt(process.argv[5], 10) || 0;

const log = (...a) => console.log(`[t+${((Date.now() - T0) / 1000).toFixed(1)}s]`, ...a);
const T0 = Date.now();
const checks = [];
const check = (name, ok, info = '') => { checks.push({ name, ok: !!ok, info }); };

let you = -1, lobby = null, scores = null, snap = null, state = 'lobby', goAt = 0;
let removeSeen = 0;
let firstLobbyWithBots = null, removedSlot = -1, removeDone = false, addMidDone = false, midAddedSlots = [];
const toasts = [], allyMsgs = [], zoneMsgs = [], feeds = [], emotes = {}, events = {};
const moved = new Map(); // slot -> total distance
const lastPos = new Map();
const maxArmy = new Map();
let botRequestsToMe = 0, myRequests = [], myRequestAnswered = null;
let catChecks = { warnedIn: 0, hitAtStrike: 0, events: 0 };
let catPending = null;
let endMsg = null;

function cpuTicks() {
  if (!PID) return 0;
  try { const f = fs.readFileSync(`/proc/${PID}/stat`, 'utf8').split(') ')[1].split(' '); return Number(f[11]) + Number(f[12]); } catch { return 0; }
}
const cpu0 = cpuTicks();
let cpuAtGo = 0;

const ws = new WebSocket(URL_, { perMessageDeflate: false });
ws.binaryType = 'arraybuffer';
const send = (o) => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify(o));
ws.on('open', () => send({ t: 'join', name: 'Tester', color: 0, hat: 'crown' }));
ws.on('error', (e) => { console.error('socket error', e.message); process.exit(2); });

const leaders = () => (snap ? snap.fish.filter((f) => f.type === FISH_TYPE.LEADER) : []);

ws.on('message', (data, isBinary) => {
  if (isBinary) {
    snap = decodeSnapshot(data);
    for (const f of leaders()) {
      const lp = lastPos.get(f.ownerIdx);
      if (lp) { const d = Math.hypot(f.x - lp.x, f.y - lp.y); if (d < 10) moved.set(f.ownerIdx, (moved.get(f.ownerIdx) || 0) + d); }
      lastPos.set(f.ownerIdx, { x: f.x, y: f.y });
    }
    return;
  }
  const m = JSON.parse(data.toString());
  switch (m.t) {
    case 'welcome':
      you = m.you;
      log(`welcome slot=${you} room=${m.room}`);
      send({ t: 'add_bots', count: 11, difficulty: DIFF });
      break;
    case 'lobby':
      lobby = m; state = m.state;
      if (removeDone && !removeSeen && !m.players.some((p) => p.slot === removedSlot)) removeSeen = m.players.length;
      if (!firstLobbyWithBots && m.players.length === 12) {
        firstLobbyWithBots = m;
        log('lobby full:', m.players.map((p) => `${p.slot}:${p.name}${p.bot ? `[bot,${p.difficulty}]` : ''}`).join(', '));
        // Overfill: should be refused with a toast.
        send({ t: 'add_bots', count: 3, difficulty: 'hard' });
        setTimeout(() => send({ t: 'start', roundLength: ROUND }), 500);
      }
      break;
    case 'go':
      goAt = Date.now(); cpuAtGo = cpuTicks(); log('GO');
      setInterval(() => {
        if (!snap || !scores || endMsg) return;
        const z = snap.zones.map((q) => `${q.owner === 255 ? '-' : q.owner}/${q.capturer === 255 ? '-' : q.capturer}:${q.progress}${q.contested ? 'C' : ''}`).join(' ');
        const near = (zx, zy, r) => snap.fish.filter((f) => f.ownerIdx < 12 && Math.hypot(f.x - zx, f.y - zy) < r).length;
        log(`zones [${z}] fish=${snap.fish.length} armies=${scores.players.map((p) => p.army).join(',')} modes=${scores.players.map((p) => p.mode[0]).join('')}`);
      }, 10000);
      // Human proposes alliances to bots at intervals until one answers.
      for (const delay of [8, 14, 20, 26, 32]) {
        setTimeout(() => {
          if (myRequestAnswered || !scores) return;
          const me = scores.players.find((p) => p.slot === you);
          if (me && me.allianceId !== null) return;
          const cands = scores.players.filter((p) => p.bot && p.allianceId === null && p.betrayCooldown <= 0);
          const tgt = cands[Math.floor(Math.random() * cands.length)];
          if (tgt) { myRequests.push({ to: tgt.slot, at: Date.now() }); send({ t: 'ally_request', to: tgt.slot }); log(`human -> ally_request to bot ${tgt.slot}`); }
        }, delay * 1000);
      }
      // Mid-round: remove a bot, then try to add 3 (only 1 slot free).
      setTimeout(() => {
        const b = lobby.players.find((p) => p.bot);
        removedSlot = b.slot; log(`remove_bot slot ${removedSlot} (${b.name})`);
        send({ t: 'remove_bot', slot: removedSlot });
        removeDone = true;
        setTimeout(() => {
          const before = new Set(lobby.players.map((p) => p.slot));
          send({ t: 'add_bots', count: 3, difficulty: 'easy' });
          setTimeout(() => { midAddedSlots = lobby.players.filter((p) => !before.has(p.slot)).map((p) => p.slot); addMidDone = true; log(`mid-round added slots: ${midAddedSlots}`); }, 600);
        }, 1500);
      }, Math.min(40, ROUND * 0.4) * 1000);
      break;
    case 'scores':
      scores = m;
      for (const p of m.players) maxArmy.set(p.slot, Math.max(maxArmy.get(p.slot) || 0, p.army));
      break;
    case 'toast': toasts.push(m.message); log('toast:', m.message); break;
    case 'error': log('ERROR', m.message); break;
    case 'zone': zoneMsgs.push(m); break;
    case 'feed': feeds.push(m); break;
    case 'emote': emotes[m.id] = (emotes[m.id] || 0) + 1; break;
    case 'event':
      events[m.kind] = (events[m.kind] || 0) + 1;
      if (m.kind === 'cat') {
        const inCol = leaders().filter((f) => f.ownerIdx !== you && Math.abs(f.x - m.x) < CAT.width / 2 + 0.5).map((f) => f.ownerIdx);
        catPending = { x: m.x, inCol }; catChecks.events++; catChecks.warnedIn += inCol.length;
      } else if (m.kind === 'cat_strike' && catPending) {
        const still = leaders().filter((f) => catPending.inCol.includes(f.ownerIdx) && Math.abs(f.x - m.x) < CAT.width / 2 + 0.5);
        catChecks.hitAtStrike += still.length; catPending = null;
      }
      break;
    case 'ally_request':
      botRequestsToMe++;
      log(`bot ${m.from} proposed to human -> accepting`);
      setTimeout(() => send({ t: 'ally_respond', from: m.from, accept: true }), 800);
      break;
    case 'ally':
      allyMsgs.push(m);
      log(`ally ${m.kind} a=${m.a}${m.b !== undefined ? ` b=${m.b}` : ''}`);
      if (!myRequestAnswered && (m.kind === 'formed' || m.kind === 'declined')) {
        const r = myRequests.find((q) => (m.a === you && m.b === q.to));
        if (r) myRequestAnswered = { kind: m.kind, ms: Date.now() - r.at };
      }
      break;
    case 'end':
      endMsg = m;
      setTimeout(finish, 300);
      break;
  }
});

function finish() {
  const elapsed = (Date.now() - goAt) / 1000;
  const cpu1 = cpuTicks();
  const L = firstLobbyWithBots;
  const bots = L ? L.players.filter((p) => p.bot) : [];
  check('lobby has 11 bots with bot:true + difficulty', bots.length === 11 && bots.every((p) => p.connected && p.difficulty === DIFF), `${bots.length} bots`);
  check('human flagged bot:false and is host', L && L.players.find((p) => p.slot === you)?.bot === false && L.hostSlot === you);
  check('bot names unique', L && new Set(L.players.map((p) => p.name)).size === L.players.length);
  check('bot colors unique', L && new Set(L.players.map((p) => p.color)).size === L.players.length);
  check('overfill add_bots refused with toast', toasts.some((t) => /full/i.test(t)), toasts.join(' | '));
  check('scores carry bot flag', scores && scores.players.every((p) => typeof p.bot === 'boolean'));
  const botSlots = scores.players.filter((p) => p.bot).map((p) => p.slot);
  const movers = botSlots.filter((s) => (moved.get(s) || 0) > 50);
  check('bots move', movers.length >= botSlots.length - 1, `${movers.length}/${botSlots.length} moved >50u; ` + botSlots.map((s) => `${s}:${Math.round(moved.get(s) || 0)}`).join(' '));
  const eaters = scores.players.filter((p) => p.bot && p.foodEaten > 0);
  check('bots eat', eaters.length >= botSlots.length - 1, scores.players.filter((p) => p.bot).map((p) => `${p.slot}:${p.foodEaten}`).join(' '));
  const buyers = botSlots.filter((s) => (maxArmy.get(s) || 0) > 0);
  check('bots buy units', buyers.length >= botSlots.length - 2, botSlots.map((s) => `${s}:${maxArmy.get(s) || 0}`).join(' '));
  const capturers = new Set(zoneMsgs.filter((z) => z.owner !== 255).map((z) => z.owner));
  check('bots capture zones', capturers.size >= 2, `${zoneMsgs.length} zone msgs, owners ${[...capturers]}`);
  check('bots score points', scores.players.filter((p) => p.bot && p.score > 0).length >= 5, scores.players.map((p) => `${p.slot}:${p.score}`).join(' '));
  const formed = allyMsgs.filter((m) => m.kind === 'formed').length;
  const broke = allyMsgs.filter((m) => m.kind === 'betrayal').length;
  check('alliances formed', formed >= 1, `formed=${formed} betrayal=${broke} declined=${allyMsgs.filter((m) => m.kind === 'declined').length} expired=${allyMsgs.filter((m) => m.kind === 'expired').length} dissolved=${allyMsgs.filter((m) => m.kind === 'dissolved').length}`);
  check('alliances broken (betrayal) [probabilistic]', broke >= 1, `betrayals=${broke}`);
  check('human ally_request answered by a bot in 1-4.5s', myRequestAnswered && myRequestAnswered.ms >= 900 && myRequestAnswered.ms <= 4600, JSON.stringify(myRequestAnswered));
  check('bots proposed to the human (not spammy)', botRequestsToMe >= 1 && botRequestsToMe <= 6, `${botRequestsToMe} proposals`);
  check('bots emote', Object.keys(emotes).length >= 2, JSON.stringify(emotes));
  check('remove_bot mid-round', removeSeen === 11, `removed slot ${removedSlot}, lobby then had ${removeSeen} players`);
  check('mid-round add_bots capped to free slots (1) w/ toast', addMidDone && midAddedSlots.length === 1 && toasts.some((t) => /Only room for 1/.test(t)), `added ${midAddedSlots}`);
  const mid = scores.players.find((p) => midAddedSlots.includes(p.slot));
  check('mid-round bot spawned and plays', mid && (mid.alive || mid.deaths > 0) && (moved.get(mid.slot) || 0) > 20, mid ? `food=${mid.foodEaten} moved=${Math.round(moved.get(mid.slot) || 0)}` : 'missing');
  check('end arrives with awards', endMsg && endMsg.awards.length >= 3 && endMsg.ranking.length === 12, endMsg ? endMsg.awards.map((a) => `${a.title}=${a.slot}(${a.value})`).join(', ') : '');
  if (catChecks.events) console.log(`cat: ${catChecks.events} strikes, ${catChecks.warnedIn} bot leaders under warning, ${catChecks.hitAtStrike} still there at strike`);
  console.log(`events: ${JSON.stringify(events)}; leader kills: ${feeds.length} (${feeds.filter((f) => f.cause).length} by cat/shark)`);
  if (PID) {
    const hz = 100;
    const playCpu = ((cpu1 - cpuAtGo) / hz) / elapsed * 100;
    console.log(`server CPU during round: ${playCpu.toFixed(1)}% of one core over ${elapsed.toFixed(0)}s (total since test start ${((cpu1 - cpu0) / hz).toFixed(1)}s)`);
  }
  if (endMsg) console.log('ranking:', endMsg.ranking.map((r) => `${r.name}=${r.score}`).join(', '));
  let fails = 0;
  for (const c of checks) { if (!c.ok) fails++; console.log(`${c.ok ? 'PASS' : 'FAIL'}  ${c.name}${c.info ? `  -- ${c.info}` : ''}`); }
  console.log(fails ? `${fails} check(s) failed` : 'ALL CHECKS PASSED');
  ws.close();
  setTimeout(() => process.exit(fails ? 1 : 0), 100);
}

setTimeout(() => { console.log('timeout'); finish(); }, (ROUND + 30) * 1000).unref();
