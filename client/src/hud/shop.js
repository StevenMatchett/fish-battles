// Intermission shop: the team votes on which tank item to buy (or to save credits).
// A compact, collapsible overlay — the game keeps running (and you can swim) behind it.
import { ITEMS, MAX_ITEM_LEVEL, SHOP } from '@shared/constants.js';
import { h, esc } from '../ui/dom.js';
import { state, playerColorHex, playerName } from '../state.js';
import { itemIcon } from '../scene/icons.js';
import { sfx } from '../audio.js';

const stop = (e) => e.stopPropagation();

function stars(level) {
  return '★'.repeat(level) + '☆'.repeat(Math.max(0, MAX_ITEM_LEVEL - level));
}

function levelDetail(key, level) {
  const def = ITEMS[key];
  const lv = def?.levels?.[level - 1];
  if (!lv) return '';
  const parts = [];
  if (lv.radius) parts.push(`range ${lv.radius}`);
  if (lv.range) parts.push(`range ${lv.range}`);
  if (lv.damage) parts.push(`${lv.damage} dmg`);
  if (lv.dps) parts.push(`${lv.dps} dmg/s`);
  if (lv.o2Regen) parts.push(`+${lv.o2Regen} 🫧/s`);
  if (lv.hpRegen) parts.push(`+${lv.hpRegen} ❤️/s`);
  if (lv.slow) parts.push(`${Math.round(lv.slow * 100)}% slow`);
  if (lv.clean) parts.push(`cleans ${lv.clean}/s`);
  if (lv.wqRegen) parts.push(`+${lv.wqRegen} 💧/s`);
  if (lv.damageMult) parts.push(`+${Math.round((lv.damageMult - 1) * 100)}% team damage`);
  if (lv.hpMult) parts.push(`+${Math.round((lv.hpMult - 1) * 100)}% max HP`);
  if (lv.creditMult) parts.push(`+${Math.round((lv.creditMult - 1) * 100)}% 🪙`);
  if (lv.count) parts.push(`${lv.count} food every ${lv.every}s`);
  return parts.slice(0, 3).join(' · ');
}

export class Shop {
  /** @param {{onVote:(i:number)=>void}} opts */
  constructor(parent, opts) {
    this.opts = opts;
    this.titleEl = h('div.shop-title');
    this.credEl = h('div.shop-cred');
    this.timerFill = h('i');
    this.timerTxt = h('span.shop-time');
    this.waitEl = h('div.shop-wait');
    this.cards = h('div.shop-cards');
    this.result = h('div.shop-result.hidden');
    this.owned = h('div.shop-owned');
    this.hideBtn = h('button.btn.small.ghost.shop-hide', { onclick: () => this.setCollapsed(true), onmousedown: stop, title: 'Hide the shop (B) — you can keep swimming & cleaning' }, '▾ Hide');
    this.panel = h('div.shop-panel', {},
      h('div.shop-head', {}, h('div.shop-head-l', {}, this.titleEl, this.waitEl), h('div.shop-head-r', {}, this.credEl, this.hideBtn)),
      h('div.shop-timer', {}, this.timerFill, this.timerTxt),
      this.cards,
      this.result,
      h('div.shop-foot', {}, h('span.shop-foot-l', {}, 'Tank items:'), this.owned, h('span.shop-tip', {}, '💡 You can still swim & clean grime while voting')),
    );
    this.pill = h('button.shop-pill.hidden', { onclick: () => this.setCollapsed(false), onmousedown: stop }, '🛒 Shop vote — click or press B');
    this.el = h('div.shop.hidden', { onmousedown: stop }, this.panel, this.pill);
    parent.appendChild(this.el);
    this.open = false;
    this.collapsed = false;
    this.cardEls = [];
    this.phase = 'closed'; // voting | result | ready | closed
  }

  isVoting() {
    return this.open && this.phase === 'voting';
  }

  setCollapsed(c) {
    this.collapsed = c;
    this.panel.classList.toggle('hidden', c);
    this.pill.classList.toggle('hidden', !c);
    sfx('click');
  }

  toggle() {
    if (!this.open) return;
    this.setCollapsed(!this.collapsed);
  }

  show(shop) {
    this.open = true;
    this.phase = 'voting';
    this.el.classList.remove('hidden');
    this.setCollapsed(false);
    this.result.classList.add('hidden');
    this.cards.classList.remove('hidden');
    const wave = state.game?.wave ?? state.wave;
    this.titleEl.innerHTML = shop.round > 1 ? '🎁 Bonus round! The team can still afford something' : `🎉 Wave ${wave} cleared! <b>Vote on what to buy</b>`;
    this.renderOwned();
    this.cards.innerHTML = '';
    this.cardEls = shop.options.map((opt, i) => {
      const voters = h('div.sc-voters');
      const key = h('span.sc-key', {}, String(i + 1));
      let card;
      if (opt.kind === 'save') {
        card = h('button.sc.save', { onclick: () => this.vote(i) },
          key,
          h('div.sc-art', {}, h('span.sc-emoji', {}, '💰')),
          h('div.sc-name', {}, 'Save credits'),
          h('div.sc-badge.save', {}, 'Buy nothing'),
          h('div.sc-desc', {}, 'Keep the credits for something bigger later.'),
          h('div.sc-cost', {}, 'Free'),
          voters,
        );
      } else {
        const def = ITEMS[opt.key] || { name: opt.key, emoji: '❔', desc: '' };
        const src = itemIcon(opt.key);
        const isNew = opt.level <= 1;
        card = h('button.sc' + (opt.affordable ? '' : '.poor'), { onclick: () => this.vote(i), title: opt.affordable ? '' : 'The team cannot afford this yet' },
          key,
          h('div.sc-art', {}, src ? h('img', { src, alt: '' }) : null, h('span.sc-emoji.sm', {}, def.emoji)),
          h('div.sc-name', {}, def.name),
          isNew ? h('div.sc-badge.new', {}, 'NEW!') : h('div.sc-badge', {}, `Level ${opt.level} ${stars(opt.level)}`),
          h('div.sc-desc', {}, def.desc),
          h('div.sc-detail', {}, levelDetail(opt.key, opt.level)),
          h('div.sc-cost', {}, `🪙 ${opt.cost}`, opt.affordable ? null : h('small', {}, ' too pricey')),
          voters,
        );
      }
      this.cards.appendChild(card);
      return { card, voters, opt };
    });
    this.renderVotes();
  }

  vote(i) {
    if (this.phase !== 'voting') return;
    const c = this.cardEls[i];
    if (!c) return;
    if (c.opt.kind === 'item' && !c.opt.affordable) {
      sfx('denied');
      c.card.classList.remove('shake');
      void c.card.offsetWidth;
      c.card.classList.add('shake');
      return;
    }
    sfx('vote');
    this.opts.onVote(i);
    // optimistic
    state.votes = { ...state.votes, [String(state.you)]: i };
    this.renderVotes();
  }

  renderOwned() {
    this.owned.innerHTML = '';
    const byKey = new Map();
    for (const it of state.items) byKey.set(it.key, Math.max(byKey.get(it.key) || 0, it.level));
    if (!byKey.size) this.owned.appendChild(h('span.so-none', {}, 'none yet'));
    for (const [key, lv] of byKey) {
      const def = ITEMS[key];
      this.owned.appendChild(h('span.so', { title: def?.name || key }, (def?.emoji || '❔') + ' ', h('b', {}, stars(lv))));
    }
  }

  renderVotes() {
    if (!this.open) return;
    const votes = state.votes || {};
    const counts = this.cardEls.map(() => []);
    for (const [slot, opt] of Object.entries(votes)) if (counts[opt]) counts[opt].push(Number(slot));
    this.cardEls.forEach((c, i) => {
      c.voters.innerHTML = '';
      for (const s of counts[i]) {
        const nm = playerName(s);
        const dot = h('span.vdot' + (s === state.you ? '.me' : ''), { style: { '--c': playerColorHex(s) }, title: nm }, s === state.you ? 'You' : nm.slice(0, 1).toUpperCase());
        c.voters.appendChild(dot);
      }
      c.card.classList.toggle('mine', votes[String(state.you)] === i);
      c.card.classList.toggle('leading', counts[i].length > 0 && counts[i].length === Math.max(...counts.map((x) => x.length)));
    });
    const voters = [...state.players.values()].filter((p) => p.connected || p.bot);
    const missing = voters.filter((p) => votes[String(p.slot)] == null).length;
    const mine = votes[String(state.you)] != null;
    this.waitEl.textContent = !mine ? '👉 Click a card (or press 1–' + this.cardEls.length + ') to vote!' : missing > 0 ? `✅ Voted! Waiting for ${missing} more vote${missing === 1 ? '' : 's'}…` : '✅ Everyone voted!';
    this.waitEl.classList.toggle('nudge', !mine);
    this.credEl.innerHTML = `🪙 <b>${state.shop?.credits ?? state.game?.credits ?? 0}</b> team credits`;
  }

  showResult(msg) {
    if (!this.open) return;
    this.phase = 'result';
    this.setCollapsed(false);
    this.cards.classList.add('hidden');
    this.result.classList.remove('hidden');
    this.result.innerHTML = '';
    if (msg.key) {
      const def = ITEMS[msg.key] || { name: msg.key, emoji: '❔' };
      const src = itemIcon(msg.key);
      this.result.append(
        h('div.sr-art', {}, src ? h('img', { src, alt: '' }) : h('span', {}, def.emoji)),
        h('div.sr-text', {},
          h('div.sr-title', { html: `The team bought <b>${esc(def.name)}</b>!` }),
          h('div.sr-sub', {}, (msg.level > 1 ? `Upgraded to level ${msg.level} ${stars(msg.level)}` : 'New item for the tank — look for it on the gravel!') + ` · 🪙 ${msg.credits} left`),
        ),
      );
      sfx('kaching');
    } else {
      this.result.append(
        h('div.sr-art', {}, h('span', {}, '💰')),
        h('div.sr-text', {}, h('div.sr-title', {}, 'The team saved credits'), h('div.sr-sub', {}, `🪙 ${msg.credits} in the bank for next time`)),
      );
      sfx('coin');
    }
    this.renderOwned();
    clearTimeout(this.readyTimer);
    this.readyTimer = setTimeout(() => this.showReady(), SHOP.postVoteDelay * 1000);
  }

  showReady() {
    if (!this.open || this.phase !== 'result') return;
    this.phase = 'ready';
    const next = (state.game?.wave ?? state.wave) + 1;
    this.result.innerHTML = '';
    this.result.append(h('div.sr-art', {}, h('span', {}, '🛡️')), h('div.sr-text', {}, h('div.sr-title', {}, `Get ready — Wave ${next}!`), h('div.sr-sub', {}, 'Top up oxygen at the surface and scrub any leftover grime.')));
  }

  update() {
    if (!this.open) return;
    const s = state.shop;
    if (!s) return;
    const total = s.round > 1 ? SHOP.secondRoundTime : SHOP.roundTime;
    const base = state.votesAt > s.at ? state.votesTimeLeft : s.timeLeft;
    const at = state.votesAt > s.at ? state.votesAt : s.at;
    const left = this.phase === 'voting' ? Math.max(0, base - (performance.now() - at) / 1000) : 0;
    this.timerFill.style.width = ((left / total) * 100).toFixed(1) + '%';
    this.timerTxt.textContent = this.phase === 'voting' ? `${Math.ceil(left)}s` : '';
    this.timerFill.classList.toggle('low', left < 5);
    if (this.collapsed) this.pill.textContent = this.phase === 'voting' ? `🛒 Shop vote · ${Math.ceil(left)}s — click or press B` : '🛒 Shop results — click or press B';
  }

  close() {
    this.open = false;
    this.phase = 'closed';
    clearTimeout(this.readyTimer);
    this.el.classList.add('hidden');
  }
}
