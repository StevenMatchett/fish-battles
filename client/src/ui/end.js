// End screen: podium (3D, rendered by the main renderer), awards, ranking.
import { COLORS } from '@shared/constants.js';
import { h } from './dom.js';
import { state, isHost, playerColorHex } from '../state.js';
import { fishIcon } from '../scene/icons.js';
import { Confetti } from './confetti.js';

function awardIcon(title) {
  const t = title.toLowerCase();
  if (t.includes('food') && t.includes('fish')) return '🍽️';
  if (t.includes('food') || t.includes('eat')) return '🍤';
  if (t.includes('kill')) return '⚔️';
  if (t.includes('traitor') || t.includes('betray')) return '🐍';
  if (t.includes('zone') || t.includes('hog')) return '🏰';
  if (t.includes('general') || t.includes('army')) return '🎖️';
  return '🏅';
}

export class EndScreen {
  constructor(parent, { onBack, onAgain }) {
    this.onBack = onBack;
    this.onAgain = onAgain;
    this.practice = false;
    this.title = h('div.end-title', {}, '👑 Tank Supreme 👑');
    this.winnerEl = h('div.end-winner');
    this.podiumLabels = h('div.podium-labels');
    this.awards = h('div.awards');
    this.ranking = h('div.ranking');
    this.backBtn = h('button.btn.primary.big', { onclick: () => this.onBack() }, '↩ Back to lobby');
    this.againBtn = h('button.btn.practice.big.hidden', { onclick: () => { this.againBtn.disabled = true; this.onAgain(); } }, '🔁 Play again');
    this.waitEl = h('div.end-wait', {}, 'Waiting for the host to start the next round…');
    this.el = h(
      'div.screen.end.hidden',
      {},
      h('div.end-top', {}, this.title, this.winnerEl),
      this.podiumLabels,
      h('div.end-bottom', {},
        h('div.panel.end-panel', {}, h('div.end-sec', {}, 'Awards'), this.awards),
        h('div.panel.end-panel', {}, h('div.end-sec', {}, 'Final standings'), this.ranking),
      ),
      h('div.end-actions', {}, this.againBtn, this.backBtn, this.waitEl),
    );
    parent.appendChild(this.el);
    this.confetti = new Confetti(this.el);
    this.labelEls = [];
  }

  colorOf(r) {
    const p = state.players.get(r.slot);
    if (p) return COLORS[p.color];
    return typeof r.color === 'number' ? COLORS[r.color] : r.color || playerColorHex(r.slot);
  }

  isBot(r) {
    return !!(state.players.get(r.slot)?.bot || r.bot);
  }

  hatOf(r) {
    return state.players.get(r.slot)?.hat || 'none';
  }

  /** @returns top-3 [{name,color,hat}] for the podium */
  render(end) {
    const ranking = end.ranking || [];
    const top = ranking.slice(0, 3).map((r) => ({ name: r.name, color: this.colorOf(r), hat: this.hatOf(r), score: r.score, bot: this.isBot(r) }));
    const w = ranking[0];
    this.winnerEl.textContent = w ? `${w.name} rules the tank with ${w.score} points!` : 'Nobody won. The fish are confused.';
    if (w && w.slot === state.you) this.title.textContent = '👑 You are Tank Supreme! 👑';
    else this.title.textContent = '👑 Tank Supreme 👑';
    this.podiumLabels.innerHTML = '';
    this.labelEls = top.map((t, i) => {
      const el = h('div.podium-label.p' + (i + 1), { style: { '--c': t.color } });
      const n = h('b');
      n.textContent = (t.bot ? '🤖 ' : '') + t.name;
      el.append(n, h('span', {}, `${t.score} pts`));
      this.podiumLabels.appendChild(el);
      return el;
    });
    this.awards.innerHTML = '';
    for (const a of end.awards || []) {
      const pl = ranking.find((r) => r.slot === a.slot) || state.players.get(a.slot);
      const name = h('div.award-name', { style: { '--c': pl ? this.colorOf(pl) : '#fff' } });
      name.textContent = pl ? (this.isBot(pl) ? '🤖 ' : '') + pl.name : '—';
      const val = h('div.award-val');
      val.textContent = String(a.value ?? '');
      this.awards.appendChild(h('div.award', {}, h('div.award-ic', {}, awardIcon(a.title || '')), h('div.award-title', {}, a.title), name, val));
    }
    if (!(end.awards || []).length) this.awards.appendChild(h('div.award-empty', {}, 'No awards this time.'));
    this.ranking.innerHTML = '';
    ranking.forEach((r, i) => {
      const icon = fishIcon('goldfish', this.colorOf(r), this.hatOf(r));
      const name = h('span.rk-name', { style: { '--c': this.colorOf(r) } });
      name.textContent = r.name;
      if (this.isBot(r)) name.prepend(h('i.rk-bot', { title: 'Bot' }, '🤖'));
      this.ranking.appendChild(
        h('div.rk' + (r.slot === state.you ? '.me' : ''), {},
          h('span.rk-pos', {}, ['🥇', '🥈', '🥉'][i] || String(i + 1)),
          icon ? h('img.rk-ava', { src: icon, alt: '' }) : h('span'),
          name,
          h('span.rk-stat', { title: 'Score' }, `⭐ ${r.score}`),
          h('span.rk-stat', { title: 'Kills' }, `⚔️ ${r.kills ?? 0}`),
          h('span.rk-stat', { title: 'Food eaten' }, `🍤 ${r.foodEaten ?? 0}`),
        ),
      );
    });
    this.updateHost();
    return top;
  }

  updateHost() {
    const host = isHost();
    this.backBtn.classList.toggle('hidden', !host);
    this.againBtn.classList.toggle('hidden', !host || !this.practice);
    this.againBtn.disabled = false;
    this.backBtn.classList.toggle('ghost', host && this.practice);
    this.backBtn.classList.toggle('primary', !(host && this.practice));
    this.waitEl.classList.toggle('hidden', host);
  }

  positionLabels(pos) {
    pos.forEach((p, i) => {
      const el = this.labelEls[i];
      if (el) el.style.transform = `translate(${p.x.toFixed(0)}px, ${p.y.toFixed(0)}px) translate(-50%, -100%)`;
    });
  }

  show(v) {
    this.el.classList.toggle('hidden', !v);
    if (v) {
      this.confetti.burst(260);
      setTimeout(() => this.el.classList.contains('hidden') || this.confetti.burst(120), 1600);
    } else this.confetti.stop();
  }
}
