// Fish Battles — Tank Supremacy: client entry point.
import { FISH_TYPE, NEUTRAL, UNITS, MAX_ARMY, ZONES, EMOTE_COOLDOWN, ALLY_REQUEST_TIMEOUT, FOOD_KIND, TANK, MAX_PLAYERS } from '@shared/constants.js';
import { state, on, emit, prefs, playerColorHex, playerName, myScore, allianceOf, areAllies, isHost } from './state.js';
import { createConnection, send, getConnection } from './net.js';
import { loadModels } from './models.js';
import { World } from './scene/world.js';
import { Podium } from './scene/podium.js';
import { SnapshotBuffer } from './interp.js';
import { Input } from './input.js';
import { Hud } from './hud/hud.js';
import { Toasts } from './hud/banners.js';
import { Scoreboard, confirmDialog } from './hud/scoreboard.js';
import { JoinScreen } from './ui/join.js';
import { LobbyScreen } from './ui/lobby.js';
import { EndScreen } from './ui/end.js';
import { openHowTo, closeHowTo } from './ui/howto.js';
import { Coach } from './hud/coach.js';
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
const perf = { cpu: 0, dt: 16 }; // smoothed ms (debug)

let world, podium, hud, input, scoreboard, joinScreen, lobbyScreen, endScreen, coach;
const PRACTICE_ROUND = 300;
let reconnectEl;
let joinPending = false;
let autoRejoin = false;
let joinedOnce = false;
let lastEmote = 0;
let frameData = null;
let myLeader = null; // interpolated frame entry for my leader
let lastMyHurt = 0;
const allyRequests = new Map(); // from -> toast handle
let prevAlliances = [];

function nameHtml(slot) {
  const me = slot === state.you;
  return `<b class="pname" style="--c:${playerColorHex(slot)}">${esc(me ? 'You' : playerName(slot))}</b>`;
}

// ------------------------------------------------------------------ boot
async function boot() {
  const conn = await createConnection(useMock);
  await loadModels();
  world = new World(canvas, $('labels'), {
    colorOf: playerColorHex,
    hatOf: (slot) => state.players.get(slot)?.hat || 'none',
    nameOf: playerName,
    isAlly: (slot) => areAllies(state.you, slot),
    you: () => state.you,
    onDeath: onFishDeath,
    onSpawn: onFishSpawn,
    onAttack: onFishAttack,
  });
  podium = new Podium();
  podium.resize(window.innerWidth, window.innerHeight);
  world.onResize = (w, hh) => podium.resize(w, hh);

  hud = new Hud($('hud'), {
    buy,
    follow: cmdFollow,
    attack: cmdAttack,
    mute: () => toggleMute(),
    scoreboard: () => scoreboard.togglePinned(),
    help: () => openHelp(),
  });
  coach = new Coach($('hud'), {
    project: (x, y, z) => world.project(x, y, z),
    highlight: (key) => hud.highlight(key),
    zoneHighlight: (i) => world.labels.zoneEls.forEach((z, k) => z.el.classList.toggle('coach-target', k === i)),
  });
  scoreboard = new Scoreboard(overlaysEl, {
    onPropose: (slot) => {
      send({ t: 'ally_request', to: slot });
      coach.notify('propose', slot);
      toasts.show(`🤝 Alliance proposed to ${nameHtml(slot)}`, { duration: 2500 });
      sfx('click');
    },
    onLeave: leaveAlliance,
  });
  joinScreen = new JoinScreen(screensEl, {
    onCreate: (v) => {
      state.practice = null;
      doJoin({ ...v, room: '' });
    },
    onJoin: (v) => {
      state.practice = null;
      doJoin(v);
    },
    onPractice: (v) => {
      state.practice = { bots: v.bots, difficulty: v.difficulty, stage: 'joining' };
      doJoin({ name: v.name, color: v.color, hat: v.hat, room: '' });
    },
    onHelp: () => openHelp(),
  });
  lobbyScreen = new LobbyScreen(screensEl, {
    onStart: (len) => send({ t: 'start', roundLength: len }),
    onLeave: leaveRoom,
    toast: (m) => toasts.show(esc(m), { duration: 2500 }),
    onAddBots: (count, difficulty) => send({ t: 'add_bots', count, difficulty }),
    onRemoveBot: (slot) => send({ t: 'remove_bot', slot }),
    onHelp: () => openHelp(),
  });
  endScreen = new EndScreen(screensEl, {
    onBack: () => send({ t: 'restart' }),
    onAgain: () => {
      if (state.practice) state.practice.stage = 'again';
      else state.practice = { bots: 0, difficulty: 'easy', stage: 'again' };
      send({ t: 'restart' });
    },
  });
  reconnectEl = h('div.reconnect.hidden', {}, h('div.reconnect-card', {}, h('div.spinner'), h('div', {}, 'Reconnecting…')));
  overlaysEl.appendChild(reconnectEl);

  input = new Input(canvas, {
    active: () => state.phase === 'playing' || state.phase === 'countdown',
    send: (m) => {
      if (state.phase === 'playing') send(m);
    },
    screenToWorld: (x, y) => world.screenToWorld(x, y),
    leaderPos: () => {
      const rec = world.fish.leaders.get(state.you);
      return rec ? { x: rec.x, y: rec.y, radius: rec.radius } : null;
    },
    onAction,
  });

  wireNet();
  setPhase('join');
  $('boot').classList.add('hidden');
  // first visit ever: explain the game before anything else
  if (!prefs.get('seenHowTo', false) && params.get('auto') !== '1') setTimeout(() => openHelp(), 400);

  // auto-rejoin
  const session = prefs.get('session', null);
  const urlRoom = (params.get('room') || '').toUpperCase();
  conn.connect();
  if (!useMock && session && session.token && (!urlRoom || urlRoom === session.room)) {
    autoRejoin = true;
    joinScreen.show(false);
    showReconnect(true, 'Rejoining your tank…');
    doJoin({ name: prefs.get('name', 'Fish'), color: prefs.get('color', 0), hat: prefs.get('hat', 'none'), room: session.room, token: session.token });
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
  window.__fish = { state, world, buffer, conn, perf }; // debugging aid
}

function openHelp() {
  openHowTo(overlaysEl, { onTipsChange: () => coach.refresh() });
  sfx('click');
}

/** Solo-with-bots rooms count as practice for the coach. */
function isPracticeLike() {
  if (state.practice) return true;
  const ps = [...state.players.values()];
  return isHost() && ps.some((p) => p.bot) && ps.filter((p) => !p.bot).length === 1;
}

function botCount() {
  let n = 0;
  for (const p of state.players.values()) if (p.bot) n++;
  return n;
}

/** Practice flow: create room -> add bots -> start, all automatic. */
function practiceFlow(msg) {
  const pr = state.practice;
  if (!pr || !isHost() || msg.state !== 'lobby') return;
  if (pr.stage === 'joining') {
    pr.stage = 'bots';
    const want = Math.max(0, Math.min(MAX_PLAYERS - state.players.size, pr.bots - botCount()));
    if (want > 0) send({ t: 'add_bots', count: want, difficulty: pr.difficulty });
    clearTimeout(pr.timer);
    pr.timer = setTimeout(() => practiceStart(true), want > 0 ? 3000 : 600);
  } else if (pr.stage === 'bots') {
    if (botCount() >= Math.min(pr.bots, MAX_PLAYERS - 1)) {
      clearTimeout(pr.timer);
      pr.timer = setTimeout(() => practiceStart(false), 900); // let the player see the bots arrive
    }
  } else if (pr.stage === 'again') {
    practiceStart(false);
  }
}

function practiceStart(timedOut) {
  const pr = state.practice;
  if (!pr || pr.stage === 'started' || state.serverState !== 'lobby' || !isHost()) return;
  clearTimeout(pr.timer);
  if (timedOut && pr.bots > 0 && botCount() === 0) toasts.show('🤖 This server has no bots yet — starting a solo round', { duration: 4000, kind: 'error' });
  pr.stage = 'started';
  send({ t: 'start', roundLength: PRACTICE_ROUND });
}

function doJoin(v) {
  joinPending = true;
  const msg = { t: 'join', name: v.name, color: v.color, hat: v.hat };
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
      // reconnect with our token
      const msg = { ...state.pendingJoin, room: state.room, token: state.token };
      joinPending = true;
      autoRejoin = true; // if the room is gone, fall back to the join screen
      send(msg);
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
  if (text) reconnectEl.querySelector('.reconnect-card div:last-child').textContent = text;
  else reconnectEl.querySelector('.reconnect-card div:last-child').textContent = 'Reconnecting…';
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
      break;
    }
    case 'error': {
      const m = msg.message || 'Something went wrong';
      if (joinPending || autoRejoin) {
        joinPending = false;
        showReconnect(false);
        if (autoRejoin || /not found/i.test(m)) prefs.del('session');
        autoRejoin = false;
        setPhase('join');
        joinScreen.error(m);
      } else {
        toasts.show('⚠️ ' + esc(m), { kind: 'error' });
      }
      break;
    }
    case 'lobby':
      onLobby(msg);
      break;
    case 'countdown':
      if (state.phase !== 'countdown' && state.phase !== 'playing') enterGame('countdown');
      state.phase = 'countdown';
      state.timeLeft = msg.roundLength;
      state.timeLeftAt = performance.now();
      state.settings.roundLength = msg.roundLength;
      hud.showCountdown(msg.seconds);
      sfx('beep');
      break;
    case 'go':
      if (state.phase !== 'playing') enterGame('playing');
      state.phase = 'playing';
      hud.showCountdown('GO!');
      sfx('go');
      break;
    case 'scores':
      onScores(msg);
      break;
    case 'event':
      onEvent(msg);
      break;
    case 'feed':
      onFeed(msg);
      break;
    case 'zone':
      onZone(msg);
      break;
    case 'ally_request':
      onAllyRequest(msg);
      break;
    case 'ally':
      onAlly(msg);
      break;
    case 'emote':
      if (world.mode === 'game') world.labels.emote(msg.slot, msg.id);
      if (msg.slot !== state.you) sfx('emote');
      break;
    case 'toast':
      toasts.show(esc(msg.message), { duration: 3000 });
      break;
    case 'end':
      state.end = msg;
      state.phase = 'ended';
      setPhase('ended');
      sfx('fanfare');
      break;
    default:
      break;
  }
}

function onLobby(msg) {
  state.room = msg.room;
  state.hostSlot = msg.hostSlot;
  state.serverState = msg.state;
  state.settings = msg.settings || state.settings;
  state.players = new Map((msg.players || []).map((p) => [p.slot, p]));
  endScreen.practice = isPracticeLike();
  if (msg.state === 'lobby') {
    if (state.phase !== 'lobby') {
      state.end = null;
      setPhase('lobby');
    } else lobbyScreen.render();
  } else if (msg.state === 'countdown' || msg.state === 'playing') {
    if (state.phase !== 'countdown' && state.phase !== 'playing') enterGame(msg.state);
  } else if (msg.state === 'ended') {
    if (state.end) {
      if (state.phase !== 'ended') setPhase('ended');
      else endScreen.updateHost();
    } else if (state.phase === 'join' || state.phase === 'boot') {
      setPhase('lobby');
    }
  }
  if (state.phase === 'lobby') lobbyScreen.render();
  practiceFlow(msg);
}

function enterGame(phase) {
  const wasGame = state.phase === 'countdown' || state.phase === 'playing';
  state.phase = phase;
  if (phase === 'countdown') {
    state.scores = null;
    state.scoreBySlot = new Map();
    state.alliances = [];
    state.frenzy = false;
  }
  setPhase(phase);
  if (!wasGame) coach.start({ practice: isPracticeLike() });
}

function setPhase(phase) {
  state.phase = phase;
  const game = phase === 'countdown' || phase === 'playing';
  joinScreen.show(phase === 'join');
  lobbyScreen.show(phase === 'lobby');
  endScreen.show(phase === 'ended');
  hud.setVisible(game);
  document.body.classList.toggle('in-game', game);
  if (game) {
    if (world.mode !== 'game') {
      world.setMode('game');
      hud.killfeed.clear();
      hud.banners.clear();
      input.reset();
    }
    world.overrideScene = null;
    world.labels.setVisible(true);
  } else if (phase === 'ended') {
    world.overrideScene = podium;
    world.labels.setVisible(false);
    world.effects.clearEvents();
    if (state.end) podium.setWinners(endScreen.render(state.end));
    scoreboard.close();
    hud.hideCountdown();
  } else {
    world.overrideScene = null;
    world.setMode('attract');
    scoreboard.close();
    hud.hideCountdown();
  }
  if (!game) {
    for (const t of allyRequests.values()) t.close();
    if (coach) coach.stop();
  }
}

function onScores(msg) {
  prevAlliances = state.alliances || [];
  state.scores = msg;
  state.timeLeft = msg.timeLeft;
  state.timeLeftAt = performance.now();
  state.frenzy = !!msg.frenzy;
  state.alliances = msg.alliances || [];
  const m = new Map();
  for (const p of msg.players || []) m.set(p.slot, p);
  state.scoreBySlot = m;
  if (state.phase === 'countdown' && msg.timeLeft > 0) {
    /* server may send scores slightly before 'go' */
  }
  hud.onScores();
  scoreboard.render();
}

const EVENT_BANNERS = {
  feeding_time: { title: 'Feeding Time!', icon: '🤚', sub: 'Food incoming — gobble it up!', kind: 'gold', sfx: 'bubbles' },
  cat: { title: 'THE CAT!', icon: '🐱', sub: 'Get out of the red zone!', kind: 'danger', sfx: 'alarm' },
  shark: { title: 'Shark!', icon: '🦈', sub: 'Swim for your lives', kind: 'danger', sfx: 'shark' },
  bubble_rush: { title: 'Bubble Rush!', icon: '🫧', sub: '+50% speed for everyone', kind: 'event', sfx: 'bubbles' },
  golden_flake: { title: 'Golden Flake!', icon: '✨', sub: 'A huge flake is sinking from the top', kind: 'gold', sfx: 'chime' },
  frenzy: { title: 'FINAL FRENZY', icon: '🔥', sub: 'Zone points are doubled!', kind: 'frenzy', sfx: 'alarm' },
  fish_for_itself: { title: 'EVERY FISH FOR ITSELF', icon: '💔', sub: 'All alliances dissolved!', kind: 'danger', sfx: 'betrayal' },
};

function onEvent(msg) {
  coach.notify('event', msg);
  const b = EVENT_BANNERS[msg.kind];
  if (b) {
    hud.banners.show(b.title, { icon: b.icon, sub: b.sub, kind: b.kind });
    sfx(b.sfx);
  }
  switch (msg.kind) {
    case 'feeding_time':
      world.effects.feedingTime(msg.duration, msg.x);
      break;
    case 'cat':
      world.effects.catWarn(msg.x, msg.width, msg.warn);
      setTimeout(() => sfx('meow'), 400);
      break;
    case 'cat_strike':
      world.effects.catStrike(msg.x, msg.width);
      setTimeout(() => sfx('thump'), 120);
      break;
    case 'bubble_rush':
      world.effects.bubbleRush(msg.duration);
      break;
    case 'frenzy':
      state.frenzy = true;
      break;
    default:
      break;
  }
}

function onFeed(msg) {
  hud.killfeed.add(msg);
  if (msg.victim === state.you) {
    coach.notify('death');
    world.effects.shake(1.0);
    hud.banners.show('Gobbled!', { icon: '😵', sub: msg.cause === 'cat' ? 'The cat got you' : msg.killer === NEUTRAL ? 'Shark snack…' : `by ${nameHtml(msg.killer)}`, kind: 'danger', duration: 1500 });
  } else if (msg.killer === state.you) {
    sfx('chime');
    hud.banners.note(`🍴 You gobbled ${nameHtml(msg.victim)}! +15`, playerColorHex(state.you));
  }
}

function onZone(msg) {
  const z = ZONES[msg.zone];
  if (!z) return;
  if (msg.owner !== NEUTRAL) {
    hud.banners.note(`🏰 ${nameHtml(msg.owner)} captured <b>${esc(z.name)}</b>`, playerColorHex(msg.owner));
    if (msg.owner === state.you) sfx('chime');
  } else if (msg.prev !== NEUTRAL) {
    hud.banners.note(`💨 ${nameHtml(msg.prev)} lost <b>${esc(z.name)}</b>`, playerColorHex(msg.prev));
    if (msg.prev === state.you) sfx('zoneLost');
  }
}

function onAllyRequest(msg) {
  const from = msg.from;
  sfx('ally');
  coach.notify('allyRequest', from);
  const t = toasts.show(`🤝 ${nameHtml(from)} wants to be allies! <span class="hint">(Y / N)</span>`, {
    kind: 'ally',
    duration: ALLY_REQUEST_TIMEOUT * 1000,
    key: 'ally-' + from,
    actions: [
      { label: 'Accept (Y)', kind: 'primary', onClick: () => respondAlly(from, true) },
      { label: 'Decline (N)', kind: 'ghost', onClick: () => respondAlly(from, false) },
    ],
  });
  allyRequests.set(from, { ...t, at: performance.now() });
  setTimeout(() => allyRequests.delete(from), ALLY_REQUEST_TIMEOUT * 1000);
}

function respondAlly(from, accept) {
  send({ t: 'ally_respond', from, accept });
  const t = allyRequests.get(from);
  if (t) t.close();
  allyRequests.delete(from);
  sfx('click');
}

function onAlly(msg) {
  const { kind, a, b } = msg;
  const involved = a === state.you || b === state.you;
  if (kind === 'formed') {
    hud.banners.note(`🤝 ${nameHtml(a)} &amp; ${nameHtml(b)} are now allies`, '#3ddc97');
    if (involved) {
      sfx('ally');
      hud.banners.show('Alliance formed!', { icon: '🤝', sub: `${nameHtml(a === state.you ? b : a)} won't hurt you (for now…)`, kind: 'ally', duration: 1800 });
    }
  } else if (kind === 'betrayal') {
    let victims = [];
    if (typeof b === 'number') victims = [b];
    else {
      const al = [...(state.alliances || []), ...prevAlliances].find((x) => x.members.includes(a));
      if (al) victims = al.members.filter((m) => m !== a);
    }
    const vt = victims.length ? victims.map(nameHtml).join(' &amp; ') : 'their allies';
    hud.banners.show(`${nameHtml(a)} BETRAYED ${vt}!`, { icon: '🐍', kind: 'danger', sub: 'Never trust a fish' });
    sfx('betrayal');
  } else if (kind === 'declined') {
    if (a === state.you) toasts.show(`🙅 ${nameHtml(b)} declined your alliance`, { duration: 2500 });
  } else if (kind === 'expired') {
    if (a === state.you) toasts.show(`⌛ ${nameHtml(b)} didn't answer your alliance request`, { duration: 2500 });
  } else if (kind === 'dissolved') {
    if (a === state.you) toasts.show('💔 Your alliance has dissolved — you are on your own', { duration: 3000 });
  }
  scoreboard.render(true);
}

// ------------------------------------------------------------------ actions
function onAction(name, arg) {
  switch (name) {
    case 'mute':
      toggleMute();
      break;
    case 'scoreboard':
      scoreboard.setHeld(arg);
      break;
    case 'buy':
      buy(arg);
      break;
    case 'attack':
      cmdAttack(arg);
      break;
    case 'follow':
      cmdFollow();
      break;
    case 'dash':
      if (hud.localDash()) sfx('dash');
      break;
    case 'emote': {
      const now = performance.now();
      if (now - lastEmote < EMOTE_COOLDOWN * 1000) return;
      lastEmote = now;
      send({ t: 'emote', id: arg });
      sfx('emote');
      break;
    }
    case 'leaveAlliance':
      leaveAlliance();
      break;
    case 'allyRespond': {
      let latest = null;
      for (const [from, t] of allyRequests) if (!latest || t.at > latest.at) latest = { from, at: t.at };
      if (latest) respondAlly(latest.from, arg);
      break;
    }
    case 'escape':
      scoreboard.close();
      closeHowTo();
      break;
    default:
      break;
  }
}

function buy(type) {
  if (state.phase !== 'playing') return;
  const u = UNITS[type];
  const me = myScore();
  if (me && me.army >= MAX_ARMY) {
    sfx('denied');
    toasts.show(`Your army is full (${MAX_ARMY})`, { duration: 1500, key: 'buy' });
    return;
  }
  if (me && me.food < u.cost) {
    sfx('denied');
    toasts.show(`Need ${u.cost - me.food} more 🍤 for a ${esc(u.name)}`, { duration: 1500, key: 'buy' });
    coach.notify('lowFood');
    return;
  }
  send({ t: 'buy', unit: type });
}

function cmdAttack(p) {
  if (state.phase !== 'playing') return;
  send({ t: 'cmd', mode: 'attack', x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100 });
  world.effects.ping(p.x, p.y, playerColorHex(state.you));
  sfx('click');
  coach.notify('attack', { x: p.x, y: p.y });
}

function cmdFollow() {
  if (state.phase !== 'playing') return;
  send({ t: 'cmd', mode: 'follow' });
  const rec = world.fish.leaders.get(state.you);
  if (rec) world.effects.ping(rec.x, rec.y, '#ffffff');
  sfx('click');
  coach.notify('follow');
}

function leaveAlliance() {
  if (!allianceOf(state.you)) {
    toasts.show("You're not in an alliance", { duration: 1500, key: 'leave' });
    return;
  }
  confirmDialog(overlaysEl, '<div class="modal-title">🐍 Betray your allies?</div><p>Everyone will see it, and you can\'t ally again for a while.</p>', 'Betray!', () => send({ t: 'ally_leave' }));
}

// ------------------------------------------------------------------ world hooks
function onFishDeath(rec) {
  const big = rec.type === FISH_TYPE.LEADER || rec.type === FISH_TYPE.SHARK;
  world.effects.poof(rec.renderX ?? rec.x, rec.renderY ?? rec.y, rec.owner === NEUTRAL ? '#9aa7b0' : playerColorHex(rec.owner), big);
  const v = world.viewRect;
  const onScreen = Math.abs(rec.x - v.x) < v.hw + 4 && Math.abs(rec.y - v.y) < v.hh + 4;
  if (onScreen || rec.owner === state.you) sfx('pop', big);
  if (rec.type === FISH_TYPE.LEADER && rec.owner === state.you) world.effects.shake(0.8);
}

function onFishSpawn(rec) {
  if (rec.owner === state.you && rec.type !== FISH_TYPE.LEADER && state.phase === 'playing') sfx('buy');
}

function onFishAttack(rec) {
  if (rec.type === FISH_TYPE.EEL) {
    const v = world.viewRect;
    if (Math.abs(rec.x - v.x) < v.hw && Math.abs(rec.y - v.y) < v.hh) sfx('zap');
  }
}

function onFoodGone(f) {
  const rec = world.fish.leaders.get(state.you);
  if (rec) {
    const d = Math.hypot(f.x - rec.x, f.y - rec.y);
    if (d < rec.radius + 2.2) {
      if (f.kind >= FOOD_KIND.GOLDEN) {
        sfx('eatBig');
        world.effects.sparkle(f.x, f.y, '#ffe066', 22);
      } else {
        sfx('eat');
        world.effects.sparkle(f.x, f.y, '#fff3a0', 5);
      }
      return;
    }
  }
  world.effects.sparkle(f.x, f.y, '#fff3a0', 2);
}

// ------------------------------------------------------------------ per frame
function frame(dt, t) {
  let follow = null;
  if (world.mode === 'game') {
    frameData = buffer.sample(performance.now() / 1000);
    myLeader = null;
    if (frameData) {
      for (const f of frameData.fish) {
        if (f.ownerIdx === state.you && f.type === FISH_TYPE.LEADER) {
          myLeader = f;
          break;
        }
      }
    }
    if (myLeader) {
      follow = { x: myLeader.x, y: myLeader.y };
      // slight look-ahead toward the cursor
      if (input.mouse.has && !input.vec.keys) {
        const w = world.screenToWorld(input.mouse.x, input.mouse.y);
        follow.x += Math.max(-6, Math.min(6, (w.x - myLeader.x) * 0.15));
        follow.y += Math.max(-3, Math.min(3, (w.y - myLeader.y) * 0.15));
      }
      if (myLeader.flags & 16 && performance.now() - lastMyHurt > 250) {
        lastMyHurt = performance.now();
        sfx('hurt');
        world.effects.shake(0.35);
      }
      state.lastLeaderPos = { x: myLeader.x, y: myLeader.y };
    } else if (state.lastLeaderPos) {
      follow = state.lastLeaderPos;
    } else {
      follow = { x: 0, y: TANK.H / 2 };
    }
  }
  if (!world.overrideScene) world.update(dt, t, frameData, follow, onFoodGone);
  if (world.mode === 'game') {
    input.update();
    hud.update(dt, t);
    coach.update(dt, t, { me: myScore(), leader: myLeader ? { x: myLeader.x, y: myLeader.y } : null, frame: frameData, playing: state.phase === 'playing' });
    hud.minimap.draw(dt, frameData, world.viewRect, world.effects.cat, t);
    if (scoreboard.open) scoreboard.render();
  }
  if (world.overrideScene === podium) endScreen.positionLabels(podium.labelPositions());
  world.render(dt);
}

boot().catch((err) => {
  console.error(err);
  const b = $('boot');
  b.classList.remove('hidden');
  b.innerHTML = `<div class="boot-fish">🐟💥</div><div>Something went wrong starting the game.</div><div class="boot-err"></div>`;
  b.querySelector('.boot-err').textContent = String(err && err.message ? err.message : err);
});

export { emit, isHost };
