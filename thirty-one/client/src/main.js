// Thirty-One client entry: boot, screens, network wiring, input.
import { cardLabel, cardSuit, isRed, fmtScore } from '@shared/cards.js';
import { sanitizeAvatar } from '@shared/avatar.js';
import { state, on, prefs, isHost, myTurn, playerName, seatOrder, graceLeft, canPause, turnElapsed } from './state.js';
import { createConnection, send, getConnection } from './net.js';
import { loadModels, loadFile } from './models.js';
import { LOCATIONS, locationOf } from './locations.js';
import { World } from './scene/world.js';
import { TableView } from './scene/table.js';
import { Labels } from './scene/labels.js';
import { initCards } from './scene/cards.js';
import { initIcons, iconFor } from './scene/icons.js';
import { JoinScreen } from './ui/join.js';
import { LobbyScreen } from './ui/lobby.js';
import { Hud, EMOTE_KEYS } from './ui/hud.js';
import { EndScreen } from './ui/end.js';
import { Wardrobe } from './ui/wardrobe.js';
import { openHowTo, closeHowTo, isHowToOpen } from './ui/howto.js';
import { sfx, toggleMute, audioCtx, musicOut } from './audio.js';
import { startMusic, setMusicLocation, setMusicIntense } from './music.js';
import { SoundControl } from './ui/sound.js';
import { h, esc } from './ui/dom.js';

const $ = (id) => document.getElementById(id);
const screensEl = $('screens');
const overlaysEl = $('overlays');

let world, table, labels, hud, joinScreen, lobbyScreen, endScreen, wardrobePanel, wardrobe, reconnectEl;
let pendingSolo = 0;
let joinPending = false;
let wardrobeOpen = false;
let lastTurnMine = false;
let lastTick = 0;
let drag = null;
let locKey = 'lounge';
let locSwitch = 0;

// ------------------------------------------------------------------ toasts
function toast(html, ms = 2600) {
  const t = h('div.toast', { html });
  $('toasts').appendChild(t);
  setTimeout(() => t.classList.add('out'), ms);
  setTimeout(() => t.remove(), ms + 400);
}

const nameHtml = (slot) => `<b class="pname">${slot === state.you ? 'You' : esc(playerName(slot))}</b>`;
const cardHtml = (id) => `<span class="card-chip ${isRed(cardSuit(id)) ? 'red' : 'blk'}">${cardLabel(id)}</span>`;

// ------------------------------------------------------------------ boot
async function boot() {
  const bootMsg = $('boot-msg');
  createConnection();
  // shared models + only the location we'll start in (other rooms load when someone picks them)
  const startLoc = locationOf('lounge'); // everyone starts in the lounge
  await Promise.all([
    loadModels((p) => { bootMsg.textContent = `Setting up the table… ${Math.round(p * 100)}%`; }, [...Object.values(LOCATIONS).map((l) => l.file), 'bodies_stand.glb']),
    loadFile(startLoc.file),
  ]);
  loadFile('bodies_stand.glb'); // only the podium needs these, so they don't hold up the first screen
  try {
    await document.fonts.load('700 40px "Fredoka"');
  } catch { /* fine */ }
  world = new World($('game'));
  initCards(world.renderer);
  initIcons(world.renderer);
  labels = new Labels($('labels'), (v) => world.project(v));
  world.setLocation(startLoc);
  locKey = startLoc.key;
  table = new TableView(world, labels, startLoc.key);
  setMusicLocation(startLoc.key);
  table.names = playerName;
  table.preview.setLook(prefs.get('avatar', null) || undefined);
  table.seatZoom = prefs.get('zoom', 1);

  joinScreen = new JoinScreen(screensEl, {
    onSolo: (v, bots) => { pendingSolo = bots; doJoin({ ...v, room: '' }); },
    onCreate: (v) => { pendingSolo = 0; doJoin({ ...v, room: '' }); },
    onJoin: (v) => { pendingSolo = 0; doJoin(v); },
    onHelp: () => openHowTo(overlaysEl),
    onLook: (look) => table.preview.setLook(look),
  });
  lobbyScreen = new LobbyScreen(screensEl, {
    onStart: () => send({ t: 'start' }),
    onLeave: leaveRoom,
    onAddBots: (n) => send({ t: 'add_bots', count: n }),
    onRemoveBot: (slot) => send({ t: 'remove_bot', slot }),
    onSetOptions: (o) => send({ t: 'set_options', ...o }),
    onVoteLocation: (location) => send({ t: 'vote_location', location }),
    onWardrobe: () => openWardrobe(true),
    onPuzzles: () => hud.puzzles.toggle(),
    onRename: (name) => {
      prefs.set('name', name);
      send({ t: 'set_look', name });
    },
    onHelp: () => openHowTo(overlaysEl),
    toast: (m) => toast(esc(m)),
  });
  hud = new Hud($('hud'), {
    onKnock: () => act({ t: 'knock' }),
    onDraw: (from) => act({ t: 'draw', from }),
    onEmote: (i) => emote(i),
    onHelp: () => openHowTo(overlaysEl),
    onLeave: () => { if (confirm('Leave the table?')) leaveRoom(); },
    onPause: (on) => send({ t: 'pause', on }),
  });
  endScreen = new EndScreen(screensEl, { onAgain: () => send({ t: 'restart' }), onLeave: leaveRoom });
  wardrobe = new Wardrobe({ onChange: (look) => {
    prefs.set('avatar', look);
    table.preview.setLook(look);
    send({ t: 'set_look', avatar: look });
  } });
  wardrobePanel = h('div.screen.wardrobe-screen.hidden', {},
    h('div.panel.wd-panel', {}, h('h2', {}, '👗 Your look'), wardrobe.el, h('button.btn.primary', { onclick: () => openWardrobe(false) }, '✔ Done')));
  screensEl.appendChild(wardrobePanel);
  reconnectEl = h('div.reconnect.hidden', {}, h('div.reconnect-card', {}, h('div.spinner'), h('div.reconnect-msg', {}, 'Reconnecting…')));
  overlaysEl.appendChild(reconnectEl);

  new SoundControl($('overlays'));
  startMusic();
  wireNet();
  wireInput();
  setScreen('join');
  $('boot').classList.add('hidden');

  const session = prefs.get('session', null);
  const urlRoom = (new URLSearchParams(location.search).get('room') || '').toUpperCase();
  getConnection().connect();
  if (session && session.token && (!urlRoom || urlRoom === session.room)) {
    joinScreen.show(false);
    showReconnect(true, 'Rejoining your table…');
    doJoin({ name: prefs.get('name', 'Player'), avatar: prefs.get('avatar', null), room: session.room, token: session.token });
  } else if (!prefs.get('seenHowTo', false) && !new URLSearchParams(location.search).has('nohelp')) {
    prefs.set('seenHowTo', true);
    setTimeout(() => openHowTo(overlaysEl), 500);
  }

  let last = performance.now();
  const loop = (now) => {
    requestAnimationFrame(loop);
    const dt = Math.max(0, Math.min(0.25, (now - last) / 1000));
    last = now;
    if (document.hidden) return;
    frame(dt);
  };
  requestAnimationFrame(loop);
  window.__31 = { state, world, table, iconFor };
  Object.defineProperty(window, '__music', { get: () => ({ ctx: audioCtx(), bus: musicOut() }) });
}

function doJoin(v) {
  joinPending = true;
  const msg = { t: 'join', name: v.name, avatar: sanitizeAvatar(v.avatar) };
  if (v.room) msg.room = v.room;
  const session = prefs.get('session', null);
  const token = v.token || (session && v.room && session.room === v.room ? session.token : undefined);
  if (token) msg.token = token;
  state.pendingJoin = msg;
  if (!getConnection().isOpen()) getConnection().connect();
  send(msg);
}

function leaveRoom() {
  send({ t: 'leave' });
  prefs.del('session');
  state.room = '';
  state.you = -1;
  state.players.clear();
  state.table = null;
  state.gameover = null;
  state.phase = 'lobby';
  state.paused = false;
  setKnockMode(false);
  table.sync(null);
  table.setPlayers(new Map(), [], -1);
  labels.clear();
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
  // one puzzle panel (games in progress carry over): it sits in the lobby or the HUD
  const pzHome = s === 'lobby' ? lobbyScreen.el : hud.el;
  if (hud.puzzles.el.parentNode !== pzHome) {
    hud.puzzles.close();
    pzHome.appendChild(hud.puzzles.el);
  }
  joinScreen.show(s === 'join');
  lobbyScreen.show(s === 'lobby' && !wardrobeOpen);
  hud.show(s === 'game');
  endScreen.show(s === 'gameover');
  wardrobePanel.classList.toggle('hidden', !wardrobeOpen || s === 'join');
  $('labels').classList.toggle('hidden', s === 'join' || wardrobeOpen);
  table.setMode(s === 'join' || wardrobeOpen ? 'dressing' : s === 'gameover' ? 'podium' : 'seat');
  table.sidePanel = s === 'lobby' || s === 'gameover';
  document.body.dataset.screen = s;
}

function screenForPhase() {
  if (!state.room) return 'join';
  if (state.phase === 'lobby') return 'lobby';
  if (state.phase === 'gameover' && state.gameover) return 'gameover';
  return 'game';
}

function openWardrobe(v) {
  wardrobeOpen = v;
  if (v) {
    const me = state.players.get(state.you);
    wardrobe.set(me ? me.avatar : prefs.get('avatar', null));
    table.preview.setLook(wardrobe.look);
  }
  setScreen(screenForPhase());
}

// ------------------------------------------------------------------ network
function relayout() {
  table.setPlayers(state.players, seatOrder(), state.you);
}

function wireNet() {
  on('net:open', () => {
    showReconnect(false);
    if (state.room && !joinPending) {
      const session = prefs.get('session', null);
      if (session) doJoin({ name: prefs.get('name', 'Player'), avatar: prefs.get('avatar', null), room: session.room, token: session.token });
    }
  });
  on('net:close', () => {
    if (state.room) showReconnect(true, 'Reconnecting…');
  });
  on('net:msg', (m) => {
    switch (m.t) {
      case 'welcome': {
        joinPending = false;
        showReconnect(false);
        state.you = m.you;
        state.room = m.room;
        prefs.set('session', { room: m.room, token: m.token });
        const u = new URL(location.href);
        u.searchParams.set('room', m.room);
        history.replaceState(null, '', u.toString());
        if (pendingSolo) {
          send({ t: 'add_bots', count: pendingSolo });
          pendingSolo = 0;
        }
        break;
      }
      case 'error':
        joinPending = false;
        showReconnect(false);
        if (state.pendingJoin?.token) prefs.del('session');
        if (!state.room) {
          setScreen('join');
          joinScreen.error(m.message);
        } else toast(esc(m.message));
        break;
      case 'lobby': {
        const prevPlayers = state.players;
        const before = new Set(prevPlayers.keys());
        const prevPhase = state.phase;
        state.hostSlot = m.hostSlot;
        state.options = m.options;
        state.locVotes = m.locVotes || {};
        state.phase = m.phase;
        state.paused = !!m.paused;
        state.players = new Map(m.players.map((p) => [p.slot, p]));
        state.lobbyAt = performance.now();
        if (state.screen !== 'join' || state.room) {
          const inGame = m.phase === 'playing';
          for (const p of m.players) {
            if (p.slot === state.you) continue;
            const was = prevPlayers.get(p.slot);
            if (!before.has(p.slot) && before.size) {
              sfx('join');
              hud.feed(inGame ? `👋 ${esc(p.name)} pulled up a chair — dealt in next hand` : `👋 ${esc(p.name)} pulled up a chair`);
            } else if (was && was.connected && !p.connected && !p.bot) {
              hud.feed(`📡 ${esc(p.name)} lost connection — holding their seat for ${p.graceLeft}s`);
            } else if (was && !was.connected && p.connected) {
              hud.feed(`✅ ${esc(p.name)} is back`);
            }
          }
          for (const [slot, was] of prevPlayers) {
            if (!state.players.has(slot) && slot !== state.you && !was.bot) hud.feed(was.connected ? `🚪 ${esc(was.name)} left the table` : `🚪 ${esc(was.name)} didn't make it back`);
          }
        }
        if (m.phase === 'lobby') {
          state.table = null;
          state.gameover = null;
          setKnockMode(false);
          if (prevPhase !== 'lobby') table.sync(null);
        }
        if (m.options?.location && m.options.location !== locKey) switchLocation(m.options.location);
        relayout();
        lobbyScreen.render();
        hud.renderPause();
        if (state.room) setScreen(screenForPhase());
        break;
      }
      case 'table': {
        const prev = state.table;
        state.table = m;
        state.tableAt = performance.now();
        if (!prev || prev.seats.length !== m.seats.length || prev.seats.some((s, i) => s.slot !== m.seats[i].slot)) relayout();
        table.sync(m);
        setKnockMode(m.phase === 'turn' && m.knocker >= 0); // the last draws
        const mine = myTurn();
        if (mine && !lastTurnMine) {
          sfx('turn');
          hud.banner('Your turn!', 'small', 1.1);
        }
        lastTurnMine = mine;
        updateHint();
        hud.render(currentPreview());
        break;
      }
      case 'ev':
        onEvent(m);
        break;
      case 'gameover':
        state.gameover = m;
        sfx(m.winners.includes(state.you) ? 'win' : 'gameover');
        endScreen.render();
        // let the last showdown land, then the podium
        setTimeout(() => {
          if (state.gameover !== m) return;
          table.showPodium(m, state.players);
          setScreen(screenForPhase());
        }, 1800);
        break;
      case 'emote':
        table.emote(m.slot, m.id);
        if (m.slot !== state.you) sfx('emote');
        break;
      case 'toast':
        toast(esc(m.message));
        sfx('denied');
        break;
    }
  });
}

/** Move everyone's view to another location (loads its room the first time). */
async function switchLocation(key) {
  const loc = locationOf(key);
  const my = ++locSwitch;
  const slow = setTimeout(() => showReconnect(true, `Heading to ${loc.emoji} ${loc.name}…`), 250);
  await loadFile(loc.file);
  clearTimeout(slow);
  showReconnect(false);
  if (my !== locSwitch) return; // the host changed their mind meanwhile
  locKey = loc.key;
  prefs.set('location', loc.key);
  world.setLocation(loc);
  table.setLocation(loc.key);
  setMusicLocation(loc.key);
  relayout();
  if (state.table) table.sync(state.table);
}

function onEvent(ev) {
  table.event(ev);
  switch (ev.k) {
    case 'deal':
      hud.feed(`🃏 Hand ${ev.hand} — ${nameHtml(ev.dealer)} deal${ev.dealer === state.you ? '' : 's'}${ev.decks > 1 ? ` (${ev.decks} decks)` : ''}`);
      break;
    case 'draw':
      if (ev.from === 'discard') hud.feed(`${nameHtml(ev.slot)} took ${cardHtml(ev.card)} from the discard pile`);
      break;
    case 'discard':
      hud.feed(`${nameHtml(ev.slot)} threw away ${cardHtml(ev.card)}`);
      break;
    case 'knock':
      sfx('knock');
      setKnockMode(true);
      hud.feed(`👊 ${nameHtml(ev.slot)} knocked!`);
      hud.banner(`👊 ${ev.slot === state.you ? 'You knocked!' : esc(playerName(ev.slot)) + ' knocked!'}<small>${ev.slot === state.you ? 'everyone else gets one last draw' : 'one last draw each'}</small>`, 'knock', 2.2);
      break;
    case 'joined':
      break; // fed from the lobby update
    case 'seated':
      hud.feed(`🪑 ${nameHtml(ev.slot)} ${ev.slot === state.you ? 'are' : 'is'} dealt in with ${ev.lives} ❤️`);
      break;
    case 'void':
      hud.feed('🔁 Only one player was left in that hand — redealing');
      break;
    case 'reshuffle':
      hud.feed('🔀 The discard pile was shuffled back into the deck');
      break;
    case 'timeout':
      hud.feed(`⏰ ${nameHtml(ev.slot)} ran out of time`);
      break;
    case 'showdown': {
      const r = ev;
      const iLost = r.losers.includes(state.you);
      const iPlayed = r.reveal.some((x) => x.slot === state.you); // out or waiting: only watching
      const names = (list) => list.map((s) => (s === state.you ? 'You' : esc(playerName(s)))).join(' & ');
      if (r.reason === '31') {
        sfx('blitz');
        const me31 = r.blitz.includes(state.you);
        hud.banner(`🎯 31!<small>${me31 ? 'Everyone else loses a life!' : `${names(r.blitz)} — ${iPlayed ? 'you lose' : 'everyone else loses'} a life`}</small>`, 'blitz', 2.8);
        hud.feed(`🎯 ${names(r.blitz)} hit 31!`);
      } else {
        const low = r.reveal.find((x) => x.slot === r.losers[0]);
        if (iPlayed) setTimeout(() => sfx(iLost ? 'lose' : 'win'), 800);
        const knockerLost = r.knocker >= 0 && r.losers.includes(r.knocker);
        const verdict = `${names(r.losers)} ${r.losers.length > 1 ? 'lose' : 'loses'} ${knockerLost && r.losers.length === 1 ? '2 lives' : 'a life'}`;
        if (!iPlayed) hud.banner(`💔 Hand over<small>${verdict}</small>`, '', 2.4);
        else hud.banner(iLost ? `💔 You lose ${r.lost[state.you] > 1 ? '2 lives' : 'a life'}` + `<small>lowest hand${low ? ` (${fmtScore(low.total)})` : ''}${knockerLost && r.knocker === state.you ? ' — knocker pays double!' : ''}</small>` : `😅 Safe!<small>${verdict}</small>`, iLost ? 'lose' : 'win', 2.4);
        hud.feed(`💔 ${names(r.losers)} had the lowest hand${low ? ` (${fmtScore(low.total)})` : ''}`);
      }
      for (const s of r.eliminated) hud.feed(`💀 ${nameHtml(s)} ${s === state.you ? 'are' : 'is'} out of the game`);
      break;
    }
  }
}

/** Someone knocked, so these are the last draws: the band gets tense and the screen edges throb red. */
function setKnockMode(on) {
  setMusicIntense(on);
  $('knock-veil').classList.toggle('on', on);
}

function act(msg) {
  if (!myTurn()) return;
  if (state.paused) return toast('The game is paused — resume to play.');
  sfx('click');
  send(msg);
}

let lastEmote = 0;
function emote(i) {
  if (!state.room || performance.now() - lastEmote < 1200) return;
  lastEmote = performance.now();
  send({ t: 'emote', id: i });
}

// ------------------------------------------------------------------ choosing cards
function currentPreview() {
  const t = state.table;
  const hv = table.hover;
  if (!myTurn() || t.step !== 'discard' || !hv || hv.type !== 'hand') return null;
  return table.previewDiscard(hv.i);
}

function updateHint() {
  const t = state.table;
  if (!t || !myTurn()) {
    const seat = t?.seats.find((x) => x.slot === state.you);
    hud.setHint(seat?.out ? '💀 You\'re out — watch every hand, or pass the time with a puzzle' : '');
    return;
  }
  if (t.step === 'discard') hud.setHint(t.you?.took != null ? 'Click a card to throw away (not the one you just took)' : 'Click a card to throw away');
  else if (t.knocker >= 0) hud.setHint('Last draw! Take the deck or the face-up card.');
  else hud.setHint('Click the deck or the face-up card to draw — or knock 👊');
}

function choose(hit) {
  const t = state.table;
  if (!myTurn() || !hit || !t) return;
  if (t.step === 'draw' && (hit.type === 'stock' || hit.type === 'discard')) return act({ t: 'draw', from: hit.type });
  if (t.step === 'discard' && hit.type === 'hand') {
    const id = t.you?.hand[hit.i];
    if (id != null && id === t.you.took) {
      toast('You can\'t throw back the card you just picked up.');
      sfx('denied');
      return;
    }
    table.setHover(null);
    return act({ t: 'discard', hi: hit.i });
  }
}

function wireInput() {
  const canvas = $('game');
  const DRAG_PX = 6; // less than this between press and release = a click
  canvas.addEventListener('pointermove', (e) => {
    if (drag) {
      if (drag.spin) {
        table.spinPreview((e.clientX - drag.x) * 0.012);
      } else {
        if (!drag.moved && Math.hypot(e.clientX - drag.sx, e.clientY - drag.sy) > DRAG_PX) {
          drag.moved = true;
          canvas.style.cursor = 'grabbing';
          table.setHover(null);
        }
        if (drag.moved) world.addLook(e.clientX - drag.x, e.clientY - drag.y);
      }
      drag.x = e.clientX;
      drag.y = e.clientY;
      if (drag.spin || drag.moved) return;
    }
    if (state.screen !== 'game') return;
    const hit = myTurn() ? table.pick(e.clientX, e.clientY) : null;
    const prev = table.hover;
    table.setHover(hit);
    canvas.style.cursor = hit ? 'pointer' : 'grab';
    if ((hit && (!prev || prev.type !== hit.type || prev.i !== hit.i)) || (!hit && prev)) hud.render(currentPreview());
  });
  canvas.addEventListener('pointerdown', (e) => {
    canvas.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, moved: false, spin: table.mode === 'dressing', button: e.button };
  });
  const endDrag = (e, cancelled) => {
    const d = drag;
    drag = null;
    if (!d || d.spin) return;
    canvas.style.cursor = '';
    // letting go glides the view back to your seat's normal view
    if (d.moved) world.resetLook();
    // a press that didn't move is a click: pick a card / pile
    if (!cancelled && !d.moved && d.button === 0 && state.screen === 'game') choose(table.pick(e.clientX, e.clientY));
  };
  canvas.addEventListener('pointerup', (e) => endDrag(e, false));
  canvas.addEventListener('pointercancel', (e) => endDrag(e, true));
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    // the podium shot is framed to fit inside the room: no zooming there
    if (table.mode === 'podium') return;
    // line/page wheel modes (Firefox) report small numbers: scale to pixels
    const dy = e.deltaMode === 1 ? e.deltaY * 33 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY;
    const z = world.addZoom(dy);
    if (table.mode === 'seat') {
      table.seatZoom = z;
      prefs.set('zoom', z);
      hud.lookedAround();
    }
  }, { passive: false });
  window.addEventListener('keydown', (e) => {
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return;
    const k = e.key.toLowerCase();
    if (k === 'escape') {
      if (isHowToOpen()) closeHowTo();
      else hud.puzzles.close();
      return;
    }
    if (k === 'h') return isHowToOpen() ? closeHowTo() : openHowTo(overlaysEl);
    if (k === 'm') {
      toggleMute();
      return;
    }
    if (!state.room) return;
    if (k === 'p' && state.screen === 'game' && canPause()) return hud.a.onPause(!state.paused);
    const ei = EMOTE_KEYS.indexOf(k);
    if (ei >= 0) return emote(ei);
    if (state.screen !== 'game' || !myTurn()) return;
    if (['1', '2', '3', '4'].includes(k)) choose({ type: 'hand', i: Number(k) - 1 });
    else if (k === 'd' || k === ' ') choose({ type: 'stock' });
    else if (k === 'f') choose({ type: 'discard' });
    else if (k === 'k') act({ t: 'knock' });
  });
}

// ------------------------------------------------------------------ per frame
function frame(dt) {
  world.frame(dt);
  if (table.mode === 'seat' && world.looking) hud.lookedAround();
  if (state.screen === 'game') {
    const left = hud.tick();
    if (myTurn() && left != null && left < 6 && Math.ceil(left) !== lastTick) {
      lastTick = Math.ceil(left);
      sfx('tick');
    }
  }
  updateTags();
  labels.update(dt);
}

function updateTags() {
  if (state.screen === 'join' || wardrobeOpen) return;
  if (table.mode === 'podium') {
    for (const slot of table.seats.keys()) labels.dropTag(slot); // the podium has its own tags
    return;
  }
  const t = state.table;
  const inGame = !!t && state.phase !== 'lobby';
  const seats = inGame ? new Map(t.seats.map((s) => [s.slot, s])) : null;
  for (const [slot, sv] of table.seats) {
    const p = state.players.get(slot);
    if (!p) continue;
    if (slot === state.you && table.mode === 'seat') {
      labels.dropTag(slot);
      continue;
    }
    const s = seats?.get(slot);
    const turn = inGame && t.phase === 'turn' && t.turn === slot;
    let status = '';
    const grace = graceLeft(slot);
    if (grace != null) status = `📡 back in ${grace}s?`;
    else if (!p.connected && !p.bot) status = '💤 away';
    else if (inGame && !s) status = '🍺 at the bar';
    else if (s?.joining) status = '🪑 joins next hand';
    else if (s?.out) status = '💀 out';
    else if (turn) status = '🤔 thinking…';
    else if (inGame && t.knocker === slot) status = '👊 knocked';
    let frac = null;
    if (turn) frac = Math.max(0, t.turnLeft - turnElapsed()) / (t.turnMax || 1);
    labels.tag(slot, sv.avatar.headTop(), {
      maxLives: t?.lives ?? state.options?.lives,
      name: p.name, lives: s ? (s.out || s.joining ? null : s.lives) : state.phase === 'lobby' ? state.options?.lives : null, status, me: slot === state.you, turn, frac,
      host: slot === state.hostSlot && state.phase === 'lobby', bot: p.bot, dim: !!s?.out || (!p.connected && !p.bot),
      winner: t?.phase === 'showdown' && t.result?.blitz.includes(slot), dealer: inGame && t.dealer === slot && t.phase !== 'over',
    });
  }
}

boot().catch((err) => {
  console.error(err);
  const b = $('boot');
  b.classList.remove('hidden');
  $('boot-msg').textContent = 'Something went wrong loading the game. Try refreshing.';
  b.appendChild(h('div.boot-err', {}, String(err?.message || err)));
});
