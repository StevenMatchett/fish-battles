// DOM labels pinned to world points: name tags (lives, status, turn timer ring), showdown
// score badges, emote / speech bubbles and floating "+5" texts.
import { esc } from '../ui/dom.js';

function el(cls, parent, html) {
  const d = document.createElement('div');
  d.className = cls;
  if (html != null) d.innerHTML = html;
  parent.appendChild(d);
  return d;
}

/** Full hearts for lives left, dark ones for lives lost (out of the table's starting lives). */
export function hearts(lives, max) {
  const m = Math.max(lives, max || lives);
  let out = '';
  for (let i = 0; i < m; i++) out += `<i class="${i < lives ? 'h-full' : 'h-lost'}">${i < lives ? '❤️' : '🖤'}</i>`;
  return out;
}

const place = (e, p, dy = 0) => {
  e.style.transform = `translate(${p.x.toFixed(1)}px, ${(p.y + dy).toFixed(1)}px) translate(-50%, -100%)`;
};

export class Labels {
  constructor(root, project) {
    this.root = root;
    this.project = project;
    this.tags = new Map(); // slot -> {el, name, line, ring, key}
    this.bubbles = [];
    this.floats = [];
    this.badges = new Map(); // slot -> el
  }

  clear() {
    for (const t of this.tags.values()) t.el.remove();
    this.tags.clear();
    this.clearBadges();
    for (const b of this.bubbles) b.el.remove();
    this.bubbles = [];
  }

  /** info: {name, lives, maxLives, status, me, turn, frac, host, bot, dim, winner} */
  tag(slot, pos, info) {
    let t = this.tags.get(slot);
    if (!t) {
      const e = el('tag', this.root);
      t = { el: e, name: el('tag-name', e), lives: el('tag-lives', e), line: el('tag-line', e), ring: el('tag-ring', e), key: '' };
      this.tags.set(slot, t);
    }
    const key = [info.name, info.lives, info.maxLives, info.status, info.me, info.turn, info.host, info.bot, info.dim, info.winner, info.dealer].join('|');
    if (key !== t.key) {
      t.key = key;
      t.el.className = 'tag' + (info.me ? ' me' : '') + (info.turn ? ' turn' : '') + (info.dim ? ' dim' : '') + (info.winner ? ' winner' : '');
      t.name.innerHTML = `${info.dealer ? '<span class="tag-d" title="Dealer">D</span>' : ''}${info.host ? '👑 ' : ''}${esc(info.name)}${info.bot ? ' <span class="tag-bot">🤖</span>' : ''}`;
      t.lives.innerHTML = info.lives != null && info.lives > 0 ? hearts(info.lives, info.maxLives) : '';
      t.lives.classList.toggle('hidden', !(info.lives > 0));
      t.line.innerHTML = info.status ? `<span class="tag-status">${info.status}</span>` : '';
      t.line.classList.toggle('hidden', !info.status);
    }
    t.ring.style.setProperty('--frac', info.turn && info.frac != null ? info.frac.toFixed(3) : 0);
    t.ring.classList.toggle('hidden', !(info.turn && info.frac != null));
    const p = this.project(pos);
    t.el.style.display = p.on ? '' : 'none';
    if (p.on) place(t.el, p);
    t.pos = pos;
  }

  dropTag(slot) {
    const t = this.tags.get(slot);
    if (t) t.el.remove();
    this.tags.delete(slot);
  }

  /** Speech/emote bubble over a head. */
  bubble(slot, getPos, html, { dur = 2.4, cls = '' } = {}) {
    for (const b of this.bubbles) if (b.slot === slot) b.t = 99;
    const e = el('bubble ' + cls, this.root, html);
    this.bubbles.push({ slot, el: e, getPos, t: 0, dur });
  }

  badge(slot, getPos, html, cls = '') {
    let e = this.badges.get(slot);
    if (!e) {
      e = el('score-badge', this.root);
      this.badges.set(slot, e);
    }
    e.className = 'score-badge ' + cls;
    e.innerHTML = html;
    e._getPos = getPos;
  }

  clearBadges() {
    for (const e of this.badges.values()) e.remove();
    this.badges.clear();
  }

  float(getPos, html, cls = '') {
    const e = el('float-text ' + cls, this.root, html);
    this.floats.push({ el: e, getPos, t: 0 });
  }

  update(dt) {
    for (const b of this.bubbles) {
      b.t += dt;
      const p = this.project(b.getPos());
      b.el.style.display = p.on ? '' : 'none';
      if (p.on) place(b.el, p, -46);
      b.el.style.opacity = b.t > b.dur - 0.3 ? Math.max(0, (b.dur - b.t) / 0.3) : 1;
    }
    this.bubbles = this.bubbles.filter((b) => {
      if (b.t < b.dur) return true;
      b.el.remove();
      return false;
    });
    for (const e of this.badges.values()) {
      const p = this.project(e._getPos());
      e.style.display = p.on ? '' : 'none';
      // pinned to the laid-down cards: centered, floating just above them
      if (p.on) e.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, ${e.classList.contains('mine') ? '55%' : '-150%'})`;
    }
    for (const f of this.floats) {
      f.t += dt;
      const p = this.project(f.getPos());
      f.el.style.display = p.on ? '' : 'none';
      if (p.on) place(f.el, p, -60 - f.t * 40);
      f.el.style.opacity = Math.max(0, 1 - Math.max(0, f.t - 1.2) / 0.6);
    }
    this.floats = this.floats.filter((f) => {
      if (f.t < 1.8) return true;
      f.el.remove();
      return false;
    });
  }
}
