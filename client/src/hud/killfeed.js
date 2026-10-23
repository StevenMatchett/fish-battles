// Kill feed (top right).
import { NEUTRAL } from '@shared/constants.js';
import { h, esc } from '../ui/dom.js';
import { playerName, playerColorHex, state } from '../state.js';

export class KillFeed {
  constructor(parent) {
    this.el = h('div.killfeed');
    parent.appendChild(this.el);
  }

  name(slot) {
    const me = slot === state.you;
    return `<b class="kf-name${me ? ' me' : ''}" style="--c:${playerColorHex(slot)}">${esc(me ? 'You' : playerName(slot))}</b>`;
  }

  add(msg) {
    let html;
    if (msg.cause === 'cat') html = `<span class="kf-icon">🐱</span> swatted ${this.name(msg.victim)}`;
    else if (msg.cause === 'shark' || msg.killer === NEUTRAL) html = `<span class="kf-icon">🦈</span> chomped ${this.name(msg.victim)}`;
    else html = `${this.name(msg.killer)} <span class="kf-icon">🍴</span> ${this.name(msg.victim)}`;
    const mine = msg.killer === state.you || msg.victim === state.you;
    this.addHtml(html, mine);
  }

  addHtml(html, mine = false) {
    const el = h('div.kf-item' + (mine ? '.mine' : ''), { html });
    this.el.prepend(el);
    while (this.el.children.length > 6) this.el.lastChild.remove();
    setTimeout(() => el.classList.add('out'), 6000);
    setTimeout(() => el.remove(), 6500);
  }

  clear() {
    this.el.innerHTML = '';
  }
}
