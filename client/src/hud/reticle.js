// Aiming reticle: replaces the system cursor over the tank while in game so it never gets
// lost against the busy water (bright gold with a dark outline reads on any background).
// The ring fills as the ability recharges, greys out when you're out of oxygen, pulses when
// you fire, and a faint dashed line connects your fish to the reticle (your eyes are
// usually on your fish — the line leads them back).
import { h } from '../ui/dom.js';

const R = 20; // ring radius (px)
const CIRC = 2 * Math.PI * R;
const SVG = 'http://www.w3.org/2000/svg';

function svg(tag, attrs) {
  const el = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  return el;
}

export class Reticle {
  constructor(root) {
    // aim line (full-screen svg under the reticle)
    this.lineSvg = svg('svg', { class: 'aim-line' });
    this.line = svg('line', { x1: 0, y1: 0, x2: 0, y2: 0 });
    this.lineSvg.appendChild(this.line);

    // reticle
    const s = svg('svg', { width: 64, height: 64, viewBox: '-32 -32 64 64' });
    s.appendChild(svg('circle', { class: 'rt-shadow', r: R, cx: 0, cy: 0 }));
    s.appendChild(svg('circle', { class: 'rt-track', r: R, cx: 0, cy: 0 }));
    this.arc = svg('circle', { class: 'rt-arc', r: R, cx: 0, cy: 0, 'stroke-dasharray': `${CIRC} ${CIRC}`, transform: 'rotate(-90)' });
    s.appendChild(this.arc);
    for (const [x1, y1, x2, y2] of [[0, -30, 0, -24], [0, 24, 0, 30], [-30, 0, -24, 0], [24, 0, 30, 0]]) {
      s.appendChild(svg('line', { class: 'rt-tick-shadow', x1, y1, x2, y2 }));
      s.appendChild(svg('line', { class: 'rt-tick', x1, y1, x2, y2 }));
    }
    s.appendChild(svg('circle', { class: 'rt-dot', r: 2.6, cx: 0, cy: 0 }));
    this.icon = h('span.rt-icon');
    this.el = h('div.reticle.hidden', {}, s, this.icon);
    root.append(this.lineSvg, this.el);

    this.x = -100;
    this.y = -100;
    this.overCanvas = false;
    this.inWindow = false;
    this.lastIcon = '';
    this.lastColor = '';
  }

  /** Track where the pointer is and whether it's over the game canvas (not over UI). */
  pointer(e, canvas) {
    this.x = e.clientX;
    this.y = e.clientY;
    this.overCanvas = e.target === canvas;
    this.inWindow = true;
  }

  leave() {
    this.inWindow = false;
  }

  fire() {
    this.el.classList.remove('fire');
    void this.el.offsetWidth;
    this.el.classList.add('fire');
  }

  /**
   * @param {{active:boolean, color:string, icon:string, progress:number, ready:boolean,
   *   noO2:boolean, disabled:boolean, fish:{x:number,y:number}|null}} s
   */
  update(s) {
    const show = s.active && this.inWindow && this.overCanvas;
    this.el.classList.toggle('hidden', !show);
    this.lineSvg.classList.toggle('hidden', !show || !s.fish || s.disabled);
    if (!show) return;
    this.el.style.transform = `translate(${this.x}px, ${this.y}px)`;
    if (s.color !== this.lastColor) {
      this.lastColor = s.color;
      this.el.style.setProperty('--c', s.color);
      this.lineSvg.style.setProperty('--c', s.color);
    }
    if (s.icon !== this.lastIcon) {
      this.lastIcon = s.icon;
      this.icon.textContent = s.icon;
    }
    const p = Math.max(0, Math.min(1, s.progress));
    this.arc.setAttribute('stroke-dashoffset', String(CIRC * (1 - p)));
    this.el.classList.toggle('ready', s.ready && !s.noO2 && !s.disabled);
    this.el.classList.toggle('noo2', s.noO2 && !s.disabled);
    this.el.classList.toggle('disabled', s.disabled);
    if (s.fish) {
      // start the line just outside the fish and stop short of the ring
      const dx = this.x - s.fish.x, dy = this.y - s.fish.y;
      const d = Math.hypot(dx, dy);
      const visible = d > 70;
      this.line.style.opacity = visible ? '' : '0';
      if (visible) {
        const ux = dx / d, uy = dy / d;
        this.line.setAttribute('x1', (s.fish.x + ux * 34).toFixed(1));
        this.line.setAttribute('y1', (s.fish.y + uy * 34).toFixed(1));
        this.line.setAttribute('x2', (this.x - ux * (R + 8)).toFixed(1));
        this.line.setAttribute('y2', (this.y - uy * (R + 8)).toFixed(1));
      }
    }
  }
}
