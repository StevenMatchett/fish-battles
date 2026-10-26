// Join screen: name, color, hat, fish class; Play Solo / Create Room / Join Room.
import { COLORS, HATS, ROOM_CODE_LENGTH, CLASSES, DIFFICULTY } from '@shared/constants.js';
import { h } from './dom.js';
import { prefs } from '../state.js';
import { fishIcon } from '../scene/icons.js';
import { HAT_LABELS } from '../scene/hats.js';
import { CLASS_KEYS } from '../models.js';
import { ABILITY_ICON } from '../hud/hud.js';
import { sfx } from '../audio.js';

const SILLY = ['Bubbles', 'Finn', 'Nemo-ish', 'Sir Swims', 'Captain Flake', 'Blub', 'Wanda', 'Splashy', 'Guppy McGupface', 'Sushi Roll'];

/** Fish class picker (shared by join & lobby). */
export class ClassPicker {
  constructor(onPick, compact = false) {
    this.onPick = onPick;
    this.el = h('div.cls-picker' + (compact ? '.compact' : ''));
    this.cards = Object.keys(CLASSES).map((k) => {
      const c = CLASSES[k];
      const img = h('img.cls-img', { alt: '' });
      const card = h('button.cls-card', { onclick: () => this.onPick(Number(k)), title: `${c.name} — ${c.blurb}\nAbility: ${c.ability.name}: ${c.ability.desc}` },
        img,
        h('div.cls-name', {}, c.name),
        h('div.cls-role', {}, c.role),
        compact ? null : h('div.cls-blurb', {}, c.blurb),
        compact ? null : h('div.cls-ab', {}, (ABILITY_ICON[c.ability.key] || '✨') + ' ' + c.ability.name),
      );
      this.el.appendChild(card);
      return { k: Number(k), card, img };
    });
  }

  set(cls, color) {
    for (const c of this.cards) {
      c.card.classList.toggle('sel', c.k === cls);
      c.img.src = fishIcon(CLASS_KEYS[c.k], color, 'none') || '';
    }
  }
}

export class JoinScreen {
  constructor(parent, { onSolo, onCreate, onJoin, onHelp }) {
    this.onSolo = onSolo;
    this.onCreate = onCreate;
    this.onJoin = onJoin;
    this.color = prefs.get('color', Math.floor(Math.random() * COLORS.length));
    this.hat = prefs.get('hat', 'crown');
    if (!HATS.includes(this.hat)) this.hat = 'none';
    this.cls = prefs.get('cls', 0);
    if (!CLASSES[this.cls]) this.cls = 0;
    const urlRoom = (new URLSearchParams(location.search).get('room') || '').toUpperCase().slice(0, ROOM_CODE_LENGTH);

    this.nameIn = h('input.input', { type: 'text', maxlength: 16, placeholder: 'Your fish name', value: prefs.get('name', SILLY[Math.floor(Math.random() * SILLY.length)]), autocomplete: 'off', spellcheck: false });
    this.codeIn = h('input.input.code', { type: 'text', maxlength: ROOM_CODE_LENGTH, placeholder: 'CODE', value: urlRoom, autocomplete: 'off', spellcheck: false });
    this.codeIn.addEventListener('input', () => {
      this.codeIn.value = this.codeIn.value.toUpperCase().replace(/[^A-Z0-9]/g, '');
      this.joinBtn.disabled = this.codeIn.value.length < ROOM_CODE_LENGTH;
    });
    this.codeIn.addEventListener('keydown', (e) => e.key === 'Enter' && this.join());
    this.nameIn.addEventListener('keydown', (e) => e.key === 'Enter' && (this.codeIn.value.length === ROOM_CODE_LENGTH ? this.join() : this.solo()));

    this.preview = h('img.join-preview', { alt: '' });
    this.previewName = h('div.preview-cls');
    this.swatches = h('div.swatches');
    COLORS.forEach((c, i) => {
      this.swatches.appendChild(h('button.swatch', { style: { background: c }, title: 'Color ' + (i + 1), onclick: () => this.setColor(i) }));
    });
    this.hats = h('div.hats');
    HATS.forEach((hat) => {
      this.hats.appendChild(h('button.hat-btn', { title: HAT_LABELS[hat] || hat, onclick: () => this.setHat(hat), 'data-hat': hat }, h('img', { alt: '' }), h('span', {}, HAT_LABELS[hat] || hat)));
    });
    this.picker = new ClassPicker((k) => this.setCls(k));
    this.err = h('div.join-error.hidden');
    this.soloBtn = h('button.btn.primary.huge', { onclick: () => this.solo() }, h('span', {}, '🎮 Play Solo'), h('small', {}, 'with 3 bot buddies · learn as you play'));
    this.soloDiff = h('div.solo-diff', { title: 'Difficulty for solo games' });
    for (const [key, d] of Object.entries(DIFFICULTY)) {
      this.soloDiff.appendChild(h('button.diff-btn', { 'data-diff': key, title: d.blurb, onclick: () => this.setSoloDiff(key) }, d.name));
    }
    this.setSoloDiff(prefs.get('soloDifficulty', 'easy'), true);
    this.createBtn = h('button.btn.secondary.big', { onclick: () => this.create() }, '🐠 Create Room');
    this.joinBtn = h('button.btn.secondary.big', { onclick: () => this.join(), disabled: urlRoom.length < ROOM_CODE_LENGTH }, 'Join Room');

    this.el = h(
      'div.screen.join',
      {},
      h('div.logo', {},
        h('h1.logo-title', {}, h('span', {}, 'Fish'), ' ', h('span', {}, 'Battles')),
        h('div.logo-sub', {}, '🛡️ Tank Defenders'),
        h('div.logo-tag', {}, 'A co-op party game: defend the fish tank together!'),
      ),
      h('div.join-main', {},
        h('div.panel.join-panel', {},
          h('div.join-left', {}, this.preview, this.previewName, h('div.preview-hint', {}, 'This is you!')),
          h('div.join-right', {},
            h('label.lbl', {}, 'Your name'),
            this.nameIn,
            h('label.lbl', {}, 'Color'),
            this.swatches,
            h('label.lbl', {}, 'Hat'),
            this.hats,
          ),
          h('div.join-cls', {},
            h('label.lbl', {}, 'Pick your fish', h('span.lbl-hint', {}, ' — you can change it later')),
            this.picker.el,
          ),
        ),
        h('div.panel.join-actions', {},
          urlRoom ? h('div.join-or.big', {}, `You're invited to room ${urlRoom}!`) : this.soloBtn,
          urlRoom ? null : this.soloDiff,
          urlRoom ? h('div.join-code-row', {}, this.codeIn, this.joinBtn) : null,
          h('div.join-divider', {}, urlRoom ? 'or' : 'Playing with coworkers?'),
          urlRoom ? h('button.btn.ghost', { onclick: () => this.solo() }, '🎮 Play solo instead') : this.createBtn,
          urlRoom ? null : h('div.join-or', {}, 'Got a room code?'),
          urlRoom ? null : h('div.join-code-row', {}, this.codeIn, this.joinBtn),
          this.err,
          h('div.join-foot', {}, h('button.btn.ghost.small', { onclick: () => onHelp() }, '❓ How to play'), h('span', {}, '1–12 fish · WASD to swim ⌨️ + mouse to aim 🖱️')),
        ),
      ),
    );
    parent.appendChild(this.el);
    this.setColor(this.color, true);
    this.setHat(this.hat, true);
    this.setCls(this.cls, true);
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

  setCls(k, silent) {
    this.cls = k;
    prefs.set('cls', k);
    this.refreshIcons();
    if (!silent) sfx('click');
  }

  refreshIcons() {
    const c = COLORS[this.color];
    const key = CLASS_KEYS[this.cls] || 'goldfish';
    this.preview.src = fishIcon(key, c, this.hat) || '';
    this.previewName.textContent = `${CLASSES[this.cls].name} · ${CLASSES[this.cls].role}`;
    [...this.hats.children].forEach((b) => {
      b.querySelector('img').src = fishIcon(key, c, b.dataset.hat) || '';
    });
    this.picker.set(this.cls, c);
  }

  values() {
    let name = this.nameIn.value.trim().slice(0, 16);
    if (!name) name = SILLY[Math.floor(Math.random() * SILLY.length)];
    prefs.set('name', name);
    return { name, color: this.color, hat: this.hat, cls: this.cls };
  }

  setSoloDiff(key, quiet = false) {
    if (!DIFFICULTY[key]) key = 'easy';
    prefs.set('soloDifficulty', key);
    for (const b of this.soloDiff.children) b.classList.toggle('sel', b.dataset.diff === key);
    if (!quiet) sfx('click');
  }

  solo() {
    this.error('');
    this.busy(true);
    this.onSolo(this.values());
  }

  create() {
    this.error('');
    this.busy(true);
    this.onCreate(this.values());
  }

  join() {
    const room = this.codeIn.value.trim().toUpperCase();
    if (room.length < ROOM_CODE_LENGTH) {
      this.error(`Enter the ${ROOM_CODE_LENGTH}-letter room code`);
      return;
    }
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
