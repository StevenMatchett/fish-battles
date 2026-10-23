// Mouse + keyboard input -> 'input' messages and action callbacks.
const MOVE_KEYS = {
  KeyW: [0, 1], ArrowUp: [0, 1],
  KeyS: [0, -1], ArrowDown: [0, -1],
  KeyA: [-1, 0], ArrowLeft: [-1, 0],
  KeyD: [1, 0], ArrowRight: [1, 0],
};

export class Input {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{ active:()=>boolean, send:(m)=>void, screenToWorld:(x,y)=>{x,y}, leaderPos:()=>({x,y,radius}|null),
   *   onAction:(name:string, arg?:any)=>void, onKeyUp?:(code:string)=>void }} opts
   */
  constructor(canvas, opts) {
    this.canvas = canvas;
    this.opts = opts;
    this.mouse = { x: 0, y: 0, has: false, inside: true };
    this.keys = new Set();
    this.dashHeld = false;
    this.dashUntil = 0;
    this.last = { ax: 0, ay: 0, dash: false };
    this.lastSent = 0;
    this.lastCheck = 0;
    this.vec = { x: 0, y: 0 };

    window.addEventListener('mousemove', (e) => {
      this.mouse.x = e.clientX;
      this.mouse.y = e.clientY;
      this.mouse.has = true;
      this.mouse.inside = true;
    });
    document.addEventListener('mouseleave', () => (this.mouse.inside = false));
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('mousedown', (e) => {
      if (!this.opts.active()) return;
      this.mouse.x = e.clientX;
      this.mouse.y = e.clientY;
      this.mouse.has = true;
      if (e.button === 0) {
        const w = this.opts.screenToWorld(e.clientX, e.clientY);
        this.opts.onAction('attack', w);
      } else if (e.button === 2) {
        e.preventDefault();
        this.opts.onAction('follow');
      }
    });
    window.addEventListener('keydown', (e) => this.keyDown(e));
    window.addEventListener('keyup', (e) => this.keyUp(e));
    window.addEventListener('blur', () => {
      this.keys.clear();
      this.dashHeld = false;
      this.opts.onKeyUp && this.opts.onKeyUp('blur');
    });
  }

  typing(e) {
    const t = e.target;
    return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
  }

  keyDown(e) {
    if (this.typing(e)) return;
    const code = e.code;
    // global keys
    if (code === 'KeyM' && !e.repeat) {
      this.opts.onAction('mute');
      return;
    }
    if (!this.opts.active()) {
      if (code === 'Tab') e.preventDefault();
      return;
    }
    if (code === 'Tab') {
      e.preventDefault();
      if (!e.repeat) this.opts.onAction('scoreboard', true);
      return;
    }
    if (MOVE_KEYS[code]) {
      this.keys.add(code);
      if (code.startsWith('Arrow')) e.preventDefault();
      return;
    }
    if (code === 'Space') {
      e.preventDefault();
      if (!e.repeat) {
        this.dashHeld = true;
        this.dashUntil = performance.now() + 200;
        this.opts.onAction('dash');
        this.flush(true);
      }
      return;
    }
    if (e.repeat) return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    switch (code) {
      case 'Digit1': case 'Numpad1': this.opts.onAction('buy', 1); break;
      case 'Digit2': case 'Numpad2': this.opts.onAction('buy', 2); break;
      case 'Digit3': case 'Numpad3': this.opts.onAction('buy', 3); break;
      case 'Digit4': case 'Numpad4': this.opts.onAction('buy', 4); break;
      case 'KeyQ': this.opts.onAction('follow'); break;
      case 'KeyZ': this.opts.onAction('emote', 0); break;
      case 'KeyX': this.opts.onAction('emote', 1); break;
      case 'KeyC': this.opts.onAction('emote', 2); break;
      case 'KeyV': this.opts.onAction('emote', 3); break;
      case 'KeyB': this.opts.onAction('leaveAlliance'); break;
      case 'KeyY': this.opts.onAction('allyRespond', true); break;
      case 'KeyN': this.opts.onAction('allyRespond', false); break;
      case 'Escape': this.opts.onAction('escape'); break;
      default: break;
    }
  }

  keyUp(e) {
    const code = e.code;
    this.keys.delete(code);
    if (code === 'Space') this.dashHeld = false;
    if (code === 'Tab') {
      e.preventDefault();
      this.opts.onAction('scoreboard', false);
    }
  }

  /** Current desired move vector, |v| <= 1. */
  computeVector() {
    let kx = 0, ky = 0;
    for (const c of this.keys) {
      const d = MOVE_KEYS[c];
      if (d) {
        kx += d[0];
        ky += d[1];
      }
    }
    if (kx || ky) {
      const l = Math.hypot(kx, ky);
      return { x: kx / l, y: ky / l, keys: true };
    }
    const leader = this.opts.leaderPos();
    if (!leader || !this.mouse.has) return { x: 0, y: 0 };
    const w = this.opts.screenToWorld(this.mouse.x, this.mouse.y);
    const dx = w.x - leader.x;
    const dy = w.y - leader.y;
    const d = Math.hypot(dx, dy);
    const dead = Math.max(0.6, (leader.radius || 1) * 0.6);
    if (d < dead) return { x: 0, y: 0 };
    const mag = Math.min(1, (d - dead) / 5);
    return { x: (dx / d) * mag, y: (dy / d) * mag };
  }

  /** Call every frame while playing. */
  update() {
    const now = performance.now();
    if (!this.opts.active()) return;
    if (now - this.lastCheck < 50) return; // 20 Hz
    this.lastCheck = now;
    this.flush(false);
  }

  flush(force) {
    const now = performance.now();
    const v = this.computeVector();
    this.vec = v;
    const ax = Math.round(v.x * 100) / 100;
    const ay = Math.round(v.y * 100) / 100;
    const dash = this.dashHeld || now < this.dashUntil;
    const changed = Math.abs(ax - this.last.ax) > 0.02 || Math.abs(ay - this.last.ay) > 0.02 || dash !== this.last.dash;
    if (force || changed || now - this.lastSent > 250) {
      this.opts.send({ t: 'input', ax, ay, dash });
      this.last = { ax, ay, dash };
      this.lastSent = now;
    }
  }

  reset() {
    this.keys.clear();
    this.dashHeld = false;
    this.last = { ax: 0, ay: 0, dash: false };
  }
}
