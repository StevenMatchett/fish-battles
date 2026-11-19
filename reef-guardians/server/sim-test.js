// Headless balance test: runs rooms in-process at full speed (no sockets) with buddy bots in
// every seat, and prints how far they get.
//
//   node reef-guardians/server/sim-test.js                     5 seeds, 4 bots, every map
//   node reef-guardians/server/sim-test.js --bots 6 --seeds 10
//   node reef-guardians/server/sim-test.js --map twin --difficulty hard
//   node reef-guardians/server/sim-test.js --waves             per-wave heart / pearls
//   node reef-guardians/server/sim-test.js --quiet             only the summary
//   node reef-guardians/server/sim-test.js --hp 1.5            override the difficulty's enemy HP multiplier (tuning)
import { Room } from './room.js';
import { seedRandom } from './util.js';
import { TICK_RATE, MAP_KEYS, ROLES, FINAL_WAVE, DIFFICULTY } from '../shared/constants.js';

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  if (i < 0) return def;
  const v = args[i + 1];
  return typeof def === 'number' ? (Number.isFinite(Number(v)) ? Number(v) : def) : v ?? def;
};
const flag = (name) => args.includes(`--${name}`);
const SEEDS = opt('seeds', 5);
const FIRST_SEED = opt('seed', 1);
const BOTS = opt('bots', 4);
const DIFF = opt('difficulty', 'normal');
const MAPS = opt('map', '') ? [opt('map', '')] : MAP_KEYS;
const SHOW_WAVES = flag('waves');
if (opt('hp', 0)) DIFFICULTY[DIFF].hp = opt('hp', 0);
const QUIET = flag('quiet');
const DT = 1 / TICK_RATE;
const out = (s = '') => process.stdout.write(`${s}\n`);
const realLog = console.log;

function runOne(map, seed) {
  seedRandom(seed);
  console.log = () => {};
  const room = new Room(`SIM${seed}`, { headless: true });
  room.addBots(BOTS);
  room.options.map = map;
  room.options.difficulty = DIFF;
  room.startGame();
  const g = room.game;
  const waves = [];
  let lastWave = 0;
  let ticks = 0;
  const t0 = performance.now();
  try {
    while (room.phase !== 'gameover' && ticks < TICK_RATE * 60 * 90) {
      room.tick(DT);
      ticks++;
      if (g.wave !== lastWave) {
        lastWave = g.wave;
        waves.push({ wave: g.wave, heart: Math.round(g.heart), towers: g.towers.size, pearls: [...g.seats.values()].map((s) => Math.round(s.pearls)) });
      }
    }
  } finally {
    console.log = realLog;
  }
  const r = room.lastResult || { win: false, wave: g.wave, heart: Math.round(g.heart), time: g.time, seats: [] };
  return { ...r, waves, ms: performance.now() - t0, towers: g.towers.size, peak: g.stats.peakEnemies };
}

const summary = [];
for (const map of MAPS) {
  const res = [];
  for (let s = FIRST_SEED; s < FIRST_SEED + SEEDS; s++) {
    const r = runOne(map, s);
    res.push(r);
    if (!QUIET) {
      const dmg = r.seats.map((x) => `${ROLES[x.role].key}:${Math.round(x.dmg / 1000)}k`).join(' ');
      out(`${map} seed ${s}: ${r.win ? 'WIN ' : 'loss'} wave ${r.wave}/${FINAL_WAVE} heart ${r.heart} towers ${r.towers} peak ${r.peak} enemies, ${Math.round(r.time / 60)} min game, ${Math.round(r.ms)} ms sim  [${dmg}]`);
      if (SHOW_WAVES) for (const w of r.waves) out(`    wave ${w.wave}: heart ${w.heart}, ${w.towers} towers, pearls ${w.pearls.join('/')}`);
    }
  }
  const wins = res.filter((r) => r.win).length;
  const avgWave = res.reduce((a, r) => a + r.wave, 0) / res.length;
  summary.push(`${map}: ${wins}/${res.length} wins, avg wave reached ${avgWave.toFixed(1)}, avg heart left ${(res.reduce((a, r) => a + r.heart, 0) / res.length).toFixed(0)}`);
}
out(`\n${BOTS} bots, ${DIFF}:`);
for (const s of summary) out('  ' + s);
