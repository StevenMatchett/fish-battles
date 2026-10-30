// Reusable world-target indicator: a bouncing arrow that points at a world position.
// On screen it hovers above the target pointing down; off screen it clamps to the screen
// edge and rotates toward the target. It glides between positions (never teleports), so a
// target that switches sides doesn't fling the label across the screen. Label text is set
// with textContent.
import { h } from '../ui/dom.js';

const ARROW_LEN = 34;
const MAX_SPEED = 900; // px per second

export class WorldPointer {
  /**
   * @param {HTMLElement} parent
   * @param {(x:number,y:number,z?:number)=>{x:number,y:number}} project world -> CSS px
   * @param {{color?:string, offscreenOnly?:boolean, cls?:string}} [opts]
   */
  constructor(parent, project, opts = {}) {
    this.offscreenOnly = !!opts.offscreenOnly;
    this.project = project;
    this.arrow = h('div.wptr-arrow');
    this.labelEl = h('div.wptr-label');
    this.el = h('div.wptr.hidden' + (opts.cls ? '.' + opts.cls : ''), {}, this.arrow, this.labelEl);
    parent.appendChild(this.el);
    this.target = null;
    this.text = null;
    this.labelSize = { w: 0, h: 0 };
    this.cur = null; // smoothed {x, y, dx, dy}
    this.shown = false; // off-screen-only arrows: currently showing (hysteresis)
    this.lastT = 0;
    this.setColor(opts.color || '#ffd23f');
  }

  setColor(c) {
    if (c === this.color) return;
    this.color = c;
    this.el.style.setProperty('--pc', c);
  }

  /**
   * @param {{x:number,y:number,label?:string,offset?:number,color?:string}|null} target
   *   offset: world units above the target point where the arrow tip sits (on screen)
   */
  set(target) {
    this.target = target;
    if (!target) {
      this.el.classList.add('hidden');
      this.cur = null;
      return;
    }
    if (target.color) this.setColor(target.color);
    const text = target.label || '';
    if (text !== this.text) {
      this.text = text;
      this.labelEl.textContent = text;
      this.labelEl.classList.toggle('hidden', !text);
      this.labelSize = null; // measure after layout
    }
    this.el.classList.remove('hidden');
  }

  /** Call every frame. */
  update(t) {
    const tg = this.target;
    if (!tg) return;
    const W = window.innerWidth;
    const H = window.innerHeight;
    const p = this.project(tg.x, tg.y + (tg.offset ?? 1.2), 0);
    // safe area that avoids the stats bar / timer on top and buy bar on the bottom
    const L = 46, R = W - 46, T = 130, B = H - 140;
    let x = p.x, y = p.y, dx = 0, dy = 1; // arrow direction (points toward target)
    const onScreen = p.x > 10 && p.x < W - 10 && p.y > 10 && p.y < H - 10;
    if (this.offscreenOnly) {
      // "visible" = inside the area the HUD doesn't cover; hysteresis so a target sitting
      // on the boundary doesn't make the arrow blink on and off
      const m = this.shown ? 40 : 0;
      const visible = p.x > L + m && p.x < R - m && p.y > T + m && p.y < B - m;
      this.shown = !visible;
      this.el.style.visibility = visible ? 'hidden' : '';
      if (visible) {
        this.cur = null;
        return;
      }
    }
    if (onScreen && !this.offscreenOnly) {
      // keep the arrow tip just above the target
      dx = 0;
      dy = 1;
      x = p.x;
      y = Math.max(40, p.y);
    } else {
      const cx = W / 2, cy = H / 2;
      let vx = p.x - cx, vy = p.y - cy;
      const len = Math.hypot(vx, vy) || 1;
      dx = vx / len;
      dy = vy / len;
      // intersect the ray with the safe rect
      const sx = dx > 0 ? (R - cx) / dx : dx < 0 ? (L - cx) / dx : Infinity;
      const sy = dy > 0 ? (B - cy) / dy : dy < 0 ? (T - cy) / dy : Infinity;
      const s = Math.min(sx, sy);
      x = cx + dx * s;
      y = cy + dy * s;
      // keep clear of the team panel (top-left)
      if (x < 250 && y < 230) {
        if (Math.abs(dx) > Math.abs(dy)) y = 240;
        else x = 260;
      }
    }
    // glide toward the new spot (snap on first show)
    const dt = Math.min(0.1, Math.max(0, t - this.lastT));
    this.lastT = t;
    if (!this.cur) this.cur = { x, y, dx, dy };
    else {
      const k = 1 - Math.exp(-dt * 9);
      const c = this.cur;
      // ease in, but never faster than MAX_SPEED so the label stays readable while it moves
      let mx = (x - c.x) * k, my = (y - c.y) * k;
      const step = Math.hypot(mx, my), cap = MAX_SPEED * dt;
      if (step > cap) { mx *= cap / step; my *= cap / step; }
      c.x += mx;
      c.y += my;
      c.dx += (dx - c.dx) * k;
      c.dy += (dy - c.dy) * k;
      const m = Math.hypot(c.dx, c.dy) || 1;
      c.dx /= m;
      c.dy /= m;
      ({ x, y, dx, dy } = c);
    }
    const bob = Math.sin(t * 7) * 5;
    x -= dx * (bob + 5);
    y -= dy * (bob + 5);
    const ang = Math.atan2(dy, dx);
    this.el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px)`;
    this.arrow.style.transform = `rotate(${ang.toFixed(3)}rad)`;
    this.el.classList.toggle('off', !onScreen || this.offscreenOnly);
    if (this.text) {
      if (!this.labelSize || !this.labelSize.w) this.labelSize = { w: this.labelEl.offsetWidth, h: this.labelEl.offsetHeight };
      const { w, h: lh } = this.labelSize;
      const d = ARROW_LEN + 8 + Math.abs(dx) * w / 2 + Math.abs(dy) * lh / 2;
      let lx = -dx * d, ly = -dy * d;
      // keep the label on screen
      lx = Math.max(-x + w / 2 + 6, Math.min(W - x - w / 2 - 6, lx));
      ly = Math.max(-y + lh / 2 + 6, Math.min(H - y - lh / 2 - 6, ly));
      this.labelEl.style.transform = `translate(${lx.toFixed(1)}px, ${ly.toFixed(1)}px) translate(-50%, -50%)`;
    }
  }

  destroy() {
    this.el.remove();
  }
}
