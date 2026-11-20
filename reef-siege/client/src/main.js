// Reef Siege client entry: boot, screens, network wiring, and the first-person controller
// (pointer lock, WASD, jump, shooting with client-side hit tests, building and abilities aimed
// with the crosshair, Tab for the power-up menu).
import * as THREE from 'three';
import { ROLES, TOWERS, ENEMIES, CARDS, BOONS, EMOTES, PLAYER, POS_HZ, weaponScale } from '@shared/constants.js';
import { TILE, tileAt, buildCost, towerStats, emptyMods, emptyTeam, moveWithCollision, aimDir, rayPoint, enemyCenterH } from '@shared/rules.js';
import { state, on, prefs, myRole, mySeat, playerName, canPause } from './state.js';
import { createConnection, send, getConnection } from './net.js';
import { World, toWorld } from './scene/world.js';
import { TowerViews, ghostModel } from './scene/towers.js';
import { EnemyViews } from './scene/enemies.js';
import { PlayerViews } from './scene/players.js';
import { Fx } from './scene/fx.js';
import { Labels } from './scene/labels.js';
import { JoinScreen } from './ui/join.js';
import { LobbyScreen } from './ui/lobby.js';
import { Hud, EMOTE_KEYS, ENEMY_ICON } from './ui/hud.js';
import { EndScreen } from './ui/end.js';
import { openHowTo, isHowToOpen } from './ui/howto.js';
import { h, esc } from './ui/dom.js';
import { sfx, toggleMute } from './audio.js';

const $ = (id) => document.getElementById(id);
const screensEl = $('screens');
const overlaysEl = $('overlays');
const canvas = $('game');

let world, towers, enemies, players, fx, labels, hud, joinScreen, lobbyScreen, endScreen, reconnectEl;
let pendingSolo = null;
let mode = { kind: 'idle' }; // idle | build {key} | ability
let ghost = null, ghostKey = '';
let lastTimerTick = -1;
let menuOpen = false;
let mouseDown = false;
let lastMinimap = 0;
const keys = new Set();
const SENS = () => 0.0022 * prefs.get('sens', 1);

// your body, simulated locally (the server sanity-checks it)
const me = { x: 0, y: 0, yaw: 0, pitch: 0, jump: 0, vy: 0, placed: false, down: false, lastSent: 0, lastShot: -1e9, moving: false, hp: 100 };

// ------------------------------------------------------------------ toasts
function toast(html, ms = 2600, cls = '') {
  const t = h('div.toast' + (cls ? '.' + cls : ''), { html });
  $('toasts').appendChild(t);
  setTimeout(() => t.classList.add('out'), ms);
  setTimeout(() => t.remove(), ms + 400);
}
const seatNames = (role) => [...state.players.values()].filter((p) => p.role === role).map((p) => p.name).join(' + ') || ROLES[role]?.name;
const roleHtml = (role) => `<b style="color:${ROLES[role]?.color}">${ROLES[role]?.icon} ${role === myRole() ? 'You' : esc(seatNames(role))}</b>`;
const locked = () => document.pointerLockElement === canvas;

// ------------------------------------------------------------------ boot
async function boot() {
  createConnection();
  try { await document.fonts.load('800 40px "Baloo 2"'); } catch { /* fine */ }
  world = new World(canvas);
  world.setMap(state.options.map);
  towers = new TowerViews(world);
  enemies = new EnemyViews(world);
  players = new PlayerViews(world);
  fx = new Fx(world, towers, enemies, players);
  labels = new Labels($('labels'), world, players);

  joinScreen = new JoinScreen(screensEl, {
    onSolo: (v, diff) => { pendingSolo = diff; doJoin({ ...v, room: '' }); },
    onCreate: (v) => { pendingSolo = null; doJoin({ ...v, room: '' }); },
    onJoin: (v) => { pendingSolo = null; doJoin(v); },
    onHelp: () => openHowTo(overlaysEl),
  });
  lobbyScreen = new LobbyScreen(screensEl, {
    onStart: () => send({ t: 'start' }),
    onLeave: leaveRoom,
    onAddBots: (n) => send({ t: 'add_bots', count: n }),
    onRemoveBot: (slot) => send({ t: 'remove_bot', slot }),
    onOptions: (o) => send({ t: 'set_options', ...state.options, ...o }),
    onRole: (role) => { prefs.set('role', role); send({ t: 'set_role', role }); },
    onRename: (name) => { prefs.set('name', name); send({ t: 'set_name', name }); },
    onHelp: () => openHowTo(overlaysEl),
    toast: (m) => toast(esc(m)),
  });
  hud = new Hud($('hud'), {
    onReady: () => toggleReady(),
    onBuildMode: (i) => enterBuild(i),
    onAbility: () => useAbility(),
    onPick: (i) => { send({ t: 'pick', i }); sfx('pick'); },
    onVote: (i) => { send({ t: 'vote', i }); sfx('click'); },
    onUpgrade: (id) => send({ t: 'upgrade', id }),
    onSell: (id) => send({ t: 'sell', id }),
    onEmote: (i) => send({ t: 'emote', id: i }),
    onHelp: () => openHowTo(overlaysEl),
    onMute: () => toggleMute(),
    onPause: (v) => send({ t: 'pause', on: v }),
    onLeave: () => { if (confirm('Leave the reef?')) leaveRoom(); },
  });
  endScreen = new EndScreen(screensEl, { onAgain: () => send({ t: 'restart' }), onLeave: leaveRoom });
  reconnectEl = h('div.reconnect.hidden', {}, h('div.reconnect-card', {}, h('div.spinner'), h('div.reconnect-msg', {}, 'Reconnecting…')));
  overlaysEl.appendChild(reconnectEl);

  wireNet();
  wireInput();
  setScreen('join');
  $('boot').classList.add('hidden');

  const session = prefs.get('session', null);
  const urlRoom = (new URLSearchParams(location.search).get('room') || '').toUpperCase();
  getConnection().connect();
  if (session && session.token && (!urlRoom || urlRoom === session.room)) {
    joinScreen.show(false);
    showReconnect(true, 'Rejoining your reef…');
    doJoin({ name: prefs.get('name', 'Player'), role: prefs.get('role', 0), room: session.room, token: session.token });
  } else if (!prefs.get('seenHowTo', false) && !new URLSearchParams(location.search).has('nohelp')) {
    setTimeout(() => openHowTo(overlaysEl), 500);
  }

  let last = performance.now();
  const loop = (now) => {
    requestAnimationFrame(loop);
    const dt = Math.max(0, Math.min(0.1, (now - last) / 1000));
    last = now;
    if (document.hidden) return;
    frame(dt, now);
  };
  requestAnimationFrame(loop);
  window.__siege = { state, world, towers, enemies, players, me };
}

function doJoin(v) {
  const msg = { t: 'join', name: v.name, role: v.role };
  if (v.room) msg.room = v.room;
  const session = prefs.get('session', null);
  const token = v.token || (session && v.room && session.room === v.room ? session.token : undefined);
  if (token) msg.token = token;
  if (!getConnection().isOpen()) getConnection().connect();
  send(msg);
}

function resetGameView() {
  state.game = null;
  state.towers = [];
  state.draft = null;
  state.gameover = null;
  towers.sync([]);
  enemies.sync([], performance.now());
  players.sync([], state.players, state.you, performance.now());
  fx.syncState([], []);
  labels.clear();
  me.placed = false;
  setMode({ kind: 'idle' });
  hud.select(null);
}

function leaveRoom() {
  send({ t: 'leave' });
  prefs.del('session');
  state.room = '';
  state.you = -1;
  state.players.clear();
  state.phase = 'lobby';
  state.paused = false;
  resetGameView();
  const u = new URL(location.href);
  if (u.searchParams.has('room')) {
    u.searchParams.delete('room');
    history.replaceState(null, '', u.toString());
  }
  setScreen('join');
}

function showReconnect(v, msg) {
  reconnectEl.classList.toggle('hidden', !v);
  if (msg) reconnectEl.querySelector('.reconnect-msg').textContent = msg;
}

// ------------------------------------------------------------------ screens
function setScreen(s) {
  state.screen = s;
  joinScreen.show(s === 'join');
  lobbyScreen.show(s === 'lobby');
  hud.show(s === 'game');
  const over = s === 'game' && state.phase === 'gameover' && !!state.gameover;
  endScreen.show(over);
  $('labels').classList.toggle('hidden', s !== 'game');
  if (s !== 'game' || over) {
    setMode({ kind: 'idle' });
    if (locked()) document.exitPointerLock();
  }
  players.setFirstPerson(s === 'game' ? myRole() : -1);
}

function syncScreenToPhase() {
  if (!state.room) return;
  setScreen(state.phase === 'lobby' ? 'lobby' : 'game');
}

// ------------------------------------------------------------------ network
function wireNet() {
  on('net:open', () => { if (state.room) showReconnect(false); });
  on('net:close', () => { if (state.room) showReconnect(true, 'Connection lost — reconnecting…'); });
  on('net:reconnecting', () => {
    const s = prefs.get('session', null);
    if (state.room && s) doJoin({ name: prefs.get('name', 'Player'), role: prefs.get('role', 0), room: s.room, token: s.token });
  });
  on('net:msg', (m) => {
    const fn = HANDLERS[m.t];
    if (fn) fn(m);
  });
}

const myBody = () => state.game?.players?.find((p) => p[0] === state.you) || null;

const HANDLERS = {
  welcome(m) {
    state.you = m.you;
    state.room = m.room;
    fx.you = m.you;
    prefs.set('session', { room: m.room, token: m.token });
    showReconnect(false);
    const u = new URL(location.href);
    u.searchParams.set('room', m.room);
    history.replaceState(null, '', u.toString());
    if (pendingSolo) {
      send({ t: 'set_options', difficulty: pendingSolo, map: state.options.map });
      send({ t: 'add_bots', count: 3 });
      send({ t: 'start' });
      pendingSolo = null;
    }
  },
  error(m) {
    showReconnect(false);
    if (state.screen === 'join' || !state.room) {
      prefs.del('session');
      joinScreen.show(true);
      joinScreen.error(m.message);
      state.room = '';
    } else toast(esc(m.message), 3000, 'error');
  },
  toast(m) {
    toast(esc(m.message), 2600, 'error');
    sfx('error');
  },
  lobby(m) {
    const was = state.phase;
    state.hostSlot = m.hostSlot;
    state.phase = m.phase;
    state.paused = m.paused;
    state.options = m.options;
    state.players = new Map(m.players.map((p) => [p.slot, p]));
    state.lobbyAt = performance.now();
    const mine = state.players.get(state.you);
    if (mine) prefs.set('role', mine.role);
    world.setMap(m.options.map);
    if (was !== m.phase && m.phase === 'lobby') resetGameView();
    if (m.phase !== 'gameover') state.gameover = null;
    labels.syncTags(state.players, state.you);
    syncScreenToPhase();
    if (state.screen === 'lobby') lobbyScreen.render();
  },
  state(m) {
    const now = performance.now();
    state.game = m;
    state.gameAt = now;
    enemies.sync(m.enemies, now);
    players.sync(m.players, state.players, state.you, now);
    fx.positions = new Map(m.players.map((p) => [p[0], [p[1], p[2]]]));
    fx.syncState(m.walls, m.charges);
    const body = myBody();
    if (body) {
      const [, x, y, yaw, , hp, , respawn] = body;
      if (!me.placed || (respawn && !me.down) || Math.hypot(x - me.x, y - me.y) > 2.5) {
        me.x = x; me.y = y;
        if (!me.placed) { me.yaw = yaw; me.pitch = 0; }
        me.placed = true;
      }
      if (hp < me.hp - 0.5 && !respawn) { hud.hurt(); sfx('hurt'); }
      if (respawn && !me.down) { sfx('down'); setMode({ kind: 'idle' }); }
      me.down = respawn > 0;
      me.hp = hp;
    }
    for (const f of m.fx) {
      fx.play(f, sfx);
      if (f[0] === 'pr' && f[1] === state.you) { me.x = f[2]; me.y = f[3]; me.yaw = f[4]; me.pitch = 0; }
      if (f[0] === 'l') {
        const hx = world.map.heart.x + 0.5, hy = world.map.heart.y + 0.5;
        if (f[2] > 0) labels.float(hx, hy, `-${f[2]} 🐚`, 'hurt', 1.4, 1);
        hud.log(`💔 A ${ENEMIES[f[1]].name} bit the Heart${f[2] ? ` (-${f[2]})` : ''}${f[3] ? ` · 🛡️ blocked ${f[3]}` : ''}`);
      }
      if (f[0] === 'hh') labels.float(world.map.heart.x + 0.5, world.map.heart.y + 0.5, `+${f[1]} 🐚`, 'heal', 1.4, 1);
      if (f[0] === 'pd' && f[1] !== state.you) hud.log(`💫 <b>${esc(playerName(f[1]))}</b> got knocked out`);
    }
    if (m.phase === 'build' && m.timer <= 5 && Math.ceil(m.timer) !== lastTimerTick) {
      lastTimerTick = Math.ceil(m.timer);
      if (lastTimerTick > 0) sfx('tick');
    }
    hud.render(mode, menuOpen);
    if (state.screen !== 'game' && state.phase === 'playing') syncScreenToPhase();
  },
  towers(m) {
    state.towers = m.towers;
    state.team = m.team;
    state.mods = m.mods;
    towers.sync(m.towers);
    if (state.game) hud.render(mode, menuOpen);
  },
  draft(m) {
    state.draft = m;
    if (state.game) hud.render(mode, menuOpen);
  },
  ev(m) { onEvent(m); },
  gameover(m) {
    state.gameover = m;
    setMode({ kind: 'idle' });
    sfx(m.win ? 'win' : 'lose');
    hud.showBanner(m.win ? '🐚 VICTORY!' : '💔 Defeat', '', m.win ? 'win' : 'lose', 3000);
    setTimeout(() => { if (state.gameover === m) setScreen('game'); }, 1800);
  },
  emote(m) {
    sfx('emote');
    if (m.slot === state.you || !labels.emote(m.slot, EMOTES[m.id])) toast(`${m.slot === state.you ? 'You' : esc(playerName(m.slot))}: <span style="font-size:22px">${EMOTES[m.id]}</span>`, 1600);
  },
  mark(m) {
    const p = state.players.get(m.slot);
    const w = toWorld(m.x, m.y);
    fx.ping(w.x, w.z, ROLES[p?.role]?.color || '#fff');
    sfx('mark');
  },
};

function onEvent(m) {
  switch (m.k) {
    case 'wave_start': {
      sfx('wave');
      const fresh = m.types.filter((t) => !ENEMIES[t].boss).map((t) => ENEMY_ICON[ENEMIES[t].key]).join(' ');
      hud.showBanner(m.final ? `🌊 FINAL WAVE ${m.wave}!` : `🌊 Wave ${m.wave}`, fresh);
      if (menuOpen) closeMenu();
      break;
    }
    case 'wave_clear':
      sfx('clear');
      hud.showBanner(`✅ Wave ${m.wave} cleared!`, m.leaked ? `The Heart took ${m.leaked} damage · Tab for power-ups` : 'Not a scratch on the Heart! · Tab for power-ups', 'good');
      break;
    case 'payout':
      hud.log(`💰 Everyone gets <span class="pearl"></span>${m.bonus + m.income}${m.income ? ` (incl. ${m.income} from oysters)` : ''}${m.heal ? ` · Heart +${m.heal}` : ''}`);
      sfx('coin');
      break;
    case 'boss': {
      const e = ENEMIES[m.type];
      sfx('boss');
      hud.showBanner(`${ENEMY_ICON[e.key]} ${e.name}!`, e.blurb, 'boss', 3500);
      break;
    }
    case 'boss_down':
      hud.log(`🎉 ${ENEMY_ICON[ENEMIES[m.type].key]} <b>${ENEMIES[m.type].name}</b> is down!`);
      break;
    case 'boon': {
      const b = BOONS[m.key];
      hud.log(`🤝 Team boon: <b>${b.icon} ${b.name}</b> — ${b.desc}`);
      break;
    }
    case 'picked':
      hud.log(`${roleHtml(m.role)} took ${CARDS[m.card].icon} <b>${CARDS[m.card].name}</b>`);
      break;
    case 'built':
      if (m.role === myRole()) sfx('build');
      break;
    case 'upgraded':
      if (m.role === myRole()) sfx('upgrade');
      else hud.log(`${roleHtml(m.role)} upgraded a tower to ★${m.level}`);
      break;
    case 'sold':
      if (m.role === myRole()) sfx('sell');
      break;
    case 'broken': {
      const t = state.towers.find((x) => x.id === m.id);
      if (t && t.role === myRole()) hud.log(`💥 Your <b>${TOWERS[t.key].name}</b> got broken! Medic, help!`);
      break;
    }
    default:
      break;
  }
}

// ------------------------------------------------------------------ actions
function setMode(m) {
  mode = m;
  if (ghost) ghost.visible = false;
  if (world.grid) world.grid.visible = m.kind === 'build';
  const r = ROLES[myRole()];
  if (m.kind === 'build') {
    const t = TOWERS[m.key];
    hud.setHint(`Placing <b>${t.icon} ${t.name}</b> — aim at ${t.onPath ? 'the <b>path</b>' : 'the sand'} and click · right-click to stop`);
  } else if (m.kind === 'ability') hud.setHint(`<b>${r.ability.icon} ${r.ability.name}</b> — aim and click (or <kbd>Q</kbd>) · right-click to cancel`);
  else hud.setHint('');
  if (state.game) hud.render(mode, menuOpen);
}

function enterBuild(i) {
  const r = ROLES[myRole()];
  if (!r || state.phase !== 'playing' || me.down) return;
  const key = r.towers[i];
  if (mode.kind === 'build' && mode.key === key) return setMode({ kind: 'idle' });
  sfx('click');
  setMode({ kind: 'build', key });
}

function useAbility() {
  const r = ROLES[myRole()];
  const seat = mySeat();
  if (!r || !seat || !state.game || me.down) return;
  if (state.game.phase !== 'wave') return toast('Abilities work during waves.', 1800, 'error');
  if (seat.cd > 0) return toast(`${r.ability.name} recharges in ${Math.ceil(seat.cd)}s`, 1600, 'error');
  if (r.ability.target === 'none') return void send({ t: 'ability', x: 0, y: 0 });
  if (mode.kind === 'ability') return castAbility();
  setMode({ kind: 'ability' });
}

function castAbility() {
  const p = world.aimGround(24);
  if (!p) return toast('Aim at the seabed.', 1400, 'error');
  send({ t: 'ability', x: p.x, y: p.y });
  setMode({ kind: 'idle' });
}

function toggleReady() {
  const seat = mySeat();
  if (!seat || state.game?.phase !== 'build') return;
  send({ t: 'ready', on: !seat.ready });
  sfx('click');
}

function canPlace(key, tx, ty) {
  const map = world.map;
  if (!map) return false;
  const tile = tileAt(map, tx, ty);
  if (TOWERS[key].onPath ? tile !== TILE.PATH : tile !== TILE.SAND) return false;
  if (state.towers.some((t) => t.x === tx && t.y === ty)) return false;
  if (!TOWERS[key].onPath && Math.hypot(tx + 0.5 - me.x, ty + 0.5 - me.y) < 0.75) return false; // not on your own feet
  return true;
}

function aimedTile() {
  const p = world.aimGround(PLAYER.reach + 1.5);
  if (!p) return null;
  const tx = Math.floor(p.x), ty = Math.floor(p.y);
  if (Math.hypot(tx + 0.5 - me.x, ty + 0.5 - me.y) > PLAYER.reach + 1.2) return null;
  return { tx, ty };
}

function tryBuild() {
  const key = mode.key;
  const at = aimedTile();
  if (!at || !canPlace(key, at.tx, at.ty)) { sfx('error'); return; }
  const seat = mySeat();
  const cost = buildCost(key, myRole(), state.mods[myRole()] || emptyMods(), state.team || emptyTeam());
  if (seat && seat.pearls < cost) { toast(`Not enough pearls (need ${cost})`, 1600, 'error'); sfx('error'); return; }
  send({ t: 'build', key, x: at.tx, y: at.ty });
  if (seat && seat.pearls - cost < cost) setMode({ kind: 'idle' });
}

/** The tower under the crosshair (within reach), or null. */
function aimedTower() {
  const d = aimDir(me.yaw, me.pitch);
  const eye = PLAYER.eye + me.jump;
  let best = null, bestT = PLAYER.reach + 2;
  for (const t of state.towers) {
    const r = rayPoint(me.x, eye, me.y, d, t.x + 0.5, 0.45, t.y + 0.5);
    if (r.t > 0 && r.t < bestT && r.dist < 0.55) { best = t; bestT = r.t; }
  }
  return best;
}

// ------------------------------------------------------------------ shooting
function weaponCd() {
  const w = ROLES[myRole()].weapon;
  return w.cd / (1 + (state.mods[myRole()]?.wrate || 0));
}

/** Enemies along a ray, nearest first: [{v, t}] (uses what's on screen right now). */
function rayEnemies(d, range) {
  const eye = PLAYER.eye + me.jump;
  const out = [];
  for (const v of enemies.views.values()) {
    const def = ENEMIES[v.type];
    const r = rayPoint(me.x, eye, me.y, d, v.x, enemyCenterH(def.size), v.y);
    if (r.t > 0 && r.t < range && r.dist < def.size * 0.85 + 0.08) out.push({ v, t: r.t });
  }
  return out.sort((a, b) => a.t - b.t);
}

function shoot(now) {
  const role = myRole();
  const w = ROLES[role]?.weapon;
  if (!w || me.down || now - me.lastShot < weaponCd() * 1000) return;
  me.lastShot = now;
  const hits = [];
  const eye = new THREE.Vector3();
  toWorld(me.x, me.y, eye).setY(PLAYER.eye + me.jump);
  const muzzle = players.muzzleWorld();
  const shots = w.pellets || 1;
  for (let i = 0; i < shots; i++) {
    const sp = w.spread || 0;
    const d = aimDir(me.yaw + (Math.random() - 0.5) * sp * 2, me.pitch + (Math.random() - 0.5) * sp * 2);
    const along = rayEnemies(d, w.range);
    const take = w.pierce ? along.slice(0, 1 + w.pierce) : along.slice(0, 1);
    for (const a of take) hits.push(a.v.id);
    const endT = take.length ? take[take.length - 1].t : w.range;
    const end = eye.clone().add(new THREE.Vector3(d.x * endT, d.h * endT, d.y * endT));
    if (i < 3 || take.length) fx.tracer(muzzle, end, ROLES[role].color, w.key === 'harpoon' ? 0.2 : 0.08);
  }
  send({ t: 'shoot', yaw: me.yaw, pitch: me.pitch, hits });
  players.fired();
  sfx(w.key === 'harpoon' ? 'harpoon' : w.key === 'shotgun' ? 'blast' : 'gun');
  if (hits.length) {
    hud.hitmark();
    const dmg = w.dmg * weaponScale(state.game?.wave || 1, state.game?.seats.length || 1) * (1 + (state.mods[role]?.wdmg || 0));
    const first = enemies.views.get(hits[0]);
    if (first) labels.float(first.x, first.y, String(Math.round(dmg * (w.pellets ? hits.length : 1))), 'dmg', enemyCenterH(ENEMIES[first.type].size) + 0.3, 0.8);
  }
}

// ------------------------------------------------------------------ input
function openMenu() {
  menuOpen = true;
  mouseDown = false;
  if (locked()) document.exitPointerLock();
  if (state.game) hud.render(mode, menuOpen);
}
function closeMenu() {
  menuOpen = false;
  if (state.screen === 'game' && !state.gameover && !locked()) canvas.requestPointerLock?.();
  if (state.game) hud.render(mode, menuOpen);
}

function wireInput() {
  document.addEventListener('pointerlockchange', () => {
    if (locked()) { menuOpen = false; if (state.game) hud.render(mode, menuOpen); }
    else { keys.clear(); mouseDown = false; if (state.screen === 'game' && !state.gameover) { menuOpen = true; if (state.game) hud.render(mode, menuOpen); } }
  });
  // clicking the 3D view (not a panel) grabs the mouse
  canvas.addEventListener('click', () => {
    if (state.screen === 'game' && !locked() && !state.gameover && !isHowToOpen()) closeMenu();
  });
  document.getElementById('hud').addEventListener('click', (e) => {
    if (e.target.closest('button, .draft, .vote, .tower-panel, .hud-menu')) return;
    if (state.screen === 'game' && !locked() && !state.gameover) closeMenu();
  });
  document.addEventListener('mousemove', (e) => {
    if (!locked() || me.down) return;
    me.yaw -= e.movementX * SENS();
    me.pitch = Math.max(-1.45, Math.min(1.45, me.pitch - e.movementY * SENS()));
  });
  document.addEventListener('mousedown', (e) => {
    if (!locked() || state.screen !== 'game' || !state.game) return;
    if (e.button === 2) {
      if (mode.kind !== 'idle') setMode({ kind: 'idle' });
      return;
    }
    if (e.button === 1) {
      const p = world.aimGround(40);
      if (p) send({ t: 'mark', x: p.x, y: p.y });
      return;
    }
    if (e.button !== 0) return;
    if (mode.kind === 'build') return tryBuild();
    if (mode.kind === 'ability') return castAbility();
    mouseDown = true;
  });
  document.addEventListener('mouseup', (e) => { if (e.button === 0) mouseDown = false; });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    if (isHowToOpen()) return;
    const k = e.key.toLowerCase();
    if (state.screen === 'game' && state.game && state.phase === 'playing') {
      if (k === 'tab') {
        e.preventDefault();
        if (menuOpen) closeMenu(); else openMenu();
        return;
      }
      keys.add(e.code);
      if (e.code === 'Space') e.preventDefault();
    }
    if (k === 'h' || k === '?') { if (locked()) document.exitPointerLock(); return openHowTo(overlaysEl); }
    if (k === 'm') { toggleMute(); hud.refreshMute(); return; }
    if (state.screen !== 'game' || !state.game || state.phase !== 'playing') return;
    if (k === 'escape') { if (mode.kind !== 'idle') setMode({ kind: 'idle' }); return; }
    if (k === '1' || k === '2') return enterBuild(Number(k) - 1);
    if (k === 'q') return useAbility();
    if (k === 'r') return toggleReady();
    if (k === 'p' && canPause()) return send({ t: 'pause', on: !state.paused });
    if (k === 'f') { const p = world.aimGround(40); if (p) send({ t: 'mark', x: p.x, y: p.y }); return; }
    if (k === 'e' && hud.selected != null) return send({ t: 'upgrade', id: hud.selected });
    if (k === 'g' && hud.selected != null) {
      const t = state.towers.find((x) => x.id === hud.selected);
      if (t && t.role === myRole()) send({ t: 'sell', id: t.id });
      return;
    }
    const ei = EMOTE_KEYS.indexOf(k);
    if (ei >= 0) send({ t: 'emote', id: ei });
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => { keys.clear(); mouseDown = false; });
}

// ------------------------------------------------------------------ frame
function moveMe(dt) {
  const map = world.map;
  if (!map || me.down || state.paused) { me.moving = false; return; }
  let f = 0, s = 0;
  if (keys.has('KeyW') || keys.has('ArrowUp')) f += 1;
  if (keys.has('KeyS') || keys.has('ArrowDown')) f -= 1;
  if (keys.has('KeyD') || keys.has('ArrowRight')) s += 1;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) s -= 1;
  const len = Math.hypot(f, s);
  me.moving = len > 0;
  if (len) {
    const speed = PLAYER.speed * (keys.has('ShiftLeft') || keys.has('ShiftRight') ? PLAYER.sprint : 1) * dt / len;
    const fx_ = Math.sin(me.yaw), fy = Math.cos(me.yaw);
    const rx = -Math.cos(me.yaw), ry = Math.sin(me.yaw);
    const n = moveWithCollision(map, me.x, me.y, (fx_ * f + rx * s) * speed, (fy * f + ry * s) * speed, state.towers);
    me.x = n.x; me.y = n.y;
  }
  // a floaty underwater hop
  if (keys.has('Space') && me.jump <= 0.001) me.vy = 2.6;
  me.vy -= 6 * dt;
  me.jump = Math.max(0, me.jump + me.vy * dt);
  if (me.jump <= 0) me.vy = 0;
}

function frame(dt, now) {
  const g = state.game;
  const inGame = state.screen === 'game' && g && me.placed;
  if (inGame) {
    moveMe(dt);
    const eyeH = me.down ? 0.3 : PLAYER.eye + me.jump;
    world.setView(me.x, me.y, eyeH, me.yaw, me.down ? -0.4 : me.pitch);
    if (now - me.lastSent > 1000 / POS_HZ && !me.down) {
      send({ t: 'pos', x: Math.round(me.x * 100) / 100, y: Math.round(me.y * 100) / 100, yaw: Math.round(me.yaw * 1000) / 1000, pitch: Math.round(me.pitch * 1000) / 1000 });
      me.lastSent = now;
    }
    if (mouseDown && locked() && mode.kind === 'idle') shoot(now);
    // build preview / ability aim / tower under the crosshair
    const role = myRole();
    if (mode.kind === 'build') {
      const at = aimedTile();
      const s = TOWERS[mode.key];
      if (at) {
        const ok = canPlace(mode.key, at.tx, at.ty);
        world.showHover(at.tx, at.ty, ok, s.onPath ? 0.75 : towerStats(mode.key, 1, state.mods[role] || emptyMods(), state.team || emptyTeam()).range, ROLES[role]?.color);
        if (ghostKey !== mode.key) {
          if (ghost) world.scene.remove(ghost);
          ghost = ghostModel(mode.key);
          ghostKey = mode.key;
          world.scene.add(ghost);
        }
        ghost.visible = ok;
        toWorld(at.tx + 0.5, at.ty + 0.5, ghost.position);
      } else {
        world.showHover(null);
        if (ghost) ghost.visible = false;
      }
      if (hud.selected != null) hud.select(null);
    } else if (mode.kind === 'ability') {
      const ab = ROLES[role].ability;
      const p = world.aimGround(24);
      if (ab.target === 'path' && p) world.showHover(Math.floor(p.x), Math.floor(p.y), tileAt(world.map, Math.floor(p.x), Math.floor(p.y)) === TILE.PATH, 0, ROLES[role].color);
      else { world.hover.visible = false; world.showRing(p ? p.x : 0, p ? p.y : 0, p ? ab.radius : 0, ROLES[role].color); }
      if (ghost) ghost.visible = false;
    } else {
      world.hover.visible = false;
      if (ghost) ghost.visible = false;
      const t = aimedTower();
      if ((t?.id ?? null) !== hud.selected) hud.select(t ? t.id : null);
      if (t && TOWERS[t.key].range) world.showRing(t.x + 0.5, t.y + 0.5, towerStats(t.key, t.level, state.mods[t.role] || emptyMods(), state.team || emptyTeam()).range, ROLES[t.role].color);
      else world.showRing(0, 0, 0);
    }
    hud.renderVitals(myBody(), now - me.lastShot >= weaponCd() * 1000);
    hud.showLock(!locked() && !menuOpen && !state.gameover);
    if (now - lastMinimap > 100) {
      lastMinimap = now;
      hud.renderMinimap(world.map, g.enemies, g.players, me);
    }
  } else {
    world.orbit(world.clock);
  }
  towers.update(dt, world.clock);
  enemies.update(dt, now, world.clock, world.camera);
  players.update(dt, now, me.moving && !me.down);
  fx.update(dt, world.clock);
  labels.update(dt);
  world.update(dt, g ? g.heart / g.heartMax : 1);
}

boot().catch((err) => {
  console.error(err);
  $('boot').innerHTML = `<div class="boot-fish">🐚</div><div>Something went wrong loading the game.</div><div class="boot-err">${esc(err?.message || err)}</div>`;
});

