// Join screen: name, color, hat, create/join room.
import { COLORS, HATS, ROOM_CODE_LENGTH } from '@shared/constants.js';
import { h } from './dom.js';
import { prefs } from '../state.js';
import { fishIcon } from '../scene/icons.js';
import { HAT_LABELS } from '../scene/hats.js';
import { sfx } from '../audio.js';

const SILLY = ['Bubbles', 'Finn', 'Nemo-ish', 'Sir Swims', 'Gill Bates', 'Captain Flake', 'Blub', 'Wanda', 'Splashy', 'Guppy McGupface'];

export class JoinScreen {
  constructor(parent, { onCreate, onJoin }) {
    this.onCreate = onCreate;
    this.onJoin = onJoin;
    this.color = prefs.get('color', Math.floor(Math.random() * COLORS.length));
    this.hat = prefs.get('hat', 'crown');
    if (!HATS.includes(this.hat)) this.hat = 'none';
    const urlRoom = (new URLSearchParams(location.search).get('room') || '').toUpperCase().slice(0, ROOM_CODE_LENGTH);

    this.nameIn = h('input.input', { type: 'text', maxlength: 16, placeholder: 'Your fish name', value: prefs.get('name', SILLY[Math.floor(Math.random() * SILLY.length)]), autocomplete: 'off', spellcheck: false });
    this.codeIn = h('input.input.code', { type: 'text', maxlength: ROOM_CODE_LENGTH, placeholder: 'CODE', value: urlRoom, autocomplete: 'off', spellcheck: false });
    this.codeIn.addEventListener('input', () => {
      this.codeIn.value = this.codeIn.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
      this.joinBtn.disabled = this.codeIn.value.length < ROOM_CODE_LENGTH;
    });
    this.codeIn.addEventListener('keydown', (e) => e.key === 'Enter' && this.join());
    this.nameIn.addEventListener('keydown', (e) => e.key === 'Enter' && (this.codeIn.value.length === ROOM_CODE_LENGTH ? this.join() : this.create()));

    this.preview = h('img.join-preview', { alt: '' });
    this.swatches = h('div.swatches');
    COLORS.forEach((c, i) => {
      const b = h('button.swatch', { style: { background: c }, title: 'Color ' + (i + 1), onclick: () => this.setColor(i) });
      this.swatches.appendChild(b);
    });
    this.hats = h('div.hats');
    HATS.forEach((hat) => {
      const b = h('button.hat-btn', { title: HAT_LABELS[hat] || hat, onclick: () => this.setHat(hat), 'data-hat': hat }, h('img', { alt: '' }), h('span', {}, HAT_LABELS[hat] || hat));
      this.hats.appendChild(b);
    });
    this.err = h('div.join-error.hidden');
    this.createBtn = h('button.btn.primary.big', { onclick: () => this.create() }, '🐠 Create Room');
    this.joinBtn = h('button.btn.secondary.big', { onclick: () => this.join(), disabled: urlRoom.length < ROOM_CODE_LENGTH }, 'Join Room');

    this.el = h(
      'div.screen.join',
      {},
      h('div.logo', {},
        h('div.logo-fish', {}, '🐟'),
        h('h1.logo-title', {}, h('span', {}, 'Fish'), ' ', h('span', {}, 'Battles')),
        h('div.logo-sub', {}, 'Tank Supremacy'),
      ),
      h('div.panel.join-panel', {},
        h('div.join-left', {}, this.preview, h('div.preview-hint', {}, 'This is you!')),
        h('div.join-right', {},
          h('label.lbl', {}, 'Name'),
          this.nameIn,
          h('label.lbl', {}, 'Color'),
          this.swatches,
          h('label.lbl', {}, 'Hat'),
          this.hats,
        ),
      ),
      h('div.panel.join-actions', {},
        urlRoom ? null : this.createBtn,
        h('div.join-or', {}, urlRoom ? 'Joining room' : 'or join a friend'),
        h('div.join-code-row', {}, this.codeIn, this.joinBtn),
        urlRoom ? h('button.btn.ghost.small', { onclick: () => this.create() }, 'Create a new room instead') : null,
      ),
      this.err,
      h('div.join-foot', {}, 'Up to 12 fish · rounds of 3–8 minutes · best with a mouse 🖱️'),
    );
    parent.appendChild(this.el);
    this.setColor(this.color, true);
    this.setHat(this.hat, true);
  }

  setColor(i, silent) {
    this.color = i;
    prefs.set('color', i);
    [...this.swatches.children].forEach((b, k) => b.classList.toggle('sel', k === i));
    this.refreshIcons();
    if (!silent) sfx('click');
  }

  setHat(hat, silent) {
    this.hat = hat;
    prefs.set('hat', hat);
    [...this.hats.children].forEach((b) => b.classList.toggle('sel', b.dataset.hat === hat));
    this.refreshIcons();
    if (!silent) sfx('click');
  }

  refreshIcons() {
    const c = COLORS[this.color];
    this.preview.src = fishIcon('goldfish', c, this.hat) || '';
    [...this.hats.children].forEach((b) => {
      b.querySelector('img').src = fishIcon('goldfish', c, b.dataset.hat) || '';
    });
  }

  values() {
    let name = this.nameIn.value.trim().slice(0, 16);
    if (!name) name = SILLY[Math.floor(Math.random() * SILLY.length)];
    prefs.set('name', name);
    return { name, color: this.color, hat: this.hat };
  }

  create() {
    this.error('');
    this.busy(true);
    this.onCreate(this.values());
  }

  join() {
    const room = this.codeIn.value.trim().toUpperCase();
    if (room.length < ROOM_CODE_LENGTH) {
      this.error('Enter the 4-letter room code');
      return;
    }
    this.error('');
    this.busy(true);
    this.onJoin({ ...this.values(), room });
  }

  busy(b) {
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
    if (v) {
      this.busy(false);
      setTimeout(() => this.nameIn.focus(), 50);
    }
  }
}
