// Wave plans: which enemies spawn when, bought from a budget that grows with the wave
// number and the team size.
import { ENEMY, ENEMIES, WAVES, WAVE_TUNING, SPAWNS, TANK } from '../shared/constants.js';
import { random, rand, weighted } from './util.js';

const HALF_W = TANK.W / 2;
const SPAWN_BY_KEY = Object.fromEntries(SPAWNS.map((s) => [s.key, s]));
const REGULAR_TYPES = Object.keys(ENEMIES).map(Number).filter((t) => !ENEMIES[t].boss && ENEMIES[t].movement !== 'net');

// Where each enemy type enters the tank.
const SPAWN_OPTIONS = {
  [ENEMY.PIRANHA]: [['left', 4], ['right', 4], ['filter', 1]],
  [ENEMY.ALGAE]: [['surface', 3], ['filter', 2]],
  [ENEMY.CRAB]: [['left', 3], ['right', 3], ['ship', 3]],
  [ENEMY.JELLY]: [['surface', 3], ['filter', 1]],
  [ENEMY.ANGLER]: [['left', 3], ['right', 3], ['ship', 2]],
  [ENEMY.GULPER]: [['left', 2], ['right', 2], ['filter', 2]],
  [ENEMY.SHARK_BOSS]: [['left', 1], ['right', 1]],
  [ENEMY.OCTOPUS_BOSS]: [['right', 2], ['left', 1]],
};

/** Team-size multiplier on the wave budget. */
export function teamMult(players) {
  const n = Math.max(1, players);
  let mult = 1 + WAVES.playerBudgetFactor * (n - 1)
    + WAVE_TUNING.largeTeamFactor * Math.max(0, n - WAVE_TUNING.largeTeamFrom);
  if (n === 1) mult *= WAVE_TUNING.soloBudgetMult;
  return mult;
}

export const budgetFor = (wave, players) => (WAVES.baseBudget + WAVES.budgetPerWave * (wave - 1)) * teamMult(players);

/** Per-enemy pollution multiplier for the team size (<= 1). */
export const pollutionTeamMult = (players) => Math.min(1, teamMult(WAVE_TUNING.pollutionRefPlayers) / teamMult(players));

export const spawnDurationFor = (wave) =>
  WAVES.spawnDuration + Math.min(20, WAVE_TUNING.spawnDurationPerWave * (wave - 1));

export const bossFor = (wave) => {
  if (wave <= 0 || wave % WAVES.bossEvery !== 0) return undefined;
  const appearance = wave / WAVES.bossEvery;
  return { type: WAVES.bossOrder[(appearance - 1) % WAVES.bossOrder.length], appearance };
};

/**
 * @returns {{ entries:{type:number, t:number, spawn:string, hpMult:number, boss?:boolean}[],
 *            boss?:number, duration:number, budget:number }}
 */
export function planWave(wave, players, budgetMult = 1) {
  const budget = budgetFor(wave, players) * budgetMult;
  const duration = spawnDurationFor(wave);
  const entries = [];
  let spend = budget;
  const b = bossFor(wave);
  if (b) {
    const hpMult = (1 + WAVES.bossHpScalePerAppearance * (b.appearance - 1))
      * (1 + WAVE_TUNING.bossPlayerHpFactor * (Math.max(1, players) - 1));
    entries.push({ type: b.type, t: 1.5, hpMult, boss: true });
    spend *= WAVE_TUNING.bossEscortBudget;
  }

  const unlocked = REGULAR_TYPES.filter((t) => ENEMIES[t].unlockWave <= wave);
  const regular = [];
  // Freshly unlocked types are guaranteed to show up.
  for (const t of unlocked) {
    if (ENEMIES[t].unlockWave !== wave) continue;
    for (let i = 0; i < WAVE_TUNING.freshTypeMin && spend >= ENEMIES[t].cost; i++) {
      regular.push(t);
      spend -= ENEMIES[t].cost;
    }
  }
  const w = Math.min(wave, 15);
  // Pick probability ~ share / cost, so `share` is the expected fraction of the budget.
  const weights = unlocked.map((t) => {
    const share = (1 + WAVE_TUNING.newTypeBias * ENEMIES[t].unlockWave * w) * (WAVE_TUNING.typeWeight?.[t] ?? 1);
    return [t, share / ENEMIES[t].cost];
  });
  for (let guard = 0; guard < 500; guard++) {
    const affordable = weights.filter(([t]) => ENEMIES[t].cost <= spend + 1e-9);
    if (!affordable.length) break;
    const t = weighted(affordable);
    regular.push(t);
    spend -= ENEMIES[t].cost;
  }

  // Shuffle, then hand out spawn times over the wave; piranhas come in packs.
  for (let i = regular.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [regular[i], regular[j]] = [regular[j], regular[i]];
  }
  const times = regular.map(() => rand(0.5, duration)).sort((a, c) => a - c);
  let packLeft = 0, packT = 0;
  for (let i = 0; i < regular.length; i++) {
    const type = regular[i];
    let t = times[i];
    if (type === ENEMY.PIRANHA) {
      if (packLeft > 0) { t = packT + rand(0, 0.4); packLeft--; }
      else { packLeft = Math.floor(rand(WAVE_TUNING.packSize[0], WAVE_TUNING.packSize[1] + 1)) - 1; packT = t; }
    }
    entries.push({ type, t, hpMult: 1 });
  }
  for (const e of entries) e.spawn = weighted(SPAWN_OPTIONS[e.type] || [['left', 1], ['right', 1]]);
  entries.sort((a, c) => a.t - c.t);
  return { entries, boss: b ? b.type : undefined, duration, budget };
}

/** Concrete spawn position for an entry (may be just outside the glass). */
export function spawnPoint(spawnKey, type) {
  const s = SPAWN_BY_KEY[spawnKey] || SPAWN_BY_KEY.left;
  const def = ENEMIES[type];
  const r = def.radius;
  const floor = def.movement === 'floor';
  switch (s.key) {
    case 'left':
    case 'right': {
      const side = s.key === 'left' ? -1 : 1;
      const x = side * (HALF_W + r + 0.5);
      return { x, y: floor ? r : rand(s.yMin, s.yMax) };
    }
    case 'surface':
      return { x: rand(s.xMin, s.xMax), y: floor ? r : s.y + r };
    case 'ship':
      return { x: s.x + rand(-2, 2), y: floor ? r : s.y + rand(0, 3) };
    default: // filter
      return { x: s.x + rand(-1.5, 1.5), y: floor ? r : s.y + rand(-1, 1) };
  }
}
