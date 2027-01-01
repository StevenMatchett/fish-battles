// Headless test: checks the map and the combat rules, then runs whole bot matches at full speed.
//
//   node hedgerow/server/sim-test.js                        every mode, 3 seeds
//   node hedgerow/server/sim-test.js --mode night --bots 6 --difficulty hard --seeds 10
//   node hedgerow/server/sim-test.js --quiet                only the summary
import assert from 'node:assert/strict';
import { Room } from './room.js';
import { Game } from './game.js';
import { seedRandom } from './util.js';
import { TICK_RATE, MODES, STANCES, PLAYER, CLASSES, WEAPONS } from '../shared/constants.js';
import { SPAWNS, STATIONS, BED_Y } from '../shared/map.js';
import { getNav } from '../shared/nav.js';
import * as maps from '../shared/map.js';
import { makeBody, stepBody, setStance, eyeOf, overlaps, setGates, floorUnder, canSee } from '../shared/physics.js';

const args = process.argv.slice(2);
const opt = (name, def) => {
  const i = args.indexOf(`--${name}`);
  return i < 0 ? def : typeof def === 'number' ? Number(args[i + 1]) || def : args[i + 1] ?? def;
};
const SEEDS = opt('seeds', 3), BOTS = opt('bots', 8), DIFF = opt('difficulty', 'normal'), QUIET = args.includes('--quiet');
const DT = 1 / TICK_RATE;
const out = (s) => process.stdout.write(`${s}\n`);

// ---------------------------------------------------------------- map: everything reachable, both ways
const nav = getNav();
const home = nav.nodeAt(SPAWNS.team[0][0].x, 0, SPAWNS.team[0][0].z);
const check = (what, x, y, z) => {
  assert(!overlaps(x, y + 0.03, z, 1.8), `${what} at ${x},${z} is inside something`);
  const n = nav.nodeAt(x, y, z);
  assert(n >= 0 && nav.reach[n] < 65535, `${what} at ${x},${z} can't get to the west yard`);
  assert(nav.field([n])[home] < 65535, `${what} at ${x},${z} can't be reached`);
};
for (const s of [...SPAWNS.team[0], ...SPAWNS.team[1], ...SPAWNS.dm, ...SPAWNS.night]) check('spawn', s.x, 0, s.z);
for (const s of SPAWNS.tide) check('tide spawn', s.x, BED_Y, s.z);
for (const s of STATIONS) check(`station ${s.key}`, s.x, s.y, s.z);

// ---------------------------------------------------------------- the campaign's map: every place that matters can be walked to and
// from, no water without a way out, and nothing beyond a gate can be reached while it is shut, jumping included
{
  maps.useMap('weir');
  const n2 = getNav(), { STAGES } = maps.MAP, first = STAGES[0].start[0], from = n2.nodeAt(first.x, 0, first.z);
  const ok = (what, s) => {
    assert(!overlaps(s.x, s.y + 0.03, s.z, 1.8), `${what} at ${s.x},${s.z} is inside something`);
    const n = n2.nodeAt(s.x, s.y, s.z);
    assert(n >= 0 && n2.reach[n] < 65535 && n2.field([n])[from] < 65535, `${what} at ${s.x},${s.z} is cut off`);
  };
  setGates(-1);
  for (const s of STAGES) for (const k of ['start', 'guard', 'tide']) s[k].forEach((p) => ok(`${s.key} ${k}`, p));
  for (const s of maps.STATIONS) ok(`station ${s.key}`, s);
  for (let i = 0; i < n2.n; i++) assert(n2.Y[i] > -1 || n2.X[i] < -47 || n2.reach[i] < 65535, `nobody can climb out of the water at ${n2.X[i]},${n2.Z[i]}`);
  for (let k = 0; k < 4; k++) {
    setGates((1 << k) - 1);
    const seen = new Set(), todo = [[first.x, 0, first.z]], far = STAGES[k + 1].device;
    while (todo.length) {
      const [x, y, z] = todo.pop();
      assert(Math.hypot(x - far.x, z - far.z) > 2 || Math.abs(y - far.y) > 1, `${STAGES[k + 1].name} can be reached before ${STAGES[k].name} is won`);
      for (const [dx, dz] of [[0.25, 0], [-0.25, 0], [0, 0.25], [0, -0.25]]) {
        const u = x + dx, w = z + dz, up = [0, 0.42, 0.9].find((q) => !overlaps(u, y + q, w, 1.25) && !overlaps(x, y + q, z, 1.25));
        if (up === undefined) continue;
        const f = floorUnder(u, y + up, w), id = `${u * 4},${Math.round(f * 10)},${w * 4}`;
        if (f < -2 || seen.has(id)) continue;
        seen.add(id); todo.push([u, f, w]);
      }
    }
  }
  setGates(0);
  maps.useMap('town');
}
// Every word of the story has a recording, and no recording is left over.
{
  const { LINES, NOTES, ENDING } = await import('../shared/story.js'), { VOICE } = await import('../client/src/voice_lines.js'), fs = await import('node:fs');
  const ids = [...Object.keys(LINES).flatMap((k) => LINES[k].map((_, i) => `${k}.${i}`)), ...NOTES.map((_, i) => `note.${i}`), ...Object.keys(ENDING).map((k) => `end.${k}`)].sort();
  assert.deepEqual(Object.keys(VOICE).sort(), ids);
  assert.deepEqual(fs.readdirSync(new URL('../client/public/snd/voice', import.meta.url)).sort(), ids.map((k) => `${k}.mp3`).sort());
}
// Changing the controls: a key does one thing, trades places when it is taken, and comes back as it was saved.
{
  const { ACTIONS, Binds } = await import('../client/src/binds.js');
  const b = new Binds(), every = () => Object.values(b.map).flat().filter(Boolean);
  assert.equal(every().length, new Set(every()).size); assert.deepEqual(b.changes(), {});
  assert.equal(b.set('crouch', 0, 'KeyZ'), 'prone'); assert.deepEqual(b.map.prone, ['KeyC', 'KeyX']); assert.equal(b.action('KeyZ'), 'crouch');
  assert.equal(b.set('melee', 1, 'KeyR'), 'reload'); assert.deepEqual(b.map.reload, ['', '']); // nothing to trade
  assert.equal(b.set('swap', 0, 'KeyF'), 'use'); assert.ok(!b.map.use.includes('WheelUp')); // a wheel can't be held to revive
  assert.equal(b.set('prone', 0, 'KeyX'), undefined); assert.deepEqual(b.map.prone, ['KeyX', 'KeyC']); // its own other key
  assert.equal(every().length, new Set(every()).size);
  assert.deepEqual(new Binds(JSON.parse(JSON.stringify(b.changes()))).map, b.map);
  assert.deepEqual(new Binds({ melee: ['KeyW', 7], nonsense: ['KeyP'], fire: ['WheelUp', 'Escape'], use: 'x' }).map.forward, ['', 'ArrowUp']);
  for (const junk of [null, 3, 'x', [], { jump: null }]) assert.deepEqual(new Binds(junk).map, new Binds().map);
  b.reset(); assert.deepEqual(b.changes(), {}); for (const k of Object.keys(ACTIONS)) assert.ok(b.map[k].some(Boolean));
}
// Places a body can squeeze into where the path grid has nothing in sight: whoever stands there can't be reached.
for (const id of ['town', 'weir']) {
  maps.useMap(id);
  setGates(15);
  const nav = getNav(), seen = new Set(), todo = [], lost = [];
  const add = (x, y, z) => {
    if (y > 1.2 || y < -2 || overlaps(x, y + 0.02, z, 1.75)) return;
    const f = floorUnder(x, y + 0.1, z), k = `${Math.round(x * 4)},${Math.round(f * 3)},${Math.round(z * 4)}`;
    if (f < -2 || f > 1.2 || seen.has(k)) return;
    seen.add(k); todo.push([x, f, z]);
  };
  for (let n = 0; n < nav.n; n += 5) if (nav.reach[n] < 65535) add(Math.round(nav.X[n] * 4) / 4, nav.Y[n], Math.round(nav.Z[n] * 4) / 4);
  while (todo.length) {
    const [x, y, z] = todo.pop(), n = nav.nodeAt(x, y, z);
    if (n < 0 || !canSee({ x, y: y + 1.1, z }, { x: nav.X[n], y: nav.Y[n] + 1.1, z: nav.Z[n] })) lost.push(`${x},${z}`);
    for (const [dx, dz] of [[0.25, 0], [-0.25, 0], [0, 0.25], [0, -0.25]]) for (const up of [0.4, 0.9]) add(x + dx, y + up, z + dz);
  }
  assert(lost.length < 4, `${id}: ${lost.length} spots nobody can be followed to, such as ${lost.slice(0, 6).join(' ')}`);
  setGates(0);
}
maps.useMap('town');
// ---------------------------------------------------------------- movement: stances, lean, sprint
{
  const b = makeBody(-34.6, 0, -2, 0);
  const run = (speed, n, lean = 0) => { for (let i = 0; i < n; i++) stepBody(b, { x: 0, z: -1 }, speed, false, lean, DT); };
  run(0, 20);
  assert(b.ground && Math.abs(b.y) < 0.03, 'stands on the ground');
  const upright = eyeOf(b).y;
  setStance(b, 1); run(0, 20);
  const crouched = eyeOf(b).y;
  setStance(b, 2); run(0, 20);
  assert(upright > crouched + 0.4 && crouched > eyeOf(b).y + 0.4, 'three distinct eye heights');
  assert(setStance(b, 0), 'gets back up in the open'); run(0, 20);
  const x0 = b.x;
  run(0, 20, 1);
  assert(Math.abs(eyeOf(b).x - x0 - PLAYER.lean) < 0.02 && b.x === x0, 'E leans the head right without moving the feet');
  run(0, 20, -1);
  assert(eyeOf(b).x < x0 - 0.4, 'Q leans left');
  assert(STANCES[0].speed < PLAYER.sprint);
}
// ---------------------------------------------------------------- the Drowned find you wherever you can stand
{
  const mad = [];
  for (const [x, y, z] of [[-11.83, 0.03, -17.75], [2.69, 0, -5.19]]) { // the first: squeezed against something, once a place of perfect safety
    const g = new Game({ all() {}, to() {}, over() {} }, { mode: 'night', score: 0, difficulty: 'normal' }), p = g.addPlayer(0, { name: 'p', team: 0, cls: 0, bot: false }) || g.players.get(0);
    let hits = 0; g.hurt = () => { hits++; };
    for (let i = 0; i < 70 * TICK_RATE && !hits; i++) { Object.assign(p.body, { x, y, z, vx: 0, vz: 0 }); g.tick(DT); }
    if (!hits) mad.push(`${x},${z}`);
  }
  assert(!mad.length, `the Drowned never reach a player at ${mad.join(' and ')}`);
}
// ---------------------------------------------------------------- shooting: corner peeks, headshots, friendly fire
{
  const duel = (mode) => {
    const g = new Game({ all() {}, to() {}, over() {} }, { mode, score: 5, difficulty: 'normal' });
    const [a, b] = [0, 1].map((s) => g.addPlayer(s, { name: `p${s}`, team: 0, cls: 0, bot: false }));
    for (const p of [a, b]) { p.shield = 0; p.credit = 1; p.ads = true; }
    Object.assign(a.body, { x: -34.6, y: 0, z: 2, yaw: 0, stance: 0 });
    Object.assign(b.body, { x: -34.6, y: 0, z: -3, yaw: Math.PI, stance: 0 });
    return [g, a, b];
  };
  let [g, a, b] = duel('dm');
  g.fire(a, { seq: 1, yaw: 0, pitch: 0 });
  assert.equal(Math.round(b.hp), 100 - WEAPONS.warden.dmg * WEAPONS.warden.head, 'headshot damage');
  [g, a, b] = duel('dm');
  b.body.lean = 1; // facing us, their right is our left
  a.ads = true;
  g.fire(a, { seq: 1, yaw: 0, pitch: 0 });
  assert.equal(b.hp, 100, 'a leaning head moves out of the way');
  g.time = 1; a.credit = 1;
  const e = eyeOf(b.body);
  g.fire(a, { seq: 2, yaw: Math.atan2(-(e.x - a.body.x), 5), pitch: Math.atan2(e.y - 1.64, 5) });
  assert(b.hp < 30, 'and can be hit where it went');
  [g, a, b] = duel('tdm');
  g.fire(a, { seq: 1, yaw: 0, pitch: 0 });
  assert.equal(b.hp, 100, 'no friendly fire');
}
out('map + rules ok');

// ---------------------------------------------------------------- whole matches
const realLog = console.log;
for (const mode of opt('mode', '') ? [opt('mode', '')] : Object.keys(MODES)) {
  const sums = [];
  for (let seed = 1; seed <= SEEDS; seed++) {
    seedRandom(seed);
    console.log = () => {};
    const room = new Room('SIM', { headless: true });
    room.options.mode = mode;
    room.options.score = MODES[mode].score;
    room.options.difficulty = DIFF;
    room.addBots(MODES[mode].coop ? Math.min(4, BOTS) : BOTS);
    if (args.includes('--bots') && MODES[mode].coop) room.addBots(Math.max(1, BOTS - 4));
    room.startGame();
    const n = {};
    room.onEvents = (evs) => { for (const [, e] of evs) n[e.k] = (n[e.k] || 0) + 1; };
    const t0 = performance.now();
    let ticks = 0, worst = 0;
    try {
      while (room.phase === 'playing' && ticks < TICK_RATE * 60 * 30) {
        const t = performance.now();
        room.tick(DT);
        worst = Math.max(worst, performance.now() - t);
        ticks++;
        for (const p of room.game.players.values()) assert(Number.isFinite(p.body.x + p.body.y + p.body.z) && p.body.y > BED_Y - 0.1, 'bodies stay in the world');
      }
    } finally { console.log = realLog; }
    const r = room.lastResult;
    assert(r || mode === 'night', `${mode} seed ${seed} never finished`);
    const ms = (performance.now() - t0) / ticks;
    const mins = ticks / TICK_RATE / 60;
    sums.push({ mins, wave: r?.wave ?? room.game.wave, kills: (r?.players || []).reduce((a, p) => a + p.kills, 0) });
    if (!QUIET) out(`${mode} seed ${seed}: ${mode === 'story' ? `${r.won ? 'won' : 'lost'} at holdout ${r.wave}` : mode === 'night' ? `wave ${sums.at(-1).wave}` : mode === 'tdm' ? r.scores.join('-') : `${r.players[0].kills} kills to win`}, ${mins.toFixed(1)} min, ${ms.toFixed(2)} ms/tick (worst ${worst.toFixed(0)}), shots ${n.shot} booms ${n.boom || 0}  [${(r?.players || []).map((p) => `${CLASSES[p.slot % 5].key.slice(0, 4)} ${p.kills}/${p.deaths}`).join(' ')}]`);
  }
  const avg = (k) => (sums.reduce((a, s) => a + s[k], 0) / sums.length).toFixed(1);
  assert(Number(avg('kills')) > 10, `${mode}: hardly anyone got shot`);
  out(`${mode}: avg ${avg('mins')} min, ${avg('kills')} kills${mode === 'night' ? `, reached wave ${avg('wave')}` : ''} (${DIFF})`);
}
