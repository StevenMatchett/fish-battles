// Role cards (join screen + lobby): icon, critter, what it does, its towers and ability.
// In the lobby each card also shows who holds the role.
import { ROLES, TOWERS } from '@shared/constants.js';
import { h, esc } from './dom.js';

export class RolePicker {
  constructor(onPick, compact = false) {
    this.onPick = onPick;
    this.el = h('div.role-picker' + (compact ? '.compact' : ''));
    this.cards = ROLES.map((r, i) => {
      const who = h('div.role-who');
      const card = h('button.role-card', { style: { '--c': r.color }, onclick: () => this.onPick(i) },
        h('div.role-top', {}, h('span.role-icon', {}, r.icon), h('div', {}, h('div.role-name', {}, r.name), h('div.role-critter', {}, r.critter))),
        h('div.role-blurb', {}, r.blurb),
        h('div.role-towers', {}, ...r.towers.map((k) => h('span.role-tower', { title: TOWERS[k].blurb }, `${TOWERS[k].icon} ${TOWERS[k].name}`))),
        h('div.role-ab', { title: r.weapon.desc }, h('b', {}, `${r.weapon.icon} ${r.weapon.name}`), compact ? null : h('span', {}, ' — ' + r.weapon.desc)),
        h('div.role-ab', { title: r.ability.desc }, h('b', {}, `${r.ability.icon} ${r.ability.name}`), compact ? null : h('span', {}, ' — ' + r.ability.desc)),
        compact ? null : h('div.role-passive', {}, '★ ' + r.passive),
        who,
      );
      return { card, who };
    });
    for (const c of this.cards) this.el.appendChild(c.card);
  }

  /** @param {number} mine  @param {Map<number, {name:string, bot:boolean, you:boolean}[]>} [holders] */
  set(mine, holders) {
    this.cards.forEach((c, i) => {
      c.card.classList.toggle('sel', i === mine);
      const hs = holders?.get(i) || [];
      c.card.classList.toggle('taken', hs.length > 0 && i !== mine);
      c.who.innerHTML = holders
        ? (hs.length ? hs.map((p) => `<span class="who${p.you ? ' you' : ''}">${p.bot ? '🤖 ' : ''}${esc(p.you ? 'You' : p.name)}</span>`).join(' + ') : '<span class="who free">free — click to take it</span>')
        : '';
    });
  }
}
