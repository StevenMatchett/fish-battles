// Join screen: name, preferred role; Play Solo (with bot teammates) / Create Room / Join Room.
import { ROOM_CODE_LENGTH, DIFFICULTY, NUM_ROLES } from '@shared/constants.js';
import { h } from './dom.js';
import { prefs } from '../state.js';
import { RolePicker } from './roles.js';
import { sfx } from '../audio.js';

const SILLY = ['Coral Carol', 'Kelp Kevin', 'Barnacle Barb', 'Sir Squid', 'Captain Krill', 'Bubbles', 'Reef Ripley', 'Shelly', 'Finnegan', 'Clamantha'];

export class JoinScreen {
  constructor(parent, { onSolo, onCreate, onJoin, onHelp }) {
    this.onSolo = onSolo;
    this.onCreate = onCreate;
    this.onJoin = onJoin;
    this.role = prefs.get('role', 0);
    if (!(this.role >= 0 && this.role < NUM_ROLES)) this.role = 0;
    const urlRoom = (new URLSearchParams(location.search).get('room') || '').toUpperCase().slice(0, ROOM_CODE_LENGTH);

    this.nameIn = h('input.input', { type: 'text', maxlength: 16, placeholder: 'Your name', value: prefs.get('name', SILLY[Math.floor(Math.random() * SILLY.length)]), autocomplete: 'off', spellcheck: false });
    this.codeIn = h('input.input.code', { type: 'text', maxlength: ROOM_CODE_LENGTH, placeholder: 'CODE', value: urlRoom, autocomplete: 'off', spellcheck: false });
    this.codeIn.addEventListener('input', () => {
      this.codeIn.value = this.codeIn.value.toUpperCase().replace(/[^A-Z]/g, '');
      this.joinBtn.disabled = this.codeIn.value.length < ROOM_CODE_LENGTH;
    });
    this.codeIn.addEventListener('keydown', (e) => e.key === 'Enter' && this.join());
    this.nameIn.addEventListener('keydown', (e) => e.key === 'Enter' && (this.codeIn.value.length === ROOM_CODE_LENGTH ? this.join() : this.solo()));

    this.picker = new RolePicker((i) => this.setRole(i));
    this.err = h('div.join-error.hidden');
    this.soloBtn = h('button.btn.primary.huge', { onclick: () => this.solo() }, h('span', {}, '🎮 Play Solo'), h('small', {}, 'you + 3 bot teammates'));
    this.soloDiff = h('div.solo-diff');
    for (const [key, d] of Object.entries(DIFFICULTY)) this.soloDiff.appendChild(h('button.diff-btn', { 'data-diff': key, title: d.blurb, onclick: () => this.setSoloDiff(key) }, d.name));
    this.setSoloDiff(prefs.get('soloDifficulty', 'easy'), true);
    this.createBtn = h('button.btn.secondary.big', { onclick: () => this.create() }, '🐠 Create Room');
    this.joinBtn = h('button.btn.secondary.big', { onclick: () => this.join(), disabled: urlRoom.length < ROOM_CODE_LENGTH }, 'Join Room');

    this.el = h('div.screen.join', {},
      h('div.logo', {},
        h('h1.logo-title', {}, h('span', {}, 'Reef'), ' ', h('span', {}, 'Guardians')),
        h('div.logo-sub', {}, '🔫 first-person co-op tower defense'),
        h('div.logo-tag', {}, 'Dive in as your role\'s critter: shoot, build towers, and save the Coral Heart together!'),
      ),
      h('div.join-main', {},
        h('div.panel.join-panel', {},
          h('label.lbl', {}, 'Your name'),
          this.nameIn,
          h('label.lbl', {}, 'Role you\'d like', h('span.lbl-hint', {}, ' — if someone has it, you\'ll get a free one (you can swap in the lobby)')),
          this.picker.el,
        ),
        h('div.panel.join-actions', {},
          urlRoom ? h('div.join-or.big', {}, `You're invited to reef ${urlRoom}!`) : this.soloBtn,
          urlRoom ? null : this.soloDiff,
          urlRoom ? h('div.join-code-row', {}, this.codeIn, this.joinBtn) : null,
          h('div.join-divider', {}, urlRoom ? 'or' : 'Playing with your team?'),
          urlRoom ? h('button.btn.ghost', { onclick: () => this.solo() }, '🎮 Play solo instead') : this.createBtn,
          urlRoom ? null : h('div.join-or', {}, 'Got a room code?'),
          urlRoom ? null : h('div.join-code-row', {}, this.codeIn, this.joinBtn),
          this.err,
          h('div.join-foot', {}, h('button.btn.ghost.small', { onclick: () => onHelp() }, '❓ How to play'), h('span', {}, '1–12 players · WASD + mouse (first person)')),
        ),
      ),
    );
    parent.appendChild(this.el);
    this.setRole(this.role, true);
  }

  setRole(i, silent) {
    this.role = i;
    prefs.set('role', i);
    this.picker.set(i);
    if (!silent) sfx('click');
  }

  values() {
    let name = this.nameIn.value.trim().slice(0, 16);
    if (!name) name = SILLY[Math.floor(Math.random() * SILLY.length)];
    prefs.set('name', name);
    return { name, role: this.role };
  }

  setSoloDiff(key, quiet = false) {
    if (!DIFFICULTY[key]) key = 'easy';
    this.soloDifficulty = key;
    prefs.set('soloDifficulty', key);
    for (const b of this.soloDiff.children) b.classList.toggle('sel', b.dataset.diff === key);
    if (!quiet) sfx('click');
  }

  solo() { this.error(''); this.busy(true); this.onSolo(this.values(), this.soloDifficulty); }
  create() { this.error(''); this.busy(true); this.onCreate(this.values()); }
  join() {
    const room = this.codeIn.value.trim().toUpperCase();
    if (room.length < ROOM_CODE_LENGTH) return this.error(`Enter the ${ROOM_CODE_LENGTH}-letter room code`);
    this.error('');
    this.busy(true);
    this.onJoin({ ...this.values(), room });
  }

  busy(b) {
    this.soloBtn.disabled = b;
    this.createBtn.disabled = b;
    this.joinBtn.disabled = b || this.codeIn.value.length < ROOM_CODE_LENGTH;
    clearTimeout(this.busyTimer);
    if (b) this.busyTimer = setTimeout(() => this.busy(false), 6000);
  }

  error(msg) {
    this.err.textContent = msg;
    this.err.classList.toggle('hidden', !msg);
    if (msg) this.busy(false);
  }

  show(v) {
    this.el.classList.toggle('hidden', !v);
    if (v) this.busy(false);
  }
}
