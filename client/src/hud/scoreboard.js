// Scoreboard overlay (Tab / button) with alliance proposals, plus a confirm dialog.
import { h, esc } from '../ui/dom.js';
import { state, playerColorHex, canPropose, allianceOf } from '../state.js';
import { fishIcon } from '../scene/icons.js';

const ALLIANCE_COLORS = ['#ffd23f', '#3ddc97', '#f15bb5', '#2ec4f1'];

export class Scoreboard {
  constructor(parent, { onPropose, onLeave }) {
    this.onPropose = onPropose;
    this.onLeave = onLeave;
    this.held = false;
    this.pinned = false;
    this.el = h('div.scoreboard.hidden');
    this.el.addEventListener('mousedown', (e) => e.stopPropagation());
    parent.appendChild(this.el);
    this.lastKey = '';
  }

  get open() {
    return this.held || this.pinned;
  }

  setHeld(v) {
    this.held = v;
    this.sync();
  }

  togglePinned() {
    this.pinned = !this.pinned;
    this.sync();
  }

  close() {
    this.pinned = false;
    this.held = false;
    this.sync();
  }

  sync() {
    this.el.classList.toggle('hidden', !this.open);
    if (this.open) this.render(true);
  }

  render(force = false) {
    if (!this.open) return;
    const sc = state.scores;
    const rows = [...state.players.values()].map((p) => ({ p, s: state.scoreBySlot.get(p.slot) || null }));
    rows.sort((a, b) => (b.s?.score ?? -1) - (a.s?.score ?? -1) || a.p.slot - b.p.slot);
    const allianceIdx = new Map();
    (state.alliances || []).forEach((a, i) => allianceIdx.set(a.id, i));
    const key = JSON.stringify([rows.map((r) => [r.p, r.s && [r.s.score, r.s.food, r.s.kills, r.s.army, r.s.allianceId, r.s.alive, Math.ceil(r.s.betrayCooldown || 0)]]), state.alliances, Math.floor((sc?.timeLeft ?? 0) / 5)]);
    if (!force && key === this.lastKey) return;
    this.lastKey = key;
    const mine = allianceOf(state.you);
    this.el.innerHTML = '';
    const head = h('div.sb-head', {}, h('div.sb-title', {}, '🏆 Tank Rankings'), h('button.btn.small.ghost.sb-close', { onclick: () => this.close(), title: 'Close' }, '✕'));
    this.el.appendChild(head);
    if (state.alliances && state.alliances.length) {
      const al = h('div.sb-alliances');
      state.alliances.forEach((a, i) => {
        const c = ALLIANCE_COLORS[i % ALLIANCE_COLORS.length];
        const chip = h('div.sb-alliance', { style: { '--ac': c } }, h('span.sb-al-tag', {}, '🤝'));
        for (const m of a.members) chip.appendChild(h('span.sb-al-member', { style: { '--c': playerColorHex(m) } }, state.players.get(m)?.name || '?'));
        al.appendChild(chip);
      });
      this.el.appendChild(al);
    }
    const table = h('div.sb-table');
    table.appendChild(h('div.sb-row.sb-header', {}, h('span', {}, '#'), h('span', {}, ''), h('span.sb-name', {}, 'Fish'), h('span', {}, '⭐'), h('span', {}, '🍤'), h('span', {}, '💀'), h('span', {}, '🐟'), h('span', {}, '')));
    rows.forEach((r, i) => {
      const { p, s } = r;
      const me = p.slot === state.you;
      const ai = s && s.allianceId != null ? allianceIdx.get(s.allianceId) : undefined;
      const prop = canPropose(p.slot);
      const icon = fishIcon('goldfish', playerColorHex(p.slot), p.hat);
      const row = h(
        'div.sb-row' + (me ? '.me' : '') + (p.connected ? '' : '.dc') + (s && !s.alive ? '.dead' : ''),
        { style: ai != null ? { '--ac': ALLIANCE_COLORS[ai % ALLIANCE_COLORS.length] } : {} },
        h('span.sb-rank', {}, String(i + 1)),
        h('span.sb-ava', {}, icon ? h('img', { src: icon, alt: '' }) : h('i.dot', { style: { background: playerColorHex(p.slot) } })),
        h('span.sb-name', { style: { '--c': playerColorHex(p.slot) } },
          h('b', {}, p.name),
          p.bot || s?.bot ? h('i.sb-badge', { title: 'Bot' + (p.difficulty ? ` (${p.difficulty})` : '') }, '🤖') : null,
          p.slot === state.hostSlot ? h('i.sb-badge', { title: 'Host' }, '👑') : null,
          ai != null ? h('i.sb-badge.al', { title: 'Alliance' }, '🤝') : null,
          !p.connected && !p.bot ? h('i.sb-badge', { title: 'Disconnected' }, '💤') : null,
          s && !s.alive ? h('i.sb-badge', { title: 'Respawning' }, '👻') : null,
        ),
        h('span.sb-num', {}, String(s?.score ?? 0)),
        h('span.sb-num', {}, String(s?.food ?? 0)),
        h('span.sb-num', {}, String(s?.kills ?? 0)),
        h('span.sb-num', {}, String(s?.army ?? 0)),
        h('span.sb-act', {},
          me
            ? mine
              ? h('button.btn.small.danger', { onclick: () => this.onLeave(), title: 'Leave alliance (B) — this is a betrayal!' }, 'Leave')
              : null
            : h('button.btn.small.ally', { disabled: !prop.ok, title: prop.reason, onclick: () => this.onPropose(p.slot) }, '🤝'),
        ),
      );
      table.appendChild(row);
    });
    this.el.appendChild(table);
    this.el.appendChild(h('div.sb-foot', {}, 'Hold Tab to peek · Allies can\'t hurt each other · Leaving an alliance is a BETRAYAL'));
  }
}

/** Simple modal confirm. */
export function confirmDialog(parent, html, yesLabel, onYes) {
  const close = () => wrap.remove();
  const wrap = h(
    'div.modal-wrap',
    { onmousedown: (e) => e.stopPropagation() },
    h('div.modal', {},
      h('div.modal-body', { html }),
      h('div.modal-actions', {},
        h('button.btn.ghost', { onclick: close }, 'Cancel'),
        h('button.btn.danger', { onclick: () => { close(); onYes(); } }, yesLabel),
      ),
    ),
  );
  parent.appendChild(wrap);
  const onKey = (e) => {
    if (!document.body.contains(wrap)) return window.removeEventListener('keydown', onKey, true);
    if (e.code === 'Escape') {
      close();
      e.stopPropagation();
    } else if (e.code === 'Enter') {
      close();
      onYes();
      e.stopPropagation();
    }
  };
  window.addEventListener('keydown', onKey, true);
  return close;
}

export { esc };
