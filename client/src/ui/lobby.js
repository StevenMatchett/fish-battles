// Lobby: room code, invite link, players, host settings + start.
import { ROUND_LENGTHS, DEFAULT_ROUND_LENGTH, MAX_PLAYERS, COLORS } from '@shared/constants.js';
import { h } from './dom.js';
import { state, isHost, playerColorHex } from '../state.js';
import { fishIcon } from '../scene/icons.js';
import { controlsHtml } from '../hud/hud.js';
import { sfx } from '../audio.js';

export class LobbyScreen {
  constructor(parent, { onStart, onLeave, toast }) {
    this.onStart = onStart;
    this.toast = toast;
    this.roundLength = DEFAULT_ROUND_LENGTH;
    this.codeEl = h('div.room-code');
    this.copyBtn = h('button.btn.secondary', { onclick: () => this.copy() }, '🔗 Copy invite link');
    this.list = h('div.player-list');
    this.countEl = h('div.lobby-count');
    this.lengths = h('div.lengths');
    ROUND_LENGTHS.forEach((len) => {
      this.lengths.appendChild(h('button.len-btn', { 'data-len': len, onclick: () => this.setLength(len) }, `${Math.round(len / 60)} min`));
    });
    this.startBtn = h('button.btn.primary.big', { onclick: () => this.start() }, '▶ Start Round');
    this.hostBox = h('div.host-box', {}, h('label.lbl', {}, 'Round length'), this.lengths, this.startBtn);
    this.waitBox = h('div.wait-box', {}, h('div.wait-fish', {}, '🐟 🐠 🐡'), h('div', {}, 'Waiting for the host to start…'));
    this.stateNote = h('div.lobby-note.hidden');
    this.el = h(
      'div.screen.lobby.hidden',
      {},
      h('div.lobby-grid', {},
        h('div.panel.lobby-main', {},
          h('div.lobby-head', {},
            h('div', {}, h('div.lbl', {}, 'Room code'), this.codeEl),
            h('div.lobby-head-actions', {}, this.copyBtn, h('button.btn.ghost.small', { onclick: onLeave }, 'Leave')),
          ),
          h('div.lobby-sub', {}, this.countEl),
          this.list,
          this.stateNote,
          this.hostBox,
          this.waitBox,
        ),
        h('div.panel.lobby-help', { html: controlsHtml() }),
      ),
    );
    parent.appendChild(this.el);
    this.setLength(state.settings.roundLength || DEFAULT_ROUND_LENGTH, true);
  }

  setLength(len, silent) {
    this.roundLength = len;
    if (!silent) this.touchedLength = true;
    [...this.lengths.children].forEach((b) => b.classList.toggle('sel', Number(b.dataset.len) === len));
    if (!silent) sfx('click');
  }

  inviteUrl() {
    const u = new URL(location.href);
    u.search = '';
    u.searchParams.set('room', state.room);
    if (state.mock) u.searchParams.set('mock', '1');
    return u.toString();
  }

  async copy() {
    const url = this.inviteUrl();
    try {
      await navigator.clipboard.writeText(url);
      this.toast('Invite link copied! Paste it in the meeting chat 📋');
    } catch {
      window.prompt('Copy this invite link:', url);
    }
    sfx('click');
  }

  start() {
    this.onStart(this.roundLength);
    this.startBtn.disabled = true;
    setTimeout(() => (this.startBtn.disabled = false), 2000);
  }

  render() {
    this.codeEl.textContent = state.room || '----';
    const players = [...state.players.values()].sort((a, b) => a.slot - b.slot);
    this.countEl.textContent = `${players.length} / ${MAX_PLAYERS} fish in the tank`;
    this.list.innerHTML = '';
    for (const p of players) {
      const color = COLORS[p.color] || playerColorHex(p.slot);
      const icon = fishIcon('goldfish', color, p.hat);
      const name = h('span.pl-name', {});
      name.textContent = p.name;
      const row = h(
        'div.pl' + (p.slot === state.you ? '.me' : '') + (p.connected ? '' : '.dc'),
        { style: { '--c': color } },
        icon ? h('img.pl-ava', { src: icon, alt: '' }) : h('div.pl-ava'),
        name,
        p.slot === state.hostSlot ? h('span.pl-tag.host', {}, '👑 Host') : null,
        p.slot === state.you ? h('span.pl-tag', {}, 'You') : null,
        !p.connected ? h('span.pl-tag.dc', {}, '💤 away') : null,
      );
      this.list.appendChild(row);
    }
    const host = isHost();
    this.hostBox.classList.toggle('hidden', !host || state.serverState !== 'lobby');
    this.waitBox.classList.toggle('hidden', host || state.serverState !== 'lobby');
    const notes = { countdown: 'Round starting…', playing: 'A round is in progress — you will jump in!', ended: 'Round over — waiting for the host…' };
    this.stateNote.textContent = notes[state.serverState] || '';
    this.stateNote.classList.toggle('hidden', !notes[state.serverState]);
    if (!this.touchedLength && state.settings.roundLength) this.setLength(state.settings.roundLength, true);
  }

  show(v) {
    this.el.classList.toggle('hidden', !v);
    if (v) this.render();
  }
}
