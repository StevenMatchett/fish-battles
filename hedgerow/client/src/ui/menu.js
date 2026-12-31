// Full-screen menus: join, lobby, pause/settings, match results.
import { touch } from './touch.js';
import { fileUrl } from '../url.js';
import { MODES, DIFFICULTY, CLASSES, WEAPONS, TEAMS, MAX_PLAYERS, ROOM_CODE_LENGTH } from '@shared/constants.js';
import { h, fmtTime } from './dom.js';
import { ENDING } from '@shared/story.js';
import { state, prefs, settings, saveSettings, isHost, isCoop, isStory, myInfo, canPause } from '../state.js';
import { sfx, setVolume } from '../audio.js';
import { icon } from './icons.js';
import { overlayMarks } from './survey.js';
import { mapOf } from '@shared/map.js';
import './loading.js';

const NAMES = ['Sgt. Biscuit', 'Hedge Hopper', 'Muddy Boots', 'Tin Hat', 'Old Clogs', 'Lucky Seven', 'Night Owl', 'Quick Tea'];
const btn = (cls, label, fn, o = {}) => h(`button.btn${cls}`, { onclick: () => { sfx('click'); fn(); }, ...o }, label);
const bar = (label, v) => h('div.stat', {}, h('span', {}, label), h('i', {}, h('b', { style: { width: `${Math.round(Math.max(0.04, Math.min(1, v)) * 100)}%` } })));

export function classCard(i, sel, onPick) {
  const c = CLASSES[i], w = WEAPONS[c.primary];
  const dps = (w.dmg * (w.pellets || 1) * Math.min(w.rate, 9)) / 260;
  return h(`button.class${sel ? '.sel' : ''}`, { 'aria-pressed': String(!!sel), onclick: () => { sfx('click'); onPick(i); } },
    h('span.class-gun', {}, icon(c.primary)),
    h('span.class-text', {}, h('b', {}, icon(c.key), c.name), h('small', {}, `${w.name}, ${w.kind.toLowerCase()}`), h('span.class-blurb', {}, c.blurb)),
    h('span.class-stats', {}, bar('Power', dps), bar('Range', w.far * w.floor / 90 + 0.1), bar('Mobility', ((c.speed || 1) * w.move - 0.75) * 2.4),
      h('span.class-kit', {}, `${w.mag} rounds`, c.grenades ? h('span', { 'aria-label': `${c.grenades} grenades` }, Array.from({ length: c.grenades }, () => icon('grenade'))) : null)),
  );
}

export const CONTROLS = [
  ['W A S D', 'Move'], ['Mouse', 'Look'], ['Left click', 'Fire'], ['Right click', 'Aim down sights'], ['Shift', 'Sprint'],
  ['Q / E', 'Lean left / right'], ['C', 'Crouch'], ['Z or X', 'Prone'], ['Space', 'Jump, or stand up'], ['R', 'Reload'],
  ['1 / 2 / wheel', 'Switch weapon'], ['V', 'Melee'], ['G', 'Grenade'], ['F', 'Use, hold to revive'], ['Wheel click or T', 'Mark for your team'], ['Tab', 'Scoreboard'], ['Esc', 'Menu'],
];
const TOUCH_CONTROLS = [
  ['Left thumb', 'Move'], ['Push further up', 'Sprint'], ['Right thumb', 'Look'], ['Hold Fire', 'Shoot, and drag to look'], ['Aim, lean', 'Tap on, tap off'],
  ['Double arrow', 'Jump, or stand up'], ['Button that appears', 'Use, or hold to revive'], ['Diamond', 'Mark for your team'],
];
const controlsList = () => h('div.controls', {}, (touch.on ? TOUCH_CONTROLS : CONTROLS).map(([k, v]) => h('div', {}, h('kbd', {}, k), h('span', {}, v))));
const modeButton = (k, sel, o) => h(`button.mode${sel ? '.sel' : ''}`, { 'aria-pressed': String(sel), ...o }, icon(k), h('span', {}, h('b', {}, MODES[k].name), h('small', {}, MODES[k].blurb)));

// The typed half of the briefing sheet. Numbers come from the mode table, so they stay true.
const ORDERS = {
  dm: () => ['Every soldier for themselves', 'There are no sides today. The crosses mark places you may find yourself standing.', [['Win', `${MODES.dm.score} kills`], ['Time', `${MODES.dm.minutes} minutes`]]],
  tdm: () => [`${TEAMS[0].name} against ${TEAMS[1].name}`, 'Both sides start behind the hedges and meet at the market, an island in the canal. Four bridges reach it, or you can wade.', [['Win', `${MODES.tdm.score} kills`], ['Time', `${MODES.tdm.minutes} minutes`]]],
  night: () => ['Hold until morning, every night', 'The Drowned climb out of the canal where the arrows point. Earn scrap, spend it at the stalls, and never leave anyone lying.', [['Win', 'There is no winning'], ['Time', 'As long as you last']]],
};
ORDERS.story = () => ['Walk up to the weir and shut it', 'Somebody has to turn the water off. Cross the drowned village by night, take five strongholds one after another, and hold each until its work is done. A voice on the telephone knows the way.', [['Win', 'Shut all three gates'], ['Time', 'About 15 minutes']]];
const SHEET = { town: ['ui/saint-merle.webp', 'Survey map of Saint-Merle: a market island in the canal, with houses on both banks', 1152, 864], weir: ['ui/haut-merle.webp', 'Survey map of Haut-Merle: a village along a river, with the weir at its western end', 1664, 960] };
function fillSheet(sheet, mode) {
  const [src, alt, width, height] = SHEET[mapOf(mode)], img = sheet.querySelector('img'), url = fileUrl(src);
  if (img.getAttribute('src') !== url) { Object.assign(img, { alt, width, height }); img.src = url; }
  const [title, text, facts] = ORDERS[mode]();
  sheet.querySelector('.marks').innerHTML = overlayMarks(mode);
  sheet.querySelector('.orders').replaceChildren(h('h2', {}, title), h('p', {}, text), h('dl', {}, facts.map(([k, v]) => h('div', {}, h('dt', {}, k), h('dd', {}, v)))));
}
const briefing = () => h('section.sheet.briefing', { 'aria-label': 'Briefing' },
  h('div.sheet-map', {}, h('img'), h('div.marks')),
  h('div.orders', { 'aria-live': 'polite' }));


const HOLDS = ['the landing', 'the school', 'the church', 'the pump house', 'the weir'];

export class Menus {
  constructor(el, net) {
    this.el = el;
    this.net = net; // { join, send, leave, resume }
    this.cls = prefs.get('cls', 0);
    this.soloMode = prefs.get('soloMode', 'tdm');
    this.busy = false;
  }
  show(...nodes) {
    // The lobby and pause menu redraw whenever anything changes: keep the scroll position and the focused control.
    const same = this.shown === this.open, top = this.el.scrollTop, list = () => [...this.el.querySelectorAll('button, input, select')];
    const at = same ? list().indexOf(document.activeElement) : -1, visible = at >= 0 && document.activeElement.matches(':focus-visible');
    // the lobby's name box is the same element every time, so a redraw never eats what you are typing
    const caret = same && this.caret, typing = caret ? this.nameBox : null;
    this.caret = null;
    this.el.classList.toggle('same', same);
    this.el.replaceChildren(...nodes);
    this.el.classList.remove('hidden');
    this.el.scrollTop = same ? top : 0;
    const back = typing || (at >= 0 && list()[at]);
    if (back) back.focus({ focusVisible: visible, preventScroll: true });
    if (typing) typing.setSelectionRange(...caret);
    this.shown = this.open;
  }
  hide() { this.el.classList.add('hidden'); this.el.replaceChildren(); this.open = this.shown = ''; }

  // ---------------------------------------------------------------- join
  join(error = '') {
    this.open = 'join';
    const code = (new URLSearchParams(location.search).get('room') || '').toUpperCase().slice(0, ROOM_CODE_LENGTH);
    const name = h('input.input', { type: 'text', maxlength: 16, placeholder: 'Your name', value: prefs.get('name', NAMES[Math.floor(Math.random() * NAMES.length)]), spellcheck: false, 'aria-label': 'Your name' });
    name.addEventListener('input', () => { if (name.value.trim()) prefs.set('name', name.value.trim()); });
    const room = h('input.input.code', { type: 'text', maxlength: ROOM_CODE_LENGTH, placeholder: 'CODE', value: code, spellcheck: false, 'aria-label': 'Room code' });
    const go = (extra) => {
      const n = name.value.trim() || NAMES[0];
      prefs.set('name', n);
      this.net.join({ name: n, cls: this.cls, ...extra });
    };
    const joinRoom = () => { const r = room.value.trim().toUpperCase(); if (r.length === ROOM_CODE_LENGTH) go({ room: r }); };
    room.addEventListener('input', () => { room.value = room.value.toUpperCase().replace(/[^A-Z]/g, ''); });
    for (const i of [name, room]) i.addEventListener('keydown', (e) => { if (e.key === 'Enter' && room.value) joinRoom(); });
    const sheet = briefing();
    fillSheet(sheet, this.soloMode);
    const modes = h('div.modes', {}, Object.keys(MODES).map((k) => modeButton(k, k === this.soloMode, {
      onclick: (e) => {
        sfx('click'); this.soloMode = k; prefs.set('soloMode', k); fillSheet(sheet, k);
        for (const b of modes.children) { b.classList.toggle('sel', b === e.currentTarget); b.setAttribute('aria-pressed', String(b === e.currentTarget)); }
      },
    })));
    this.show(h('div.screen.join', {},
      h('header', {}, h('h1', {}, 'Hedgerow'), h('p', {}, 'The lanes of Saint-Merle, 1944')),
      h('div.desk', {},
        h('section.panel', {},
          h('label.field', {}, h('span', {}, 'Your name'), name),
          modes, btn('.primary.big', 'Play with bots', () => go({ solo: this.soloMode })),
          h('div.friends', {}, h('h2', {}, 'With friends'),
            h('div.row', {}, btn('', 'Create a room', () => go({})), h('span.or', {}, 'or'), h('div.joincode', {}, room, btn('', 'Join room', joinRoom)))),
          error ? h('p.error', { role: 'alert' }, error) : null),
        sheet, h('details.help', { open: innerWidth > 760 && innerHeight > 680 }, h('summary', {}, 'Controls'), controlsList())),
    ));
  }

  // ---------------------------------------------------------------- lobby
  /** The match a host set up last time, to start the next room from: { mode, difficulty, score }. */
  lastMatch(mode) {
    const m = prefs.get('match', {}), k = mode || m.mode;
    return { mode: k, difficulty: m.difficulty, score: m.scores?.[k] };
  }
  setMatch(o) {
    const m = prefs.get('match', {}), mode = o.mode || state.options.mode;
    if (o.score) m.scores = { ...m.scores, [mode]: o.score };
    prefs.set('match', { ...m, mode, difficulty: o.difficulty || state.options.difficulty });
    this.net.send({ t: 'set_options', ...o, ...(o.mode ? { score: m.scores?.[mode] } : {}) });
  }
  nameField() {
    const box = this.nameBox ||= h('input.input', { type: 'text', maxlength: 16, placeholder: 'Your name', spellcheck: false, autocomplete: 'off', enterkeyhint: 'done', 'aria-label': 'Your name',
      oninput: () => this.renameSoon(600),
      // not at once: the redraw that follows would pull a button out from under the click that left the box
      onblur: () => { if (box.isConnected) this.renameSoon(350); },
      onkeydown: (e) => { if (e.key === 'Enter') { this.rename(); box.blur(); } } });
    // noted now: building the new page lifts the box out of the old one, and the focus goes with it
    this.caret = document.activeElement === box ? [box.selectionStart, box.selectionEnd] : null;
    if (!this.renaming && !this.caret) box.value = myInfo()?.name ?? '';
    return h('label.field', {}, h('span', {}, 'Your name'), box);
  }
  renameSoon(ms) { clearTimeout(this.renaming); this.renaming = setTimeout(() => this.rename(), ms); }
  /** Send the name in the box, if it is a new one. An empty box changes nothing. */
  rename() {
    clearTimeout(this.renaming); this.renaming = 0;
    const n = this.nameBox?.value.trim();
    if (state.screen !== 'lobby') return;
    if (n && n !== myInfo()?.name) { prefs.set('name', n); this.net.send({ t: 'set_name', name: n }); } else if (!n && document.activeElement !== this.nameBox) this.nameBox.value = myInfo()?.name ?? '';
  }
  lobby() {
    this.open = 'lobby';
    const host = isHost(), o = state.options, me = myInfo();
    const link = `${location.origin}${import.meta.env.BASE_URL}?room=${state.room}`;
    const pick = (list, cur, fn) => h('div.seg', {}, list.map(([v, label]) => h(`button${v === cur ? '.sel' : ''}`, { disabled: !host, onclick: () => { sfx('click'); fn(v); } }, label)));
    const row = (p) => h(`div.player${p.slot === state.you ? '.me' : ''}${p.connected ? '' : '.off'}`, {},
      icon(CLASSES[p.cls].key), h('b', {}, p.name), h('small', {}, `${p.bot ? 'bot' : p.slot === state.hostSlot ? 'host' : ''}`),
      o.mode === 'tdm' && (host || p.slot === state.you) ? h('button.mini', { title: 'Switch team', 'aria-label': `Move ${p.name} to the other team`, onclick: () => this.net.send({ t: 'set_team', slot: p.slot, team: 1 - p.team }) }, icon('swap')) : null,
      host && p.bot ? h('button.mini', { title: 'Remove bot', 'aria-label': `Remove ${p.name}`, onclick: () => this.net.send({ t: 'remove_bot', slot: p.slot }) }, icon('close')) : null);
    const all = [...state.players.values()];
    const rosters = o.mode === 'tdm'
      ? TEAMS.map((t, i) => h('div.roster', { style: { '--c': t.color } }, h('h3', {}, t.name), all.filter((p) => p.team === i).map(row)))
      : [h('div.roster.wide', { style: { '--c': '#26261f' } }, h('h3', {}, MODES[o.mode].coop ? 'The town watch' : 'Everyone for themselves'), all.map(row))];
    const copy = btn('', 'Copy invite link', () => navigator.clipboard?.writeText(link).then(() => { copy.textContent = 'Copied'; }, () => { copy.textContent = link; }));
    const bots = (n) => this.net.send({ t: 'add_bots', count: n }), full = { disabled: all.length >= MAX_PLAYERS };
    this.show(h('div.screen.lobby', {},
      h('header', {}, h('h1', {}, 'Hedgerow'), h('div.row', {}, h('span.roomlabel', {}, 'Room'), h('span.roomcode', {}, state.room), copy, btn('.ghost', 'Leave', () => { this.rename(); this.net.leave(); }))),
      h('div.cols', {},
        h('section.panel.match', {},
          this.nameField(),
          h('h2', {}, 'Match'),
          h('div.modes', {}, Object.keys(MODES).map((k) => modeButton(k, k === o.mode, { disabled: !host, onclick: () => { sfx('click'); this.setMatch({ mode: k }); } }))),
          MODES[o.mode].scores[0] ? h('div.option', {}, h('span', {}, 'Kills to win'), pick(MODES[o.mode].scores.map((s) => [s, String(s)]), o.score, (score) => this.setMatch({ score }))) : null,
          h('div.option', {}, h('span', {}, MODES[o.mode].coop ? 'Difficulty' : 'Bot skill'),
            pick(Object.entries(DIFFICULTY).map(([k, d]) => [k, d.name]), o.difficulty, (difficulty) => this.setMatch({ difficulty })))),
        h('section.sheet.roll', {}, h('h2', {}, 'Roll call', h('small', {}, `${all.length} of ${MAX_PLAYERS}`)),
          h('div.rosters', {}, rosters),
          host ? h('div.row', {}, btn('', 'Add a bot', () => bots(1), full), btn('', 'Fill with bots', () => bots(Math.max(1, (MODES[o.mode].coop ? 4 : 8) - all.length)), full)) : null),
        h('section.panel.kit-panel', {}, h('h2', {}, 'Your class'), h('div.classes', {}, CLASSES.map((_, i) => classCard(i, i === me?.cls, (c) => this.pickClass(c)))),
          host ? btn('.primary.big', 'Start match', () => { this.rename(); this.net.send({ t: 'start' }); }) : h('p.wait', {}, 'Waiting for the host to start…')),
      )));
  }
  pickClass(c) { this.cls = c; prefs.set('cls', c); this.net.send({ t: 'set_class', cls: c }); }

  // ---------------------------------------------------------------- pause / settings
  pause() {
    this.open = 'pause';
    const slider = (label, key, min, max, step, fmt = (v) => v) => {
      const val = h('output', {}, String(fmt(settings[key])));
      return h('label.set', {}, h('span', {}, label), h('input', { type: 'range', min, max, step, value: String(settings[key]), oninput: (e) => { settings[key] = Number(e.target.value); val.textContent = fmt(settings[key]); saveSettings(); setVolume(); } }), val);
    };
    const check = (label, key) => h('label.set', {}, h('span', {}, label), h('input', { type: 'checkbox', checked: settings[key], onchange: (e) => { settings[key] = e.target.checked; saveSettings(); } }));
    const choice = (label, key, list) => {
      const seg = h('div.seg', { style: { gridColumn: 'span 2' } }, list.map(([v, name]) => h(`button${settings[key] === v ? '.sel' : ''}`, { onclick: (e) => { sfx('click'); settings[key] = v; saveSettings(); for (const b of seg.children) b.classList.toggle('sel', b === e.currentTarget); } }, name)));
      return h('div.set', {}, h('span', {}, label), seg);
    };
    const night = isCoop();
    this.show(h('div.screen.pause', {}, h('div.cols', {},
      h('section.panel', {}, h('h2', {}, canPause() ? 'Paused' : 'Menu'), btn('.primary.big', 'Back to the fight', () => this.net.resume()),
        touch.on ? slider('Touch sensitivity', 'touchSens', 0.3, 3, 0.05) : slider('Mouse sensitivity', 'sens', 0.1, 4, 0.05), slider('Aiming sensitivity', 'adsSens', 0.1, 2, 0.05), slider('Field of view', 'fov', 60, 105, 1, (v) => `${v}°`), slider('Volume', 'volume', 0, 1, 0.05, (v) => `${Math.round(v * 100)}%`), isStory() ? slider('Voices', 'voice', 0, 1, 0.05, (v) => `${Math.round(v * 100)}%`) : null,
        check(touch.on ? 'Invert look' : 'Invert mouse', 'invert'), touch.on ? null : check('Toggle aim (instead of hold)', 'toggleAds'), touch.on ? null : check('Toggle lean (instead of hold)', 'toggleLean'), choice('Graphics', 'quality', [['auto', 'Auto'], ['low', 'Low'], ['medium', 'Med'], ['high', 'High']]), check('Shadows', 'shadows'), check('Blur the gun while aiming', 'aimBlur'), night ? null : check('Kill cam', 'killcam'), check('Show performance (F3)', 'perf'),
        btn('.ghost', 'Leave match', () => this.net.leave())),
      h('section.panel', {}, h('h2', {}, 'Class', h('small', {}, night ? 'when you next return' : 'from your next spawn')),
        h('div.classes', {}, CLASSES.map((_, i) => classCard(i, i === myInfo()?.cls, (c) => { this.pickClass(c); setTimeout(() => this.open === 'pause' && this.pause(), 120); }))),
        h('h2', {}, 'Controls'), controlsList()),
    )));
  }

  // ---------------------------------------------------------------- results
  over(g) {
    this.open = 'over';
    const me = g.players.find((p) => p.slot === state.you);
    let title, sub;
    if (g.mode === 'story') { const [t, s] = ENDING[g.won ? 'won' : 'lost']; title = t; sub = `${s} ${g.won ? 'Upstream' : `You reached ${HOLDS[g.wave - 1] || 'the weir'}`} in ${fmtTime(g.time)}.`.replace('Upstream in', 'It took you'); } else if (g.mode === 'night') { title = `The town fell on night ${g.wave}`; sub = `You held Saint-Merle for ${fmtTime(g.time)}`; } else if (g.mode === 'tdm') {
      title = g.winner < 0 ? 'A draw' : g.winner === me?.team ? 'Victory' : 'Defeat';
      sub = `${TEAMS[0].name} ${g.scores[0]} – ${g.scores[1]} ${TEAMS[1].name}`;
    } else { title = g.winner === state.you ? 'Victory' : `${g.players[0].name} wins`; sub = `You came ${g.players.indexOf(me) + 1} of ${g.players.length}`; }
    this.show(h('div.screen.over', {}, h('header', {}, h('h1', {}, title), h('p', {}, sub)),
      h('section.sheet', {}, scoreTable(g.players, g.mode)),
      h('div.row', {}, isHost() ? btn('.primary.big', 'Back to lobby', () => this.net.send({ t: 'restart' })) : h('p.wait', {}, 'Waiting for the host…'), btn('.big', 'Leave', () => this.net.leave()))));
  }
}

export function scoreTable(players, mode) {
  const night = MODES[mode].coop, saves = !night || players.some((p) => p.revives !== undefined); // live scores don't carry revives
  const cols = [['Name', (p) => p.name], ['Kills', (p) => p.kills], saves && [night ? 'Revives' : 'Assists', (p) => (night ? p.revives : p.assists) ?? ''], ['Deaths', (p) => p.deaths],
    night ? ['Score', (p) => p.score] : ['K/D', (p) => (p.kills / Math.max(1, p.deaths)).toFixed(1)]].filter(Boolean);
  const table = (list, cap, c) => h('table.scores', { style: { '--c': c || 'inherit' } }, cap ? h('caption', {}, cap) : null,
    h('thead', {}, h('tr', {}, cols.map(([t]) => h('th', { scope: 'col' }, t)))),
    h('tbody', {}, list.map((p) => h(`tr${p.slot === state.you ? '.me' : ''}`, {}, cols.map(([, f]) => h('td', {}, String(f(p))))))));
  if (mode !== 'tdm') return table(players);
  return h('div.twotables', {}, TEAMS.map((t, i) => table(players.filter((p) => p.team === i), t.name, t.color)));
}
