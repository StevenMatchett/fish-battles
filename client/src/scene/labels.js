// DOM labels that follow world positions: fish name tags (HP + oxygen), downed "SOS"
// revive markers with a progress ring, emote bubbles, item level stars, floating texts.
import { EMOTES, ITEMS, MAX_ITEM_LEVEL } from '@shared/constants.js';

function el(cls, parent, html) {
  const d = document.createElement('div');
  d.className = cls;
  if (html != null) d.innerHTML = html;
  parent.appendChild(d);
  return d;
}

function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

const tr = (p, extra = '') => `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) ${extra}`;

export class Labels {
  /**
   * @param {HTMLElement} root
   * @param {(x:number,y:number,z:number)=>{x:number,y:number,on:boolean}} project
   * @param {{nameOf, colorOf, isBot, you:()=>number}} info
   */
  constructor(root, project, info) {
    this.root = root;
    this.project = project;
    this.info = info;
    this.tags = new Map(); // slot -> tag
    this.itemTags = new Map(); // item id -> el
    this.emotes = [];
    this.floats = [];
    this.visible = true;
    this.showItems = true;
  }

  setVisible(v) {
    this.visible = v;
    this.root.classList.toggle('hidden', !v);
  }

  clear() {
    for (const t of this.tags.values()) t.el.remove();
    this.tags.clear();
    for (const e of this.itemTags.values()) e.remove();
    this.itemTags.clear();
    for (const e of this.emotes) e.el.remove();
    this.emotes = [];
    for (const f of this.floats) f.el.remove();
    this.floats = [];
  }

  emote(slot, id) {
    const text = EMOTES[id] ?? '…';
    for (const e of this.emotes) if (e.slot === slot) e.t = 99;
    const b = el('emote-bubble', this.root, esc(text));
    this.emotes.push({ slot, el: b, t: 0 });
  }

  /** Floating text rising from a world point (e.g. "+3🪙"). */
  float(x, y, html, cls = '') {
    if (this.floats.length > 24) {
      const f = this.floats.shift();
      f.el.remove();
    }
    const e = el('float-text ' + cls, this.root, html);
    this.floats.push({ el: e, x, y, t: 0 });
  }

  /**
   * @param {Map<number, any>} fish slot -> rec (renderX, renderY, radius, hpPct, o2Pct, downed, revivePct, visible)
   * @param {Array} items item recs from ItemRenderer
   */
  update(dt, fish, items, t) {
    if (!this.visible) return;
    const you = this.info.you();
    for (const [slot, rec] of fish) {
      let tag = this.tags.get(slot);
      if (!tag) {
        const e = el('tag' + (slot === you ? ' me' : ''), this.root,
          '<div class="tag-name"></div><div class="tag-bars"><div class="tag-hp"><i></i></div><div class="tag-o2"><i></i></div></div>' +
          '<div class="sos hidden"><div class="sos-ring"></div><div class="sos-txt">🆘<b>REVIVE</b></div></div>');
        tag = {
          el: e, nameEl: e.querySelector('.tag-name'), hpEl: e.querySelector('.tag-hp i'), o2El: e.querySelector('.tag-o2 i'),
          o2Wrap: e.querySelector('.tag-o2'), sos: e.querySelector('.sos'), ring: e.querySelector('.sos-ring'), key: '', hp: -1, o2: -1, rv: -1, downed: null,
        };
        this.tags.set(slot, tag);
      }
      tag.seen = true;
      const name = slot === you ? 'You' : this.info.nameOf(slot);
      const color = this.info.colorOf(slot);
      const key = name + '|' + color + '|' + this.info.isBot(slot);
      if (key !== tag.key) {
        tag.key = key;
        tag.nameEl.innerHTML = (this.info.isBot(slot) ? '<span class="bot-mark">🤖</span>' : '') + esc(name);
        tag.nameEl.style.setProperty('--c', color);
      }
      if (rec.hpPct !== tag.hp) {
        tag.hp = rec.hpPct;
        tag.hpEl.style.width = rec.hpPct + '%';
        tag.hpEl.style.background = `hsl(${rec.hpPct * 1.2}, 80%, 52%)`;
      }
      if (rec.o2Pct !== tag.o2) {
        tag.o2 = rec.o2Pct;
        tag.o2El.style.width = rec.o2Pct + '%';
        tag.o2Wrap.classList.toggle('low', rec.o2Pct < 25);
      }
      if (rec.downed !== tag.downed) {
        tag.downed = rec.downed;
        tag.sos.classList.toggle('hidden', !rec.downed);
        tag.el.classList.toggle('is-down', rec.downed);
      }
      if (rec.downed && rec.revivePct !== tag.rv) {
        tag.rv = rec.revivePct;
        tag.ring.style.setProperty('--p', (rec.revivePct / 100).toFixed(3));
        tag.sos.classList.toggle('reviving', rec.revivePct > 0);
      }
      const p = this.project(rec.renderX ?? rec.x, (rec.renderY ?? rec.y) + rec.radius * 1.3 + 1.4, 1);
      tag.el.style.transform = tr(p, 'translate(-50%, -100%)');
      tag.el.style.display = p.on && (rec.visible !== false || rec.downed) ? '' : 'none';
    }
    for (const [slot, tag] of this.tags) {
      if (!tag.seen) {
        tag.el.remove();
        this.tags.delete(slot);
      } else tag.seen = false;
    }
    // emotes
    this.emotes = this.emotes.filter((e) => {
      e.t += dt;
      const rec = fish.get(e.slot);
      if (e.t > 2.6 || !rec) {
        e.el.remove();
        return false;
      }
      const p = this.project(rec.renderX ?? rec.x, (rec.renderY ?? rec.y) + rec.radius * 1.3 + 4.2, 1);
      const pop = Math.min(1, e.t * 6);
      const fade = e.t > 2.2 ? 1 - (e.t - 2.2) / 0.4 : 1;
      e.el.style.transform = tr(p, `translate(-50%, -100%) scale(${(0.5 + pop * 0.5).toFixed(3)})`);
      e.el.style.opacity = fade.toFixed(2);
      e.el.style.display = p.on ? '' : 'none';
      return true;
    });
    // floats
    this.floats = this.floats.filter((f) => {
      f.t += dt;
      if (f.t > 1.3) {
        f.el.remove();
        return false;
      }
      const p = this.project(f.x, f.y + f.t * 2.5, 2);
      f.el.style.transform = tr(p, 'translate(-50%, -50%)');
      f.el.style.opacity = (f.t > 0.9 ? 1 - (f.t - 0.9) / 0.4 : 1).toFixed(2);
      f.el.style.display = p.on ? '' : 'none';
      return true;
    });
    // item labels
    const seen = new Set();
    for (const it of items || []) {
      seen.add(it.id);
      let e = this.itemTags.get(it.id);
      const key = it.key + '|' + it.level;
      if (!e) {
        e = el('item-tag', this.root);
        this.itemTags.set(it.id, e);
      }
      if (e.dataset.k !== key) {
        e.dataset.k = key;
        const def = ITEMS[it.key] || { emoji: '?', name: it.key };
        const stars = '★'.repeat(it.level) + '<span class="dim">' + '★'.repeat(Math.max(0, MAX_ITEM_LEVEL - it.level)) + '</span>';
        e.innerHTML = `<span class="it-name">${def.emoji} ${esc(def.name)}</span><span class="it-stars">${stars}</span>`;
      }
      const p = this.project(it.x, it.top + 1.0, -3);
      e.style.transform = tr(p, 'translate(-50%, -100%)');
      e.style.display = p.on && this.showItems ? '' : 'none';
    }
    for (const [id, e] of this.itemTags) {
      if (!seen.has(id)) {
        e.remove();
        this.itemTags.delete(id);
      }
    }
  }
}
