// Whole-tank minimap (canvas 2D): castle, items, grime, enemies, fish, downed teammates.
import { TANK, ENEMIES, CASTLE } from '@shared/constants.js';
import { FISH_DOWNED } from '@shared/protocol.js';
import { h } from '../ui/dom.js';
import { grimeRadius } from '../scene/grime.js';

const ITEM_COLORS = { bubbler: '#9be8ff', skull: '#c8ffe0', seaweed: '#5fe08a', coral: '#ff7a3a', helmet: '#e0b860', chest: '#ffd23f' };

export class Minimap {
  constructor(parent, { colorOf, you }) {
    this.colorOf = colorOf;
    this.you = you;
    this.W = 250;
    this.H = Math.round((this.W * (TANK.H + 4)) / (TANK.W + 4));
    this.canvas = h('canvas.minimap-canvas');
    this.el = h('div.minimap', {}, this.canvas);
    parent.appendChild(this.el);
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = this.W * this.dpr;
    this.canvas.height = this.H * this.dpr;
    this.canvas.style.width = this.W + 'px';
    this.canvas.style.height = this.H + 'px';
    this.ctx = this.canvas.getContext('2d');
    this.acc = 0;
  }

  sx(x) {
    return ((x + TANK.W / 2 + 2) / (TANK.W + 4)) * this.W;
  }
  sy(y) {
    return (1 - (y + 2) / (TANK.H + 4)) * this.H;
  }

  /** @param {{frame, view, cat, items, wq, t}} o */
  draw(dt, o) {
    this.acc += dt;
    if (this.acc < 1 / 24) return;
    this.acc = 0;
    const { frame, view, cat, items, t } = o;
    const g = this.ctx;
    const k = this.W / (TANK.W + 4);
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.clearRect(0, 0, this.W, this.H);
    const q = Math.max(0, Math.min(1, (o.wq ?? 100) / 100));
    const grad = g.createLinearGradient(0, 0, 0, this.H);
    grad.addColorStop(0, `rgba(${90 - (1 - q) * 20},${200 - (1 - q) * 60},${240 - (1 - q) * 170},0.88)`);
    grad.addColorStop(1, `rgba(${12 + (1 - q) * 40},${60 + (1 - q) * 10},${105 - (1 - q) * 80},0.92)`);
    g.fillStyle = grad;
    g.fillRect(this.sx(-TANK.W / 2), this.sy(TANK.H), TANK.W * k, this.sy(0) - this.sy(TANK.H));
    g.fillStyle = 'rgba(232,212,170,0.9)';
    g.fillRect(this.sx(-TANK.W / 2), this.sy(0), TANK.W * k, this.H - this.sy(0));
    // surface band
    g.fillStyle = 'rgba(255,255,255,0.18)';
    g.fillRect(this.sx(-TANK.W / 2), this.sy(TANK.H), TANK.W * k, 4 * k);
    // castle
    g.font = '13px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'bottom';
    g.fillText('🏰', this.sx(CASTLE.x), this.sy(0) + 2);
    // items
    for (const it of items || []) {
      g.fillStyle = ITEM_COLORS[it.key] || '#e8e8e8';
      g.fillRect(this.sx(it.x) - 2.5, this.sy(0) - 5, 5, 5);
      if (it.radius) {
        g.beginPath();
        g.arc(this.sx(it.x), this.sy(0), it.radius * k, Math.PI, 0);
        g.strokeStyle = (ITEM_COLORS[it.key] || '#fff') + '88';
        g.lineWidth = 1;
        g.stroke();
      }
    }
    if (cat) {
      g.fillStyle = Math.floor(t * 6) % 2 ? 'rgba(255,40,60,0.45)' : 'rgba(255,40,60,0.25)';
      g.fillRect(this.sx(cat.x - cat.width / 2), this.sy(TANK.H), cat.width * k, this.sy(0) - this.sy(TANK.H));
    }
    if (frame) {
      for (const gr of frame.grime) {
        g.beginPath();
        g.arc(this.sx(gr.x), this.sy(gr.y), Math.max(1.5, grimeRadius(gr.amount) * k), 0, Math.PI * 2);
        g.fillStyle = 'rgba(120,150,40,0.9)';
        g.fill();
      }
      for (const e of frame.enemies) {
        const def = ENEMIES[e.type];
        const boss = def && def.boss;
        g.beginPath();
        g.arc(this.sx(e.x), this.sy(e.y), boss ? 5 : 2.2, 0, Math.PI * 2);
        g.fillStyle = boss ? '#ff2a4a' : '#ff5a5a';
        g.fill();
        if (boss) {
          g.lineWidth = 1.5;
          g.strokeStyle = '#fff';
          g.stroke();
        }
      }
      const you = this.you();
      for (const f of frame.fish) {
        const me = f.slot === you;
        const x = this.sx(f.x), y = this.sy(f.y);
        if (f.flags & FISH_DOWNED) {
          if (Math.floor(t * 3) % 2) {
            g.font = '11px sans-serif';
            g.textBaseline = 'middle';
            g.fillText('🆘', x, y);
          }
          continue;
        }
        g.beginPath();
        g.arc(x, y, me ? 4 : 3.2, 0, Math.PI * 2);
        g.fillStyle = this.colorOf(f.slot);
        g.fill();
        g.lineWidth = me ? 2 : 1;
        g.strokeStyle = me ? '#ffffff' : 'rgba(10,20,40,0.8)';
        g.stroke();
        if (me) {
          g.beginPath();
          g.arc(x, y, 6 + ((t * 8) % 5), 0, Math.PI * 2);
          g.strokeStyle = 'rgba(255,255,255,0.5)';
          g.lineWidth = 1;
          g.stroke();
        }
      }
    }
    if (view) {
      g.strokeStyle = 'rgba(255,255,255,0.7)';
      g.lineWidth = 1;
      g.setLineDash([3, 2]);
      g.strokeRect(this.sx(view.x - view.hw), this.sy(view.y + view.hh), view.hw * 2 * k, view.hh * 2 * k);
      g.setLineDash([]);
    }
  }
}
