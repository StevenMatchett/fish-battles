// Team feed (top right): revives, knockouts, boss kills, purchases.
import { h } from '../ui/dom.js';

export class Feed {
  constructor(parent) {
    this.el = h('div.feed');
    parent.appendChild(this.el);
  }

  /** @param {string} html @param {'good'|'bad'|'info'|'gold'} kind */
  add(html, kind = 'info', mine = false) {
    const el = h('div.feed-item.' + kind + (mine ? '.mine' : ''), { html });
    this.el.prepend(el);
    while (this.el.children.length > 6) this.el.lastChild.remove();
    setTimeout(() => el.classList.add('out'), 6500);
    setTimeout(() => el.remove(), 7000);
  }

  clear() {
    this.el.innerHTML = '';
  }
}
