// Wave composition: scripted early waves that introduce one idea at a time, then a threat
// budget spent on random groups of the unlocked enemy types. Bosses on BOSS_WAVES.
import { ENEMIES, ENEMY, ENEMY_UNLOCK, BOSS_OF_WAVE } from '../shared/constants.js';
import { random, pick } from './util.js';

// [type, count, gap seconds]
const SCRIPT = {
  1: [['grouper', 8, 1.5]],
  2: [['grouper', 6, 1.3], ['sardine', 10, 0.35], ['grouper', 4, 1.2]],
  3: [['grouper', 7, 1.1], ['crab', 4, 2.0], ['sardine', 8, 0.3]],
  4: [['grouper', 8, 1.0], ['crab', 4, 1.8], ['boss', 1, 0], ['sardine', 14, 0.3]],
  5: [['sardine', 12, 0.3], ['jelly', 5, 1.6], ['shrimp', 4, 1.5], ['grouper', 7, 1.0]],
};

const GROUP_PAUSE = 2.0;

/**
 * @param {number} wave
 * @param {number} nPaths
 * @returns {{t:number, type:number, path:number}[]} spawn schedule, sorted by time
 */
export function composeWave(wave, nPaths) {
  let groups = SCRIPT[wave];
  if (!groups) groups = generated(wave);
  const out = [];
  let t = 0;
  let pathIdx = Math.floor(random() * nPaths);
  for (const [name, count, gap] of groups) {
    const type = name === 'boss' ? BOSS_OF_WAVE[wave] : ENEMY[name];
    const path = name === 'boss' ? Math.floor(random() * nPaths) : pathIdx;
    for (let i = 0; i < count; i++) out.push({ t: t + i * gap, type, path });
    t += Math.max(0, count - 1) * gap + GROUP_PAUSE;
    pathIdx = (pathIdx + 1) % nPaths;
  }
  return out.sort((a, b) => a.t - b.t);
}

function generated(wave) {
  const unlocked = Object.entries(ENEMY_UNLOCK).filter(([, w]) => w <= wave).map(([k]) => k);
  const budget = 40 + wave * 10 + wave * wave * 0.4;
  const nGroups = 3 + Math.min(3, Math.floor(wave / 4));
  const groups = [];
  for (let g = 0; g < nGroups; g++) {
    // newer types turn up a bit more often so each wave feels different
    const key = random() < 0.35 ? pick(unlocked.slice(-3)) : pick(unlocked);
    const e = ENEMIES[ENEMY[key]];
    const share = (budget / nGroups) * (0.7 + random() * 0.6);
    const count = Math.max(2, Math.round(share / e.cost));
    const gap = key === 'sardine' ? 0.28 : Math.max(0.45, (1.25 - wave * 0.03) * Math.pow(e.cost / 3, 0.3) / (e.speed / 1.3));
    groups.push([key, count, +gap.toFixed(2)]);
  }
  if (BOSS_OF_WAVE[wave] != null) groups.splice(Math.min(2, groups.length), 0, ['boss', 1, 0]);
  return groups;
}

/** Enemy types in a wave (for the preview banner). */
export const waveTypes = (sched) => [...new Set(sched.map((s) => s.type))];
