// Headless balance / perf test: runs rooms in-process at full speed (no sockets) with
// server buddy bots only, and prints how far they get.
//
//   node server/sim-test.js                       5 seeds, 4 bots
//   node server/sim-test.js --seeds 10 --bots 2   more seeds, smaller team
//   node server/sim-test.js --waves               per-wave breakdown
//   node server/sim-test.js --perf                12 bots; CPU / memory / snapshot sizes measured from wave 10
//   node server/sim-test.js --perf --start-wave 20 stress: jump straight to a huge wave
//   node server/sim-test.js --difficulty easy    easy | normal | hard (default normal)
//   node server/sim-test.js --quiet              only the summary (win rate, eggs, loss reasons)
//   options: --seed N (first seed), --max-wave N, --start-wave N, --perf-from N
import { Room } from './room.js';
import { HighscoreStore } from './highscores.js';
import { seedRandom } from './util.js';
import { TICK_RATE, CLASSES } from '../shared/constants.js';

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return def;
  const v = Number(args[i + 1]);
  return Number.isFinite(v) ? v : def;
};
const flag = (name) => args.includes(`--${name}`);

const PERF = flag('perf');
const SEEDS = opt('seeds', PERF ? 3 : 5);
const FIRST_SEED = opt('seed', 1);
const BOTS = opt('bots', PERF ? 12 : 4);
const MAX_WAVE = opt('max-wave', 40);
const START_WAVE = opt('start-wave', 1);
const PERF_FROM = opt('perf-from', Math.max(10, START_WAVE));
const SHOW_WAVES = flag('waves');
const QUIET = flag('quiet');
const DIFF = (() => { const i = args.indexOf('--difficulty'); return i >= 0 ? args[i + 1] : 'normal'; })();
const DT = 1 / TICK_RATE;

const out = (s = '') => process.stdout.write(`${s}\n`);
const realLog = console.log;

function runOne(seed) {
  seedRandom(seed);
  console.log = () => {};
  const room = new Room(`SIM${seed}`, { headless: true, highscores: new HighscoreStore(null) });
  room.addBots(BOTS);
  room.difficulty = DIFF;
  room.startGame();
  const game = room.game;
  if (START_WAVE > 1) {
    // Jump ahead: pretend earlier waves happened (types seen, some credits).
    game.credits = 40 + START_WAVE * 35;
    game.begin = () => game.startWave(START_WAVE);
  }
  const perf = { ticks: 0, ms: 0, maxMs: 0, snaps: 0, snapBytes: 0, maxSnap: 0, peakEnemies: 0, peakProj: 0, peakGrime: 0 };
  const t0 = performance.now();
  const maxTicks = TICK_RATE * 60 * 60 * 3; // 3 sim hours safety
  let ticks = 0;
  try {
    while (room.phase !== 'gameover' && ticks < maxTicks) {
      const a = performance.now();
      room.tick(DT);
      const ms = performance.now() - a;
      ticks++;
      const g = room.game;
      if (!g) break;
      if (g.wave > MAX_WAVE) break;
      if (PERF && g.wave >= PERF_FROM && g.phase === 'wave') {
        perf.ticks++; perf.ms += ms; perf.maxMs = Math.max(perf.maxMs, ms);
        perf.peakEnemies = Math.max(perf.peakEnemies, g.enemies.length);
        perf.peakProj = Math.max(perf.peakProj, g.projectiles.length);
        perf.peakGrime = Math.max(perf.peakGrime, g.grime.length);
        if (ticks % 2 === 0) {
          const n = g.snapshot().byteLength;
          perf.snaps++; perf.snapBytes += n; perf.maxSnap = Math.max(perf.maxSnap, n);
        }
      }
    }
  } finally {
    console.log = realLog;
  }
  const wall = performance.now() - t0;
  const res = room.lastResult || {
    wave: game.wave, reason: game.wave > MAX_WAVE ? 'max-wave' : 'timeout', credits: Math.floor(game.credits),
    purchases: [...game.purchases], log: game.log, items: game.items.map((i) => `${i.key}${i.level}`), stats: [],
    time: game.time,
  };
  return { seed, res, wall, perf, room };
}

const team = (room) => room.players.filter(Boolean).map((p) => CLASSES[p.cls].key).join(',');

out(`sim-test: ${SEEDS} seed(s), ${BOTS} bots, difficulty ${DIFF}, start wave ${START_WAVE}, max wave ${MAX_WAVE}`);
const waves = [];
const logs = [];
const results = [];
for (let s = FIRST_SEED; s < FIRST_SEED + SEEDS; s++) {
  const { res, wall, perf, room } = runOne(s);
  waves.push(res.wave);
  logs.push(res.log);
  results.push(res);
  if (QUIET) continue;
  out(`\nseed ${s}: ${res.won ? `WON with ${res.eggsSaved} eggs` : `reached wave ${res.wave} (${res.reason})`} after ${(res.time / 60).toFixed(1)} sim-min, ${wall.toFixed(0)} ms wall`);
  out(`  team: ${team(room)}`);
  out(`  credits left ${res.credits}; bought: ${res.purchases.join(' ') || '-'}`);
  if (res.stats.length) {
    out(`  stats: ${res.stats.map((p) => `${p.name.split(' ')[0]}(${CLASSES[p.cls].key}) k${p.kills} d${p.damage} c${p.cleaned} r${p.revives} ↓${p.downs}`).join(' | ')}`);
  }
  if (SHOW_WAVES) {
    for (const w of res.log) {
      out(`   w${String(w.wave).padStart(2)} nets ${w.nets}/caught ${w.caught}/saved ${w.rescued}/scooped ${w.scooped} eggs-${w.eggsLost} ${String(w.enemies).padStart(3)} foes budget ${String(w.budget).padStart(3)} ${String(w.duration).padStart(3)}s downs ${String(w.downs).padStart(2)} WQ ${w.wqStart}->${w.wqEnd} (min ${w.wqMin}) cr ${w.credits ?? '-'} shop[${w.shop.join(',')}]${w.lost ? ` LOST: ${w.lost}` : ''}`);
      if (flag('detail')) {
        const hurt = Object.entries(w.hurt).sort((x, y) => y[1] - x[1]).map(([k, v]) => `${k}:${Math.round(v)}`).join(' ');
        out(`        hurt{${hurt}} grimePeak ${Math.round(w.grimePeak)} wq-grime ${w.wqGrime.toFixed(1)} wq-poll ${w.wqPollution.toFixed(1)}`);
      }
    }
  }
  if (PERF) {
    const mem = process.memoryUsage();
    out(`  perf (wave ${PERF_FROM}+, ${BOTS} players): avg tick ${(perf.ms / Math.max(1, perf.ticks)).toFixed(3)} ms, max ${perf.maxMs.toFixed(2)} ms over ${perf.ticks} ticks`);
    out(`  => ~${((perf.ms / Math.max(1, perf.ticks)) * TICK_RATE / 10).toFixed(2)}% of one core per room at ${TICK_RATE} Hz (incl. bot AI)`);
    out(`  snapshot avg ${(perf.snapBytes / Math.max(1, perf.snaps)).toFixed(0)} B, max ${perf.maxSnap} B (=> ~${((perf.snapBytes / Math.max(1, perf.snaps)) * 10 / 1024).toFixed(1)} KB/s per client at 10 Hz)`);
    out(`  peaks: enemies ${perf.peakEnemies}, projectiles ${perf.peakProj}, grime ${perf.peakGrime}`);
    out(`  memory: rss ${(mem.rss / 1048576).toFixed(0)} MB, heap ${(mem.heapUsed / 1048576).toFixed(0)} MB`);
  }
}
if (SEEDS > 1 && !QUIET) {
  out('\nper-wave averages over runs that reached the wave (downs / WQ lost / duration / runs lost here):');
  const rows = [];
  for (const log of logs) for (const w of log) {
    const r = rows[w.wave] || (rows[w.wave] = { n: 0, downs: 0, wq: 0, dur: 0, lost: 0 });
    r.n++; r.downs += w.downs; r.wq += w.wqStart - w.wqEnd; r.dur += w.duration; if (w.lost) r.lost++;
  }
  rows.forEach((r, i) => {
    if (r) out(`  w${String(i).padStart(2)}: n=${String(r.n).padStart(2)} downs ${(r.downs / r.n).toFixed(1).padStart(4)}  WQ -${(r.wq / r.n).toFixed(0).padStart(3)}  ${(r.dur / r.n).toFixed(0).padStart(3)}s  lost ${r.lost}`);
  });
}
waves.sort((a, b) => a - b);
const avg = waves.reduce((a, b) => a + b, 0) / waves.length;
out(`\nwaves reached: [${waves.join(', ')}]  avg ${avg.toFixed(1)}  median ${waves[Math.floor(waves.length / 2)]}`);

const wins = results.filter((r) => r.won);
const reasons = {};
for (const r of results) if (!r.won) reasons[r.reason] = (reasons[r.reason] || 0) + 1;
let caught = 0, rescued = 0, scooped = 0, eggsLost = 0;
for (const log of logs) for (const w of log) { caught += w.caught || 0; rescued += w.rescued || 0; scooped += w.scooped || 0; eggsLost += w.eggsLost || 0; }
const eggsInWins = wins.length ? wins.reduce((a, r) => a + r.eggsSaved, 0) / wins.length : 0;
out(`win rate: ${wins.length}/${results.length} (${Math.round((wins.length / results.length) * 100)}%)  avg eggs saved in wins ${eggsInWins.toFixed(1)}  losses ${JSON.stringify(reasons)}`);
out(`nets: ${caught} catches, ${rescued} rescued, ${scooped} scooped (${caught ? Math.round((scooped / caught) * 100) : 0}% scooped); eggs destroyed ${eggsLost} (${(eggsLost / results.length).toFixed(1)}/game)`);
