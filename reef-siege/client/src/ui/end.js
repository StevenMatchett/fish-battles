// Game over: victory / defeat, and what every role did (damage, kills, pearls, towers, cards).
import { ROLES, CARDS, FINAL_WAVE } from '@shared/constants.js';
import { h, esc, fmtTime } from './dom.js';
import { state, isHost, myRole } from '../state.js';

export class EndScreen {
  constructor(parent, { onAgain, onLeave }) {
    this.body = h('div.end-body');
    this.againBtn = h('button.btn.primary.big', { onclick: onAgain }, '🔁 Back to the lobby');
    this.waitEl = h('div.end-wait', {}, 'Waiting for the host…');
    this.el = h('div.screen.end.hidden', {}, h('div.panel.end-panel', {}, this.body, h('div.end-actions', {}, this.againBtn, this.waitEl, h('button.btn.ghost', { onclick: onLeave }, 'Leave'))));
    parent.appendChild(this.el);
  }

  render() {
    const r = state.gameover;
    if (!r) return;
    const best = (k) => Math.max(...r.seats.map((s) => s[k]));
    const rows = r.seats.map((s) => {
      const role = ROLES[s.role];
      const names = (r.names[s.role] || []).map((n) => (n.bot ? '🤖 ' : '') + esc(n.name)).join(' + ') || '—';
      const cards = Object.entries(s.cards || {}).map(([k, n]) => `<span title="${esc(CARDS[k]?.name)}: ${esc(CARDS[k]?.desc)}">${CARDS[k]?.icon || '?'}${n > 1 ? `<sup>${n}</sup>` : ''}</span>`).join('');
      const star = (k) => (s[k] === best(k) && s[k] > 0 ? ' class="best"' : '');
      return `<tr class="${s.role === myRole() ? 'me' : ''}" style="--c:${role.color}">
        <td class="er-role"><span>${role.icon}</span><div><b>${role.name}</b><small>${names}</small></div></td>
        <td${star('dmg')}>${s.dmg.toLocaleString()}</td><td${star('kills')}>${s.kills}</td><td${star('earned')}>${Math.round(s.earned)}</td><td>${s.built}</td><td>${s.abilities}</td><td class="er-cards">${cards}</td></tr>`;
    }).join('');
    this.body.innerHTML = `
      <div class="end-title ${r.win ? 'win' : 'lose'}">${r.win ? '🐚 The reef is saved!' : '💔 The Coral Heart fell…'}</div>
      <div class="end-sub">${r.win ? `All ${FINAL_WAVE} waves beaten with ${r.heart}/${r.heartMax} Heart left` : `You held out until wave ${r.wave} of ${FINAL_WAVE}`} · ${fmtTime(r.time)} · ${esc(state.options.difficulty)}</div>
      <table class="end-table"><thead><tr><th>Role</th><th>Damage</th><th>Kills</th><th>Pearls earned</th><th>Built</th><th>Abilities</th><th>Power-ups</th></tr></thead><tbody>${rows}</tbody></table>${this.sharpshooters(r)}`;
    const host = isHost();
    this.againBtn.classList.toggle('hidden', !host);
    this.waitEl.classList.toggle('hidden', host);
  }

  sharpshooters(r) {
    if (!r.players?.length) return '';
    const rows = [...r.players].sort((a, b) => b.kills - a.kills).map((p, i) => {
      const n = r.playerNames?.[p.slot] || { name: 'Someone' };
      const role = ROLES[p.role];
      const acc = p.shots ? Math.round((p.hits / p.shots) * 100) : 0;
      return `<tr class="${p.slot === state.you ? 'me' : ''}" style="--c:${role.color}"><td class="er-role"><span>${i === 0 ? '🏆' : role.icon}</span><div><b>${n.bot ? '🤖 ' : ''}${esc(n.name)}</b><small>${role.weapon.icon} ${role.weapon.name}</small></div></td><td>${p.kills}</td><td>${p.dmg.toLocaleString()}</td><td>${acc}%</td><td>${p.downs}</td></tr>`;
    }).join('');
    return `<div class="end-sub2">🎯 Sharpshooters</div><table class="end-table"><thead><tr><th>Player</th><th>Kills</th><th>Weapon damage</th><th>Accuracy</th><th>Knocked out</th></tr></thead><tbody>${rows}</tbody></table>`;
  }

  show(v) {
    this.el.classList.toggle('hidden', !v);
    if (v) this.render();
  }
}
