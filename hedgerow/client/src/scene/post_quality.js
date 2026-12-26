// Graphics quality: three presets, and Auto, which walks a ladder of them by measured frame time.
export const PRESETS = {
  low: { scale: 0.8, maxDpr: 1, msaa: 0, ao: 0, march: 0, bloom: 4, near: 1024, far: 2048, nearR: 15, nearEvery: 2, spots: 0, shade: 4, dof: false, blades: 6, tex: 0.5 },
  medium: { scale: 1, maxDpr: 1, msaa: 2, ao: 6, march: 8, bloom: 5, near: 2048, far: 2048, nearR: 20, nearEvery: 1, spots: 1, shade: 5, blades: 11, tex: 0.5, dof: true },
  high: { scale: 1, maxDpr: 1.5, msaa: 4, ao: 10, march: 14, bloom: 6, near: 2048, far: 4096, nearR: 20, nearEvery: 1, spots: 1, shade: 9, blades: 16, tex: 1, dof: true },
};
// The top rungs differ only in how many pixels they draw, so moving between them is not noticed.
const LADDER = [['low', 0.7], ['low', 1], ['medium', 0.8], ['medium', 1], ['high', 0.7], ['high', 0.85], ['high', 1]];
const START = 5, FINE = 4; // from FINE up a fast screen is worth fewer pixels; below it 60 a second will do
const RATES = [60, 75, 90, 100, 120, 144, 165, 240];

export class Quality {
  constructor(renderer, setting) {
    const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
    this.gpu = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    // a first guess; the measurements take over from there
    this.step = /swiftshader|llvmpipe|software/i.test(this.gpu) ? 0 : /intel|mali|adreno|powervr/i.test(this.gpu) && !/arc/i.test(this.gpu) ? 1 : START;
    this.ceiling = LADDER.length - 1;
    this.hz = 60; this.quick = []; // the screen's own rate, read from the quickest frames
    this.sum = 0; this.n = 0; this.calm = 0; this.hold = 3;
    this.set(setting);
    // time some frames now, while files are loading and nothing is drawn yet
    let last = 0; const look = (t) => { if (last) this.screen((t - last) / 1000, 30); last = t; if (!this.known) requestAnimationFrame(look); };
    globalThis.requestAnimationFrame?.(look);
  }
  set(setting) {
    this.setting = PRESETS[setting] ? setting : 'auto';
    const [name, k] = this.setting === 'auto' ? LADDER[this.step] : [this.setting, 1];
    this.name = name;
    this.p = { ...PRESETS[name], scale: PRESETS[name].scale * k };
    return this.p;
  }
  /** Frames never come faster than the screen, so a run of quick ones gives its rate away. */
  screen(dt, n = 90) {
    this.quick.push(dt);
    if (this.quick.length < n) return;
    this.known = true;
    const ms = this.quick.sort((a, b) => a - b)[Math.floor(n / 5)] * 1000, hz = RATES.reduce((a, b) => (Math.abs(1000 / b - ms) < Math.abs(1000 / a - ms) ? b : a));
    this.quick.length = 0;
    if (hz > this.hz) { this.hz = hz; this.calm = 0; }
  }
  /** Feed raw frame seconds; true when the preset changed. Steps down after ~2 s of slow frames, up after a long calm spell. */
  tick(dt) {
    if (dt > 0.6 || document.hidden) return false;
    if (this.known) this.screen(dt);
    if (this.setting !== 'auto') return false;
    if (this.hold > 0) { this.hold -= dt; this.sum = this.n = 0; return false; } // let compiles and loads settle
    this.sum += dt; this.n++;
    if (this.sum < 2) return false;
    const ms = (this.sum / this.n) * 1000, beat = 1000 / this.hz;
    this.sum = this.n = 0;
    // on a fast screen "60 a second" is an uneven mix of short and long frames, so the fine rungs aim for its real rate
    const slow = this.step > FINE ? beat * 1.26 : 21, calm = this.step >= FINE ? beat * 1.045 : 17.4;
    if (ms > slow && this.step > 0) {
      this.ceiling = this.step - 1; // don't bounce back to something that was too slow
      this.step = Math.max(0, this.step - (ms > 40 ? 2 : 1));
      this.calm = 0;
    } else if (ms < calm && this.step < this.ceiling) { if ((this.calm += 2) < 14) return false; this.calm = 0; this.step++; } else return false;
    this.hold = 2.5;
    this.set('auto');
    return true;
  }
}
