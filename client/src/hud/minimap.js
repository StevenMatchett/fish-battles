// Whole-tank minimap (canvas 2D). Click to send your army there.
import { TANK, ZONES, NEUTRAL, FISH_TYPE, FOOD_KIND } from '@shared/constants.js';
import { h } from '../ui/dom.js';

export class Minimap {
  constructor(parent, { colorOf, you, onClick }) {
    this.colorOf = colorOf;
    this.you = you;
    this.W = 250;
    this.H = Math.round((this.W * (TANK.H + 4)) / (TANK.W + 4));
    this.canvas = h('canvas.minimap-canvas');
    this.el = h('div.minimap', { title: 'Click to send your army here' }, this.canvas);
    parent.appendChild(this.el);
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.width = this.W * this.dpr;
    this.canvas.height = this.H * this.dpr;
    this.canvas.style.width = this.W + 'px';
    this.canvas.style.height = this.H + 'px';
    this.ctx = this.canvas.getContext('2d');
    this.acc = 0;
    this.canvas.addEventListener('mousedown', (e) => {
      e.stopPropagation();
      const r = this.canvas.getBoundingClientRect();
      const x = ((e.clientX - r.left) / r.width) * (TANK.W + 4) - TANK.W / 2 - 2;
      const y = (1 - (e.clientY - r.top) / r.height) * (TANK.H + 4) - 2;
      onClick && onClick({ x: Math.max(-TANK.W / 2, Math.min(TANK.W / 2, x)), y: Math.max(0.5, Math.min(TANK.H - 0.5, y)) }, e.button);
    });
    this.canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  sx(x) {
    return ((x + TANK.W / 2 + 2) / (TANK.W + 4)) * this.W;
  }
  sy(y) {
    return (1 - (y + 2) / (TANK.H + 4)) * this.H;
  }

  draw(dt, frame, view, cat, t) {
    this.acc += dt;
    if (this.acc < 1 / 30) return;
    this.acc = 0;
    const g = this.ctx;
    g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    g.clearRect(0, 0, this.W, this.H);
    const grad = g.createLinearGradient(0, 0, 0, this.H);
    grad.addColorStop(0, 'rgba(90,200,240,0.85)');
    grad.addColorStop(1, 'rgba(12,60,105,0.9)');
    g.fillStyle = grad;
    g.fillRect(this.sx(-TANK.W / 2), this.sy(TANK.H), this.sx(TANK.W / 2) - this.sx(-TANK.W / 2), this.sy(0) - this.sy(TANK.H));
    g.fillStyle = 'rgba(232,212,170,0.9)';
    g.fillRect(this.sx(-TANK.W / 2), this.sy(0), this.sx(TANK.W / 2) - this.sx(-TANK.W / 2), this.H - this.sy(0));
    const k = this.W / (TANK.W + 4);
    // zones
    const zs = frame?.zones;
    ZONES.forEach((z, i) => {
      const s = zs?.[i];
      const owned = s && s.owner !== NEUTRAL;
      g.beginPath();
      g.arc(this.sx(z.x), this.sy(z.y), z.radius * k, 0, Math.PI * 2);
      g.fillStyle = owned ? hexA(this.colorOf(s.owner), 0.35) : 'rgba(255,255,255,0.12)';
      g.fill();
      g.lineWidth = 1.5;
      g.strokeStyle = s?.contested && Math.floor(t * 6) % 2 ? '#ff4d6d' : owned ? this.colorOf(s.owner) : 'rgba(255,255,255,0.45)';
      g.stroke();
      if (s && s.progress > 0 && s.progress < 100) {
        const who = owned ? s.owner : s.capturer;
        g.beginPath();
        g.arc(this.sx(z.x), this.sy(z.y), z.radius * k + 2, -Math.PI / 2, -Math.PI / 2 + (s.progress / 100) * Math.PI * 2);
        g.strokeStyle = who === NEUTRAL ? '#fff' : this.colorOf(who);
        g.lineWidth = 2;
        g.stroke();
      }
    });
    // cat
    if (cat) {
      g.fillStyle = 'rgba(255,40,60,0.35)';
      g.fillRect(this.sx(cat.x - cat.width / 2), this.sy(TANK.H), cat.width * k, this.sy(0) - this.sy(TANK.H));
    }
    if (frame) {
      // food
      for (const f of frame.food) {
        const big = f.kind >= FOOD_KIND.GOLDEN;
        g.fillStyle = big ? 'rgba(255,220,80,0.95)' : 'rgba(255,225,170,0.4)';
        const r = big ? 1.8 : 0.9;
        g.fillRect(this.sx(f.x) - r / 2, this.sy(f.y) - r / 2, r, r);
      }
      // units first, then leaders on top
      const you = this.you();
      let lastColorOwner = -1;
      for (const f of frame.fish) {
        if (f.type === FISH_TYPE.LEADER || f.type === FISH_TYPE.SHARK) continue;
        if (f.ownerIdx !== lastColorOwner) {
          g.fillStyle = this.colorOf(f.ownerIdx);
          lastColorOwner = f.ownerIdx;
        }
        g.fillRect(this.sx(f.x) - 1, this.sy(f.y) - 1, 2, 2);
      }
      for (const f of frame.fish) {
        if (f.type === FISH_TYPE.SHARK) {
          g.fillStyle = '#5a6672';
          g.beginPath();
          g.arc(this.sx(f.x), this.sy(f.y), 4, 0, Math.PI * 2);
          g.fill();
          g.fillStyle = '#fff';
          g.font = '9px sans-serif';
          continue;
        }
        if (f.type !== FISH_TYPE.LEADER) continue;
        const me = f.ownerIdx === you;
        g.beginPath();
        g.arc(this.sx(f.x), this.sy(f.y), me ? 4 : 3.2, 0, Math.PI * 2);
        g.fillStyle = this.colorOf(f.ownerIdx);
        g.fill();
        g.lineWidth = me ? 2 : 1;
        g.strokeStyle = me ? '#ffffff' : 'rgba(10,20,40,0.8)';
        g.stroke();
        if (me) {
          g.beginPath();
          g.arc(this.sx(f.x), this.sy(f.y), 6 + (t * 8) % 5, 0, Math.PI * 2);
          g.strokeStyle = 'rgba(255,255,255,0.5)';
          g.lineWidth = 1;
          g.stroke();
        }
      }
    }
    // camera view
    if (view) {
      g.strokeStyle = 'rgba(255,255,255,0.7)';
      g.lineWidth = 1;
      g.setLineDash([3, 2]);
      g.strokeRect(this.sx(view.x - view.hw), this.sy(view.y + view.hh), view.hw * 2 * k, view.hh * 2 * k);
      g.setLineDash([]);
    }
  }
}

function hexA(hex, a) {
  const c = hex.replace('#', '');
  const r = parseInt(c.substr(0, 2), 16), gg = parseInt(c.substr(2, 2), 16), b = parseInt(c.substr(4, 2), 16);
  return `rgba(${r},${gg},${b},${a})`;
}
