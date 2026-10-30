// Lobby panel (you're already seated at the table): invite link, who's here, house rules,
// bots, the wardrobe, and the host's big Deal button.
import { MAX_PLAYERS, OPTIONS, autoDecks } from '@shared/constants.js';
import { h, esc } from './dom.js';
import { state, isHost } from '../state.js';
import { iconFor } from '../scene/icons.js';
import { sfx } from '../audio.js';

export class LobbyScreen {
  constructor(parent, a) {
    this.a = a;
    this.codeEl = h('div.room-code');
    this.list = h('div.player-list');
    this.countEl = h('div.lobby-count');
    this.optLives = h('div.seg');
    for (const v of OPTIONS.lives) this.optLives.appendChild(h('button.seg-btn', { 'data-v': v, onclick: () => this.opt({ lives: v }) }, `${v} ${v === 1 ? 'life' : 'lives'}`));
    this.optDecks = h('div.seg');
    for (const v of OPTIONS.decks) this.optDecks.appendChild(h('button.seg-btn', { 'data-v': v, onclick: () => this.opt({ decks: v }) }, v ? `${v} deck${v > 1 ? 's' : ''}` : 'Auto'));
    this.optTrips = h('div.seg');
    for (const v of OPTIONS.trips) this.optTrips.appendChild(h('button.seg-btn', { 'data-v': v, onclick: () => this.opt({ trips: v }) }, `Three of a kind = ${v % 1 ? '30½' : v}`));
    this.optNote = h('div.opt-note');
    this.addBtn = h('button.btn.ghost', { onclick: () => a.onAddBots(1) }, '🤖 + Bot');
    this.fillBtn = h('button.btn.ghost', { onclick: () => a.onAddBots(Math.max(1, 6 - state.players.size)) }, '🤖 Fill to 6');
    this.dealBtn = h('button.btn.primary.big', { onclick: () => this.deal() }, '🃏 Deal!');
    this.hostBox = h('div.host-box', {}, h('div.bot-row', {}, this.addBtn, this.fillBtn), this.dealBtn);
    this.waitBox = h('div.wait-box', {}, '⏳ Waiting for the host to deal…');
    this.note = h('div.lobby-note.hidden');
    this.el = h('div.screen.lobby.hidden', {},
      h('div.panel.lobby-panel', {},
        h('div.lobby-head', {},
          h('div', {}, h('div.lbl', {}, 'Table code'), this.codeEl),
          h('div.lobby-head-actions', {},
            h('button.btn.secondary.small', { onclick: () => this.copy() }, '🔗 Copy invite'),
            h('button.btn.ghost.small', { onclick: a.onLeave }, 'Leave'))),
        h('div.lobby-sub', {}, this.countEl, h('span.lbl-hint', {}, 'Send the link to friends — up to 12 at the table.')),
        this.list,
        h('button.btn.ghost.wardrobe-btn', { onclick: a.onWardrobe }, '👗 Change my look'),
        this.note,
        h('div.rules-box', {},
          h('div.lbl', {}, 'House rules', h('span.lbl-hint.host-only', {}, ' (host picks)')),
          this.optLives, this.optDecks, this.optTrips, this.optNote),
        this.hostBox,
        this.waitBox,
        h('button.btn.ghost.small', { onclick: a.onHelp }, '❓ How to play'),
      ));
    parent.appendChild(this.el);
  }

  opt(o) {
    if (!isHost()) return;
    sfx('click');
    this.a.onSetOptions(o);
  }

  deal() {
    this.a.onStart();
    this.dealBtn.disabled = true;
    setTimeout(() => (this.dealBtn.disabled = false), 1500);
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
      this.a.toast('Invite link copied! 📋');
    } catch {
      window.prompt('Copy this invite link:', url);
    }
    sfx('click');
  }

  render() {
    this.codeEl.textContent = state.room || '----';
    const players = [...state.players.values()].sort((a, b) => a.slot - b.slot);
    const humans = players.filter((p) => !p.bot).length;
    this.countEl.textContent = `${players.length}/${MAX_PLAYERS} at the table · ${humans} human${humans === 1 ? '' : 's'}`;
    const host = isHost();
    this.list.innerHTML = '';
    let missing = false;
    for (const p of players) {
      const icon = iconFor('species', p.avatar.species, p.avatar, '');
      if (!icon) missing = true;
      const row = h('div.pl' + (p.slot === state.you ? '.me' : '') + (p.connected || p.bot ? '' : '.dc'), {},
        icon ? h('img.pl-ava', { src: icon, alt: '' }) : h('div.pl-ava'),
        h('span.pl-name', { html: esc(p.name) }),
        p.bot ? h('span.pl-tag.bot', {}, '🤖 bot') : null,
        p.slot === state.hostSlot ? h('span.pl-tag.host', {}, '👑 host') : null,
        p.slot === state.you ? h('span.pl-tag', {}, 'you') : null,
        !p.connected && !p.bot ? h('span.pl-tag.dc', {}, '💤 away') : null,
        host && p.bot ? h('button.pl-x', { title: 'Remove bot', onclick: () => this.a.onRemoveBot(p.slot) }, '✕') : null);
      this.list.appendChild(row);
    }
    clearTimeout(this._retry);
    if (missing) this._retry = setTimeout(() => this.render(), 400);
    const o = state.options || {};
    const seg = (box, v) => {
      for (const b of box.children) {
        b.classList.toggle('sel', String(b.dataset.v) === String(v));
        b.disabled = !host;
      }
    };
    seg(this.optLives, o.lives);
    seg(this.optDecks, o.decks);
    seg(this.optTrips, o.trips);
    const decks = o.decks || autoDecks(players.length);
    this.optNote.textContent = `Lowest hand loses a life (knocker loses 2) · at 0 you're on the county, next loss you're out · ${decks} deck${decks > 1 ? 's' : ''}${o.decks ? '' : ' (auto)'}`;
    this.el.querySelector('.host-only').classList.toggle('hidden', host);
    const inLobby = state.phase === 'lobby';
    this.hostBox.classList.toggle('hidden', !host || !inLobby);
    this.waitBox.classList.toggle('hidden', host || !inLobby);
    this.addBtn.disabled = players.length >= MAX_PLAYERS;
    this.fillBtn.disabled = players.length >= 6;
    this.dealBtn.disabled = players.length < 2;
    this.dealBtn.textContent = players.length < 2 ? 'Add a player or bot to deal' : '🃏 Deal!';
  }

  show(v) {
    this.el.classList.toggle('hidden', !v);
    if (v) this.render();
  }
}
