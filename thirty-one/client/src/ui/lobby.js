// Lobby panel (you're already seated at the table): invite link, who's here, house rules,
// bots, your name and the wardrobe, puzzles while you wait, and the host's big Deal button.
import { MAX_PLAYERS, OPTIONS, NAME_MAX, autoDecks } from '@shared/constants.js';
import { h, esc } from './dom.js';
import { state, isHost } from '../state.js';
import { LOCATIONS, VOTABLE } from '../locations.js';
import { iconFor } from '../scene/icons.js';
import { sfx } from '../audio.js';

export class LobbyScreen {
  constructor(parent, a) {
    this.a = a;
    this.codeEl = h('div.room-code');
    this.list = h('div.player-list');
    this.countEl = h('div.lobby-count');
    this.optLoc = h('div.loc-row');
    for (const loc of VOTABLE.map((k) => LOCATIONS[k])) {
      this.optLoc.appendChild(h('button.loc-btn', { 'data-v': loc.key, title: loc.blurb, onclick: () => this.voteLoc(loc.key) },
        h('span.loc-emoji', {}, loc.emoji), h('span.loc-name', {}, loc.name), h('span.loc-blurb', {}, loc.blurb), h('span.loc-votes')));
    }
    this.optLoc.appendChild(h('button.loc-btn.dice', { title: 'Vote for a random place', onclick: () => {
      const others = VOTABLE.filter((k) => k !== state.options?.location);
      this.voteLoc(others[Math.floor(Math.random() * others.length)] || 'bar');
    } }, h('span.loc-emoji', {}, '🎲'), h('span.loc-name', {}, 'Surprise')));
    this.locLabel = h('span.lbl-hint');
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
    this.nameIn = h('input.input.lobby-name', { type: 'text', maxlength: NAME_MAX, placeholder: 'Your name', autocomplete: 'off', spellcheck: false,
      title: 'Your name (Enter to save)', onchange: () => this.rename(), onkeydown: (e) => { if (e.key === 'Enter') e.target.blur(); } });
    this.el = h('div.screen.lobby.hidden', {},
      h('div.panel.lobby-panel', {},
        h('div.lobby-head', {},
          h('div', {}, h('div.lbl', {}, 'Table code'), this.codeEl),
          h('div.lobby-head-actions', {},
            h('button.btn.secondary.small', { onclick: () => this.copy() }, '🔗 Copy invite'),
            h('button.btn.ghost.small', { onclick: a.onLeave }, 'Leave'))),
        h('div.lobby-sub', {}, this.countEl, h('span.lbl-hint', {}, 'Send the link to friends — up to 12 at the table.')),
        this.list,
        h('div.lobby-me', {},
          h('label.lbl', {}, 'Your name'), this.nameIn,
          h('div.lobby-me-btns', {},
            h('button.btn.ghost.wardrobe-btn', { onclick: a.onWardrobe }, '👗 Change my look'),
            h('button.btn.ghost', { onclick: a.onPuzzles, title: 'Play a puzzle while you wait' }, '🧩 Puzzles'))),
        this.note,
        h('div.rules-box', {},
          h('div.lbl', {}, 'Location', this.locLabel),
          this.optLoc,
          h('div.lbl', {}, 'House rules', h('span.lbl-hint.host-only', {}, ' (host picks)')),
          this.optLives, this.optDecks, this.optTrips, this.optNote),
        this.hostBox,
        this.waitBox,
        h('button.btn.ghost.small', { onclick: a.onHelp }, '❓ How to play'),
      ));
    parent.appendChild(this.el);
  }

  rename() {
    const me = state.players.get(state.you);
    const name = this.nameIn.value.trim().slice(0, NAME_MAX);
    if (!name || name === me?.name) {
      this.nameIn.value = me?.name || '';
      return;
    }
    sfx('click');
    this.a.onRename(name);
  }

  voteLoc(key) {
    sfx('click');
    this.a.onVoteLocation(key);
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
    const mine = state.players.get(state.you);
    if (mine && document.activeElement !== this.nameIn) this.nameIn.value = mine.name;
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
    this.el.querySelector('.host-only').classList.toggle('hidden', host);
    // location vote: counts + who voted, your pick outlined, the winner highlighted
    const votes = state.locVotes || {};
    const people = players.filter((p) => !p.bot);
    const inLounge = LOCATIONS[o.location]?.lobbyOnly;
    this.locLabel.textContent = (people.length > 1 ? ' — vote! Most votes wins' : ' — your pick') + (inLounge ? ' (or deal for a surprise)' : '');
    for (const b of this.optLoc.children) {
      if (!b.dataset.v) continue;
      const voters = people.filter((p) => votes[p.slot] === b.dataset.v);
      b.classList.toggle('sel', b.dataset.v === o.location);
      b.classList.toggle('mine', votes[state.you] === b.dataset.v);
      const tag = b.querySelector('.loc-votes');
      tag.textContent = people.length > 1 && voters.length ? `🗳️ ${voters.length} · ${voters.map((p) => (p.slot === state.you ? 'you' : p.name)).join(', ')}` : '';
      tag.title = voters.map((p) => p.name).join(', ');
      b.disabled = state.phase === 'playing';
    }
    seg(this.optDecks, o.decks);
    seg(this.optTrips, o.trips);
    const decks = o.decks || autoDecks(players.length);
    this.optNote.textContent = `Lowest hand loses a life (knocker loses 2) · lose your last life and you're out · ${decks} deck${decks > 1 ? 's' : ''}${o.decks ? '' : ' (auto)'}`;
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
