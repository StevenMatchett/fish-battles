// Touch controls. The left thumb gets a stick wherever it lands; the right thumb drags to look, also while it holds
// Fire. Buttons start the same actions as the keys do (main.js), so every rule about them lives in one place.
import { WEAPONS } from '@shared/constants.js';
import { h } from './dom.js';
import { icon, stanceIcon } from './icons.js';
import { state } from '../state.js';

const REACH = 52; // CSS pixels from the middle of the stick to full speed
const RUN = 1.25; // pushed this far past the middle, mostly forwards: sprint

/** on: fingers are in use. f, s: the stick, -1..1. run: sprinting. lean: -1, 0 or 1. */
export const touch = { on: matchMedia('(pointer: coarse)').matches, f: 0, s: 0, run: false, lean: 0 };

const mode = (on) => { touch.on = on; document.body.classList.toggle('touch', on); };
mode(touch.on);
let pads = null;
// laptops with touch screens have both: whatever was used last counts
window.addEventListener('pointerdown', (e) => { const on = e.pointerType !== 'mouse'; if (on !== touch.on) { pads?.release(); mode(on); } }, true);

const glyph = (d) => { const s = h('span', { html: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>` }); return s.firstChild; };
const G = {
  fire: 'M12 3V8M12 16V21M3 12H8M16 12H21M12 11.9V12.1', aim: 'M12 4A8 8 0 1 0 12.1 4M12 9.5A2.5 2.5 0 1 0 12.1 9.5', jump: 'M5 12L12 5L19 12M5 19L12 12L19 19', reload: 'M19 8A8 8 0 1 0 20 13M20 3V8H15',
  left: 'M15 5L8 12L15 19', right: 'M9 5L16 12L9 19', pause: 'M8 5V19M16 5V19', board: 'M4 6H20M4 12H20M4 18H20', use: 'M12 4V15M7 10L12 15L17 10M5 20H19',
};

export class TouchPads {
  /** io: { press(action), release(action), fire(on), aim(), look(dx, dy), menu(), board(on) } */
  constructor(hud, io) {
    pads = this;
    this.io = io;
    this.held = new Map(); // pointer id -> what it is doing
    this.nub = h('i'); this.stick = h('div.stick', { hidden: true }, this.nub);
    const b = (this.b = {});
    const add = (name, label, pic, o) => (b[name] = Object.assign(h(`button.pad.pad-${name}`, { type: 'button', tabIndex: -1, 'aria-label': label }, pic), { act: o }));
    const key = (act) => ({ down: () => io.press(act), up: () => io.release(act) });
    const lean = (side) => ({ down: () => { touch.lean = touch.lean === side ? 0 : side; } });
    this.el = h('div.touchpads', {}, this.stick,
      add('fire', 'Fire', glyph(G.fire), { down: () => io.fire(true), up: () => io.fire(false), look: true }),
      add('aim', 'Aim', glyph(G.aim), { down: () => io.aim(), look: true }),
      add('jump', 'Jump, or stand up', glyph(G.jump), key('jump')),
      add('crouch', 'Crouch', stanceIcon(1), key('crouch')), add('prone', 'Lie down', stanceIcon(2), key('prone')),
      add('reload', 'Reload', glyph(G.reload), key('reload')), add('nade', 'Grenade', icon('grenade'), key('nade')),
      add('melee', 'Melee', icon('melee'), key('melee')), add('swap', 'Switch weapon', icon('swap'), { down: () => io.swap() }),
      add('left', 'Lean left', glyph(G.left), lean(-1)), add('right', 'Lean right', glyph(G.right), lean(1)),
      add('mark', 'Mark for your team', icon('mark'), key('mark')),
      add('use', 'Buy or revive', glyph(G.use), key('use')),
      add('board', 'Scoreboard', glyph(G.board), { down: () => io.board(true), up: () => io.board(false) }),
      add('pause', 'Menu', glyph(G.pause), { up: () => io.menu() }),
      h('p.turn', {}, 'Turn your phone sideways to play'));
    hud.prepend(this.el);
    this.el.addEventListener('pointerdown', (e) => this.down(e));
    this.el.addEventListener('pointermove', (e) => this.move(e));
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) this.el.addEventListener(t, (e) => this.up(e, t !== 'pointerup'));
    for (const t of ['touchstart', 'contextmenu']) this.el.addEventListener(t, (e) => { if (e.cancelable) e.preventDefault(); }, { passive: false }); // no zoom, no long-press menu, no made-up clicks
  }

  down(e) {
    if (e.pointerType === 'mouse' || this.held.has(e.pointerId)) return;
    const btn = e.target.closest('.pad'), p = { x: e.clientX, y: e.clientY, btn, look: !btn || !!btn.act.look };
    if (!btn && e.clientX < innerWidth * 0.42 && ![...this.held.values()].some((q) => q.stick)) {
      Object.assign(p, { stick: true, look: false, x0: e.clientX, y0: e.clientY });
      this.stick.hidden = false; this.stick.style.left = `${e.clientX}px`; this.stick.style.top = `${e.clientY}px`; this.nub.style.transform = '';
    }
    this.held.set(e.pointerId, p);
    try { this.el.setPointerCapture(e.pointerId); } catch { /* the finger is gone already */ }
    if (btn) { btn.classList.add('down'); btn.act.down?.(); }
  }

  move(e) {
    const p = this.held.get(e.pointerId);
    if (!p) return;
    if (p.stick) {
      const x = (e.clientX - p.x0) / REACH, y = (e.clientY - p.y0) / REACH, l = Math.hypot(x, y), k = l < 0.16 ? 0 : 1 / Math.max(1, l);
      touch.s = x * k; touch.f = -y * k;
      touch.run = l > RUN && -y > Math.abs(x) * 1.2;
      this.nub.style.transform = `translate(${x * REACH / Math.max(1, l / RUN)}px, ${y * REACH / Math.max(1, l / RUN)}px)`;
      this.stick.classList.toggle('run', touch.run);
    } else if (p.look) this.io.look(e.clientX - p.x, e.clientY - p.y);
    p.x = e.clientX; p.y = e.clientY;
  }

  up(e, lost) {
    const p = this.held.get(e.pointerId);
    if (!p) return;
    this.held.delete(e.pointerId);
    this.drop(p, lost);
  }
  drop(p, lost) {
    if (p.stick) { touch.f = touch.s = 0; touch.run = false; this.stick.hidden = true; this.stick.classList.remove('run'); }
    if (p.btn) { p.btn.classList.remove('down'); if (!lost || p.btn !== this.b.pause) p.btn.act.up?.(); }
  }
  /** Let go of everything: the match ended, a call came in, or a mouse took over. */
  release() {
    const all = [...this.held.values()];
    this.held.clear();
    for (const p of all) this.drop(p, true);
    touch.lean = 0;
  }

  /** Every frame. s: { alive, aiming, stance, near } */
  frame(s) {
    if (!touch.on) return;
    const key = `${s.alive}|${s.aiming}|${s.stance}|${s.near}|${s.team}|${touch.lean}|${s.spare}|${state.me?.nd}`;
    if (key === this.key) return;
    this.key = key;
    this.el.classList.toggle('idle', !s.alive);
    const b = this.b;
    b.aim.classList.toggle('sel', s.aiming); b.crouch.classList.toggle('sel', s.stance === 1); b.prone.classList.toggle('sel', s.stance === 2);
    b.left.classList.toggle('sel', touch.lean < 0); b.right.classList.toggle('sel', touch.lean > 0);
    b.mark.hidden = !s.team; b.use.hidden = !s.near; b.swap.hidden = !WEAPONS[s.spare]; b.nade.classList.toggle('none', !(state.me?.nd > 0));
  }
}
