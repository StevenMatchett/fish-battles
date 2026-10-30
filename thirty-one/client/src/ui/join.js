// Join screen: your name + the wardrobe on the right, your avatar live on the dressing chair
// on the left; Play with bots / Create table / Join with a code.
import { ROOM_CODE_LENGTH, MAX_PLAYERS } from '@shared/constants.js';
import { h } from './dom.js';
import { prefs } from '../state.js';
import { Wardrobe } from './wardrobe.js';

const SILLY = ['Lucky Duck', 'Card Captain', 'Ace Face', 'Sir Shuffles', 'Big Stack', 'Queen Bee', 'The Knocker', 'Wild Card', 'Thirty-Wonder', 'Penny'];

export class JoinScreen {
  constructor(parent, { onSolo, onCreate, onJoin, onHelp, onLook }) {
    this.cb = { onSolo, onCreate, onJoin, onLook };
    const urlRoom = (new URLSearchParams(location.search).get('room') || '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, ROOM_CODE_LENGTH);
    this.urlRoom = urlRoom;
    this.nameIn = h('input.input', { type: 'text', maxlength: 16, placeholder: 'Your name', value: prefs.get('name', SILLY[Math.floor(Math.random() * SILLY.length)]), autocomplete: 'off', spellcheck: false });
    this.codeIn = h('input.input.code', { type: 'text', maxlength: ROOM_CODE_LENGTH, placeholder: 'CODE', value: urlRoom, autocomplete: 'off', spellcheck: false });
    this.codeIn.addEventListener('input', () => {
      this.codeIn.value = this.codeIn.value.toUpperCase().replace(/[^A-Z]/g, '');
      this.joinBtn.disabled = this.codeIn.value.length < ROOM_CODE_LENGTH;
    });
    this.codeIn.addEventListener('keydown', (e) => e.key === 'Enter' && this.join());
    this.wardrobe = new Wardrobe({ onChange: (look) => { prefs.set('avatar', look); onLook(look); } });
    this.wardrobe.set(prefs.get('avatar', null) || undefined);
    this.bots = prefs.get('soloBots', 4);
    this.botSel = h('select.bot-sel', { title: 'How many bot opponents', onchange: () => { this.bots = Number(this.botSel.value); prefs.set('soloBots', this.bots); } },
      ...Array.from({ length: MAX_PLAYERS - 1 }, (_, i) => h('option', { value: i + 1, selected: i + 1 === this.bots }, `${i + 1} bot${i ? 's' : ''}`)));
    this.err = h('div.join-error.hidden');
    this.soloBtn = h('button.btn.primary.big', { onclick: () => this.solo() }, '🃏 Play with bots');
    this.createBtn = h('button.btn.secondary', { onclick: () => this.create() }, '🍻 Create a table');
    this.joinBtn = h('button.btn.secondary', { onclick: () => this.join(), disabled: urlRoom.length < ROOM_CODE_LENGTH }, 'Join');

    const actions = urlRoom
      ? h('div.join-actions', {},
        h('div.invite', {}, `You're invited to table `, h('b', {}, urlRoom), '!'),
        h('div.join-row', {}, this.codeIn, this.joinBtn),
        h('div.join-or', {}, 'or'),
        h('div.join-row', {}, this.soloBtn, this.botSel))
      : h('div.join-actions', {},
        h('div.join-row', {}, this.soloBtn, this.botSel),
        h('div.join-row', {}, this.createBtn, h('span.join-or', {}, 'or'), this.codeIn, this.joinBtn));

    this.el = h('div.screen.join', {},
      h('div.join-left', {}, h('div.drag-hint', {}, '↔ drag to spin')),
      h('div.panel.join-panel', {},
        h('div.logo', {}, h('div.logo-31', {}, '31'), h('div', {}, h('h1.logo-title', {}, 'Thirty-One'), h('div.logo-tag', {}, 'pull up a chair · 2–12 players'))),
        h('div.join-name', {}, h('label.lbl', {}, 'Your name'), this.nameIn),
        this.wardrobe.el,
        actions,
        this.err,
        h('div.join-foot', {}, h('button.btn.ghost.small', { onclick: onHelp }, '❓ How to play'), h('span', {}, 'Get closest to 31 in one suit.')),
      ));
    parent.appendChild(this.el);
    setTimeout(() => onLook(this.wardrobe.look), 0);
  }

  values() {
    let name = this.nameIn.value.trim().slice(0, 16);
    if (!name) name = SILLY[Math.floor(Math.random() * SILLY.length)];
    prefs.set('name', name);
    return { name, avatar: this.wardrobe.look };
  }

  solo() {
    this.error('');
    this.busy(true);
    this.cb.onSolo(this.values(), this.bots);
  }

  create() {
    this.error('');
    this.busy(true);
    this.cb.onCreate(this.values());
  }

  join() {
    const room = this.codeIn.value.trim().toUpperCase();
    if (room.length < ROOM_CODE_LENGTH) return this.error(`Enter the ${ROOM_CODE_LENGTH}-letter table code`);
    this.error('');
    this.busy(true);
    this.cb.onJoin({ ...this.values(), room });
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
    if (v) {
      this.busy(false);
      this.wardrobe.set(prefs.get('avatar', null) || undefined);
    }
  }
}
