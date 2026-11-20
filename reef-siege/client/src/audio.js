// Tiny WebAudio synth for SFX. No audio files.
import { prefs, emit } from './state.js';

let ctx = null;
let master = null;
let muted = prefs.get('muted', false);
const lastPlayed = new Map();

function ensure() {
  if (ctx) return ctx;
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return null;
  ctx = new AC();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.45;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -16;
  comp.ratio.value = 4;
  master.connect(comp).connect(ctx.destination);
  return ctx;
}

export function unlockAudio() {
  const c = ensure();
  if (c && c.state === 'suspended') c.resume().catch(() => {});
}
for (const evt of ['pointerdown', 'keydown', 'touchstart']) window.addEventListener(evt, unlockAudio, { capture: true, passive: true });

export const isMuted = () => muted;
export function toggleMute() {
  muted = !muted;
  prefs.set('muted', muted);
  if (master && ctx) master.gain.setTargetAtTime(muted ? 0 : 0.45, ctx.currentTime, 0.02);
  emit('audio:muted', muted);
}

const ready = () => ctx && !muted && ctx.state === 'running';
function throttle(name, ms) {
  const now = performance.now();
  if (now - (lastPlayed.get(name) || 0) < ms) return false;
  lastPlayed.set(name, now);
  return true;
}

function tone({ type = 'sine', f0 = 440, f1 = f0, dur = 0.15, vol = 0.3, attack = 0.005, delay = 0, q }) {
  const t = ctx.currentTime + delay;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) osc.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let node = osc;
  if (q) {
    const filt = ctx.createBiquadFilter();
    filt.type = 'lowpass';
    filt.frequency.value = q;
    osc.connect(filt);
    node = filt;
  }
  node.connect(g).connect(master);
  osc.start(t);
  osc.stop(t + dur + 0.05);
}

let noiseBuf = null;
function noise({ dur = 0.3, vol = 0.3, f = 800, delay = 0, type = 'lowpass' }) {
  if (!noiseBuf) {
    noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const t = ctx.currentTime + delay;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  const filt = ctx.createBiquadFilter();
  filt.type = type;
  filt.frequency.value = f;
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(filt).connect(g).connect(master);
  src.start(t);
  src.stop(t + dur + 0.05);
}

const SFX = {
  click: () => tone({ type: 'triangle', f0: 660, f1: 880, dur: 0.06, vol: 0.15 }),
  hover: () => tone({ type: 'sine', f0: 900, dur: 0.03, vol: 0.05 }),
  build: () => { tone({ type: 'square', f0: 220, f1: 440, dur: 0.12, vol: 0.12, q: 1800 }); tone({ type: 'triangle', f0: 660, dur: 0.12, vol: 0.12, delay: 0.08 }); },
  upgrade: () => [523, 659, 784].forEach((f, i) => tone({ type: 'triangle', f0: f, dur: 0.12, vol: 0.14, delay: i * 0.06 })),
  sell: () => tone({ type: 'triangle', f0: 880, f1: 440, dur: 0.18, vol: 0.14 }),
  error: () => tone({ type: 'square', f0: 180, f1: 140, dur: 0.18, vol: 0.1, q: 900 }),
  shot: () => throttle('shot', 70) && tone({ type: 'sine', f0: 700, f1: 300, dur: 0.07, vol: 0.05 }),
  zap: () => throttle('zap', 90) && noise({ dur: 0.12, vol: 0.12, f: 3000, type: 'highpass' }),
  boom: () => throttle('boom', 80) && (noise({ dur: 0.35, vol: 0.3, f: 500 }), tone({ type: 'sine', f0: 120, f1: 40, dur: 0.35, vol: 0.3 })),
  bigboom: () => { noise({ dur: 0.8, vol: 0.5, f: 400 }); tone({ type: 'sine', f0: 90, f1: 30, dur: 0.8, vol: 0.5 }); },
  pop: () => throttle('pop', 45) && tone({ type: 'sine', f0: 500 + Math.random() * 400, f1: 1400, dur: 0.07, vol: 0.08 }),
  coin: () => throttle('coin', 120) && (tone({ type: 'square', f0: 988, dur: 0.06, vol: 0.05, q: 4000 }), tone({ type: 'square', f0: 1319, dur: 0.12, vol: 0.05, q: 4000, delay: 0.06 })),
  leak: () => throttle('leak', 150) && (tone({ type: 'sawtooth', f0: 160, f1: 70, dur: 0.35, vol: 0.2, q: 700 }), noise({ dur: 0.2, vol: 0.15, f: 300 })),
  wave: () => { tone({ type: 'sawtooth', f0: 196, dur: 0.5, vol: 0.12, q: 1200 }); tone({ type: 'sawtooth', f0: 294, dur: 0.7, vol: 0.12, q: 1200, delay: 0.25 }); },
  clear: () => [523, 659, 784, 1047].forEach((f, i) => tone({ type: 'triangle', f0: f, dur: 0.25, vol: 0.14, delay: i * 0.09 })),
  boss: () => { tone({ type: 'sawtooth', f0: 82, dur: 1.2, vol: 0.25, q: 600 }); tone({ type: 'sawtooth', f0: 87, dur: 1.2, vol: 0.2, q: 600, delay: 0.05 }); },
  ability: () => { tone({ type: 'sine', f0: 300, f1: 1200, dur: 0.3, vol: 0.18 }); noise({ dur: 0.3, vol: 0.1, f: 2000 }); },
  freeze: () => [1568, 1319, 1175].forEach((f, i) => tone({ type: 'sine', f0: f, dur: 0.3, vol: 0.1, delay: i * 0.05 })),
  heal: () => [392, 523, 659].forEach((f, i) => tone({ type: 'sine', f0: f, dur: 0.4, vol: 0.12, delay: i * 0.08 })),
  pick: () => tone({ type: 'triangle', f0: 784, f1: 1175, dur: 0.15, vol: 0.15 }),
  break: () => noise({ dur: 0.25, vol: 0.2, f: 1200, type: 'bandpass' }),
  tick: () => tone({ type: 'sine', f0: 1200, dur: 0.04, vol: 0.06 }),
  win: () => [523, 659, 784, 1047, 1319].forEach((f, i) => tone({ type: 'triangle', f0: f, dur: 0.5, vol: 0.16, delay: i * 0.12 })),
  lose: () => [392, 330, 262, 196].forEach((f, i) => tone({ type: 'triangle', f0: f, dur: 0.5, vol: 0.16, delay: i * 0.18 })),
  gun: () => throttle('gun', 50) && (noise({ dur: 0.06, vol: 0.12, f: 2500, type: 'bandpass' }), tone({ type: 'square', f0: 320, f1: 120, dur: 0.06, vol: 0.06, q: 2000 })),
  harpoon: () => { noise({ dur: 0.2, vol: 0.2, f: 900, type: 'bandpass' }); tone({ type: 'sawtooth', f0: 500, f1: 90, dur: 0.22, vol: 0.12, q: 1500 }); },
  blast: () => { noise({ dur: 0.25, vol: 0.3, f: 700 }); tone({ type: 'sine', f0: 160, f1: 50, dur: 0.25, vol: 0.25 }); },
  hurt: () => throttle('hurt', 250) && tone({ type: 'sawtooth', f0: 220, f1: 110, dur: 0.15, vol: 0.12, q: 900 }),
  down: () => [330, 262, 196, 147].forEach((f, i) => tone({ type: 'triangle', f0: f, dur: 0.25, vol: 0.14, delay: i * 0.1 })),
  emote: () => tone({ type: 'sine', f0: 880, f1: 1320, dur: 0.1, vol: 0.08 }),
  mark: () => { tone({ type: 'sine', f0: 1046, dur: 0.12, vol: 0.12 }); tone({ type: 'sine', f0: 1568, dur: 0.18, vol: 0.1, delay: 0.1 }); },
};

export function sfx(name) {
  if (!ready()) return;
  try {
    SFX[name]?.();
  } catch { /* ignore */ }
}
