// Reef Guardians client entry: boot, screens, network wiring, mouse/keyboard input.
import { ROLES, TOWERS, ENEMIES, CARDS, BOONS, EMOTES, CURSOR_HZ } from '@shared/constants.js';
import { TILE, tileAt, buildCost, towerStats, emptyMods, emptyTeam } from '@shared/rules.js';
import { state, on, prefs, myRole, mySeat, playerName, canPause } from './state.js';
import { createConnection, send, getConnection } from './net.js';
import { World, toWorld } from './scene/world.js';
import { TowerViews, ghostModel } from './scene/towers.js';
import { EnemyViews } from './scene/enemies.js';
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

let world, towers, enemies, fx, labels, hud, joinScreen, lobbyScreen, endScreen, reconnectEl;
let pendingSolo = null; // difficulty to set up once our solo room exists
let mode = { kind: 'idle' }; // idle | build {key} | ability
let mouse = { x: -1, y: -1, tile: null, onCanvas: false };
let ghost = null, ghostKey = '';
let lastCursorSent = 0, cursorDirty = false;
let lastTimerTick = -1;
let prevPhase = '';

// ------------------------------------------------------------------ toasts
function toast(html, ms = 2600, cls = '') {
  const t = h('div.toast' + (cls ? '.' + cls : ''), { html });
  $('toasts').appendChild(t);
  setTimeout(() => t.classList.add('out'), ms);
  setTimeout(() => t.remove(), ms + 400);
}
const roleHtml = (role) => `<b style="color:${ROLES[role]?.color}">${ROLES[role]?.icon} ${role === myRole() ? 'You' : esc(seatNames(role))}</b>`;
const seatNames = (role) => [...state.players.values()].filter((p) => p.role === role).map((p) => p.name).join(' + ') || ROLES[role]?.name;

// ------------------------------------------------------------------ boot
async function boot() {
  createConnection();
  try { await document.fonts.load('800 40px "Baloo 2"'); } catch { /* fine */ }
  world = new World($('game'));
  world.setMap(state.options.map);
  towers = new TowerViews(world);
  enemies = new EnemyViews(world);
  fx = new Fx(world, towers, enemies);
  labels = new Labels($('labels'), world);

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
    onSell: (id) => { send({ t: 'sell', id }); hud.select(null); },
    onEmote: (i) => emote(i),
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
  window.__reef = { state, world, towers, enemies };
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
  fx.syncState([], []);
  labels.clear();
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
  endScreen.show(s === 'game' && state.phase === 'gameover' && !!state.gameover);
  $('labels').classList.toggle('hidden', s !== 'game');
  // the map sits between the HUD bars in game; centered behind the menus otherwise
  if (s === 'game') world.setInsets(64, 150, 10, window.innerWidth > 760 ? 235 : 0);
  else world.setInsets(0, 0);
  if (s !== 'game') setMode({ kind: 'idle' });
}

function syncScreenToPhase() {
  if (!state.room) return;
  if (state.phase === 'lobby') setScreen('lobby');
  else setScreen('game');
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

const HANDLERS = {
  welcome(m) {
    state.you = m.you;
    state.room = m.room;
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
    const me = state.players.get(state.you);
    if (me) prefs.set('role', me.role);
    world.setMap(m.options.map);
    if (was !== m.phase && m.phase === 'lobby') resetGameView();
    if (m.phase !== 'gameover') state.gameover = null;
    syncScreenToPhase();
    if (state.screen === 'lobby') lobbyScreen.render();
  },
  state(m) {
    const now = performance.now();
    state.game = m;
    state.gameAt = now;
    enemies.sync(m.enemies, now);
    fx.syncState(m.walls, m.charges);
    for (const f of m.fx) {
      fx.play(f, sfx);
      if (f[0] === 'x' && f[5] > 0 && Math.random() < 0.5) labels.float(f[3], f[4], `+${Math.round(f[5] * 10) / 10}`, 'gain');
      if (f[0] === 'l') {
        const hx = world.map.heart.x + 0.5, hy = world.map.heart.y + 0.5;
        if (f[2] > 0) labels.float(hx, hy, `-${f[2]} 🐚`, 'hurt', 1);
        if (f[3] > 0) labels.float(hx + 0.4, hy - 0.4, `🛡️ ${f[3]}`, 'shield', 1);
        document.body.classList.remove('hurt');
        void document.body.offsetWidth;
        document.body.classList.add('hurt');
      }
      if (f[0] === 'hh') labels.float(world.map.heart.x + 0.5, world.map.heart.y + 0.5, `+${f[1]} 🐚`, 'heal', 1);
    }
    labels.syncCursors(m.cursors || [], state.players, state.you);
    if (m.phase === 'build' && m.timer <= 5 && Math.ceil(m.timer) !== lastTimerTick) {
      lastTimerTick = Math.ceil(m.timer);
      if (lastTimerTick > 0) sfx('tick');
    }
    if (prevPhase !== m.phase) {
      prevPhase = m.phase;
      if (m.phase === 'wave' && mode.kind === 'idle') hud.setHint('');
    }
    hud.render(mode);
    if (state.screen !== 'game' && state.phase === 'playing') syncScreenToPhase();
  },
  towers(m) {
    state.towers = m.towers;
    state.team = m.team;
    state.mods = m.mods;
    towers.sync(m.towers);
    if (state.game) hud.render(mode);
  },
  draft(m) {
    state.draft = m;
    if (state.game) hud.render(mode);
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
      setMode(mode.kind === 'ability' ? { kind: 'idle' } : mode);
      break;
    }
    case 'wave_clear':
      sfx('clear');
      hud.showBanner(`✅ Wave ${m.wave} cleared!`, m.leaked ? `The Heart took ${m.leaked} damage` : 'Not a scratch on the Heart!', 'good');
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
    case 'boss_down': {
      const e = ENEMIES[m.type];
      hud.log(`🎉 ${ENEMY_ICON[e.key]} <b>${e.name}</b> is down!`);
      break;
    }
    case 'boon': {
      const b = BOONS[m.key];
      hud.log(`🤝 Team boon: <b>${b.icon} ${b.name}</b> — ${b.desc}`);
      toast(`🤝 Team boon: <b>${b.icon} ${b.name}</b>`, 2800);
      break;
    }
    case 'picked': {
      const c = CARDS[m.card];
      hud.log(`${roleHtml(m.role)} took ${c.icon} <b>${c.name}</b>`);
      break;
    }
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
  world.grid && (world.grid.visible = m.kind === 'build');
  const r = ROLES[myRole()];
  if (m.kind === 'build') {
    const t = TOWERS[m.key];
    hud.setHint(`Placing <b>${t.icon} ${t.name}</b> — click ${t.onPath ? 'the <b>path</b>' : 'the sand'} · right-click / Esc to stop`);
  } else if (m.kind === 'ability') hud.setHint(`<b>${r.ability.icon} ${r.ability.name}</b> — click ${r.ability.target === 'path' ? 'the path' : 'a spot'} · Esc to cancel`);
  else hud.setHint('');
  if (state.game) hud.render(mode);
}

function enterBuild(i) {
  const r = ROLES[myRole()];
  if (!r || state.phase !== 'playing') return;
  const key = r.towers[i];
  if (mode.kind === 'build' && mode.key === key) return setMode({ kind: 'idle' });
  hud.select(null);
  sfx('click');
  setMode({ kind: 'build', key });
}

function useAbility() {
  const r = ROLES[myRole()];
  const seat = mySeat();
  if (!r || !seat || !state.game) return;
  if (state.game.phase !== 'wave') return toast('Abilities work during waves.', 1800, 'error');
  if (seat.cd > 0) return toast(`${r.ability.name} recharges in ${Math.ceil(seat.cd)}s`, 1600, 'error');
  if (r.ability.target === 'none') {
    send({ t: 'ability', x: 0, y: 0 });
    return;
  }
  if (mode.kind === 'ability') return setMode({ kind: 'idle' });
  setMode({ kind: 'ability' });
}

function toggleReady() {
  const seat = mySeat();
  if (!seat || state.game?.phase !== 'build') return;
  send({ t: 'ready', on: !seat.ready });
  sfx('click');
}

function emote(i) {
  send({ t: 'emote', id: i });
}

function canPlace(key, tx, ty) {
  const map = world.map;
  if (!map) return false;
  const tile = tileAt(map, tx, ty);
  if (TOWERS[key].onPath ? tile !== TILE.PATH : tile !== TILE.SAND) return false;
  if (state.towers.some((t) => t.x === tx && t.y === ty)) return false;
  return true;
}

// ------------------------------------------------------------------ input
function wireInput() {
  const canvas = $('game');
  canvas.addEventListener('pointermove', (e) => {
    mouse.x = e.clientX;
    mouse.y = e.clientY;
    mouse.onCanvas = true;
    const p = world.pick(e.clientX, e.clientY);
    mouse.tile = p;
    cursorDirty = true;
  });
  canvas.addEventListener('pointerleave', () => {
    mouse.onCanvas = false;
    mouse.tile = null;
    send({ t: 'cursor' });
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('pointerdown', (e) => {
    if (state.screen !== 'game' || !state.game) return;
    const p = world.pick(e.clientX, e.clientY);
    if (e.button === 2) {
      if (mode.kind !== 'idle') setMode({ kind: 'idle' });
      else hud.select(null);
      return;
    }
    if (e.button === 1 || e.altKey) {
      if (p) send({ t: 'mark', x: p.x, y: p.y });
      return;
    }
    if (e.button !== 0 || !p) return;
    const tx = Math.floor(p.x), ty = Math.floor(p.y);
    if (mode.kind === 'build') {
      const key = mode.key;
      if (!canPlace(key, tx, ty)) { sfx('error'); return; }
      const seat = mySeat();
      const cost = buildCost(key, myRole(), state.mods[myRole()] || emptyMods(), state.team || emptyTeam());
      if (seat && seat.pearls < cost) { toast(`Not enough pearls (need ${cost})`, 1600, 'error'); sfx('error'); return; }
      send({ t: 'build', key, x: tx, y: ty });
      // keep placing while you can afford another (or Shift is held)
      if (!e.shiftKey && seat && seat.pearls - cost < cost) setMode({ kind: 'idle' });
      return;
    }
    if (mode.kind === 'ability') {
      send({ t: 'ability', x: p.x, y: p.y });
      setMode({ kind: 'idle' });
      return;
    }
    const t = towers.at(tx, ty);
    hud.select(t ? t.id : null);
    if (t) sfx('click');
  });

  window.addEventListener('keydown', (e) => {
    if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'TEXTAREA')) return;
    if (isHowToOpen()) return;
    const k = e.key.toLowerCase();
    if (k === 'h' || k === '?') return openHowTo(overlaysEl);
    if (k === 'm') { toggleMute(); hud.refreshMute(); return; }
    if (state.screen !== 'game' || !state.game || state.phase !== 'playing') return;
    if (k === 'escape') { if (mode.kind !== 'idle') setMode({ kind: 'idle' }); else hud.select(null); return; }
    if (k === '1' || k === '2') return enterBuild(Number(k) - 1);
    if (k === 'q') return useAbility();
    if (k === 'r') return toggleReady();
    if (k === 'p' && canPause()) return send({ t: 'pause', on: !state.paused });
    if (k === 'f' && mouse.tile) return send({ t: 'mark', x: mouse.tile.x, y: mouse.tile.y });
    if (k === 'u' && hud.selected != null) return send({ t: 'upgrade', id: hud.selected });
    if (k === 's' && hud.selected != null) {
      const t = state.towers.find((x) => x.id === hud.selected);
      if (t && t.role === myRole()) { send({ t: 'sell', id: t.id }); hud.select(null); }
      return;
    }
    const ei = EMOTE_KEYS.indexOf(k);
    if (ei >= 0) emote(ei);
  });
}

// ------------------------------------------------------------------ frame
function frame(dt, now) {
  const t = world.clock;
  const g = state.game;
  // cursor to teammates
  if (cursorDirty && mouse.tile && state.screen === 'game' && now - lastCursorSent > 1000 / CURSOR_HZ) {
    send({ t: 'cursor', x: mouse.tile.x, y: mouse.tile.y });
    lastCursorSent = now;
    cursorDirty = false;
  }
  // placement preview / ability aim / selected tower ring
  const tile = mouse.tile && mouse.onCanvas ? { x: Math.floor(mouse.tile.x), y: Math.floor(mouse.tile.y) } : null;
  const role = myRole();
  if (state.screen === 'game' && mode.kind === 'build' && tile) {
    const ok = canPlace(mode.key, tile.x, tile.y);
    const s = TOWERS[mode.key];
    world.showHover(tile.x, tile.y, ok, s.onPath ? 0.75 : s.range, ROLES[role]?.color);
    if (ghostKey !== mode.key) {
      if (ghost) world.scene.remove(ghost);
      ghost = ghostModel(mode.key);
      ghostKey = mode.key;
      world.scene.add(ghost);
    }
    ghost.visible = ok;
    toWorld(tile.x + 0.5, tile.y + 0.5, ghost.position);
  } else if (state.screen === 'game' && mode.kind === 'ability' && mouse.tile) {
    const ab = ROLES[role].ability;
    if (ab.target === 'path') {
      const ok = tile && tileAt(world.map, tile.x, tile.y) === TILE.PATH;
      world.showHover(tile.x, tile.y, ok, 0, ROLES[role].color);
    } else {
      world.hover.visible = false;
      world.showRing(mouse.tile.x, mouse.tile.y, ab.radius, ROLES[role].color);
    }
    if (ghost) ghost.visible = false;
  } else {
    world.hover.visible = false;
    if (ghost) ghost.visible = false;
    const sel = hud.selected != null ? state.towers.find((x) => x.id === hud.selected) : null;
    if (sel && TOWERS[sel.key].range) {
      world.showRing(sel.x + 0.5, sel.y + 0.5, towerRange(sel), ROLES[sel.role].color);
    } else if (state.screen === 'game' && tile && mode.kind === 'idle') {
      const hov = towers.at(tile.x, tile.y);
      world.showRing(tile.x + 0.5, tile.y + 0.5, hov && TOWERS[hov.key].range ? towerRange(hov) : 0, '#ffffff');
      document.body.style.cursor = hov ? 'pointer' : '';
    } else world.showRing(0, 0, 0);
  }
  towers.update(dt, t);
  enemies.update(dt, now, t, world.camera);
  fx.update(dt, t);
  labels.update(dt);
  world.update(dt, g ? g.heart / g.heartMax : 1);
}

const towerRange = (t) => towerStats(t.key, t.level, state.mods[t.role] || emptyMods(), state.team || emptyTeam()).range;

boot().catch((err) => {
  console.error(err);
  $('boot').innerHTML = `<div class="boot-fish">🐚</div><div>Something went wrong loading the game.</div><div class="boot-err">${esc(err?.message || err)}</div>`;
});

