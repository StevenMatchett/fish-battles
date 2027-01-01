// The client: connection, first-person controller (stances, lean, sprint, aim), prediction of your own
// body and shots, interpolation of everyone else, and the render loop.
import * as THREE from 'three';
import {
  STAND, CROUCH, PRONE, STANCES, PLAYER, WEAPONS, WEAPON_KEYS, CLASSES, SWAP_TIME, INTERP_MS, NIGHT, SHOP, TEAMS, MODES, GRENADE, MELEE, STORY,
  shotDirs, spreadOf, angDiff,
} from '@shared/constants.js';
import { STATIONS, MAP, WATER_Y } from '@shared/map.js';
import { makeBody, stepBody, setStance, eyeOf, rayWorld, rayHit, rayBody, canSee, inWater, tooDeep, setGates } from '@shared/physics.js';
import { state, on, prefs, settings, nameOf, isMate, isCoop, isStory, myInfo, canPause } from './state.js';
import { elsewhere, travel, errand } from './travel.js';
import { createConnection, send } from './net.js';
import { Menus } from './ui/menu.js';
import { binds } from './ui/keys.js';
import { Hud } from './ui/hud.js';
import { h } from './ui/dom.js';
import { hush, listen, sfx, speak, unlock } from './audio.js';
import { World } from './scene/world.js'; // before other scene modules: installs the shared lighting model
import { Post } from './scene/post.js';
import { Quality } from './scene/post_quality.js';
import { ready, startSize, textureSize } from './scene/assets.js';
import { MOON_DIR, SUN_DIR } from './scene/light_const.js';
import { watchShaders } from './scene/lite.js';
import { People, afloat } from './scene/people.js';
import { KillCam } from './killcam.js';
import { ViewModel } from './scene/viewmodel.js';
import { Fx } from './scene/fx.js';
import { warm } from './scene/warm.js';
import { perf } from './ui/perf.js';
import { TouchPads, touch } from './ui/touch.js';

const $ = (id) => document.getElementById(id);
const canvas = $('game');
// Anti-aliasing, tone mapping and pixel ratio all happen in scene/post.js.
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, depth: false, powerPreference: 'high-performance' });
watchShaders(renderer, (text) => $('toasts').append(h('div', {}, text)));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.autoClear = false;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(settings.fov, 1, 0.06, 220);
camera.rotation.order = 'YXZ';
// graphics quality: menu setting, or ?gfx=low|medium|high for testing
const quality = new Quality(renderer, new URLSearchParams(location.search).get('gfx') || settings.quality);
startSize(quality.p.tex); // models wait for this before they finish loading
await ready();
const world = new World(scene, renderer);
const people = new People(scene);
const vm = new ViewModel();
const fx = new Fx(scene);
const post = new Post(renderer, scene, camera);
let gfx = settings.quality;
function applyQuality() { post.setQuality(quality.p); world.setQuality(quality.p); return textureSize(quality.p.tex); }
await applyQuality(); // before the first draw, so no texture is uploaded twice
await warm({ scene, camera, world, people, vm, fx, post }).catch((e) => console.error('warm-up failed', e)); // the game still runs, with hitches
const hud = new Hud($('hud'));
hud.onClass = (i) => { if (!me.alive && !me.down) { sfx('click'); menus.pickClass(i); } };

// ---------------------------------------------------------------- my own body and hands
const me = {
  body: makeBody(), corr: -1, alive: false, ads: 0, adsOn: false, lean: 0, sprint: false, camY: 0, roll: 0,
  guns: [], cur: 0, fireAt: 0, swapT: 0, reloadT: 0, meleeT: 0, nadeT: 0, seq: Math.floor(Math.random() * 1e6), recoil: 0, recoilX: 0, push: 0, pushX: 0, burst: 0, jolt: 0, joltV: 0, joltX: 0, sentAt: 0, step: 0, lastShot: -1e9, shake: 0, blockFire: false,
};
const keys = new Set();
const mouse = { dx: 0, dy: 0, fire: false, aim: false };
let clock = null; // server ms = performance.now() - clock
let snaps = [];
const film = new KillCam();
const locked = () => document.pointerLockElement === canvas;
const playing = () => state.screen === 'game' && !state.paused && !menus.open;
const serverNow = () => performance.now() - (clock ?? 0);

function toast(message) {
  const d = h('div', {}, message);
  $('toasts').append(d);
  setTimeout(() => d.remove(), 2600);
}

// ---------------------------------------------------------------- connection + rooms
let pending = null; // what to do after joining: { solo?: mode, created: a room of your own }
const net = {
  send,
  join(o) {
    unlock();
    if (o.solo && elsewhere(o.solo) && travel(o.solo, o)) return;
    pending = { solo: o.solo, created: !o.room };
    prefs.del('session');
    connect({ t: 'join', name: o.name, cls: o.cls, room: o.room });
  },
  leave() {
    send({ t: 'leave' });
    prefs.del('session');
    history.replaceState(null, '', import.meta.env.BASE_URL);
    conn.wantOpen = false;
    toJoin();
  },
  resume() { grab(); },
};
const menus = new Menus($('screens'), net);
const conn = createConnection();
function connect(msg) {
  if (conn.isOpen()) send(msg); else { conn.send(msg); conn.connect(); }
}
function toJoin(error = '') {
  hush();
  state.screen = 'join';
  state.gameover = null;
  state.you = -1;
  leaveMatch();
  menus.join(error);
}
on('net:open', () => {
  // a dropped connection picks its seat back up
  const s = prefs.get('session', null);
  if (state.you >= 0 && s) send({ t: 'join', name: prefs.get('name', ''), room: s.room, token: s.token });
  if (state.you >= 0 && s && state.screen === 'lobby') send({ t: 'set_name', name: prefs.get('name', '') }); // renamed while it was down
});
on('net:close', () => { if (!conn.wantOpen && state.screen !== 'join') toJoin(); });

on('net:msg', (m) => {
  switch (m.t) {
    case 'welcome':
      state.you = m.you;
      state.room = m.room;
      prefs.set('session', { room: m.room, token: m.token });
      history.replaceState(null, '', `${import.meta.env.BASE_URL}?room=${m.room}`);
      if (pending?.created) send({ t: 'set_options', ...menus.lastMatch(pending.solo) });
      if (pending?.solo) {
        send({ t: 'add_bots', count: MODES[pending.solo].coop ? 3 : 7 });
        send({ t: 'start' });
        grab();
      }
      pending = null;
      break;
    case 'error':
      prefs.del('session');
      conn.wantOpen = false;
      conn.ws?.close();
      toJoin(m.message);
      break;
    case 'toast': toast(m.message); break;
    case 'lobby': onLobby(m); break;
    case 's': onSnap(m); break;
    case 'gameover':
      cutBack();
      state.gameover = m;
      state.screen = 'over';
      if (locked()) document.exitPointerLock();
      $('hud').classList.add('hidden');
      menus.over(m);
      if (m.mode === 'story') speak(`end.${m.won ? 'won' : 'lost'}`); else hush();
      break;
    default: break;
  }
});

function onLobby(m) {
  const was = state.phase;
  Object.assign(state, { hostSlot: m.hostSlot, options: m.options, phase: m.phase, paused: m.paused });
  state.players = new Map(m.players.map((p) => [p.slot, p]));
  if (m.phase === 'lobby') {
    state.gameover = null;
    state.screen = 'lobby';
    leaveMatch();
    menus.lobby();
  } else if (m.phase === 'playing' && (state.screen !== 'game' || was !== 'playing')) enterMatch();
}

function enterMatch() {
  if (elsewhere(state.options.mode) && travel(state.options.mode)) return; // the other map: back in a moment
  state.screen = 'game';
  state.gameover = null;
  snaps = [];
  clock = null;
  film.clear(); people.clear(); fx.clear(); hud.reset();
  const night = isCoop();
  setGates(0); world.weir?.reset(); lastMask = 0;
  world.setNight(night);
  vm.setNight(night);
  vm.setEnvironment?.(scene.environment, scene.environmentIntensity);
  vm.setSun(vm.sun.color, vm.sun.intensity, new THREE.Vector3(...(night ? MOON_DIR : SUN_DIR)));
  const t = myInfo()?.team ?? 0;
  sleeve(state.you);
  $('hud').classList.remove('hidden');
  menus.hide();
  hud.say(MODES[state.options.mode].name, isStory() ? 'Go up to the weir. Shut it.' : night ? 'Stay together. Revive the fallen. Spend your scrap.' : state.options.mode === 'tdm' ? `You fight for the ${TEAMS[t].name}` : `First to ${state.options.score} kills`);
  grab();
}
const sleeve = (slot) => vm.setSleeve(state.options.mode === 'tdm' ? TEAMS[state.players.get(slot)?.team ?? 0].cloth : 0x5d6b52);
/** From the kill cam back to the present. */
function cutBack() {
  if (!film.stop()) return;
  people.cut(false, state.you);
  sleeve(state.you);
  vm.melee = vm.toss = 0;
  hud.film('');
}
function leaveMatch() {
  film.clear();
  hud.film('');
  if (locked()) document.exitPointerLock();
  $('hud').classList.add('hidden');
  people.clear(); fx.clear();
  snaps = [];
  me.alive = false;
  world.setNight(false);
}

// ---------------------------------------------------------------- snapshots
const P = (a) => ({ slot: a[0], x: a[1], y: a[2], z: a[3], yaw: a[4], pitch: a[5], stance: a[6], lean: a[7], alive: !!(a[8] & 1), down: !!(a[8] & 2), ads: !!(a[8] & 4), sprint: !!(a[8] & 8), air: !!(a[8] & 16), reload: !!(a[8] & 32), shield: !!(a[8] & 64), gun: a[9], hp: a[14] });
const Z = (a) => ({ id: a[0], kind: a[1], x: a[2], y: a[3], z: a[4], yaw: a[5], hp: a[6], still: !!(a[7] & 1), ward: !!(a[7] & 2) });
let lastMask = 0; // which gates of the campaign stand open

function onSnap(m) {
  if (state.screen !== 'game') return;
  const now = performance.now(), off = now - m.ts;
  if (clock === null || Math.abs(off - clock) > 400) { clock = off; snaps = []; } else clock += (off - clock) * (off < clock ? 0.2 : 0.02); // follow the quickest packets
  snaps.push({ ts: m.ts, p: new Map(m.p.map((a) => [a[0], P(a)])), z: new Map((m.z || []).map((a) => [a[0], Z(a)])) });
  while (snaps.length > 30) snaps.shift();
  state.snap = m;
  state.me = m.me;
  film.record({ ...snaps.at(-1), g: m.g }, m.ev || []);
  if (!film.on) fx.setNades(m.g);
  if (m.c && m.c[4] !== lastMask) { setGates(m.c[4]); if (m.c[4]) sfx('gate'); lastMask = m.c[4]; }
  if (m.me) syncSelf(m.me);
  for (const e of m.ev || []) onEvent(e);
}

function syncSelf(s) {
  if (me.alive && !s.al) { me.ads = 0; me.adsOn = false; }
  me.alive = s.al && !s.dn;
  me.down = s.dn;
  const quiet = performance.now() - me.lastShot > 350;
  me.guns = s.gu.map(([key, ammo, reserve], i) => ({ key, reserve, ammo: quiet || me.guns[i]?.key !== key ? ammo : me.guns[i].ammo }));
  if (me.swapT <= 0 || s.gu[me.cur] === undefined) me.cur = s.cur;
  if (quiet) me.reloadT = s.rl;
}

/** What others see and hear of a fight, live or in the kill cam. `eyes`: whose view this is. */
function show(e, eyes) {
  const mine = e.s === eyes, wet = isCoop();
  if (e.k === 'boom') {
    fx.boom(e.x, e.y, e.z);
    sfx('boom', { x: e.x, z: e.z }, undefined, 110);
    if (!film.on) me.shake = Math.min(1.5, me.shake + Math.max(0, 1.2 - Math.hypot(e.x - me.body.x, e.z - me.body.z) / 16));
    return;
  }
  if (e.k !== 'shot') {
    if (mine && !film.on) return; // your own hands moved when you pressed the key
    const r = people.soldiers.get(e.s);
    if (mine) { if (e.k === 'melee') vm.melee = 1; else if (e.k === 'throw') vm.toss = 1; } else if (!r) return; else if (e.k !== 'reload') r.swing = 1;
    const gun = drawn.p.find((p) => p.slot === e.s)?.gun;
    sfx(e.k, mine ? camera.position : r.root.position, e.k === 'reload' ? WEAPON_KEYS[gun] : undefined, e.k === 'reload' ? 14 : 20);
    return;
  }
  if (mine && !film.on) { // predicted already, all but the blood
    for (const p of e.e) if (p[3] === 2) fx.impact(p, 2, null, wet);
    return;
  }
  const w = WEAPONS[WEAPON_KEYS[e.w]], from = new THREE.Vector3(...e.o);
  if (mine) {
    const a = film.clip.eye?.aim ?? 0;
    from.set(0.12 * (1 - a), -0.1 * (1 - a) - 0.03, -0.7).applyQuaternion(camera.quaternion).add(camera.position);
    vm.fire();
    fx.glow(from, 9);
  } else {
    if (!people.muzzle(e.s, from)) from.y -= 0.12;
    fx.flash(from);
    const r = people.soldiers.get(e.s);
    if (r) r.kick = 1;
  }
  for (const p of e.e) {
    fx.tracer(from, p);
    let n = null;
    if (p[3] === 1) { const dx = p[0] - e.o[0], dy = p[1] - e.o[1], dz = p[2] - e.o[2], d = Math.hypot(dx, dy, dz) || 1; rayWorld(e.o[0], e.o[1], e.o[2], dx / d, dy / d, dz / d, d + 0.3); n = { x: rayHit.nx, y: rayHit.ny, z: rayHit.nz }; }
    fx.impact(p, p[3], n, wet);
  }
  if (mine) sfx('shot', null, w.sound); else sfx('shot', { x: e.o[0], z: e.o[2] }, w.sound, 95);
  if (!film.on && !isMate(e.s)) hud.pings.set(e.s, performance.now());
}

function onEvent(e) {
  const mine = e.s === state.you;
  switch (e.k) {
    case 'spawn':
      cutBack(); film.stop();
      me.body = makeBody(e.x, e.y, e.z, e.yaw);
      Object.assign(me, { corr: e.corr, alive: true, down: false, ads: 0, adsOn: false, lean: 0, cur: 0, swapT: 0.2, reloadT: 0, camY: e.y, recoil: 0, recoilX: 0, push: 0, pushX: 0, burst: 0, jolt: 0, joltV: 0, fireAt: 0, lastShot: -1e9 });
      hud.killedBy = '';
      break;
    case 'corr':
      Object.assign(me.body, { x: e.x, y: e.y, z: e.z, vx: 0, vz: 0 });
      me.corr = e.corr;
      break;
    case 'shot': case 'boom': case 'melee': case 'throw': case 'reload': if (!film.on) show(e, state.you); break;
    case 'hit': hud.hit(e.head, e.kill); sfx(e.kill ? 'kill' : e.head ? 'head' : 'hit'); break;
    case 'hurt': {
      sfx('hurt');
      me.shake = Math.min(1, me.shake + e.d / 60);
      if (e.x || e.z) hud.damage(-angDiff(Math.atan2(-(e.x - me.body.x), -(e.z - me.body.z)), me.body.yaw));
      break;
    }
    case 'kill':
      hud.kill(e);
      if (e.v === state.you && e.s >= 0 && !mine && settings.killcam) film.start(e.s);
      if (mine && e.v !== state.you) hud.say('', `You got ${nameOf(e.v)}${e.head ? ' with a headshot' : ''}`);
      break;
    case 'swipe': { const r = people.drowned.get(e.id); if (r) { r.swing = 1; sfx('groan', r.root.position, undefined, 26); } break; }
    case 'zdie': fx.puff(e.x, e.y + 1, e.z, 16, 0x5f8f6c, 3, 0.08, 0.7); sfx('splat', { x: e.x, z: e.z }, undefined, 40); break;
    case 'wave': hud.say(`Night ${e.n}`, `${e.count} Drowned are climbing out of the canal`); sfx('wave'); break;
    case 'clear': hud.say('The tide goes out', `Night ${e.n} survived. +${NIGHT.wavePay} scrap`); sfx('clear'); break;
    case 'bell': { const b = STATIONS.find((s) => s.key === 'bell'); fx.ring(b.x, 0.6, b.z, !isStory()); fx.ring(b.x, 1.6, b.z); sfx('bell'); hud.note(h('div', {}, `${nameOf(e.s)} rang the bell`)); break; }
    case 'mark': sfx('mark', null, hud.mark(e)); break;
    case 'down': hud.note(h('div', {}, h('b', {}, nameOf(e.s)), ' is down')); if (mine) sfx('hurt'); break;
    case 'up': hud.note(h('div', {}, h('b', {}, nameOf(e.s)), ' is back up')); if (mine) { sfx('clear'); setStance(me.body, CROUCH); } break;
    case 'bought': sfx('buy'); toast(SHOP[e.key].name); break;
    // ---- the campaign (server/campaign.js)
    case 'say': hud.story.say(e.id); break;
    case 'work': sfx(['winch', 'line', 'bell', 'pump', 'winch'][e.i]); if (e.i === 2) fx.ring(-8.5, 0.6, -18); break;
    case 'won': hud.say(e.i === 4 ? 'The weir is shut' : `${MAP.STAGES[e.i].name} is yours`, e.i === 4 ? '' : 'The way on is open. Catch your breath and spend your scrap.'); sfx('clear'); break;
    case 'shut': sfx('shut'); break;
    case 'surge': sfx('wave'); hud.say('', 'More of them are coming'); break;
    case 'keeper': hud.say('The Keeper', 'She does not want it shut'); sfx('wave'); me.shake = 1; break;
    case 'sink': fx.splash(e.x, e.z, 5); sfx('toll'); hud.say('', 'She has gone under. Put out the lamps.'); break;
    case 'toll': fx.ring(e.x, 0.6, e.z, false); sfx('toll'); me.shake = Math.min(1.5, me.shake + 0.5); break;
    case 'fallen': sfx('clear'); hud.say('The Keeper has fallen', 'One wheel left'); break;
    case 'lob': world.weir?.lob(e.a, e.b); sfx('lob', { x: e.a[0], z: e.a[2] }, undefined, 40); setTimeout(() => { if (e.b[1] < WATER_Y) fx.splash(e.b[0], e.b[2], 1.6); else fx.puff(e.b[0], e.b[1] + 0.15, e.b[2], 18, 0x2a2218, 3.4, 0.09, 0.6); sfx('splat', { x: e.b[0], z: e.b[2] }, undefined, 34); }, STORY.slick.flight * 1000); break;
    case 'retry': hud.say('They have it back', `${e.left} ${e.left === 1 ? 'try' : 'tries'} left`); sfx('wave'); break;
    case 'ebb': sfx('clear'); break;
    default: break;
  }
}

/** Everyone else, INTERP_MS in the past. */
function interpolate(t, snaps) {
  if (!snaps.length) return { p: [], z: [] };
  let i = snaps.length - 1;
  while (i > 0 && snaps[i].ts > t) i--;
  const a = snaps[i], b = snaps[Math.min(i + 1, snaps.length - 1)];
  const k = b.ts > a.ts ? Math.max(0, Math.min(1, (t - a.ts) / (b.ts - a.ts))) : 1;
  const mix = (u, v) => {
    if (!u || (v.alive !== undefined && u.alive !== v.alive) || Math.hypot(u.x - v.x, u.z - v.z) > 4) return v; // respawned: no gliding across town
    return { ...v, x: u.x + (v.x - u.x) * k, y: u.y + (v.y - u.y) * k, z: u.z + (v.z - u.z) * k, yaw: u.yaw + angDiff(v.yaw, u.yaw) * k, pitch: u.pitch === undefined ? 0 : u.pitch + (v.pitch - u.pitch) * k, lean: u.lean === undefined ? 0 : u.lean + (v.lean - u.lean) * k };
  };
  return { p: [...b.p.values()].map((v) => mix(a.p.get(v.slot), v)), z: [...b.z.values()].map((v) => mix(a.z.get(v.id), v)) };
}

// ---------------------------------------------------------------- input
function grab() {
  if (state.screen !== 'game') return;
  menus.hide();
  if (state.paused) send({ t: 'pause', on: false });
  if (touch.on) { fullscreen(); return; } // nothing to grab
  // refused (no click yet, or too soon after Esc): the next click on the game grabs the mouse
  try { canvas.requestPointerLock?.()?.catch?.(() => {}); } catch { /* same */ }
}
/** Phones: hide the address bar and lie on one side, where the browser allows it. */
async function fullscreen() {
  try {
    if (!document.fullscreenElement) await document.documentElement.requestFullscreen?.({ navigationUI: 'hide' });
    await screen.orientation?.lock?.('landscape');
  } catch { /* iPhones, and tablets that may stand either way */ }
}
function openMenu() { releaseAll(); menus.pause(); if (canPause()) send({ t: 'pause', on: true }); }
canvas.addEventListener('mousedown', (e) => {
  unlock();
  if (!locked()) { grab(); return; }
  e.preventDefault();
  codeDown(`Mouse${e.button}`);
});
window.addEventListener('mouseup', (e) => { if (e.button > 2 && state.screen === 'game') e.preventDefault(); codeUp(`Mouse${e.button}`); }); // the side buttons would leave the page
window.addEventListener('contextmenu', (e) => { if (state.screen === 'game') e.preventDefault(); });
window.addEventListener('mousemove', (e) => { if (locked() && Math.abs(e.movementX) < 400 && Math.abs(e.movementY) < 400) { mouse.dx += e.movementX; mouse.dy += e.movementY; } });
let wheelAt = 0;
window.addEventListener('wheel', (e) => {
  const d = e.deltaY || e.deltaX, now = performance.now(); // with Shift held some browsers turn it sideways
  if (!playing() || !locked() || !d || now - wheelAt < 110) return; // one notch can come as a burst
  wheelAt = now;
  const a = binds.action(d < 0 ? 'WheelUp' : 'WheelDown');
  if (a) { press(a); taps.add(a); }
}, { passive: true });
document.addEventListener('pointerlockchange', () => {
  if (locked()) return;
  releaseAll();
  if (state.screen === 'game' && !menus.open) openMenu();
});
// a phone put away or a call coming in
document.addEventListener('visibilitychange', () => { if (document.hidden && touch.on && state.screen === 'game' && !menus.open) openMenu(); });
window.addEventListener('blur', releaseAll);
function releaseAll() { pads.release(); keys.clear(); codes.clear(); taps.clear(); hud.scoreboard(false); mouse.fire = mouse.aim = false; if (me.reviving) { me.reviving = false; send({ t: 'revive', on: false }); } }

window.addEventListener('keydown', (e) => {
  if (state.screen !== 'game' || e.target instanceof HTMLInputElement) return;
  if (menus.open === 'pause') { if (e.code === 'Escape' && !e.repeat) grab(); return; }
  if (e.code === 'Escape' && !locked()) { openMenu(); return; }
  if (e.ctrlKey || e.metaKey) return;
  if (binds.action(e.code) || ['Tab', 'Space', 'Quote', 'Slash', 'AltLeft'].includes(e.code)) e.preventDefault();
  if (!e.repeat) codeDown(e.code);
});
const codes = new Map(); // keys and buttons held down -> what each one is doing
const taps = new Set(); // turned on the wheel: let go again after the next frame
function codeDown(code) {
  const n = Number(code.replace('Digit', ''));
  if (!me.alive && n >= 1 && n <= CLASSES.length) { if (!me.down) { sfx('click'); menus.pickClass(n - 1); } return; }
  const a = binds.action(code);
  if (!a) return;
  codes.set(code, a);
  press(a);
}
function codeUp(code) {
  const a = codes.get(code);
  codes.delete(code);
  if (a && ![...codes.values()].includes(a)) release(a); // its other key may still be down
}
/** An action begins: from a key, the mouse, the wheel or a touch button. Names are in binds.js. */
function press(act) {
  keys.add(act);
  if (act === 'board') hud.scoreboard(true);
  if (act === 'mark') mark();
  if (act === 'fire') { mouse.fire = true; me.trigger = true; }
  if (act === 'aim') { if (settings.toggleAds) me.adsOn = !me.adsOn; else mouse.aim = true; }
  if (act === 'jump' && film.on) { keys.delete('jump'); cutBack(); return; }
  if (!me.alive) return;
  const b = me.body;
  switch (act) {
    case 'crouch': setStance(b, b.stance === CROUCH ? STAND : CROUCH); break;
    case 'prone':
      if (b.stance !== PRONE && tooDeep(b.y)) hud.say('', 'Too deep to lie down');
      setStance(b, b.stance === PRONE ? STAND : PRONE) || setStance(b, CROUCH);
      break;
    case 'jump': if (b.stance !== STAND) { setStance(b, STAND) || setStance(b, CROUCH); keys.delete('jump'); } break;
    case 'leanL': if (settings.toggleLean) me.lean = me.lean < 0 ? 0 : -1; break;
    case 'leanR': if (settings.toggleLean) me.lean = me.lean > 0 ? 0 : 1; break;
    case 'reload': reload(); break;
    case 'melee': if (me.meleeT <= 0) { me.meleeT = MELEE.cooldown; me.reloadT = 0; vm.melee = 1; sfx('melee'); send({ t: 'melee' }); } break;
    case 'nade': if (me.nadeT <= 0 && state.me?.nd > 0) { me.nadeT = GRENADE.cooldown; vm.toss = 1; sfx('throw'); sendMove(); send({ t: 'nade', yaw: b.yaw, pitch: b.pitch }); } break;
    case 'use': use(); break;
    case 'gun1': select(0); break;
    case 'gun2': select(1); break;
    case 'swap': select(1 - me.cur); break;
    default: break;
  }
}
function release(act) {
  keys.delete(act);
  if (act === 'fire') mouse.fire = false;
  if (act === 'aim') mouse.aim = false;
  if (act === 'board') hud.scoreboard(false);
  if (act === 'use' && me.reviving) { me.reviving = false; send({ t: 'revive', on: false }); }
}
window.addEventListener('keyup', (e) => { if (e.code.startsWith('Alt') && codes.has(e.code)) e.preventDefault(); codeUp(e.code); });
const pads = new TouchPads($('hud'), {
  press, release, menu: openMenu,
  fire(on) { mouse.fire = on; if (on) me.trigger = true; },
  aim() { me.adsOn = !me.adsOn; },
  look(dx, dy) { const k = 3.2 * settings.touchSens; mouse.dx += dx * k; mouse.dy += dy * k; },
  swap() { select(1 - me.cur); },
  board(on) { hud.scoreboard(on); },
});

/** Point something out to your side. The server works out what you were looking at. */
function mark() {
  if (!playing() || (!me.alive && !me.down)) return;
  if (state.options.mode === 'dm') { hud.say('', 'No teammates to mark for'); return; }
  const e = camera.rotation;
  send({ t: 'mark', yaw: me.down ? e.y : me.body.yaw, pitch: me.down ? e.x : me.body.pitch, rt: Math.round(serverNow() - INTERP_MS) });
}
const gun = () => me.guns[me.cur];
function select(i) {
  if (!me.alive || i === me.cur || !me.guns[i]) return;
  me.cur = i; me.swapT = SWAP_TIME; me.reloadT = 0; me.adsOn = false;
  send({ t: 'gun', i });
}
function reload() {
  const g = gun(), w = g && WEAPONS[g.key];
  if (!me.alive || !g || me.reloadT > 0 || g.ammo >= w.mag || g.reserve <= 0) return;
  me.reloadT = w.reload;
  me.lastShot = -1e9;
  sfx('reload');
  send({ t: 'reload' });
}

/** What F would do right now: a fallen teammate first, then a shop stall. */
let near = null;
function findUse(players) {
  near = null;
  if (!isCoop() || !me.alive) return;
  const b = me.body;
  for (const p of players) if (p.down && p.slot !== state.you && Math.hypot(p.x - b.x, p.z - b.z) < NIGHT.reviveRange && Math.abs(p.y - b.y) < 1.5) { near = { revive: p.slot }; return; }
  if (isStory()) { const u = hud.story.use(b); if (u) { near = u; return; } }
  let bd = NIGHT.useRange;
  STATIONS.forEach((s, i) => { const d = Math.hypot(s.x - b.x, s.z - b.z); if (d < bd && Math.abs(s.y - b.y) < 1.5) { bd = d; near = { buy: i }; } });
}
function use() {
  if (near?.work) send({ t: 'work' });
  else if (near?.note !== undefined) hud.story.read(hud.story.open === near.note ? null : near.note);
  else if (near?.revive !== undefined) { me.reviving = true; send({ t: 'revive', on: true }); } else if (near?.buy !== undefined) send({ t: 'buy', i: near.buy });
}

// ---------------------------------------------------------------- simulation of my own body
/** Standing in what a dredger threw? The server slows you by the same amount. */
const muddy = (b) => !!state.snap?.m?.some(([, x, y, z]) => Math.hypot(x - b.x, z - b.z) < STORY.slick.r && Math.abs(b.y - y) < 0.8);
function control(dt) {
  const b = me.body;
  const w = WEAPONS[gun()?.key || 'pip'];
  // look
  const zoom = 1 + (w.zoom - 1) * me.ads;
  const k = 0.0021 * settings.sens * (1 + (settings.adsSens - 1) * me.ads) / (w.scope ? zoom : 1 + (zoom - 1) * 0.5);
  const pitch0 = b.pitch;
  b.yaw = (b.yaw - mouse.dx * k) % (Math.PI * 2);
  b.pitch = Math.max(-1.5, Math.min(1.5, b.pitch - mouse.dy * k * (settings.invert ? -1 : 1)));

  const held = (a) => (keys.has(a) ? 1 : 0);
  let f = held('forward') - held('back'), s = held('right') - held('left');
  f += touch.f; s += touch.s;
  if (me.reviving) f = s = 0;
  const shift = held('sprint') || (touch.run && !mouse.fire && !me.trigger && !me.adsOn); // no third finger to let go of sprint with
  const firing = mouse.fire && performance.now() - me.lastShot < 250;
  if (shift && f > 0 && b.stance !== STAND) setStance(b, STAND);
  me.sprint = shift && f > 0 && b.stance === STAND && !firing;
  const aim = (me.adsOn || (!settings.toggleAds && mouse.aim)) && !me.sprint && me.reloadT <= 0 && me.swapT <= 0;
  me.ads = Math.max(0, Math.min(1, me.ads + (aim ? dt : -dt * 1.3) / w.adsTime));
  if (me.sprint) touch.lean = 0;
  if (touch.on || !settings.toggleLean) me.lean = Math.max(-1, Math.min(1, held('leanR') - held('leanL') + touch.lean));
  const lean = me.sprint ? 0 : me.lean;
  if (me.sprint) me.lean = 0;

  const l = Math.max(1, Math.hypot(f, s)); // half a push on the stick is half the speed
  const wish = { x: (-Math.sin(b.yaw) * f + Math.cos(b.yaw) * s) / l, z: (-Math.cos(b.yaw) * f - Math.sin(b.yaw) * s) / l };
  const c = CLASSES[myInfo()?.cls ?? 0];
  const speed = (me.sprint ? PLAYER.sprint : STANCES[b.stance].speed) * (c.speed || 1) * w.move * (1 - 0.35 * me.ads) * (muddy(b) ? STORY.slick.slow : 1);
  const jump = keys.has('jump') && b.stance === STAND;
  const y0 = b.y, air = b.air;
  for (let left = dt; left > 1e-5; left -= 1 / 60) stepBody(b, wish, speed, jump, lean, Math.min(left, 1 / 60));
  me.camY += (b.y - me.camY) * Math.min(1, dt * (Math.abs(b.y - y0) > 0.6 ? 60 : 18)); // glide up stairs
  if (air && b.ground) { sfx('step', null, inWater(b)); vm.low = Math.max(vm.low, 0.12); }

  if (b.moving && b.ground) {
    me.step += Math.hypot(b.vx, b.vz) * dt;
    if (me.step > (me.sprint ? 2.5 : 1.8)) { me.step = 0; if (b.stance !== PRONE) sfx('step', null, inWater(b)); }
  }

  // hands
  me.swapT = Math.max(0, me.swapT - dt);
  me.meleeT = Math.max(0, me.meleeT - dt);
  me.nadeT = Math.max(0, me.nadeT - dt);
  if (me.reloadT > 0 && (me.reloadT -= dt) <= 0) {
    const g = gun(), n = Math.min(w.mag - g.ammo, g.reserve);
    g.ammo += n; g.reserve -= n;
    me.reloadT = 0;
  }
  recoil(dt, w, b.pitch - pitch0);

  if (mouse.fire || me.trigger) shoot(w);
  me.trigger = false;
  if (performance.now() - me.sentAt > 32) sendMove();
}

/**
 * Recoil. A shot shoves the view up over a few frames (push -> aim); it stays up while you keep firing, so a burst
 * climbs and has to be held down, then sinks most of the way back. What you pull down yourself is not taken twice.
 */
function recoil(dt, w, look) {
  const b = me.body, go = 1 - Math.exp(-dt * 34), up = me.push * go, side = me.pushX * go;
  me.push -= up; me.pushX -= side;
  b.pitch = Math.min(1.5, b.pitch + up); b.yaw += side;
  me.recoil += up; me.recoilX += side;
  if (look < 0) me.recoil = Math.max(0, me.recoil + look);
  if (performance.now() - me.lastShot > Math.min(260, 1250 / w.rate)) {
    const k = 1 - Math.exp(-dt * 7.5), back = me.recoil * k, backX = me.recoilX * k;
    me.recoil -= back; me.recoilX -= backX;
    b.pitch -= back * 0.8; b.yaw -= backX * 0.8;
  }
  // the jolt is only seen, never aimed: a stiff spring on the camera
  for (let left = dt; left > 1e-5; left -= 1 / 120) { const h = Math.min(left, 1 / 120); me.joltV += (-900 * me.jolt - 34 * me.joltV) * h; me.jolt += me.joltV * h; }
}

function sendMove() {
  const b = me.body, r = (v) => Math.round(v * 1000) / 1000;
  me.sentAt = performance.now();
  send({ t: 'mv', corr: me.corr, x: r(b.x), y: r(b.y), z: r(b.z), yaw: r(b.yaw), pitch: r(b.pitch), st: b.stance, lean: r(me.sprint ? 0 : me.lean), sp: me.sprint, ads: me.ads > 0.6, air: b.air });
}

const muzzle = new THREE.Vector3();
function shoot(w) {
  const now = performance.now(), g = gun();
  if (!g || me.swapT > 0 || me.reloadT > 0 || me.reviving || now < me.fireAt) return;
  if (!w.auto && !me.trigger) return;
  if (g.ammo <= 0) { if (me.trigger) { sfx('empty'); reload(); } return; }
  if (me.sprint) return;
  me.fireAt = Math.max(me.fireAt + 1000 / w.rate, now + 1000 / w.rate - 20);
  const was = me.lastShot;
  me.lastShot = now;
  g.ammo--;
  const b = me.body, e = eyeOf(b), seq = me.seq++;
  const spread = spreadOf(w, b, me.ads);
  sendMove();
  send({ t: 'fire', seq, yaw: b.yaw, pitch: b.pitch, sp: spread, rt: Math.round(serverNow() - INTERP_MS), o: [e.x, e.y, e.z] });
  // show it at once; the server decides what it hit
  muzzle.set(0.12 * (1 - me.ads), -0.1 * (1 - me.ads) - 0.03, -0.7).applyQuaternion(camera.quaternion).add(camera.position);
  for (const d of shotDirs(w, b.yaw, b.pitch, spread, state.you, seq)) {
    const t = rayWorld(e.x, e.y, e.z, d.x, d.y, d.z, 90);
    const n = { x: rayHit.nx, y: rayHit.ny, z: rayHit.nz }, wall = t < 90;
    let bt = t;
    for (const p of drawn.p) if (p.slot !== state.you && p.alive && !isMate(p.slot)) { const q = rayBody(e, d, { ...p, eyeH: STANCES[p.stance].eye }, t); if (q) bt = Math.min(bt, q.t); }
    const at = [e.x + d.x * bt, e.y + d.y * bt, e.z + d.z * bt];
    fx.tracer(muzzle, at);
    if (wall && bt === t) fx.impact(at, 1, n);
  }
  vm.fire();
  fx.glow(muzzle, 9);
  sfx('shot', null, w.sound);
  me.burst = now - was < 1000 / w.rate + 160 ? me.burst + 1 : 0;
  // the first round of a burst kicks hardest; lying down or crouching steadies it, and thumbs get some help
  const hold = STANCES[b.stance].spread * (1 - 0.18 * me.ads) * (touch.on ? 0.7 : 1);
  const kick = w.kick * hold * (me.burst ? 0.82 : 1) * (0.9 + Math.random() * 0.2);
  me.push += kick;
  me.pushX -= kick * (w.pull * Math.sin(Math.min(me.burst, 24) * 0.42 + 0.5) + (Math.random() - 0.5) * 0.5);
  me.joltV += Math.min(1.5, w.kick * 26) * (1 - 0.35 * me.ads) / (w.scope && me.ads > 0.85 ? 2 : 1);
  me.joltX = Math.random() < 0.5 ? -1 : 1;
  if (g.ammo === 0) setTimeout(() => { if (gun() === g || gun()?.ammo === 0) reload(); }, 250);
}

// ---------------------------------------------------------------- frame
let drawn = { p: [], z: [] };
let last = performance.now();
const eye = {}, proj = new THREE.Vector3();
let groanT = 3;

function placeCamera(dt, t) {
  if (state.screen !== 'game' || !state.me) {
    if (MAP.id === 'weir') { // up the river, towards the weir
      camera.position.set(-24.6 + Math.sin(t * 0.05) * 1.5, 4.6, 6.6 + Math.cos(t * 0.05)); camera.rotation.set(-0.1, 1.32 + Math.sin(t * 0.07) * 0.2, 0);
      return 62;
    }
    // menus: drift over the quay, looking across the water to the market
    camera.position.set(Math.sin(t * 0.05) * 2 - 12.5, 5.2, 13 + Math.cos(t * 0.05) * 1.5);
    camera.rotation.set(-0.12, -0.75 + Math.sin(t * 0.07) * 0.25, 0);
    return 62;
  }
  const b = me.body;
  const k = film.on && film.look(drawn.p, dt);
  if (k) { // through the killer's eyes
    eyeOf(k, eye);
    camera.position.set(eye.x, eye.y, eye.z);
    camera.rotation.set(k.pitch, k.yaw, -(eye.side / PLAYER.lean) * PLAYER.leanRoll);
    const w = WEAPONS[WEAPON_KEYS[k.gun]] || WEAPONS.pip;
    return fovAt(w, k.aim) + (k.sprint ? 4 : 0);
  }
  if (!me.alive && !me.down) {
    // dead: watch a teammate at night, or the spot where you fell
    const mate = isCoop() && drawn.p.find((p) => p.alive && p.slot !== state.you);
    const at = mate || b, yaw = mate ? mate.yaw : b.yaw, back = 3.4;
    const y = at.y + 2.1, d = Math.max(0.4, rayWorld(at.x, y, at.z, Math.sin(yaw), 0, Math.cos(yaw), back) - 0.25);
    camera.position.set(at.x + Math.sin(yaw) * d, y, at.z + Math.cos(yaw) * d);
    camera.rotation.set(-0.28, yaw, 0);
    return settings.fov;
  }
  if (me.down) {
    const s = drawn.p.find((p) => p.slot === state.you);
    if (s) { b.y = afloat(s.y); me.camY = b.y; }
    b.eyeH += (STANCES[PRONE].eye - b.eyeH) * Math.min(1, dt * 6);
    b.lean = 0;
  }
  eyeOf(b, eye);
  me.shake *= Math.exp(-dt * 6);
  const j = me.shake * 0.02;
  camera.position.set(eye.x, eye.y + (me.camY - b.y), eye.z);
  me.roll += (-(eye.side / PLAYER.lean) * PLAYER.leanRoll + (me.down ? 0.5 : 0) - me.roll) * Math.min(1, dt * 14);
  camera.rotation.set(b.pitch + me.jolt + (Math.random() - 0.5) * j, b.yaw + (Math.random() - 0.5) * j, me.roll + me.jolt * me.joltX * 0.6);
  return fovAt(WEAPONS[gun()?.key || 'pip'], me.ads) + (me.sprint ? 4 : 0);
}
function fovAt(w, ads) {
  const e = ads * ads * (3 - 2 * ads), zoom = w.scope ? (ads > 0.85 ? w.zoom : 1 + 0.3 * e) : 1 + (w.zoom - 1) * e;
  return (2 * Math.atan(Math.tan((settings.fov * Math.PI) / 360) / zoom) * 180) / Math.PI;
}

const fwd = new THREE.Vector3();
function frame(now) {
  requestAnimationFrame(frame);
  const raw = (now - last) / 1000, dt = Math.min(0.1, Math.max(0.001, (now - last) / 1000)), t = now / 1000;
  last = now;
  const began = performance.now();
  if (gfx !== settings.quality) { gfx = settings.quality; quality.set(gfx); applyQuality(); } else if (quality.tick(raw)) applyQuality();
  resize();
  const inGame = state.screen === 'game' && !!state.me;
  const live = inGame && !state.paused;
  const { dx, dy } = mouse;
  let played = null;
  if (inGame) {
    if (live) {
      played = film.step(Math.min(raw, 0.5));
      if (played.began) { people.cut(true); sleeve(film.by); hud.film(nameOf(film.by), '#ff9d86', cutBack); }
      drawn = film.on ? interpolate(film.clip.t, film.clip.snaps) : interpolate(serverNow() - INTERP_MS, snaps);
    }
    if (me.alive && live && !menus.open) control(dt);
    else if (me.alive && live) { stepBody(me.body, { x: 0, z: 0 }, 0, false, 0, dt); me.camY = me.body.y; if (now - me.sentAt > 100) sendMove(); }
  } else drawn = { p: [], z: [] };
  mouse.dx = mouse.dy = 0;
  for (const a of taps) { taps.delete(a); if (![...codes.values()].includes(a)) release(a); }

  const fov = placeCamera(dt, t);
  if (Math.abs(camera.fov - fov) > 0.05) { camera.fov += (fov - camera.fov) * (played?.began ? 1 : Math.min(1, dt * 22)); camera.updateProjectionMatrix(); }
  camera.updateMatrixWorld();
  listen(camera.position.x, camera.position.z, camera.rotation.y);

  if (live || !inGame) {
    people.update(dt, drawn.p, drawn.z, film.on ? film.by : me.alive || me.down ? state.you : -1, (s) => (state.options.mode === 'tdm' ? state.players.get(s)?.team ?? 0 : isCoop() ? 0 : -1));
    if (film.on && live) { fx.setNades(film.nades); for (const e of played.acts) show(e, film.by); }
    fx.update(dt);
    world.weir?.update(dt, inGame && isStory() ? state.snap?.c : null, state.snap?.m);
  }
  if (live) footsteps(dt);
  // ---- render: scene, hands and post effects (scene/post.js) ----
  world.setShadows(settings.shadows);
  world.update(dt, t, camera.position, camera.getWorldDirection(fwd));
  const k = inGame && film.on && film.clip.eye;
  const g = k ? { key: WEAPON_KEYS[k.gun] || 'pip', ammo: 1, reserve: 1 } : gun(), hands = inGame && (k ? !k.down : me.alive && g);
  if (k && hands) {
    vm.select(g.key);
    if (played?.began) vm.low = vm.lowWas = 0; // already in their hands
    vm.update(dt, { ads: k.aim, sprint: k.sprint && k.speed > 1, moving: k.speed > 0.6 && !k.air, dx: k.turn.x / 0.0021, dy: k.turn.y / 0.0021, reload: k.reload ? Math.max(0.01, 1 - k.reload / WEAPONS[g.key].reload) : 0, lean: k.lean, yaw: k.yaw, pitch: k.pitch, hidden: false });
  } else if (hands) {
    const w = WEAPONS[g.key];
    vm.select(g.key);
    vm.update(dt, { ads: me.ads, sprint: me.sprint && me.body.moving, moving: me.body.moving && me.body.ground, dx, dy, reload: me.reloadT > 0 ? me.reloadT / w.reload : 0, lean: me.body.lean, yaw: me.body.yaw, pitch: me.body.pitch, hidden: !!me.reviving });
  }
  post.render({ ...world.frameInfo(), dt, time: t, vm: hands ? vm : null, ads: hands && !WEAPONS[g.key].scope && settings.aimBlur ? (k ? k.aim : me.ads) : 0 });
  // ---- end render ----
  if (inGame) overlay(g, k, dt);
  perf(now, raw * 1000, performance.now() - began, quality, post);
}

function overlay(g, k, tick) {
  const H = canvas.clientHeight, W = canvas.clientWidth, w = g && WEAPONS[g.key];
  const spread = w ? spreadOf(w, k ? { stance: k.stance, air: k.air, moving: k.speed > 0.6 } : me.body, k ? k.aim : me.ads) : 0.03;
  hud.frame({ film: !!k, alive: me.alive, ads: k ? k.aim : me.ads, sprint: k ? k.sprint : me.sprint, stance: me.body.stance, key: g?.key, ammo: g?.ammo ?? 0, reserve: g?.reserve ?? 0, reloading: k ? !!k.reload : me.reloadT > 0, spreadPx: (Math.tan(spread) / Math.tan((camera.fov * Math.PI) / 360)) * (H / 2) });
  hud.minimap({ x: camera.position.x, z: camera.position.z, yaw: camera.rotation.y }, drawn.p, drawn.z);
  findUse(drawn.p);
  if (near?.text) hud.prompts(`F ${near.text}`);
  else if (near?.revive !== undefined) hud.prompts(`Hold F to revive ${nameOf(near.revive)}`, state.me.rv);
  else if (near) {
    const s = STATIONS[near.buy].key, cost = s === 'forge' ? SHOP.forge.cost * (state.me.fg + 1) : SHOP[s].cost, bell = state.snap.n[4];
    hud.prompts(s === 'forge' && state.me.fg >= NIGHT.forgeMax ? 'Your weapons are as good as they get' : s === 'bell' && bell > 0 ? `The bell is still swinging (${bell}s)` : `F  ${SHOP[s].icon} ${SHOP[s].name}  ·  ⚙ ${cost}`);
  } else hud.prompts(!locked() && !touch.on && !menus.open ? 'Click to take control' : '');
  pads.frame({ alive: me.alive, aiming: me.adsOn, stance: me.body.stance, near: !!near, team: state.options.mode !== 'dm', spare: me.guns[1 - me.cur]?.key });

  const tags = [];
  for (const p of drawn.p) {
    if (p.slot === (k ? k.slot : state.you) || !p.alive) continue;
    const head = { x: p.x, y: p.y + (p.down ? 0.8 : STANCES[p.stance].h + 0.25), z: p.z };
    proj.set(head.x, head.y, head.z).project(camera);
    if (proj.z > 1 || Math.abs(proj.x) > 1 || Math.abs(proj.y) > 1) continue;
    const mate = isMate(p.slot);
    if (k && !mate) continue;
    if (!mate && (Math.hypot(proj.x, proj.y) > 0.06 || !canSee(camera.position, { x: p.x, y: p.y + STANCES[p.stance].eye, z: p.z }))) continue;
    tags.push({ slot: p.slot, text: p.down ? `✚ ${nameOf(p.slot)}` : p.slot === state.you ? 'You' : nameOf(p.slot), color: p.down ? '#ff8a6b' : null, x: (proj.x * 0.5 + 0.5) * W, y: (-proj.y * 0.5 + 0.5) * H });
  }
  hud.labels(tags);
  const place = (x, y, z) => {
    const d = proj.set(x, y, z).distanceTo(camera.position), behind = proj.applyMatrix4(camera.matrixWorldInverse).z > -0.05;
    proj.set(x, y, z).project(camera);
    return { x: proj.x, y: proj.y, behind, d };
  };
  hud.placeMarks(place, drawn.z, W, H);
  if (isStory()) hud.story.frame(tick, me.body, place, W, H);
}

const gait = new Map();
function footsteps(dt) {
  for (const p of drawn.p) {
    if (p.slot === state.you || !p.alive || p.stance !== STAND || p.down) continue;
    const g = gait.get(p.slot) || { x: p.x, z: p.z, d: 0 };
    g.d += Math.min(1, Math.hypot(p.x - g.x, p.z - g.z)); g.x = p.x; g.z = p.z;
    if (g.d > 2) { g.d = 0; sfx('step', p, p.y < -1, p.sprint ? 24 : 14); }
    gait.set(p.slot, g);
  }
  if (drawn.z.length && (groanT -= dt) <= 0) { groanT = 0.7 + Math.random() * 2; sfx('groan', drawn.z[Math.floor(Math.random() * drawn.z.length)], undefined, 34); }
}

function resize() {
  const w = canvas.clientWidth, hh = canvas.clientHeight;
  if (!w || !hh) return;
  // soft particles read last frame's resolved depth; without MSAA that would be the buffer being drawn to
  if (post.resize(w, hh)) fx.setDepth?.(post.p.msaa ? post.depth.value : null, camera.near, camera.far, post.w, post.h);
  if (Math.abs(camera.aspect - w / hh) > 1e-4) { camera.aspect = w / hh; camera.updateProjectionMatrix(); }
}

// a reload mid-match goes straight back to its seat
const session = prefs.get('session', null), wanted = new URLSearchParams(location.search).get('room');
menus.join();
if (session && wanted && session.room === wanted.toUpperCase()) connect({ t: 'join', name: prefs.get('name', ''), room: session.room, token: session.token });
else { const e = errand(); if (e) net.join(e); }
requestAnimationFrame(frame);
if (new URLSearchParams(location.search).has('debug')) window.__game = { renderer, post, quality, settings, me, state, keys, mouse, camera, world, people, vm, fx, net, send, film, hud, get drawn() { return drawn; }, setStance };
