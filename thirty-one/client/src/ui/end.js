// Game over: final standings, a few awards, play again.
import { h, esc } from './dom.js';
import { state, isHost } from '../state.js';
import { iconFor } from '../scene/icons.js';

export class EndScreen {
  constructor(parent, { onAgain, onLeave }) {
    this.body = h('div.end-body');
    this.againBtn = h('button.btn.primary.big', { onclick: onAgain }, '🔁 Back to the table');
    this.waitNote = h('div.wait-box', {}, 'Waiting for the host…');
    this.el = h('div.screen.end.hidden', {},
      h('div.panel.end-panel', {}, h('h2.end-title'), this.body,
        h('div.end-actions', {}, this.againBtn, this.waitNote, h('button.btn.ghost', { onclick: onLeave }, 'Leave'))));
    this.title = this.el.querySelector('.end-title');
    parent.appendChild(this.el);
  }

  render() {
    const g = state.gameover;
    if (!g) return;
    let missing = false;
    const winners = g.standings.filter((s) => g.winners.includes(s.slot));
    const iWon = g.winners.includes(state.you);
    this.title.textContent = iWon ? (g.winners.length > 1 ? '🤝 You tied for the win!' : '🏆 You win!') : `🏆 ${winners.map((w) => w.name).join(' & ')} win${winners.length > 1 ? '' : 's'}!`;
    this.body.innerHTML = '';
    const table = h('div.standings');
    g.standings.forEach((s, i) => {
      const p = state.players.get(s.slot);
      const icon = p ? iconFor('species', p.avatar.species, p.avatar, '') : '';
      if (p && !icon) missing = true;
      table.appendChild(h('div.st-row' + (s.slot === state.you ? '.me' : '') + (g.winners.includes(s.slot) ? '.win' : ''), {},
        h('span.st-rank', {}, ['🥇', '🥈', '🥉'][i] || `${i + 1}.`),
        icon ? h('img.st-ava', { src: icon, alt: '' }) : h('span.st-ava'),
        h('span.st-name', { html: esc(s.name) + (s.bot ? ' 🤖' : '') + (s.left ? ' <small>(left)</small>' : s.out ? ` <small>(out in hand ${s.outHand})</small>` : '') }),
        h('span.st-chips', {}, s.out || s.left ? '💀' : s.lives > 0 ? '❤️'.repeat(Math.min(5, s.lives)) : '🫣'),
        h('span.st-wins', {}, `${s.lowHands} loss${s.lowHands === 1 ? '' : 'es'}`)));
    });
    this.body.appendChild(table);
    const award = (title, emoji, pick) => {
      let best = null;
      for (const s of g.standings) if (pick(s) > 0 && (!best || pick(s) > pick(best))) best = s;
      return best ? h('div.award', {}, h('span.award-e', {}, emoji), h('div', {}, h('b', {}, title), h('div', { html: `${esc(best.name)} · ${pick(best)}` }))) : null;
    };
    this.body.appendChild(h('div.awards', {},
      award('Knock-knock', '👊', (s) => s.knocks),
      award('Thirty-One Club', '🎯', (s) => s.thirtyOnes),
      award('Best hand', '🃏', (s) => s.bestTotal)));
    this.body.appendChild(h('div.end-note', {}, `${g.hands} hand${g.hands === 1 ? '' : 's'} played`));
    clearTimeout(this._retry);
    if (missing) this._retry = setTimeout(() => this.render(), 400);
    const host = isHost();
    this.againBtn.classList.toggle('hidden', !host);
    this.waitNote.classList.toggle('hidden', host);
  }

  show(v) {
    this.el.classList.toggle('hidden', !v);
    if (v) this.render();
  }
}
