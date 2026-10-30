// Fish Battles — Tank Defenders (co-op): client entry point.
import { TANK, CLASSES, ENEMIES, ITEMS, EMOTE_COOLDOWN, WATER, CASTLE, COUNTDOWN, ENEMY, FINAL_WAVE, EGGS, DIFFICULTY } from '@shared/constants.js';
import { state, on, prefs, playerColorHex, playerName, isHost, myStats, classDef } from './state.js';
import { createConnection, send, getConnection } from './net.js';
import { loadModels } from './models.js';
import { World } from './scene/world.js';
import { ENEMY_COLORS } from './scene/enemies.js';
import { SnapshotBuffer } from './interp.js';
import { Input } from './input.js';
import { Hud, ABILITY_ICON } from './hud/hud.js';
import { Reticle } from './hud/reticle.js';
import { Toasts } from './hud/banners.js';
import { Shop } from './hud/shop.js';
import { Coach } from './hud/coach.js';
import { IntroCards } from './hud/intro.js';
import { WorldPointer } from './hud/pointer.js';
import { JoinScreen } from './ui/join.js';
import { LobbyScreen } from './ui/lobby.js';
import { EndScreen } from './ui/end.js';
import { openHowTo, isHowToOpen, closeHowTo } from './ui/howto.js';
import { sfx, toggleMute } from './audio.js';
import { h, esc } from './ui/dom.js';

const params = new URLSearchParams(location.search);
const useMock = params.get('mock') === '1';

const $ = (id) => document.getElementById(id);
const canvas = $('game');
const screensEl = $('screens');
const overlaysEl = $('overlays');
const toasts = new Toasts($('toasts'));
const buffer = new SnapshotBuffer();
const perf = { cpu: 0, dt: 16 };

let world, hud, shop, coach, intro, input, joinScreen, lobbyScreen, endScreen, reticle;
let reconnectEl;
let joinPending = false;
let autoRejoin = false;
let joinedOnce = false;
let pendingSolo = false;
let lastEmote = 0;
let frameData = null;
let myRec = null;
let downedAt = 0;
let spectateSlot = -1;
let lastPos = null;
let wqArmed = { low: true, crit: true };
let lastO2Beep = 0;
let lastDenied = 0;
const offscreen = new Map(); // key -> WorldPointer
let lastEggBanner = 0;
let lastEggCrack = 0;
let seenNets = false;
let victoryHold = false;

function nameHtml(slot) {
  const me = slot === state.you;
  return `<b class="pname" style="--c:${playerColorHex(slot)}">${esc(me ? 'You' : playerName(slot))}</b>`;
}

function onScreen(x, y, pad = 4) {
  const v = world.viewRect;
  return Math.abs(x - v.x) < v.hw + pad && Math.abs(y - v.y) < v.hh + pad;
}

// ------------------------------------------------------------------ boot
async function boot() {
  const conn = await createConnection(useMock);
  await loadModels();
  world = new World(canvas, $('labels'), {
    colorOf: playerColorHex,
    hatOf: (slot) => state.players.get(slot)?.hat || 'none',
    nameOf: playerName,
    isBot: (slot) => !!state.players.get(slot)?.bot,
    you: () => state.you,
    onFishDowned,
    onFishRevived,
    onFishHurt,
    onFishAttack,
    onEnemyDeath,
    onProjPop,
    onPickupGone,
    onGrimeCleared,
    onItemPlaced,
    onEggHurt,
    onEggLost,
  });

  hud = new Hud($('hud'), {
    ability: () => doAbility(world.screenToWorld(input.mouse.x, input.mouse.y)),
    mute: () => toggleMute(),
    help: () => openHowTo(overlaysEl),
    coach: () => {
      const on = coach.toggle();
      toasts.show(on ? '🎓 Coach is ON — follow the tips!' : '🎓 Coach is off. Turn it back on with 🎓.', { duration: 2200, key: 'coach' });
    },
    spectate: (slot) => {
      spectateSlot = slot;
    },
  });
  reticle = new Reticle($('hud'));
  window.addEventListener('mousemove', (e) => reticle.pointer(e, canvas));
  window.addEventListener('mousedown', (e) => reticle.pointer(e, canvas));
  document.addEventListener('mouseleave', () => reticle.leave());
  window.addEventListener('blur', () => reticle.leave());
  shop = new Shop($('hud'), { onVote: (i) => send({ t: 'vote', option: i }) });
  coach = new Coach($('hud'), { project: (x, y, z) => world.project(x, y, z), highlight: (k) => hud.highlight(k) });
  intro = new IntroCards(hud.intro);

  joinScreen = new JoinScreen(screensEl, {
    onSolo: (v) => {
      pendingSolo = true;
      state.practice = true;
      doJoin({ ...v, room: '' });
    },
    onCreate: (v) => {
      state.practice = false;
      doJoin({ ...v, room: '' });
    },
    onJoin: (v) => {
      state.practice = false;
      doJoin(v);
    },
    onHelp: () => openHowTo(overlaysEl),
  });
  lobbyScreen = new LobbyScreen(screensEl, {
    onStart: () => send({ t: 'start' }),
    onLeave: leaveRoom,
    onAddBots: (n) => send({ t: 'add_bots', count: n }),
    onRemoveBot: (slot) => send({ t: 'remove_bot', slot }),
    onSetDifficulty: (difficulty) => send({ t: 'set_difficulty', difficulty }),
    onSetClass: (cls) => {
      prefs.set('cls', cls);
      send({ t: 'set_class', cls });
    },
    onSetLook: (o) => {
      if (o.color != null) prefs.set('color', o.color);
      if (o.hat != null) prefs.set('hat', o.hat);
      send({ t: 'set_look', ...o });
    },
    onHelp: () => openHowTo(overlaysEl),
    toast: (m) => toasts.show(esc(m), { duration: 2500 }),
  });
  endScreen = new EndScreen(screensEl, { onAgain: () => send({ t: 'restart' }), onLeave: leaveRoom });
  reconnectEl = h('div.reconnect.hidden', {}, h('div.reconnect-card', {}, h('div.spinner'), h('div', {}, 'Reconnecting…')));
  overlaysEl.appendChild(reconnectEl);

  input = new Input(canvas, {
    active: () => state.phase === 'game' && !isHowToOpen(),
    canMove: () => state.serverPhase !== 'countdown',
    send: (m) => send(m),
    screenToWorld: (x, y) => world.screenToWorld(x, y),
    myPos: () => (myRec ? { x: myRec.x, y: myRec.y, radius: classDef(myRec.cls).radius } : null),
    onAction,
  });

  wireNet();
  setScreen('join');
  $('boot').classList.add('hidden');

  const session = prefs.get('session', null);
  const urlRoom = (params.get('room') || '').toUpperCase();
  conn.connect();
  if (!useMock && session && session.token && (!urlRoom || urlRoom === session.room)) {
    autoRejoin = true;
    joinScreen.show(false);
    showReconnect(true, 'Rejoining your tank…');
    doJoin({ name: prefs.get('name', 'Fish'), color: prefs.get('color', 0), hat: prefs.get('hat', 'none'), cls: prefs.get('cls', 0), room: session.room, token: session.token });
  } else if (!prefs.get('seenHowTo', false) && !params.has('nohelp')) {
    setTimeout(() => openHowTo(overlaysEl), 400);
  }

  let last = performance.now();
  const loop = (now) => {
    requestAnimationFrame(loop);
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    if (document.hidden) return;
    const t0 = performance.now();
    frame(dt, now / 1000);
    perf.cpu = perf.cpu * 0.95 + (performance.now() - t0) * 0.05;
    perf.dt = perf.dt * 0.95 + dt * 1000 * 0.05;
  };
  requestAnimationFrame(loop);
  window.__fish = { state, world, buffer, conn, perf, coach, shop, hud };
}

function doJoin(v) {
  joinPending = true;
  const msg = { t: 'join', name: v.name, color: v.color, hat: v.hat, cls: v.cls ?? 0 };
  if (v.room) msg.room = v.room;
  const session = prefs.get('session', null);
  const token = v.token || (session && v.room && session.room === v.room ? session.token : undefined);
  if (token) msg.token = token;
  state.pendingJoin = msg;
  const conn = getConnection();
  if (!conn.isOpen()) conn.connect();
  send(msg);
}

function leaveRoom() {
  prefs.del('session');
  const u = new URL(location.href);
  u.search = useMock ? '?mock=1' : '';
  location.href = u.toString();
}

// ------------------------------------------------------------------ network
function wireNet() {
  on('net:open', () => {
    if (joinedOnce && state.pendingJoin) {
      joinPending = true;
      autoRejoin = true;
      send({ ...state.pendingJoin, room: state.room, token: state.token });
    }
  });
  on('net:close', () => {
    if (joinedOnce) showReconnect(true);
  });
  on('net:snapshot', (snap) => buffer.push(snap, performance.now() / 1000));
  on('net:msg', handleMsg);
}

function showReconnect(v, text) {
  reconnectEl.classList.toggle('hidden', !v);
  reconnectEl.querySelector('.reconnect-card div:last-child').textContent = text || 'Reconnecting…';
}

function handleMsg(msg) {
  switch (msg.t) {
    case 'welcome': {
      state.you = msg.you;
      state.token = msg.token;
      state.room = msg.room;
      joinPending = false;
      autoRejoin = false;
      joinedOnce = true;
      prefs.set('session', { room: msg.room, token: msg.token });
      showReconnect(false);
      const u = new URL(location.href);
      u.searchParams.set('room', msg.room);
      history.replaceState(null, '', u.toString());
      if (pendingSolo) {
        pendingSolo = false;
        const diff = prefs.get('soloDifficulty', 'easy');
        if (DIFFICULTY[diff]) send({ t: 'set_difficulty', difficulty: diff });
        send({ t: 'add_bots', count: 3 });
        send({ t: 'start' });
      }
      break;
    }
    case 'error': {
      const m = msg.message || 'Something went wrong';
      if (joinPending || autoRejoin) {
        joinPending = false;
        pendingSolo = false;
        showReconnect(false);
        if (autoRejoin || /not found|full|over/i.test(m)) prefs.del('session');
        autoRejoin = false;
        setScreen('join');
        joinScreen.error(m);
      } else toasts.show('⚠️ ' + esc(m), { kind: 'error' });
      break;
    }
    case 'lobby':
      onLobby(msg);
      break;
    case 'countdown':
      if (state.phase !== 'game') enterGame();
      state.serverPhase = 'countdown';
      hud.showCountdown(msg.seconds);
      sfx('beep');
      break;
    case 'state':
      onState(msg);
      break;
    case 'wave_start':
      onWaveStart(msg);
      break;
    case 'wave_clear': {
      const extra = msg.interest ? ` · +${msg.interest} 🪙 chest interest` : '';
      hud.banners.show(`WAVE ${msg.wave} CLEARED!`, { icon: '🎉', sub: `+${msg.bonus} 🪙 team bonus${extra}`, kind: 'gold', duration: 2600 });
      sfx('fanfare');
      break;
    }
    case 'shop':
      state.shop = { ...msg, at: performance.now() };
      state.votes = {};
      state.votesAt = 0;
      if (state.phase === 'game') {
        shop.show(msg);
        intro.clear();
      }
      coach.notify('shop');
      break;
    case 'votes':
      state.votes = msg.votes || {};
      state.votesTimeLeft = msg.timeLeft;
      state.votesAt = performance.now();
      shop.renderVotes();
      break;
    case 'shop_result': {
      state.shopResult = msg;
      shop.showResult(msg);
      if (msg.key) {
        const def = ITEMS[msg.key];
        hud.feed.add(`🛒 Team bought <b>${esc(def?.name || msg.key)}</b>${msg.level > 1 ? ' (lvl ' + msg.level + ')' : ''}`, 'gold');
      } else hud.feed.add('💰 Team saved its credits', 'info');
      break;
    }
    case 'items':
      state.items = msg.items || [];
      world.setItems(state.items);
      shop.renderOwned();
      break;
    case 'event':
      onEvent(msg);
      break;
    case 'feed':
      onFeed(msg);
      break;
    case 'emote':
      if (world.mode === 'game') world.labels.emote(msg.slot, msg.id);
      if (msg.slot !== state.you) sfx('emote');
      break;
    case 'toast':
      if (/oxygen/i.test(msg.message || '') && performance.now() - lastDenied < 1500) break;
      toasts.show(esc(msg.message), { duration: 3000 });
      break;
    case 'gameover':
      state.gameover = msg;
      state.serverPhase = 'gameover';
      if (msg.won && state.phase === 'game') {
        // let everyone watch the eggs hatch before the results screen
        victoryHold = true;
        world.eggs.hatch();
        shop.close();
        hud.banners.clear();
        intro.clear();
        coach.hideAll();
        world.effects.clearEvents();
        hud.banners.show('YOU SAVED THE TANK!', { icon: '🎉', sub: `${msg.eggsSaved} egg${msg.eggsSaved === 1 ? '' : 's'} hatching — welcome to the world, little fish!`, kind: 'gold', duration: 3800 });
        sfx('fanfare');
        setTimeout(() => {
          victoryHold = false;
          if (state.gameover === msg) setScreen('gameover');
        }, 4200);
      } else {
        setScreen('gameover');
        sfx('gameover');
      }
      break;
    default:
      break;
  }
}

function onLobby(msg) {
  state.room = msg.room;
  state.hostSlot = msg.hostSlot;
  state.difficulty = msg.difficulty || state.difficulty || 'normal';
  state.serverPhase = msg.phase;
  state.players = new Map((msg.players || []).map((p) => [p.slot, p]));
  if (msg.phase === 'lobby') {
    if (state.phase !== 'lobby') {
      state.gameover = null;
      setScreen('lobby');
    }
    lobbyScreen.render();
  } else if (msg.phase === 'gameover') {
    if (victoryHold) return;
    if (state.gameover) {
      if (state.phase !== 'gameover') setScreen('gameover');
      else endScreen.updateHost();
    } else if (state.phase === 'game') {
      // the server sends this lobby update just before the 'gameover' message: wait for it
    } else if (state.phase !== 'lobby') setScreen('lobby');
    else lobbyScreen.render();
  } else if (state.phase !== 'game') enterGame();
}

function enterGame() {
  // a new game (or joining one in progress)
  buffer.clear();
  state.game = null;
  state.stats = new Map();
  state.shop = null;
  state.votes = {};
  state.gameover = null;
  state.bossType = null;
  victoryHold = false;
  seenNets = false;
  wqArmed = { low: true, crit: true };
  spectateSlot = -1;
  setScreen('game');
  hud.feed.clear();
  hud.banners.clear();
  intro.clear();
  shop.close();
  input.reset();
  world.setItems(state.items);
  coach.start({ practice: state.practice });
}

function setScreen(screen) {
  state.phase = screen;
  const game = screen === 'game';
  joinScreen.show(screen === 'join');
  lobbyScreen.show(screen === 'lobby');
  endScreen.show(screen === 'gameover');
  if (screen === 'gameover' && state.gameover) endScreen.render(state.gameover);
  hud.setVisible(game);
  document.body.classList.toggle('in-game', game);
  document.body.classList.toggle('game-over', screen === 'gameover');
  if (game) {
    if (world.mode !== 'game') world.setMode('game');
    world.labels.setVisible(true);
  } else if (screen === 'gameover') {
    world.labels.setVisible(false);
    world.effects.clearEvents();
    shop.close();
    coach.hideAll();
    hud.hideCountdown();
    for (const p of offscreen.values()) p.set(null);
  } else {
    world.setMode('attract');
    state.items = [];
    shop.close();
    coach.stop();
    hud.hideCountdown();
    for (const p of offscreen.values()) p.set(null);
  }
}

function onState(msg) {
  const prevPhase = state.serverPhase;
  state.game = msg;
  state.stateAt = performance.now();
  state.serverPhase = msg.phase;
  state.wave = msg.wave;
  const m = new Map();
  for (const p of msg.players || []) m.set(p.slot, p);
  state.stats = m;
  hud.onState();
  world.tank.setWaterQuality(msg.waterQuality);
  if (msg.phase !== 'countdown') hud.hideCountdown();
  if (prevPhase === 'intermission' && msg.phase === 'wave') shop.close();
  if (state.phase !== 'game' && (msg.phase === 'wave' || msg.phase === 'intermission' || msg.phase === 'countdown')) enterGame();
  // water quality warnings
  const wq = msg.waterQuality;
  if (wq < WATER.poisonThreshold && wqArmed.crit) {
    wqArmed.crit = false;
    hud.banners.show('WATER QUALITY CRITICAL!', { icon: '☠️', sub: 'Everyone is being poisoned — scrub the grime!', kind: 'danger', duration: 2800 });
    sfx('alarm');
    coach.notify('wqCrit');
  } else if (wq > WATER.poisonThreshold + 10) wqArmed.crit = true;
  if (wq < WATER.lowO2Threshold && wqArmed.low) {
    wqArmed.low = false;
    hud.feed.add('💧 The water is getting dirty — clean grime!', 'bad');
    coach.notify('wqLow');
  } else if (wq > WATER.lowO2Threshold + 10) wqArmed.low = true;
}

function onWaveStart(msg) {
  state.wave = msg.wave;
  state.serverPhase = 'wave';
  state.bossType = msg.boss ?? null;
  state.shop = null;
  state.votes = {};
  shop.close();
  hud.hideCountdown();
  const boss = msg.boss != null ? ENEMIES[msg.boss] : null;
  const final = msg.final || msg.wave >= FINAL_WAVE;
  const nets = msg.nets || 0;
  let sub = boss ? `BOSS WAVE: ${boss.name}!` : msg.wave === 1 ? 'Here they come — protect the eggs!' : 'Here comes the next wave!';
  if (final) sub = `Beat ${boss ? boss.name : 'this wave'} and the eggs hatch!`;
  if (nets) sub += ` · 🎣 ${nets} net${nets === 1 ? '' : 's'} incoming`;
  hud.banners.show(final ? 'FINAL WAVE!' : `WAVE ${msg.wave} / ${FINAL_WAVE}`, { icon: final ? '🏁' : boss ? '💀' : '🌊', sub, kind: boss || final ? 'danger' : 'event', duration: 2800 });
  sfx('horn');
  if (final) coach.notify('finalWave');
  if (nets) coach.notify('netWave');
  const types = (msg.newEnemies || []).filter((t) => ENEMIES[t]);
  if (nets && !seenNets) types.push(ENEMY.NET);
  if (nets) seenNets = true;
  if (types.length) setTimeout(() => intro.show(types), 900);
}

function onEvent(msg) {
  const fx = world.effects;
  switch (msg.kind) {
    case 'cat':
      fx.catWarn(msg.x, msg.width, msg.warn);
      hud.banners.show('THE CAT!', { icon: '🐱', sub: 'Get out of the red column!', kind: 'danger', duration: 1800 });
      sfx('alarm');
      setTimeout(() => sfx('meow'), 400);
      coach.notify('cat', msg);
      break;
    case 'cat_strike':
      fx.catStrike(msg.x, msg.width);
      setTimeout(() => sfx('thump'), 120);
      break;
    case 'boss': {
      const def = ENEMIES[msg.type];
      state.bossType = msg.type;
      hud.banners.show(`BOSS: ${def ? def.name : 'Boss'}!`, { icon: msg.type === 7 ? '🐙' : '🦈', sub: def ? def.blurb.replace(/^BOSS\.\s*/, '') : '', kind: 'danger', duration: 3000 });
      sfx('roar');
      fx.shake(1.2);
      coach.notify('boss');
      break;
    }
    case 'ink':
      fx.ink(msg.x, msg.y, msg.radius, msg.duration);
      if (onScreen(msg.x, msg.y, msg.radius)) sfx('splat', true);
      break;
    case 'slam':
      fx.slam(msg.x, msg.y, msg.radius);
      if (onScreen(msg.x, msg.y, msg.radius)) sfx('thump');
      break;
    case 'egg_alarm': {
      const now = performance.now();
      if (now - lastEggBanner > 14000) {
        lastEggBanner = now;
        hud.banners.show('RAIDERS AT THE NEST!', { icon: '🥚', sub: 'Swim back and protect the eggs!', kind: 'danger', duration: 2000 });
        sfx('alarm');
      }
      coach.notify('eggAlarm');
      break;
    }
    case 'ability': {
      const p = state.players.get(msg.slot);
      const cls = p?.cls ?? 0;
      const def = CLASSES[cls]?.ability;
      fx.ability(msg.ability, { x: msg.x, y: msg.y, tx: msg.tx, ty: msg.ty, def, color: playerColorHex(msg.slot) });
      if (msg.slot === state.you || onScreen(msg.x, msg.y)) sfx(msg.ability);
      if (msg.ability === 'scrub' && def) {
        for (const r of world.fish.recs.values()) {
          if (Math.hypot(r.x - msg.x, r.y - msg.y) < def.radius) fx.heal(r.x, r.y, 4);
        }
      }
      break;
    }
    default:
      break;
  }
}

function onFeed(msg) {
  const s = msg.slot;
  switch (msg.kind) {
    case 'downed':
      hud.feed.add(`${nameHtml(s)} ${s === state.you ? 'are' : 'is'} down! 🆘`, 'bad', s === state.you);
      break;
    case 'revived':
      hud.feed.add(msg.by != null ? `💖 ${nameHtml(msg.by)} revived ${nameHtml(s)}!` : `💖 ${nameHtml(s)} got back up!`, 'good', s === state.you || msg.by === state.you);
      if (msg.by === state.you) hud.banners.show('Nice save!', { icon: '💖', sub: `You revived ${esc(playerName(s))}`, kind: 'ally', duration: 1600 });
      break;
    case 'respawned':
      hud.feed.add(`🏰 ${nameHtml(s)} ${s === state.you ? 'are' : 'is'} back in the fight`, 'info', s === state.you);
      break;
    case 'caught':
      hud.feed.add(`🎣 ${nameHtml(s)} ${s === state.you ? 'got' : 'got'} netted! ${s === state.you ? 'Wiggle!' : 'Break the net!'}`, 'bad', true);
      if (s === state.you) {
        sfx('alarm');
        world.effects.shake(0.6);
        coach.notify('meCaught');
      } else {
        sfx('downed', true);
        coach.notify('teammateCaught', { slot: s });
      }
      break;
    case 'rescued': {
      const by = msg.by;
      const self = by === s;
      hud.feed.add(self ? `💪 ${nameHtml(s)} wiggled free of the net!` : by != null ? `🛟 ${nameHtml(by)} freed ${nameHtml(s)} from the net!` : `🛟 ${nameHtml(s)} was freed from the net!`, 'good', s === state.you || by === state.you);
      if (by === state.you && !self) hud.banners.show('Lifeguard!', { icon: '🛟', sub: `You freed ${esc(playerName(s))}`, kind: 'ally', duration: 1600 });
      if (s === state.you) hud.banners.show('FREE!', { icon: '🐟', sub: self ? 'You wiggled out!' : `Thanks, ${esc(playerName(by))}!`, kind: 'ally', duration: 1400 });
      sfx('revive');
      break;
    }
    case 'scooped':
      hud.feed.add(`🪣 ${nameHtml(s)} ${s === state.you ? 'were' : 'was'} scooped out of the tank!`, 'bad', true);
      sfx('downed');
      break;
    case 'egg_lost':
      hud.feed.add('💥 An egg was destroyed!', 'bad', true);
      hud.banners.show('EGG LOST!', { icon: '💥', sub: `${state.game?.eggsAlive != null ? Math.max(0, state.game.eggsAlive - 1) : '?'} left — guard the nest!`, kind: 'danger', duration: 2000 });
      coach.notify('eggLost');
      break;
    case 'boss_killed': {
      const by = msg.by ?? msg.slot;
      const who = by != null && by !== 255 && state.players.has(by);
      const bname = ENEMIES[msg.type]?.name || 'Boss';
      hud.banners.show(`${esc(bname).toUpperCase()} DEFEATED!`, { icon: '🏆', sub: who ? `Final blow by ${nameHtml(by)}` : 'Great teamwork!', kind: 'gold', duration: 3000 });
      hud.feed.add(`🏆 ${esc(bname)} defeated${who ? ' by ' + nameHtml(by) : ''}!`, 'gold');
      sfx('fanfare');
      break;
    }
    default:
      break;
  }
}

// ------------------------------------------------------------------ world hooks
function onFishDowned(rec) {
  world.effects.poof(rec.renderX ?? rec.x, rec.renderY ?? rec.y, playerColorHex(rec.slot), true);
  if (rec.slot === state.you) {
    downedAt = performance.now();
    spectateSlot = -1;
    world.effects.shake(1.0);
    sfx('downed');
    coach.notify('meDown');
  } else {
    if (onScreen(rec.x, rec.y)) sfx('downed');
    coach.notify('teammateDown', { slot: rec.slot });
  }
}

function onFishRevived(rec) {
  world.effects.heal(rec.x, rec.y, 8);
  world.effects.addRing(rec.x, rec.y, '#7dffb0', 4, 0.6, 0.15);
  if (rec.slot === state.you || onScreen(rec.x, rec.y)) sfx('revive');
}

function onFishHurt(rec) {
  world.effects.hit(rec.renderX ?? rec.x, rec.renderY ?? rec.y, '#ff8080');
  if (rec.slot === state.you) {
    sfx('hurt');
    world.effects.shake(0.3);
  }
}

function onFishAttack(rec) {
  if (rec.slot !== state.you) return;
  if (rec.cls === 3) sfx('zap');
  else sfx('hit');
}

function onEnemyDeath(rec) {
  const inside = Math.abs(rec.x) < TANK.W / 2 + 1 && rec.y < TANK.H + 1;
  if (!inside) return;
  const def = rec.def;
  const x = rec.renderX ?? rec.x, y = rec.renderY ?? rec.y;
  world.effects.splat(x, y, ENEMY_COLORS[rec.type] || '#9aa7b0', def.boss ? 4 : Math.max(0.8, def.radius * 0.8));
  if (def.boss) world.effects.shake(1.6);
  if (onScreen(x, y)) {
    sfx('splat', !!def.boss);
    if (def.credits) {
      world.labels.float(x, y + def.radius, `+${def.credits}🪙`, 'coin');
      sfx('coin');
    }
  }
}

function onProjPop(p) {
  const fx = world.effects;
  if (!onScreen(p.x, p.y)) return;
  switch (p.kind) {
    case 3:
      fx.addRing(p.x, p.y, '#9be8ff', 4, 0.4, 0.15);
      fx.particles.burst(p.x, p.y, 10, { color: '#d8f6ff', speed: 6, size: 0.5, life: 0.4 });
      break;
    case 4:
      fx.sparkle(p.x, p.y, '#e0ff60', 6);
      break;
    case 2:
      fx.sparkle(p.x, p.y, '#c8ffe0', 5);
      break;
    case 5:
      break;
    default:
      fx.sparkle(p.x, p.y, '#ffffff', 3);
  }
}

function onPickupGone(f) {
  if (myRec && Math.hypot(f.x - myRec.x, f.y - myRec.y) < 3) {
    sfx('eatBig');
    world.effects.heal(f.x, f.y, 3);
  } else world.effects.sparkle(f.x, f.y, '#ffb0c0', 3);
}

function onGrimeCleared(g) {
  const fx = world.effects;
  fx.sparkle(g.x, g.y, '#ffffff', 14);
  for (let i = 0; i < 5; i++) fx.glint(g.x + (Math.random() - 0.5) * 3, g.y + Math.random() * 2);
  if (myRec && Math.hypot(g.x - myRec.x, g.y - myRec.y) < 6) {
    sfx('sparkleClean');
    world.labels.float(g.x, g.y + 1, '✨ Clean!', 'clean');
  }
}

function onItemPlaced(rec, isNew) {
  const fx = world.effects;
  fx.spawnPuff(rec.x, rec.height * 0.5);
  for (let i = 0; i < 16; i++) fx.glint(rec.x + (Math.random() - 0.5) * 6, Math.random() * rec.height * 1.2);
  fx.addRing(rec.x, rec.height * 0.5, '#ffe066', 6, 0.7, 0.12);
  sfx('newItem');
  const def = ITEMS[rec.key];
  if (def) coach.notify('newItem', { key: rec.key + rec.level, x: rec.x, h: rec.top, text: `${def.emoji} ${def.name}${isNew ? ' placed' : ` upgraded to level ${rec.level}`}! ${def.desc}`, label: def.name });
}

function onEggHurt(i, egg) {
  const now = performance.now();
  const p = egg.root.position;
  if (now - lastEggCrack > 350 && onScreen(p.x, p.y)) {
    lastEggCrack = now;
    sfx('hit', true);
  }
}

function onEggLost(i, egg) {
  const p = egg.root.position;
  world.effects.splat(p.x, p.y, '#ffd8a0', 1.4);
  world.effects.shake(0.8);
  sfx('splat', true);
}

// ------------------------------------------------------------------ actions
function doAbility(p) {
  if (state.phase !== 'game' || state.serverPhase === 'countdown') return;
  if (!myRec || myRec.downed) return;
  const r = hud.tryAbility();
  if (r === true) {
    send({ t: 'ability', x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100 });
    reticle.fire();
    coach.notify('ability');
  } else if (performance.now() - lastDenied > 600) {
    lastDenied = performance.now();
    sfx('denied');
    if (r === 'o2') toasts.show('Not enough oxygen 🫧 — swim up to the surface!', { duration: 1800, key: 'ab' });
  }
}

function onAction(name, arg) {
  switch (name) {
    case 'mute':
      toggleMute();
      break;
    case 'ability':
      doAbility(arg);
      break;
    case 'dash':
      if (myRec && !myRec.downed && hud.tryDash()) sfx('dash');
      break;
    case 'vote':
      if (shop.isVoting()) shop.vote(arg);
      break;
    case 'emote': {
      const now = performance.now();
      if (now - lastEmote < EMOTE_COOLDOWN * 1000) return;
      lastEmote = now;
      send({ t: 'emote', id: arg });
      sfx('emote');
      break;
    }
    case 'help':
      if (isHowToOpen()) closeHowTo();
      else openHowTo(overlaysEl);
      break;
    case 'shopToggle':
      shop.toggle();
      break;
    case 'spectate': {
      const alive = [...world.fish.recs.values()].filter((r) => !r.downed && r.slot !== state.you).map((r) => r.slot);
      if (!alive.length) spectateSlot = -1;
      else spectateSlot = alive[(alive.indexOf(spectateSlot) + 1) % alive.length];
      break;
    }
    case 'escape':
      if (isHowToOpen()) closeHowTo();
      else if (shop.open && !shop.collapsed) shop.setCollapsed(true);
      break;
    default:
      break;
  }
}

// ------------------------------------------------------------------ per frame
function cameraTarget() {
  if (victoryHold) return { x: 0, y: 7, slow: true };
  if (myRec && !myRec.downed) {
    const f = { x: myRec.x, y: myRec.y };
    if (input.mouse.has && !input.vec.keys) {
      const w = world.screenToWorld(input.mouse.x, input.mouse.y);
      f.x += Math.max(-6, Math.min(6, (w.x - myRec.x) * 0.15));
      f.y += Math.max(-3, Math.min(3, (w.y - myRec.y) * 0.15));
    }
    // in the lower part of the tank, look a bit lower so the egg nest isn't hidden behind
    // the bottom HUD bar (fades out as you swim up)
    f.y -= Math.max(0, Math.min(1, (28 - myRec.y) / 10)) * 4.5;
    return f;
  }
  if (myRec && myRec.downed) {
    // stay on our fish (people come to revive us) unless spectating someone
    const target = spectateSlot >= 0 ? world.fish.recs.get(spectateSlot) : null;
    if (target && !target.downed) return { x: target.x, y: target.y, slow: true };
    if (performance.now() - downedAt > 4000 && myRec.revivePct === 0 && spectateSlot === -2) return { x: CASTLE.x, y: CASTLE.spawnY, slow: true };
    return { x: myRec.x, y: myRec.y + 3, slow: true };
  }
  if (lastPos) return lastPos;
  return { x: CASTLE.x, y: CASTLE.spawnY };
}

function updateOffscreen(t) {
  const want = new Map();
  for (const r of world.fish.recs.values()) {
    if (r.downed && r.slot !== state.you) want.set('d' + r.slot, { x: r.x, y: r.y, offset: 1.5, label: `🆘 ${playerName(r.slot)}`, color: '#ff4d6d' });
    else if (r.caught && r.slot !== state.you) want.set('n' + r.slot, { x: r.x, y: r.y, offset: 2.5, label: `🎣 Free ${playerName(r.slot)}!`, color: '#3ddc97' });
  }
  if (world.eggs.eggs.some((e) => e.underAttack)) want.set('nest', { x: 0, y: EGGS.positions[0].y, offset: 2.5, label: '🥚 Eggs under attack!', color: '#ff9a3c' });
  const boss = world.enemies.boss;
  if (boss) want.set('boss', { x: boss.x, y: boss.y, offset: boss.def.radius, label: `💀 ${boss.def.name}`, color: '#ff2a4a' });
  for (const [k, ptr] of offscreen) {
    if (!want.has(k)) ptr.set(null);
  }
  for (const [k, tg] of want) {
    let ptr = offscreen.get(k);
    if (!ptr) {
      ptr = new WorldPointer($('hud'), (x, y, z) => world.project(x, y, z), { offscreenOnly: true, cls: k === 'boss' ? 'boss' : 'sos' });
      offscreen.set(k, ptr);
    }
    ptr.set(tg);
    ptr.update(t);
  }
}

function updateReticle() {
  const ab = classDef(state.players.get(state.you)?.cls ?? 0).ability;
  const me = myStats();
  const rem = Math.max(0, hud.abilityReadyAt - performance.now()) / 1000;
  const intermission = state.serverPhase === 'intermission';
  const o2 = myRec ? myRec.o2Pct : me ? me.o2 : 100;
  const disabled = !myRec || myRec.downed || !!myRec.caught;
  let fish = null;
  if (!disabled) {
    const p = world.project(myRec.renderX ?? myRec.x, myRec.renderY ?? myRec.y, myRec.z ?? 0.8);
    if (p.on) fish = { x: p.x, y: p.y };
  }
  reticle.update({
    active: !isHowToOpen() && !victoryHold,
    color: '#ffe14d', // fixed bright gold: high contrast whatever color your fish is
    icon: ABILITY_ICON[ab.key] || '✨',
    progress: 1 - rem / ab.cooldown,
    ready: rem <= 0,
    noO2: o2 < ab.o2 && !intermission,
    disabled,
    fish,
  });
}

function frame(dt, t) {
  let follow = null;
  if (world.mode === 'game') {
    frameData = buffer.sample(performance.now() / 1000);
    myRec = world.fish.recs.get(state.you) || null;
    follow = cameraTarget();
    if (myRec && !myRec.downed) lastPos = { x: myRec.x, y: myRec.y };
  }
  world.update(dt, t, frameData, follow);
  if (world.mode === 'game' && state.phase === 'game') {
    myRec = world.fish.recs.get(state.you) || null;
    input.update(dt);
    const boss = world.enemies.boss;
    let myNet = null;
    for (const r of world.enemies.recs.values()) if (r.carry === state.you) myNet = r;
    hud.update(dt, { myRec, fishRecs: world.fish.recs, boss, coachOn: coach.isOn(), eggs: world.eggs.eggs, myNet });
    hud.minimap.draw(dt, { frame: frameData, view: world.viewRect, cat: world.effects.cat, items: world.items.list(), wq: state.game?.waterQuality, t });
    shop.update();
    world.grime.hints = coach.isOn() || (state.wave || 0) <= 2;
    const enemies = [...world.enemies.recs.values()];
    coach.update(dt, t, {
      me: myStats(),
      pos: myRec && !myRec.downed ? { x: myRec.x, y: myRec.y } : null,
      enemies,
      grime: frameData ? frameData.grime : [],
      fishRecs: world.fish.recs,
      moved: input.moved,
      cleaning: !!(myRec && myRec.flags & 64),
      boss,
    });
    updateOffscreen(t);
    updateReticle();
    // low oxygen alarm
    if (myRec && !myRec.downed && myRec.o2Pct < 25 && state.serverPhase === 'wave') {
      coach.notify('lowO2');
      if (performance.now() - lastO2Beep > 2200) {
        lastO2Beep = performance.now();
        sfx('o2beep');
      }
    }
    document.body.classList.toggle('wq-crit', (state.game?.waterQuality ?? 100) < WATER.poisonThreshold);
  }
  world.render(dt);
}

boot().catch((err) => {
  console.error(err);
  const b = $('boot');
  b.classList.remove('hidden');
  b.innerHTML = `<div class="boot-fish">🐟💥</div><div>Something went wrong starting the game.</div><div class="boot-err"></div>`;
  b.querySelector('.boot-err').textContent = String(err && err.message ? err.message : err);
});

export { isHost, COUNTDOWN };
