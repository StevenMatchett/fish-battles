// Lobby: room code + invite link, players, pick your role (one per player; extras co-pilot),
// host picks the map and difficulty, adds bots and starts.
import { MAX_PLAYERS, NUM_ROLES, ROLES, DIFFICULTY, MAPS, FINAL_WAVE } from '@shared/constants.js';
import { h } from './dom.js';
import { state, isHost } from '../state.js';
import { RolePicker } from './roles.js';
import { sfx } from '../audio.js';

export class LobbyScreen {
  constructor(parent, a) {
    this.a = a;
    this.codeEl = h('div.room-code');
    this.copyBtn = h('button.btn.secondary', { onclick: () => this.copy() }, '🔗 Copy invite link');
    this.list = h('div.player-list');
    this.countEl = h('div.lobby-count');
    this.picker = new RolePicker((i) => { sfx('click'); a.onRole(i); }, true);
    this.addBtn = h('button.btn.ghost', { onclick: () => a.onAddBots(1), title: 'Bots take free roles and play them for you' }, '🤖 + Add bot');
    this.fillBtn = h('button.btn.ghost', { onclick: () => a.onAddBots(NUM_ROLES) }, '🤖 Fill every role');
    this.startBtn = h('button.btn.primary.big', { onclick: () => this.start() }, '▶ Start');
    this.hostBox = h('div.host-box', {}, this.addBtn, this.fillBtn, this.startBtn);
    this.waitBox = h('div.wait-box', {}, h('div.wait-fish', {}, '🐢 🐙 🦀'), h('div', {}, 'Waiting for the host to start…'));
    this.stateNote = h('div.lobby-note.hidden');
    this.diffBtns = Object.entries(DIFFICULTY).map(([key, d]) => h('button.diff-btn', { 'data-diff': key, title: d.blurb, onclick: () => { sfx('click'); a.onOptions({ difficulty: key }); } }, d.name));
    this.mapBtns = Object.entries(MAPS).map(([key, m]) => h('button.map-btn', { 'data-map': key, title: m.blurb, onclick: () => { sfx('click'); a.onOptions({ map: key }); } }, h('b', {}, m.name), h('small', {}, m.blurb)));
    this.optBlurb = h('div.diff-blurb');
    this.nameIn = h('input.input.small', { type: 'text', maxlength: 16 });
    this.nameIn.addEventListener('change', () => a.onRename(this.nameIn.value));

    this.el = h('div.screen.lobby.hidden', {},
      h('div.lobby-grid', {},
        h('div.panel.lobby-main', {},
          h('div.lobby-head', {},
            h('div', {}, h('div.lbl', {}, 'Room code'), this.codeEl),
            h('div.lobby-head-actions', {}, this.copyBtn, h('button.btn.ghost.small', { onclick: a.onLeave }, 'Leave')),
          ),
          h('div.lobby-sub', {}, this.countEl, h('span.lobby-hint', {}, 'Share the link in your meeting chat — everyone joins the same team.')),
          h('div.lbl', {}, 'Pick your role ', h('span.lbl-hint', {}, '— one each. Past six players, newcomers team up on a role as co-pilots.')),
          this.picker.el,
          this.stateNote,
          h('div.opt-row', {},
            h('div.opt-col', {}, h('div.lbl', {}, 'Map'), h('div.map-row', {}, ...this.mapBtns)),
            h('div.opt-col', {}, h('div.lbl', {}, `Difficulty · survive ${FINAL_WAVE} waves`), h('div.diff-row', {}, ...this.diffBtns), this.optBlurb),
          ),
          this.hostBox,
          this.waitBox,
        ),
        h('div.lobby-side', {},
          h('div.panel', {}, h('div.lbl', {}, 'Your name'), this.nameIn, h('div.lbl', {}, 'Team'), this.list),
          h('div.panel.lobby-help', {},
            h('div.ctl-title', {}, 'How to play (30 sec)'),
            h('ol.lh-list', {},
              h('li', {}, '🐚 Enemies swim down the trench to the ', h('b', {}, 'Coral Heart'), '. Everyone shares it.'),
              h('li', {}, '🔫 ', h('kbd', {}, 'W A S D'), ' to swim around, mouse to aim, ', h('b', {}, 'click to shoot'), '.'),
              h('li', {}, '🛠️ Press ', h('kbd', {}, '1'), ' / ', h('kbd', {}, '2'), ', aim at the seabed and click to build your role\'s towers.'),
              h('li', {}, '✨ ', h('kbd', {}, 'Q'), ' = your role\'s special ability. Look at a tower: ', h('kbd', {}, 'E'), ' upgrade.'),
              h('li', {}, '🦈 Don\'t stand in the trench — passing enemies bite!'),
              h('li', {}, '🃏 After each wave, ', h('kbd', {}, 'Tab'), ' to pick a ', h('b', {}, 'power-up'), ' and vote on a team boon.'),
              h('li', {}, '📍 ', h('kbd', {}, 'F'), ' pings the map for your team.'),
            ),
            h('button.btn.ghost.small', { onclick: () => a.onHelp() }, '❓ Full guide'),
          ),
        ),
      ),
    );
    parent.appendChild(this.el);
  }

  inviteUrl() {
    const u = new URL(location.href);
    u.search = '';
    u.searchParams.set('room', state.room);
    return u.toString();
  }

  async copy() {
    const url = this.inviteUrl();
    try {
      await navigator.clipboard.writeText(url);
      this.a.toast('Invite link copied! Paste it in the meeting chat 📋');
    } catch {
      window.prompt('Copy this invite link:', url);
    }
    sfx('click');
  }

  start() {
    this.a.onStart();
    this.startBtn.disabled = true;
    setTimeout(() => (this.startBtn.disabled = false), 2000);
  }

  render() {
    this.codeEl.textContent = state.room || '----';
    const players = [...state.players.values()].sort((a, b) => a.role - b.role || a.slot - b.slot);
    const humans = players.filter((p) => !p.bot).length;
    this.countEl.textContent = `${players.length} / ${MAX_PLAYERS} · ${humans} human${humans === 1 ? '' : 's'}, ${players.length - humans} bot${players.length - humans === 1 ? '' : 's'}`;
    const holders = new Map();
    for (const p of players) {
      if (!holders.has(p.role)) holders.set(p.role, []);
      holders.get(p.role).push({ name: p.name, bot: p.bot, you: p.slot === state.you });
    }
    const me = state.players.get(state.you);
    this.picker.set(me ? me.role : -1, holders);
    this.list.innerHTML = '';
    const host = isHost();
    for (const p of players) {
      const r = ROLES[p.role];
      const name = h('span.pl-name');
      name.textContent = p.name;
      this.list.appendChild(h('div.pl' + (p.slot === state.you ? '.me' : '') + (p.connected || p.bot ? '' : '.dc'), { style: { '--c': r.color } },
        h('span.pl-ava', {}, r.icon),
        h('div.pl-info', {}, name, h('span.pl-cls', {}, r.name)),
        p.bot ? h('span.pl-tag.bot', {}, '🤖') : null,
        p.slot === state.hostSlot ? h('span.pl-tag.host', {}, '👑') : null,
        !p.connected && !p.bot ? h('span.pl-tag.dc', {}, '💤') : null,
        host && p.bot && state.phase === 'lobby' ? h('button.pl-x', { title: 'Remove bot', onclick: () => this.a.onRemoveBot(p.slot) }, '✕') : null,
      ));
    }
    if (me && document.activeElement !== this.nameIn) this.nameIn.value = me.name;
    const inLobby = state.phase === 'lobby';
    const o = state.options;
    for (const b of this.diffBtns) { b.classList.toggle('sel', b.dataset.diff === o.difficulty); b.disabled = !host || !inLobby; }
    for (const b of this.mapBtns) { b.classList.toggle('sel', b.dataset.map === o.map); b.disabled = !host || !inLobby; }
    this.optBlurb.textContent = (DIFFICULTY[o.difficulty]?.blurb || '') + (host ? '' : ' (the host picks)');
    this.hostBox.classList.toggle('hidden', !host || !inLobby);
    this.waitBox.classList.toggle('hidden', host || !inLobby);
    const freeRoles = NUM_ROLES - holders.size;
    this.addBtn.disabled = this.fillBtn.disabled = freeRoles === 0 || players.length >= MAX_PLAYERS;
    this.startBtn.textContent = players.length === 1 ? '▶ Start (just me)' : `▶ Start with ${holders.size} role${holders.size === 1 ? '' : 's'}`;
    const notes = { playing: 'A game is in progress — you\'ll jump right in!', gameover: 'Game over — waiting for the host…' };
    this.stateNote.textContent = notes[state.phase] || '';
    this.stateNote.classList.toggle('hidden', !notes[state.phase]);
  }

  show(v) {
    this.el.classList.toggle('hidden', !v);
    if (v) this.render();
  }
}
