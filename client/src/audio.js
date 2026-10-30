// Tiny WebAudio synth for card-room SFX (no audio files), plus the volume model:
// master (mute) <- sfx bus (effects volume) and music bus (music volume, see music.js).
import { prefs, emit } from './state.js';

let ctx = null;
let master = null;
let sfxBus = null;
let musicBus = null;
let muted = prefs.get('muted', false);
const vol = { music: prefs.get('musicVol', 0.45), sfx: prefs.get('sfxVol', 0.8) };
const lastPlayed = new Map();
const unlockListeners = new Set();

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
  sfxBus = ctx.createGain();
  sfxBus.gain.value = vol.sfx;
  sfxBus.connect(master);
  musicBus = ctx.createGain();
  musicBus.gain.value = curve(vol.music);
  musicBus.connect(master);
  return ctx;
}

// Sliders feel more even on a squared curve.
const curve = (v) => v * v;

/** Call on the first user gesture. */
export function unlockAudio() {
  const c = ensure();
  if (!c) return;
  if (c.state === 'suspended') c.resume().catch(() => {});
  for (const fn of unlockListeners) fn(c);
  unlockListeners.clear();
}

/** fn(ctx) runs once audio is allowed to play (first click/keypress). */
export function onAudioUnlocked(fn) {
  if (ctx && ctx.state === 'running') fn(ctx);
  else unlockListeners.add(fn);
}

export const audioCtx = () => ctx;
export const musicOut = () => musicBus;

export function getVolume(kind) {
  return vol[kind];
}

/** kind: 'music' | 'sfx', v in 0..1 */
export function setVolume(kind, v) {
  vol[kind] = Math.max(0, Math.min(1, v));
  prefs.set(kind === 'music' ? 'musicVol' : 'sfxVol', vol[kind]);
  if (ctx) {
    const bus = kind === 'music' ? musicBus : sfxBus;
    bus.gain.setTargetAtTime(kind === 'music' ? curve(vol[kind]) : vol[kind], ctx.currentTime, 0.05);
  }
  emit('audio:volume', { kind, v: vol[kind] });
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
  node.connect(g).connect(sfxBus);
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
  src.connect(filt).connect(g).connect(sfxBus);
  src.start(t);
  src.stop(t + dur + 0.05);
}

const SFX = {
  click() {
    tone({ type: 'sine', f0: 900, f1: 600, dur: 0.05, vol: 0.1 });
  },
  card() {
    if (!throttle('card', 45)) return;
    noise({ dur: 0.09, vol: 0.22, freq: 2600, f1: 900, type: 'bandpass' });
  },
  flip() {
    if (!throttle('flip', 40)) return;
    noise({ dur: 0.05, vol: 0.2, freq: 4200, type: 'highpass' });
    tone({ type: 'triangle', f0: 1200, f1: 700, dur: 0.04, vol: 0.05 });
  },
  shuffle() {
    for (let i = 0; i < 14; i++) noise({ dur: 0.05, vol: 0.12, freq: 2000 + Math.random() * 2500, delay: i * 0.035 });
  },
  chip() {
    if (!throttle('chip', 35)) return;
    const f = 2600 + Math.random() * 900;
    tone({ type: 'sine', f0: f, dur: 0.06, vol: 0.07 });
    tone({ type: 'sine', f0: f * 1.48, dur: 0.05, vol: 0.04, delay: 0.015 });
  },
  chips(n = 6) {
    for (let i = 0; i < Math.min(12, n); i++) {
      const f = 2400 + Math.random() * 1200;
      tone({ type: 'sine', f0: f, dur: 0.05, vol: 0.06, delay: i * 0.045 + Math.random() * 0.02 });
    }
  },
  knock() {
    for (let i = 0; i < 2; i++) {
      tone({ type: 'sine', f0: 180, f1: 70, dur: 0.16, vol: 0.55, delay: i * 0.2 });
      noise({ dur: 0.09, vol: 0.4, freq: 900, type: 'lowpass', delay: i * 0.2 });
    }
  },
  turn() {
    tone({ type: 'sine', f0: 784, dur: 0.14, vol: 0.18 });
    tone({ type: 'sine', f0: 1175, dur: 0.3, vol: 0.16, delay: 0.11 });
  },
  tick() {
    if (!throttle('tick', 300)) return;
    tone({ type: 'square', f0: 1400, dur: 0.03, vol: 0.04, q: 3000 });
  },
  denied() {
    tone({ type: 'square', f0: 180, f1: 140, dur: 0.14, vol: 0.08, q: 900 });
  },
  win() {
    const notes = [523, 659, 784, 1047, 784, 1047];
    const times = [0, 0.1, 0.2, 0.3, 0.45, 0.55];
    notes.forEach((f, i) => {
      tone({ type: 'triangle', f0: f, dur: i === notes.length - 1 ? 0.5 : 0.13, vol: 0.22, delay: times[i] });
      tone({ type: 'sine', f0: f * 2, dur: 0.1, vol: 0.05, delay: times[i] });
    });
  },
  lose() {
    [392, 370, 349].forEach((f, i) => tone({ type: 'triangle', f0: f, dur: i === 2 ? 0.5 : 0.2, vol: 0.14, delay: i * 0.22 }));
  },
  blitz() {
    [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => tone({ type: 'square', f0: f, dur: 0.12, vol: 0.07, q: 4000, delay: i * 0.06 }));
    noise({ dur: 0.6, vol: 0.15, freq: 5000, type: 'highpass', delay: 0.35 });
  },
  emote() {
    tone({ type: 'sine', f0: 520, f1: 760, dur: 0.1, vol: 0.12 });
  },
  join() {
    tone({ type: 'triangle', f0: 660, dur: 0.1, vol: 0.12 });
    tone({ type: 'triangle', f0: 990, dur: 0.16, vol: 0.12, delay: 0.08 });
  },
  gameover() {
    [523, 659, 784, 659, 784, 1047].forEach((f, i) => tone({ type: 'triangle', f0: f, dur: i === 5 ? 0.9 : 0.18, vol: 0.2, delay: i * 0.16 }));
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
