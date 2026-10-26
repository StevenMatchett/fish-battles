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
  master.gain.value = muted ? 0 : 0.5;
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14;
  comp.ratio.value = 4;
  master.connect(comp).connect(ctx.destination);
  return ctx;
}

/** Call on the first user gesture. */
export function unlockAudio() {
  const c = ensure();
  if (c && c.state === 'suspended') c.resume().catch(() => {});
}

for (const evt of ['pointerdown', 'keydown', 'touchstart']) {
  window.addEventListener(evt, unlockAudio, { capture: true, passive: true });
}

export function isMuted() {
  return muted;
}

export function setMuted(m) {
  muted = m;
  prefs.set('muted', m);
  if (master && ctx) master.gain.setTargetAtTime(m ? 0 : 0.5, ctx.currentTime, 0.02);
  emit('audio:muted', m);
}

export function toggleMute() {
  setMuted(!muted);
}

function ready() {
  if (!ctx || muted || ctx.state !== 'running') return false;
  return true;
}

function throttle(name, ms) {
  const now = performance.now();
  const last = lastPlayed.get(name) || 0;
  if (now - last < ms) return false;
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
function noise({ dur = 0.2, vol = 0.3, freq = 1200, type = 'bandpass', delay = 0, f1 }) {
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
  filt.frequency.setValueAtTime(freq, t);
  if (f1) filt.frequency.exponentialRampToValueAtTime(f1, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(filt).connect(g).connect(master);
  src.start(t);
  src.stop(t + dur + 0.05);
}

const SFX = {
  eat() {
    if (!throttle('eat', 45)) return;
    const f = 700 + Math.random() * 250;
    tone({ type: 'sine', f0: f, f1: f * 1.9, dur: 0.08, vol: 0.18 });
  },
  eatBig() {
    tone({ type: 'triangle', f0: 600, f1: 1400, dur: 0.12, vol: 0.25 });
    tone({ type: 'sine', f0: 1200, f1: 2200, dur: 0.18, vol: 0.15, delay: 0.07 });
  },
  pop(big = false) {
    if (!throttle(big ? 'popbig' : 'pop', big ? 60 : 90)) return;
    if (big) {
      noise({ dur: 0.25, vol: 0.4, freq: 900, f1: 200 });
      tone({ type: 'sine', f0: 300, f1: 60, dur: 0.3, vol: 0.35 });
    } else {
      tone({ type: 'sine', f0: 500 + Math.random() * 200, f1: 120, dur: 0.09, vol: 0.12 });
    }
  },
  buy() {
    tone({ type: 'sine', f0: 220, f1: 520, dur: 0.18, vol: 0.3, q: 1800 });
    tone({ type: 'sine', f0: 520, f1: 780, dur: 0.12, vol: 0.15, delay: 0.08 });
  },
  denied() {
    tone({ type: 'square', f0: 180, f1: 140, dur: 0.14, vol: 0.08, q: 900 });
  },
  dash() {
    if (!throttle('dash', 200)) return;
    noise({ dur: 0.22, vol: 0.18, freq: 600, f1: 2400 });
  },
  alarm() {
    for (let i = 0; i < 3; i++) {
      tone({ type: 'square', f0: 880, f1: 660, dur: 0.22, vol: 0.12, delay: i * 0.32, q: 2500 });
    }
  },
  meow() {
    tone({ type: 'sawtooth', f0: 500, f1: 900, dur: 0.18, vol: 0.12, q: 1800 });
    tone({ type: 'sawtooth', f0: 900, f1: 420, dur: 0.35, vol: 0.12, q: 1600, delay: 0.17 });
  },
  thump() {
    tone({ type: 'sine', f0: 140, f1: 35, dur: 0.45, vol: 0.6 });
    noise({ dur: 0.3, vol: 0.35, freq: 400, type: 'lowpass' });
  },
  fanfare() {
    const notes = [523, 659, 784, 1047, 784, 1047];
    const times = [0, 0.12, 0.24, 0.36, 0.54, 0.66];
    notes.forEach((f, i) => {
      tone({ type: 'triangle', f0: f, dur: i === notes.length - 1 ? 0.6 : 0.16, vol: 0.25, delay: times[i] });
      tone({ type: 'sine', f0: f * 2, dur: 0.12, vol: 0.06, delay: times[i] });
    });
  },
  beep() {
    tone({ type: 'sine', f0: 660, dur: 0.15, vol: 0.25 });
  },
  go() {
    tone({ type: 'triangle', f0: 880, dur: 0.12, vol: 0.25 });
    tone({ type: 'triangle', f0: 1320, dur: 0.35, vol: 0.25, delay: 0.1 });
  },
  chime() {
    tone({ type: 'sine', f0: 990, dur: 0.25, vol: 0.15 });
    tone({ type: 'sine', f0: 1480, dur: 0.35, vol: 0.12, delay: 0.09 });
  },
  zoneLost() {
    tone({ type: 'triangle', f0: 600, f1: 300, dur: 0.35, vol: 0.15 });
  },
  banner() {
    if (!throttle('banner', 300)) return;
    noise({ dur: 0.35, vol: 0.12, freq: 400, f1: 3000 });
  },
  zap() {
    if (!throttle('zap', 120)) return;
    tone({ type: 'sawtooth', f0: 1800, f1: 200, dur: 0.12, vol: 0.05, q: 4000 });
  },
  hurt() {
    if (!throttle('hurt', 180)) return;
    tone({ type: 'square', f0: 300, f1: 150, dur: 0.1, vol: 0.08, q: 1200 });
  },
  shark() {
    tone({ type: 'sawtooth', f0: 82, dur: 0.35, vol: 0.2, q: 400 });
    tone({ type: 'sawtooth', f0: 87, dur: 0.35, vol: 0.2, q: 400, delay: 0.45 });
    tone({ type: 'sawtooth', f0: 82, dur: 0.25, vol: 0.2, q: 400, delay: 0.9 });
    tone({ type: 'sawtooth', f0: 87, dur: 0.25, vol: 0.2, q: 400, delay: 1.15 });
  },
  bubbles() {
    for (let i = 0; i < 8; i++) {
      const f = 300 + Math.random() * 600;
      tone({ type: 'sine', f0: f, f1: f * 2.2, dur: 0.07, vol: 0.1, delay: i * 0.06 + Math.random() * 0.03 });
    }
  },
  emote() {
    tone({ type: 'sine', f0: 520, f1: 760, dur: 0.1, vol: 0.12 });
  },
  betrayal() {
    tone({ type: 'sawtooth', f0: 392, dur: 0.25, vol: 0.12, q: 1500 });
    tone({ type: 'sawtooth', f0: 370, dur: 0.25, vol: 0.12, q: 1500, delay: 0.25 });
    tone({ type: 'sawtooth', f0: 349, dur: 0.6, vol: 0.12, q: 1500, delay: 0.5 });
  },
  ally() {
    tone({ type: 'triangle', f0: 523, dur: 0.12, vol: 0.18 });
    tone({ type: 'triangle', f0: 784, dur: 0.25, vol: 0.18, delay: 0.1 });
  },
  hit() {
    if (!throttle('hit', 70)) return;
    tone({ type: 'triangle', f0: 420 + Math.random() * 120, f1: 180, dur: 0.06, vol: 0.08 });
  },
  splat(big = false) {
    if (!throttle('splat', 60)) return;
    noise({ dur: big ? 0.5 : 0.18, vol: big ? 0.35 : 0.18, freq: big ? 500 : 900, f1: 150, type: 'lowpass' });
    tone({ type: 'sine', f0: big ? 220 : 340, f1: 70, dur: big ? 0.4 : 0.14, vol: big ? 0.3 : 0.14 });
  },
  squeak() {
    if (!throttle('squeak', 140)) return;
    const f = 1500 + Math.random() * 500;
    tone({ type: 'sine', f0: f, f1: f * 1.25, dur: 0.06, vol: 0.05 });
  },
  sparkleClean() {
    if (!throttle('clean', 120)) return;
    tone({ type: 'sine', f0: 1320, dur: 0.1, vol: 0.1 });
    tone({ type: 'sine', f0: 1760, dur: 0.16, vol: 0.08, delay: 0.06 });
  },
  revive() {
    [523, 659, 784, 1047].forEach((f, i) => tone({ type: 'triangle', f0: f, dur: 0.18, vol: 0.18, delay: i * 0.08 }));
  },
  downed() {
    tone({ type: 'triangle', f0: 660, f1: 220, dur: 0.5, vol: 0.2 });
    tone({ type: 'sine', f0: 330, f1: 110, dur: 0.6, vol: 0.15, delay: 0.1 });
  },
  horn() {
    tone({ type: 'sawtooth', f0: 196, dur: 0.5, vol: 0.14, q: 900 });
    tone({ type: 'sawtooth', f0: 247, dur: 0.5, vol: 0.12, q: 900, delay: 0.02 });
    tone({ type: 'sawtooth', f0: 294, dur: 0.8, vol: 0.14, q: 1100, delay: 0.45 });
  },
  roar() {
    noise({ dur: 1.2, vol: 0.4, freq: 220, f1: 80, type: 'lowpass' });
    tone({ type: 'sawtooth', f0: 70, f1: 45, dur: 1.2, vol: 0.3, q: 300 });
    tone({ type: 'sawtooth', f0: 104, f1: 60, dur: 1.0, vol: 0.2, q: 400, delay: 0.1 });
  },
  vote() {
    tone({ type: 'sine', f0: 700, f1: 1050, dur: 0.08, vol: 0.15 });
  },
  kaching() {
    tone({ type: 'square', f0: 1568, dur: 0.08, vol: 0.08, q: 5000 });
    tone({ type: 'square', f0: 2093, dur: 0.3, vol: 0.08, q: 5000, delay: 0.08 });
    noise({ dur: 0.25, vol: 0.12, freq: 6000, type: 'highpass', delay: 0.06 });
  },
  coin() {
    if (!throttle('coin', 90)) return;
    tone({ type: 'square', f0: 1760, dur: 0.05, vol: 0.04, q: 5000 });
    tone({ type: 'square', f0: 2349, dur: 0.08, vol: 0.04, q: 5000, delay: 0.05 });
  },
  o2beep() {
    if (!throttle('o2', 900)) return;
    tone({ type: 'sine', f0: 880, dur: 0.09, vol: 0.12 });
    tone({ type: 'sine', f0: 880, dur: 0.09, vol: 0.12, delay: 0.15 });
  },
  gameover() {
    [392, 349, 311, 262].forEach((f, i) => tone({ type: 'triangle', f0: f, dur: i === 3 ? 0.9 : 0.3, vol: 0.2, delay: i * 0.32 }));
  },
  barrage() {
    for (let i = 0; i < 5; i++) tone({ type: 'sine', f0: 400 + i * 90, f1: 900 + i * 120, dur: 0.07, vol: 0.12, delay: i * 0.035 });
  },
  puff() {
    noise({ dur: 0.35, vol: 0.3, freq: 300, f1: 1400 });
    tone({ type: 'sine', f0: 160, f1: 420, dur: 0.25, vol: 0.25 });
  },
  lance() {
    noise({ dur: 0.3, vol: 0.25, freq: 800, f1: 4000 });
    tone({ type: 'sawtooth', f0: 300, f1: 1200, dur: 0.2, vol: 0.08, q: 3000 });
  },
  nova() {
    tone({ type: 'sawtooth', f0: 2400, f1: 120, dur: 0.4, vol: 0.12, q: 5000 });
    noise({ dur: 0.35, vol: 0.2, freq: 3000, type: 'highpass' });
  },
  scrub() {
    for (let i = 0; i < 6; i++) tone({ type: 'sine', f0: 1200 + Math.random() * 900, dur: 0.06, vol: 0.07, delay: i * 0.05 });
    noise({ dur: 0.4, vol: 0.12, freq: 2500, f1: 6000 });
  },
  newItem() {
    tone({ type: 'triangle', f0: 784, dur: 0.12, vol: 0.18 });
    tone({ type: 'triangle', f0: 1175, dur: 0.3, vol: 0.18, delay: 0.1 });
  },
  click() {
    tone({ type: 'sine', f0: 900, f1: 600, dur: 0.05, vol: 0.1 });
  },
};

export function sfx(name, ...args) {
  if (!ready()) return;
  const fn = SFX[name];
  if (fn) {
    try {
      fn(...args);
    } catch {
      /* ignore audio failures */
    }
  }
}
