// Lightweight 2D confetti on a full-screen canvas.
import { COLORS } from '@shared/constants.js';

export class Confetti {
  constructor(parent) {
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'confetti';
    parent.appendChild(this.canvas);
    this.ctx = this.canvas.getContext('2d');
    this.parts = [];
    this.running = false;
    this.raf = 0;
  }

  burst(n = 220) {
    const w = (this.canvas.width = window.innerWidth);
    this.canvas.height = window.innerHeight;
    for (let i = 0; i < n; i++) {
      this.parts.push({
        x: w / 2 + (Math.random() - 0.5) * w * 0.6,
        y: -20 - Math.random() * window.innerHeight * 0.5,
        vx: (Math.random() - 0.5) * 220,
        vy: 60 + Math.random() * 160,
        r: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 10,
        s: 6 + Math.random() * 7,
        c: COLORS[Math.floor(Math.random() * COLORS.length)],
        ph: Math.random() * 6,
      });
    }
    if (!this.running) {
      this.running = true;
      this.last = performance.now();
      this.raf = requestAnimationFrame((t) => this.tick(t));
    }
  }

  tick(now) {
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    const g = this.ctx;
    const H = this.canvas.height;
    g.clearRect(0, 0, this.canvas.width, H);
    this.parts = this.parts.filter((p) => p.y < H + 30);
    for (const p of this.parts) {
      p.ph += dt * 4;
      p.x += (p.vx + Math.sin(p.ph) * 40) * dt;
      p.y += p.vy * dt;
      p.vx *= 0.99;
      p.r += p.vr * dt;
      g.save();
      g.translate(p.x, p.y);
      g.rotate(p.r);
      g.scale(1, Math.abs(Math.cos(p.ph)) + 0.2);
      g.fillStyle = p.c;
      g.fillRect(-p.s / 2, -p.s / 4, p.s, p.s / 2);
      g.restore();
    }
    if (this.parts.length) this.raf = requestAnimationFrame((t) => this.tick(t));
    else this.running = false;
  }

  stop() {
    cancelAnimationFrame(this.raf);
    this.parts = [];
    this.running = false;
    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
  }
}
