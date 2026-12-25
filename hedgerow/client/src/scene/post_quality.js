// Graphics quality: three presets, and Auto, which walks a ladder of them by measured frame time.
export const PRESETS = {
  low: { scale: 0.8, maxDpr: 1, msaa: 0, ao: 0, march: 0, bloom: 4, near: 1024, far: 2048, nearR: 15, nearEvery: 2, spots: 0, shade: 4, dof: false, blades: 6, tex: 0.5 },
  medium: { scale: 1, maxDpr: 1, msaa: 2, ao: 6, march: 8, bloom: 5, near: 2048, far: 2048, nearR: 20, nearEvery: 1, spots: 1, shade: 5, blades: 11, tex: 0.5, dof: true },
  high: { scale: 1, maxDpr: 1.5, msaa: 4, ao: 10, march: 14, bloom: 6, near: 2048, far: 4096, nearR: 20, nearEvery: 1, spots: 1, shade: 9, blades: 16, tex: 1, dof: true },
};
const LADDER = [['low', 0.7], ['low', 1], ['medium', 0.8], ['medium', 1], ['high', 0.85], ['high', 1]];

export class Quality {
  constructor(renderer, setting) {
    const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
    const gpu = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    this.gpu = gpu;
    // a first guess; the measurements take over from there
    this.step = /swiftshader|llvmpipe|software/i.test(gpu) ? 0 : /intel|mali|adreno|powervr/i.test(gpu) && !/arc/i.test(gpu) ? 1 : 4;
    this.ceiling = LADDER.length - 1;
    this.sum = 0; this.n = 0; this.calm = 0; this.hold = 3;
    this.set(setting);
  }
  set(setting) {
    this.setting = PRESETS[setting] ? setting : 'auto';
    const [name, k] = this.setting === 'auto' ? LADDER[this.step] : [this.setting, 1];
    this.name = name;
    this.p = { ...PRESETS[name], scale: PRESETS[name].scale * k };
    return this.p;
  }
  /** Feed raw frame seconds; true when the preset changed. Steps down after ~2 s of slow frames, up after a long calm spell. */
  tick(dt) {
    if (this.setting !== 'auto' || dt > 0.6 || document.hidden) return false;
    if (this.hold > 0) { this.hold -= dt; this.sum = this.n = 0; return false; } // let compiles and loads settle
    this.sum += dt; this.n++;
    if (this.sum < 2) return false;
    const ms = (this.sum / this.n) * 1000;
    this.sum = this.n = 0;
    if (ms > 21 && this.step > 0) { // under ~48 fps
      this.ceiling = this.step - 1; // don't bounce back to something that was too slow
      this.step = Math.max(0, this.step - (ms > 40 ? 2 : 1));
      this.calm = 0;
    } else if (ms < 17.4 && this.step < this.ceiling) { if ((this.calm += 2) < 14) return false; this.calm = 0; this.step++; } else return false;
    this.hold = 2.5;
    this.set('auto');
    return true;
  }
}
