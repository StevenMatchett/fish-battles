// Full-screen menus: join, lobby, pause/settings, match results.
import { MODES, DIFFICULTY, CLASSES, WEAPONS, TEAMS, MAX_PLAYERS, ROOM_CODE_LENGTH } from '@shared/constants.js';
import { h, fmtTime } from './dom.js';
import { state, prefs, settings, saveSettings, isHost, myInfo, canPause } from '../state.js';
import { sfx, setVolume } from '../audio.js';

const NAMES = ['Sgt. Biscuit', 'Hedge Hopper', 'Muddy Boots', 'Tin Hat', 'Old Clogs', 'Lucky Seven', 'Night Owl', 'Quick Tea'];
const btn = (cls, label, fn, o = {}) => h(`button.btn${cls}`, { onclick: () => { sfx('click'); fn(); }, ...o }, label);
const bar = (label, v) => h('div.stat', {}, h('span', {}, label), h('i', {}, h('b', { style: { width: `${Math.round(Math.min(1, v) * 100)}%` } })));

export function classCard(i, sel, onPick) {
  const c = CLASSES[i], w = WEAPONS[c.primary];
  const dps = (w.dmg * (w.pellets || 1) * Math.min(w.rate, 9)) / 260;
  return h(`button.class${sel ? '.sel' : ''}`, { onclick: () => { sfx('click'); onPick(i); } },
    h('div.class-top', {}, h('span.class-icon', {}, c.icon), h('div', {}, h('b', {}, `${i + 1}  ${c.name}`), h('small', {}, `${w.name} · ${w.kind}`))),
    h('p', {}, c.blurb),
    bar('Power', dps), bar('Range', w.far * w.floor / 90 + 0.1), bar('Mobility', ((c.speed || 1) * w.move - 0.75) * 2.4),
  );
}

export const CONTROLS = [
  ['W A S D', 'Move'], ['Mouse', 'Look'], ['Left click', 'Fire'], ['Right click', 'Aim down sights'], ['Shift', 'Sprint'],
  ['Q / E', 'Lean left / right'], ['C', 'Crouch'], ['Z or X', 'Prone'], ['Space', 'Jump, or stand up'], ['R', 'Reload'],
  ['1 / 2 / wheel', 'Switch weapon'], ['V', 'Melee'], ['G', 'Grenade'], ['F', 'Use: buy, hold to revive'], ['Tab', 'Scoreboard'], ['Esc', 'Menu'],
];
const controlsList = () => h('div.controls', {}, CONTROLS.map(([k, v]) => h('div', {}, h('kbd', {}, k), h('span', {}, v))));

export class Menus {
  constructor(el, net) {
    this.el = el;
    this.net = net; // { join, send, leave, resume }
    this.cls = prefs.get('cls', 0);
    this.soloMode = prefs.get('soloMode', 'tdm');
    this.busy = false;
  }
  show(...nodes) { this.el.replaceChildren(...nodes); this.el.classList.remove('hidden'); }
  hide() { this.el.classList.add('hidden'); this.el.replaceChildren(); this.open = ''; }

  // ---------------------------------------------------------------- join
  join(error = '') {
    this.open = 'join';
    const code = (new URLSearchParams(location.search).get('room') || '').toUpperCase().slice(0, ROOM_CODE_LENGTH);
    const name = h('input.input', { type: 'text', maxlength: 16, placeholder: 'Your name', value: prefs.get('name', NAMES[Math.floor(Math.random() * NAMES.length)]), spellcheck: false, 'aria-label': 'Your name' });
    const room = h('input.input.code', { type: 'text', maxlength: ROOM_CODE_LENGTH, placeholder: 'CODE', value: code, spellcheck: false, 'aria-label': 'Room code' });
    const go = (extra) => {
      const n = name.value.trim() || NAMES[0];
      prefs.set('name', n);
      this.net.join({ name: n, cls: this.cls, ...extra });
    };
    const joinRoom = () => { const r = room.value.trim().toUpperCase(); if (r.length === ROOM_CODE_LENGTH) go({ room: r }); };
    room.addEventListener('input', () => { room.value = room.value.toUpperCase().replace(/[^A-Z]/g, ''); });
    for (const i of [name, room]) i.addEventListener('keydown', (e) => { if (e.key === 'Enter' && room.value) joinRoom(); });
    const modes = h('div.modes', {}, Object.entries(MODES).map(([k, m]) => h(`button.mode${k === this.soloMode ? '.sel' : ''}`, {
      onclick: (e) => { sfx('click'); this.soloMode = k; prefs.set('soloMode', k); for (const b of modes.children) b.classList.toggle('sel', b === e.currentTarget); },
    }, h('b', {}, `${m.icon} ${m.name}`), h('small', {}, m.blurb))));
    this.show(h('div.screen.join', {},
      h('header', {}, h('h1', {}, 'Hedgerow'), h('p', {}, 'A first-person shooter in the lanes of Saint-Merle, 1944')),
      h('div.cols', {},
        h('section.panel', {}, h('h2', {}, 'Play now'), modes, btn('.primary.big', 'Play with bots', () => go({ solo: this.soloMode }))),
        h('section.panel', {}, h('h2', {}, 'Play with friends'), h('label', {}, 'Name'), name,
          btn('.big', 'Create a room', () => go({})),
          h('div.row', {}, room, btn('', 'Join room', joinRoom)),
          error ? h('p.error', { role: 'alert' }, error) : null,
          h('h2', {}, 'Controls'), controlsList()),
      ),
    ));
  }

  // ---------------------------------------------------------------- lobby
  lobby() {
    this.open = 'lobby';
    const host = isHost(), o = state.options, me = myInfo();
    const link = `${location.origin}${import.meta.env.BASE_URL}?room=${state.room}`;
    const pick = (list, cur, fn) => h('div.seg', {}, list.map(([v, label]) => h(`button${v === cur ? '.sel' : ''}`, { disabled: !host, onclick: () => { sfx('click'); fn(v); } }, label)));
    const row = (p) => h(`div.player${p.slot === state.you ? '.me' : ''}${p.connected ? '' : '.off'}`, {},
      h('span', {}, CLASSES[p.cls].icon), h('b', {}, p.name), h('small', {}, `${p.bot ? 'bot' : p.slot === state.hostSlot ? 'host' : ''}`),
      o.mode === 'tdm' && (host || p.slot === state.you) ? h('button.mini', { title: 'Switch team', onclick: () => this.net.send({ t: 'set_team', slot: p.slot, team: 1 - p.team }) }, '⇄') : null,
      host && p.bot ? h('button.mini', { title: 'Remove bot', onclick: () => this.net.send({ t: 'remove_bot', slot: p.slot }) }, '✕') : null);
    const all = [...state.players.values()];
    const rosters = o.mode === 'tdm'
      ? TEAMS.map((t, i) => h('div.roster', { style: { '--c': t.color } }, h('h3', {}, t.name), all.filter((p) => p.team === i).map(row)))
      : [h('div.roster.wide', { style: { '--c': '#e8c15a' } }, h('h3', {}, o.mode === 'night' ? 'The town watch' : 'Everyone for themselves'), all.map(row))];
    const copy = btn('', 'Copy invite link', () => navigator.clipboard?.writeText(link).then(() => { copy.textContent = 'Copied'; }, () => { copy.textContent = link; }));
    this.show(h('div.screen.lobby', {},
      h('header', {}, h('h1', {}, 'Hedgerow'), h('div.row', {}, h('span.roomcode', {}, state.room), copy, btn('.ghost', 'Leave', () => this.net.leave()))),
      h('div.cols', {},
        h('section.panel', {},
          h('h2', {}, 'Match'),
          h('div.modes', {}, Object.entries(MODES).map(([k, m]) => h(`button.mode${k === o.mode ? '.sel' : ''}`, { disabled: !host, onclick: () => { sfx('click'); this.net.send({ t: 'set_options', mode: k }); } }, h('b', {}, `${m.icon} ${m.name}`), h('small', {}, m.blurb)))),
          MODES[o.mode].scores[0] ? h('label', {}, 'Kills to win') : null,
          MODES[o.mode].scores[0] ? pick(MODES[o.mode].scores.map((s) => [s, String(s)]), o.score, (score) => this.net.send({ t: 'set_options', score })) : null,
          h('label', {}, o.mode === 'night' ? 'Difficulty' : 'Bot skill'),
          pick(Object.entries(DIFFICULTY).map(([k, d]) => [k, d.name]), o.difficulty, (difficulty) => this.net.send({ t: 'set_options', difficulty })),
          h('div.rosters', {}, rosters),
          host ? h('div.row', {}, btn('', '+ Bot', () => this.net.send({ t: 'add_bots', count: 1 }), { disabled: all.length >= MAX_PLAYERS }), btn('', 'Fill with bots', () => this.net.send({ t: 'add_bots', count: Math.max(1, (o.mode === 'night' ? 4 : 8) - all.length) }), { disabled: all.length >= MAX_PLAYERS })) : null),
        h('section.panel', {}, h('h2', {}, 'Your class'), h('div.classes', {}, CLASSES.map((_, i) => classCard(i, i === me?.cls, (c) => this.pickClass(c)))),
          host ? btn('.primary.big', 'Start match', () => this.net.send({ t: 'start' })) : h('p.wait', {}, 'Waiting for the host to start…')),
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
    const night = state.options.mode === 'night';
    this.show(h('div.screen.pause', {}, h('div.cols', {},
      h('section.panel', {}, h('h2', {}, canPause() ? 'Paused' : 'Menu'), btn('.primary.big', 'Back to the fight', () => this.net.resume()),
        slider('Mouse sensitivity', 'sens', 0.1, 4, 0.05), slider('Aiming sensitivity', 'adsSens', 0.1, 2, 0.05), slider('Field of view', 'fov', 60, 105, 1, (v) => `${v}°`), slider('Volume', 'volume', 0, 1, 0.05, (v) => `${Math.round(v * 100)}%`),
        check('Invert mouse', 'invert'), check('Toggle aim (instead of hold)', 'toggleAds'), check('Toggle lean (instead of hold)', 'toggleLean'), choice('Graphics', 'quality', [['auto', 'Auto'], ['low', 'Low'], ['medium', 'Med'], ['high', 'High']]), check('Shadows', 'shadows'), check('Blur the gun while aiming', 'aimBlur'),
        btn('.ghost', 'Leave match', () => this.net.leave())),
      h('section.panel', {}, h('h2', {}, 'Class', h('small', {}, night ? ' when you next return' : ' from your next spawn')),
        h('div.classes', {}, CLASSES.map((_, i) => classCard(i, i === myInfo()?.cls, (c) => { this.pickClass(c); setTimeout(() => this.open === 'pause' && this.pause(), 120); }))),
        h('h2', {}, 'Controls'), controlsList()),
    )));
  }

  // ---------------------------------------------------------------- results
  over(g) {
    this.open = 'over';
    const me = g.players.find((p) => p.slot === state.you);
    let title, sub;
    if (g.mode === 'night') { title = `The town fell on night ${g.wave}`; sub = `You held Saint-Merle for ${fmtTime(g.time)}`; } else if (g.mode === 'tdm') {
      title = g.winner < 0 ? 'A draw' : g.winner === me?.team ? 'Victory' : 'Defeat';
      sub = `${TEAMS[0].name} ${g.scores[0]} – ${g.scores[1]} ${TEAMS[1].name}`;
    } else { title = g.winner === state.you ? 'Victory' : `${g.players[0].name} wins`; sub = `You came ${g.players.indexOf(me) + 1} of ${g.players.length}`; }
    this.show(h('div.screen.over', {}, h('header', {}, h('h1', {}, title), h('p', {}, sub)),
      h('section.panel', {}, scoreTable(g.players, g.mode),
        h('div.row', {}, isHost() ? btn('.primary.big', 'Back to lobby', () => this.net.send({ t: 'restart' })) : h('p.wait', {}, 'Waiting for the host…'), btn('.ghost', 'Leave', () => this.net.leave())))));
  }
}

export function scoreTable(players, mode) {
  const night = mode === 'night';
  const head = h('tr', {}, ['', 'Kills', night ? 'Revives' : 'Assists', 'Deaths', night ? 'Score' : 'K/D'].map((t) => h('th', {}, t)));
  const row = (p) => h(`tr${p.slot === state.you ? '.me' : ''}`, {}, h('td', {}, p.name), h('td', {}, String(p.kills)), h('td', {}, String((night ? p.revives : p.assists) ?? '')), h('td', {}, String(p.deaths)), h('td', {}, night ? String(p.score) : (p.kills / Math.max(1, p.deaths)).toFixed(1)));
  if (mode !== 'tdm') return h('table.scores', {}, head, players.map(row));
  return h('div.twotables', {}, TEAMS.map((t, i) => h('table.scores', { style: { '--c': t.color } }, h('caption', {}, t.name), head.cloneNode(true), players.filter((p) => p.team === i).map(row))));
}
