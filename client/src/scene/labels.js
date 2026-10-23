// DOM labels that follow world positions: leader name tags, zone labels, emote bubbles.
import { ZONES, NEUTRAL, EMOTES } from '@shared/constants.js';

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

export class Labels {
  /**
   * @param {HTMLElement} root
   * @param {(x:number,y:number,z:number)=>{x:number,y:number,on:boolean}} project
   * @param {{nameOf, colorOf, isAlly, you:()=>number}} info
   */
  constructor(root, project, info) {
    this.root = root;
    this.project = project;
    this.info = info;
    this.tags = new Map(); // slot -> {el, name, hp, ...}
    this.emotes = [];
    this.zoneEls = ZONES.map((z) => {
      const e = el('zlabel', root, `<div class="zname">${esc(z.name)}${z.points > 1 ? ' <span class="zx">×' + z.points + '</span>' : ''}</div><div class="zowner"></div>`);
      return { def: z, el: e, owner: el ? e.querySelector('.zowner') : null, key: '' };
    });
    this.visible = true;
  }

  setVisible(v) {
    this.visible = v;
    this.root.classList.toggle('hidden', !v);
  }

  clear() {
    for (const t of this.tags.values()) t.el.remove();
    this.tags.clear();
    for (const e of this.emotes) e.el.remove();
    this.emotes = [];
  }

  emote(slot, id) {
    const text = EMOTES[id] ?? '…';
    // replace existing emote for this slot
    for (const e of this.emotes) if (e.slot === slot) e.t = 99;
    const b = el('emote-bubble', this.root, esc(text));
    this.emotes.push({ slot, el: b, t: 0 });
  }

  /**
   * @param {Map<number, any>} leaders slot -> rec (renderX, renderY, radius, hpPct, visible)
   * @param {Array} zones zone render states from Zones
   */
  update(dt, leaders, zones) {
    if (!this.visible) return;
    const you = this.info.you();
    // name tags
    for (const [slot, rec] of leaders) {
      let tag = this.tags.get(slot);
      if (!tag) {
        const e = el('tag' + (slot === you ? ' me' : ''), this.root, '<div class="tag-name"></div><div class="tag-hp"><i></i></div>');
        tag = { el: e, nameEl: e.querySelector('.tag-name'), hpEl: e.querySelector('.tag-hp i'), key: '', hp: -1 };
        this.tags.set(slot, tag);
      }
      tag.seen = true;
      const ally = this.info.isAlly(slot);
      const name = this.info.nameOf(slot);
      const color = this.info.colorOf(slot);
      const key = name + '|' + ally + '|' + color;
      if (key !== tag.key) {
        tag.key = key;
        tag.nameEl.innerHTML = (ally ? '<span class="ally-mark">🤝</span>' : '') + esc(name);
        tag.nameEl.style.setProperty('--c', color);
        tag.el.classList.toggle('ally', ally);
      }
      if (rec.hpPct !== tag.hp) {
        tag.hp = rec.hpPct;
        tag.hpEl.style.width = rec.hpPct + '%';
        tag.hpEl.style.background = `hsl(${rec.hpPct * 1.2}, 80%, 55%)`;
      }
      const p = this.project(rec.renderX ?? rec.x, (rec.renderY ?? rec.y) + rec.radius * 1.3 + 1.6, 1);
      tag.el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, -100%)`;
      tag.el.style.display = p.on && rec.visible !== false ? '' : 'none';
      rec._tagY = p.y;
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
      const rec = leaders.get(e.slot);
      if (e.t > 2.6 || !rec) {
        e.el.remove();
        return false;
      }
      const p = this.project(rec.renderX ?? rec.x, (rec.renderY ?? rec.y) + rec.radius * 1.3 + 4.2, 1);
      const pop = Math.min(1, e.t * 6);
      const fade = e.t > 2.2 ? 1 - (e.t - 2.2) / 0.4 : 1;
      e.el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, -100%) scale(${(0.5 + pop * 0.5).toFixed(3)})`;
      e.el.style.opacity = fade.toFixed(2);
      e.el.style.display = p.on ? '' : 'none';
      return true;
    });
    // zones
    if (zones) {
      for (let i = 0; i < this.zoneEls.length; i++) {
        const z = this.zoneEls[i];
        const s = zones[i];
        const p = this.project(z.def.x, z.def.y + z.def.radius + 1.2, -0.5);
        z.el.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, -100%)`;
        z.el.style.display = p.on ? '' : 'none';
        if (!s) continue;
        const key = s.owner + '|' + s.contested + '|' + s.capturer + '|' + (s.progress > 0);
        if (key !== z.key) {
          z.key = key;
          let txt = '';
          if (s.contested) txt = '⚔️ Contested!';
          else if (s.owner !== NEUTRAL) txt = esc(this.info.nameOf(s.owner));
          else if (s.capturer !== NEUTRAL && s.progress > 0) txt = 'Capturing: ' + esc(this.info.nameOf(s.capturer));
          else txt = 'Unclaimed';
          z.owner.innerHTML = txt;
          const c = s.owner !== NEUTRAL ? this.info.colorOf(s.owner) : s.capturer !== NEUTRAL && s.progress > 0 ? this.info.colorOf(s.capturer) : '#dff6ff';
          z.owner.style.setProperty('--c', c);
          z.el.classList.toggle('contested', !!s.contested);
          z.el.classList.toggle('mine', s.owner === you);
        }
      }
    }
  }
}
