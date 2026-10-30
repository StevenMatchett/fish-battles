// Minimal tween runner (driven by the render loop).
const active = new Set();

export const ease = {
  linear: (t) => t,
  out: (t) => 1 - (1 - t) ** 3,
  in: (t) => t * t * t,
  inOut: (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2),
  outBack: (t) => 1 + 2.70158 * (t - 1) ** 3 + 1.70158 * (t - 1) ** 2,
};

/**
 * @param {{dur:number, delay?:number, ease?:(t:number)=>number, update:(k:number, t:number)=>void, done?:()=>void}} o
 * @returns {{cancel:()=>void}}
 */
export function tween(o) {
  const tw = { t: -(o.delay || 0), dur: Math.max(1e-3, o.dur), ease: o.ease || ease.inOut, update: o.update, done: o.done, started: false, start: o.start };
  active.add(tw);
  return { cancel: () => active.delete(tw) };
}

export function updateTweens(dt) {
  for (const tw of [...active]) {
    tw.t += dt;
    if (tw.t < 0) continue;
    if (!tw.started) {
      tw.started = true;
      tw.start?.();
    }
    const k = Math.min(1, tw.t / tw.dur);
    try {
      tw.update(tw.ease(k), k);
    } catch (err) {
      console.error('[tween]', err);
    }
    if (k >= 1) {
      active.delete(tw);
      try {
        tw.done?.();
      } catch (err) {
        console.error('[tween done]', err);
      }
    }
  }
}

/** Resolves after `sec` of render time (paused tabs pause it too). */
export const wait = (sec) => new Promise((r) => tween({ dur: sec, update() {}, done: r }));
