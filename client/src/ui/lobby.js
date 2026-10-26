// Lobby: room code + invite link, player list (bots too), change your fish/look,
// host controls (add/remove bot buddies, start), short how-to.
import { MAX_PLAYERS, COLORS, HATS, CLASSES, DIFFICULTY, FINAL_WAVE } from '@shared/constants.js';
import { h } from './dom.js';
import { state, isHost } from '../state.js';
import { fishIcon } from '../scene/icons.js';
import { HAT_LABELS } from '../scene/hats.js';
import { CLASS_KEYS } from '../models.js';
import { ClassPicker } from './join.js';
import { sfx } from '../audio.js';

export class LobbyScreen {
  constructor(parent, a) {
    this.a = a;
    this.codeEl = h('div.room-code');
    this.copyBtn = h('button.btn.secondary', { onclick: () => this.copy() }, '🔗 Copy invite link');
    this.list = h('div.player-list');
    this.countEl = h('div.lobby-count');
    this.addBtn = h('button.btn.ghost', { onclick: () => a.onAddBots(1), title: 'Bots are AI teammates that fight, clean and revive' }, '🤖 + Add bot buddy');
    this.fillBtn = h('button.btn.ghost', { onclick: () => this.fill() }, '🤖 Fill to 4');
    this.startBtn = h('button.btn.primary.big', { onclick: () => this.start() }, '▶ Start Game');
    this.hostBox = h('div.host-box', {}, this.addBtn, this.fillBtn, this.startBtn);
    this.waitBox = h('div.wait-box', {}, h('div.wait-fish', {}, '🐟 🐠 🐡'), h('div', {}, 'Waiting for the host to start…'));
    this.stateNote = h('div.lobby-note.hidden');
    this.diffBtns = Object.entries(DIFFICULTY).map(([key, d]) =>
      h('button.diff-btn', { 'data-diff': key, title: d.blurb, onclick: () => { sfx('click'); a.onSetDifficulty(key); } }, d.name));
    this.diffBlurb = h('div.diff-blurb');
    this.diffBox = h('div.diff-box', {}, h('div.lbl', {}, `Difficulty · survive ${FINAL_WAVE} waves to win`), h('div.diff-row', {}, ...this.diffBtns), this.diffBlurb);

    this.picker = new ClassPicker((k) => {
      sfx('click');
      a.onSetClass(k);
    }, true);
    this.swatches = h('div.swatches.small');
    COLORS.forEach((c, i) => this.swatches.appendChild(h('button.swatch', { style: { background: c }, title: 'Color ' + (i + 1), onclick: () => this.look({ color: i }) })));
    this.hats = h('div.hats.small');
    HATS.forEach((hat) => this.hats.appendChild(h('button.hat-btn', { title: HAT_LABELS[hat] || hat, onclick: () => this.look({ hat }), 'data-hat': hat }, h('img', { alt: '' }))));

    this.el = h(
      'div.screen.lobby.hidden',
      {},
      h('div.lobby-grid', {},
        h('div.panel.lobby-main', {},
          h('div.lobby-head', {},
            h('div', {}, h('div.lbl', {}, 'Room code'), this.codeEl),
            h('div.lobby-head-actions', {}, this.copyBtn, h('button.btn.ghost.small', { onclick: a.onLeave }, 'Leave')),
          ),
          h('div.lobby-sub', {}, this.countEl, h('span.lobby-hint', {}, 'Share the link in your meeting chat — everyone joins the same team.')),
          this.list,
          this.stateNote,
          this.diffBox,
          this.hostBox,
          this.waitBox,
        ),
        h('div.lobby-side', {},
          h('div.panel.lobby-me', {},
            h('div.lbl', {}, 'Your fish'),
            this.picker.el,
            h('div.lbl', {}, 'Color'),
            this.swatches,
            h('div.lbl', {}, 'Hat'),
            this.hats,
          ),
          h('div.panel.lobby-help', {},
            h('div.ctl-title', {}, 'How to play (30 sec)'),
            h('ol.lh-list', {},
              h('li', {}, '⌨️ Swim with ', h('b', {}, 'W A S D'), '. Attacks are automatic.'),
              h('li', {}, '✨ ', h('b', {}, 'Left click / E'), ' = special ability.'),
              h('li', {}, '🧽 Swim over ', h('b', {}, 'green grime'), ' to clean the water.'),
              h('li', {}, '🫧 Low on air? Swim to the ', h('b', {}, 'surface'), '.'),
              h('li', {}, '🥚 ', h('b', {}, 'Protect the eggs'), ' at the castle — lose them all and it\'s over.'),
              h('li', {}, '🆘 Swim to knocked-out teammates to ', h('b', {}, 'revive'), ' them.'),
              h('li', {}, '🎣 Netted friend? ', h('b', {}, 'Attack the net'), ' to free them!'),
              h('li', {}, '🛒 Between waves, ', h('b', {}, 'vote'), ' on upgrades.'),
            ),
            h('button.btn.ghost.small', { onclick: () => a.onHelp() }, '❓ Full guide'),
          ),
        ),
      ),
    );
    parent.appendChild(this.el);
  }

  look(o) {
    sfx('click');
    this.a.onSetLook(o);
  }

  fill() {
    const n = Math.max(0, 4 - state.players.size);
    this.a.onAddBots(n || 1);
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
    const players = [...state.players.values()].sort((a, b) => a.slot - b.slot);
    const humans = players.filter((p) => !p.bot).length;
    this.countEl.textContent = `${players.length} / ${MAX_PLAYERS} fish · ${humans} human${humans === 1 ? '' : 's'}, ${players.length - humans} bot${players.length - humans === 1 ? '' : 's'}`;
    this.list.innerHTML = '';
    const host = isHost();
    for (const p of players) {
      const color = COLORS[p.color] || '#ccc';
      const c = CLASSES[p.cls] || CLASSES[0];
      const icon = fishIcon(CLASS_KEYS[p.cls] || 'goldfish', color, p.hat);
      const name = h('span.pl-name');
      name.textContent = p.name;
      const row = h(
        'div.pl' + (p.slot === state.you ? '.me' : '') + (p.connected || p.bot ? '' : '.dc'),
        { style: { '--c': color } },
        icon ? h('img.pl-ava', { src: icon, alt: '' }) : h('div.pl-ava'),
        h('div.pl-info', {}, name, h('span.pl-cls', {}, `${c.name} · ${c.role}`)),
        p.bot ? h('span.pl-tag.bot', { title: 'Buddy bot (AI teammate)' }, '🤖 Bot') : null,
        p.slot === state.hostSlot ? h('span.pl-tag.host', {}, '👑 Host') : null,
        p.slot === state.you ? h('span.pl-tag', {}, 'You') : null,
        !p.connected && !p.bot ? h('span.pl-tag.dc', {}, '💤 away') : null,
        host && p.bot ? h('button.pl-x', { title: 'Remove bot', onclick: () => this.a.onRemoveBot(p.slot) }, '✕') : null,
      );
      this.list.appendChild(row);
    }
    const me = state.players.get(state.you);
    if (me) {
      this.picker.set(me.cls, COLORS[me.color]);
      const taken = new Set(players.filter((p) => p.slot !== state.you).map((p) => p.color));
      [...this.swatches.children].forEach((b, i) => {
        b.classList.toggle('sel', i === me.color);
        b.classList.toggle('taken', taken.has(i));
        b.disabled = taken.has(i);
      });
      [...this.hats.children].forEach((b) => {
        b.classList.toggle('sel', b.dataset.hat === me.hat);
        b.querySelector('img').src = fishIcon(CLASS_KEYS[me.cls] || 'goldfish', COLORS[me.color], b.dataset.hat) || '';
      });
    }
    const inLobby = state.serverPhase === 'lobby';
    const diff = state.difficulty || 'normal';
    for (const b of this.diffBtns) {
      b.classList.toggle('sel', b.dataset.diff === diff);
      b.disabled = !host || !inLobby;
    }
    this.diffBlurb.textContent = (DIFFICULTY[diff]?.blurb || '') + (host ? '' : ' (the host picks)');
    this.hostBox.classList.toggle('hidden', !host || !inLobby);
    this.waitBox.classList.toggle('hidden', host || !inLobby);
    this.addBtn.disabled = players.length >= MAX_PLAYERS;
    this.fillBtn.disabled = players.length >= 4;
    this.startBtn.textContent = players.length === 1 ? '▶ Start (just me)' : '▶ Start Game';
    const notes = { countdown: 'Game starting…', wave: 'A game is in progress — you will jump in!', intermission: 'A game is in progress — you will jump in!', gameover: 'Game over — waiting for the host…' };
    this.stateNote.textContent = notes[state.serverPhase] || '';
    this.stateNote.classList.toggle('hidden', !notes[state.serverPhase]);
  }

  show(v) {
    this.el.classList.toggle('hidden', !v);
    if (v) this.render();
  }
}
