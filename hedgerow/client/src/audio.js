// All sound is synthesised: filtered noise for shots, steps and surf, oscillators for bells and groans.
import { settings } from './state.js';

let ctx = null, master = null, noiseBuf = null;
const ear = { x: 0, z: 0, yaw: 0 };
export function unlock() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 6;
    master = ctx.createGain();
    master.connect(comp).connect(ctx.destination);
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    setVolume();
  }
  if (ctx.state === 'suspended') ctx.resume();
}
export function setVolume() { if (master) master.gain.value = settings.volume; }
export function listen(x, z, yaw) { ear.x = x; ear.z = z; ear.yaw = yaw; }

/** Output node for a sound at `at` ({x,z}), or centred. Returns null when it's too far to hear. */
function out(at, range = 60) {
  const g = ctx.createGain();
  if (!at) { g.connect(master); return g; }
  const dx = at.x - ear.x, dz = at.z - ear.z, d = Math.hypot(dx, dz);
  if (d > range) return null;
  const v = (1 - d / range) ** 2;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass'; lp.frequency.value = 900 + 15000 * v;
  const pan = ctx.createStereoPanner();
  pan.pan.value = d < 0.5 ? 0 : Math.max(-0.85, Math.min(0.85, (dx * Math.cos(ear.yaw) - dz * Math.sin(ear.yaw)) / d));
  g.gain.value = 0.15 + v * 0.85;
  g.connect(lp).connect(pan).connect(master);
  return g;
}
function burst(to, { t = 0, dur = 0.1, gain = 0.5, type = 'lowpass', f0 = 2000, f1 = 300, q = 0.7 }) {
  const n = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), at = ctx.currentTime + t;
  n.buffer = noiseBuf;
  f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(f0, at); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), at + dur);
  g.gain.setValueAtTime(gain, at); g.gain.exponentialRampToValueAtTime(0.001, at + dur);
  n.connect(f).connect(g).connect(to);
  n.start(at, Math.random()); n.stop(at + dur + 0.02);
}
function tone(to, { t = 0, dur = 0.1, gain = 0.3, type = 'sine', f0 = 440, f1 = f0 }) {
  const o = ctx.createOscillator(), g = ctx.createGain(), at = ctx.currentTime + t;
  o.type = type;
  o.frequency.setValueAtTime(f0, at); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), at + dur);
  g.gain.setValueAtTime(0.0001, at); g.gain.linearRampToValueAtTime(gain, at + 0.006); g.gain.exponentialRampToValueAtTime(0.001, at + dur);
  o.connect(g).connect(to);
  o.start(at); o.stop(at + dur + 0.02);
}
const SHOTS = { rifle: [0.95, 0.24, 3600, 150], smg: [0.55, 0.1, 3000, 230], lmg: [0.75, 0.16, 2400, 130], shotgun: [1.1, 0.34, 2200, 95], sniper: [1.2, 0.5, 4200, 105], pistol: [0.6, 0.12, 3600, 250] };
const SOUNDS = {
  shot(o, kind) {
    const [g, d, f, low] = SHOTS[kind] || SHOTS.rifle;
    burst(o, { dur: d, gain: g, f0: f, f1: 260 });
    burst(o, { dur: d * 3, gain: g * 0.2, f0: 900, f1: 120 });
    tone(o, { dur: d * 0.8, gain: g * 0.7, type: 'triangle', f0: low * 1.6, f1: 45 });
    if (kind === 'shotgun' || kind === 'sniper') { burst(o, { t: 0.32, dur: 0.05, gain: 0.16, type: 'bandpass', f0: 2300, f1: 1700, q: 4 }); burst(o, { t: 0.47, dur: 0.05, gain: 0.18, type: 'bandpass', f0: 1700, f1: 2300, q: 4 }); }
  },
  step(o, wet) { burst(o, wet ? { dur: 0.2, gain: 0.2, type: 'bandpass', f0: 700, f1: 1500, q: 1 } : { dur: 0.07, gain: 0.16, f0: 700, f1: 160 }); },
  reload(o) { for (const [t, f] of [[0.1, 1600], [0.55, 1100], [0.95, 2200]]) burst(o, { t, dur: 0.05, gain: 0.2, type: 'bandpass', f0: f, f1: f * 0.8, q: 5 }); },
  empty(o) { burst(o, { dur: 0.03, gain: 0.2, type: 'bandpass', f0: 2600, f1: 2200, q: 6 }); },
  hit(o) { tone(o, { dur: 0.05, gain: 0.2, type: 'square', f0: 1300, f1: 1000 }); },
  head(o) { tone(o, { dur: 0.12, gain: 0.24, type: 'triangle', f0: 2300, f1: 1500 }); },
  kill(o) { tone(o, { dur: 0.09, gain: 0.24, type: 'triangle', f0: 620 }); tone(o, { t: 0.08, dur: 0.2, gain: 0.24, type: 'triangle', f0: 930 }); },
  hurt(o) { burst(o, { dur: 0.12, gain: 0.5, f0: 600, f1: 120 }); },
  boom(o) { burst(o, { dur: 1.1, gain: 1.5, f0: 1500, f1: 45 }); tone(o, { dur: 0.6, gain: 1, f0: 95, f1: 26 }); },
  melee(o) { burst(o, { dur: 0.16, gain: 0.25, type: 'bandpass', f0: 500, f1: 2200, q: 1 }); },
  throw(o) { burst(o, { dur: 0.2, gain: 0.15, type: 'bandpass', f0: 900, f1: 400, q: 1 }); },
  groan(o) { const f = 70 + Math.random() * 60; tone(o, { dur: 0.9, gain: 0.22, type: 'sawtooth', f0: f, f1: f * 0.6 }); burst(o, { dur: 0.8, gain: 0.12, type: 'bandpass', f0: 380, f1: 200, q: 3 }); },
  splat(o) { burst(o, { dur: 0.25, gain: 0.4, f0: 1100, f1: 90 }); },
  bell(o) { for (const [f, g, d] of [[196, 0.5, 4], [392, 0.3, 3], [470, 0.22, 2.4], [588, 0.16, 2], [1180, 0.08, 1]]) { tone(o, { dur: d, gain: g, f0: f }); tone(o, { t: 1.1, dur: d, gain: g * 0.8, f0: f }); } },
  wave(o) { for (const [t, f] of [[0, 98], [0.35, 92], [0.7, 73]]) tone(o, { t, dur: 1.3, gain: 0.3, type: 'sawtooth', f0: f }); },
  clear(o) { for (const [t, f] of [[0, 294], [0.15, 370], [0.3, 440]]) tone(o, { t, dur: 0.5, gain: 0.2, type: 'triangle', f0: f }); },
  buy(o) { tone(o, { dur: 0.08, gain: 0.2, type: 'triangle', f0: 880 }); tone(o, { t: 0.07, dur: 0.16, gain: 0.2, type: 'triangle', f0: 1320 }); },
  click(o) { tone(o, { dur: 0.04, gain: 0.12, type: 'triangle', f0: 700 }); },
};
const last = {};
export function sfx(name, at = null, arg = undefined, range = 60) {
  if (!ctx || ctx.state !== 'running' || settings.volume <= 0) return;
  const now = ctx.currentTime;
  if (at && now - (last[name] || 0) < 0.012) return;
  last[name] = now;
  const o = out(at, range);
  if (o) SOUNDS[name](o, arg);
}
