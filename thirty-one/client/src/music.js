// Background music: a mellow lounge-jazz trio synthesized live with WebAudio (no files).
// Electric piano comping rootless 9th/13th chords, a walking upright bass, brushes on the
// snare and a soft ride, the odd lazy melody line, vinyl crackle, all through a room reverb.
// A look-ahead scheduler queues notes ~0.5 s ahead so timing stays steady.
import { audioCtx, musicOut, onAudioUnlocked, getVolume } from './audio.js';
import { emit } from './state.js';

// Chord qualities: rootless piano voicings (semitones above the root) + bass chord tones.
const Q = {
  maj9: { v: [4, 7, 11, 14], bass: [0, 7, 4, 9] },
  m9: { v: [3, 7, 10, 14], bass: [0, 7, 3, 10] },
  dom13: { v: [4, 10, 14, 21], bass: [0, 7, 4, 10] },
  m7b5: { v: [3, 6, 10, 13], bass: [0, 6, 3, 10] },
  dom7b9: { v: [4, 10, 13, 19], bass: [0, 7, 4, 10] },
  six9: { v: [4, 9, 14, 19], bass: [0, 7, 4, 9] },
};
// MIDI note names for roots (octave 2 for the bass).
const N = { C: 36, Db: 37, D: 38, Eb: 39, E: 40, F: 41, Gb: 42, G: 43, Ab: 44, A: 45, Bb: 46, B: 47 };
const ch = (root, q) => ({ root: N[root], q: Q[q] });

// loc: which location's playlist the song belongs to (the bar: late-night lounge; the kitchen:
// brighter, bouncier daytime tunes)
export const SONGS = [
  { loc: 'bar', name: 'Felt & Smoke', bpm: 74, chords: [ch('G', 'm9'), ch('C', 'dom13'), ch('F', 'maj9'), ch('D', 'm9')] },
  { loc: 'bar', name: 'Last Call', bpm: 68, chords: [ch('C', 'm9'), ch('F', 'dom13'), ch('Bb', 'maj9'), ch('Eb', 'maj9'), ch('A', 'm7b5'), ch('D', 'dom7b9'), ch('G', 'm9'), ch('G', 'm9')] },
  { loc: 'bar', name: 'Neon Rain', bpm: 80, chords: [ch('Eb', 'maj9'), ch('C', 'm9'), ch('F', 'm9'), ch('Bb', 'dom13')] },
  { loc: 'bar', name: 'Shuffle Up', bpm: 86, chords: [ch('A', 'six9'), ch('Gb', 'm9'), ch('B', 'm9'), ch('E', 'dom13')] },
  { loc: 'bar', name: 'Velvet Booth', bpm: 64, chords: [ch('D', 'maj9'), ch('B', 'm9'), ch('E', 'm9'), ch('A', 'dom13'), ch('Gb', 'm9'), ch('B', 'dom7b9'), ch('E', 'm9'), ch('A', 'dom13')] },
  { loc: 'kitchen', name: 'Sunday Pancakes', bpm: 104, chords: [ch('C', 'six9'), ch('A', 'm9'), ch('D', 'm9'), ch('G', 'dom13')] },
  { loc: 'kitchen', name: "Grandma's Radio", bpm: 96, chords: [ch('F', 'maj9'), ch('D', 'm9'), ch('G', 'm9'), ch('C', 'dom13'), ch('A', 'm9'), ch('D', 'dom13'), ch('G', 'm9'), ch('C', 'dom13')] },
  { loc: 'kitchen', name: 'Lemonade Stand', bpm: 112, chords: [ch('G', 'six9'), ch('E', 'm9'), ch('A', 'm9'), ch('D', 'dom13')] },
  { loc: 'lounge', name: 'Waiting Room Groove', bpm: 92, chords: [ch('E', 'm9'), ch('A', 'dom13'), ch('D', 'maj9'), ch('B', 'dom7b9')] },
  { loc: 'lounge', name: 'Shuffle the Deck', bpm: 100, chords: [ch('F', 'six9'), ch('D', 'm9'), ch('G', 'm9'), ch('C', 'dom13')] },
  { loc: 'bbq', name: 'Backyard Sunset', bpm: 94, chords: [ch('D', 'six9'), ch('B', 'm9'), ch('E', 'm9'), ch('A', 'dom13')] },
  { loc: 'bbq', name: 'Firefly Shuffle', bpm: 108, chords: [ch('A', 'six9'), ch('Gb', 'm9'), ch('D', 'maj9'), ch('E', 'dom13')] },
  { loc: 'pirate', name: 'Rum & Riddles', bpm: 84, chords: [ch('D', 'm9'), ch('A', 'dom7b9'), ch('D', 'm9'), ch('Bb', 'maj9'), ch('G', 'm9'), ch('A', 'dom7b9'), ch('D', 'm9'), ch('D', 'm9')] },
  { loc: 'pirate', name: 'Plank Walk Swing', bpm: 96, chords: [ch('A', 'm9'), ch('E', 'dom7b9'), ch('A', 'm9'), ch('F', 'maj9')] },
  { loc: 'space', name: 'Orbit Lounge', bpm: 70, chords: [ch('Db', 'maj9'), ch('Bb', 'm9'), ch('Eb', 'm9'), ch('Ab', 'dom13')] },
  { loc: 'space', name: 'Zero-G Bossa', bpm: 90, chords: [ch('C', 'maj9'), ch('A', 'm9'), ch('F', 'maj9'), ch('G', 'dom13')] },
  { loc: 'cabin', name: 'Snowed In', bpm: 62, chords: [ch('G', 'maj9'), ch('E', 'm9'), ch('C', 'maj9'), ch('D', 'dom13')] },
  { loc: 'cabin', name: 'Cocoa by the Fire', bpm: 72, chords: [ch('Bb', 'maj9'), ch('G', 'm9'), ch('C', 'm9'), ch('F', 'dom13')] },
  { loc: 'casino', name: 'High Roller', bpm: 88, chords: [ch('C', 'm9'), ch('F', 'dom13'), ch('Bb', 'maj9'), ch('G', 'dom7b9')] },
  { loc: 'casino', name: 'Velvet Rope', bpm: 76, chords: [ch('Eb', 'maj9'), ch('C', 'm9'), ch('F', 'm9'), ch('Bb', 'dom13')] },
];
// Someone knocked: everyone's on their last draw, so the band kicks into a tense, driving
// minor groove (straight 16ths, four-on-the-floor, distorted 16th-note bass, brass stabs) that
// climbs a semitone every eight bars until the showdown. The ♭II (Eb over D) is the dread.
const KNOCK_SONG = { name: 'Last Draw!', bpm: 160, chords: [ch('D', 'm9'), ch('Eb', 'maj9'), ch('Bb', 'maj9'), ch('A', 'dom7b9')] };
const KNOCK_GAIN = 1.3; // the knock groove plays louder than the lounge tunes
const BARS_PER_SONG = 48; // then drift to the next tune
const LOOKAHEAD = 0.6;

let ctx = null;
let out = null; // music bus input (dry + reverb)
let verb = null;
let playlistLoc = 'lounge';
const playlist = () => SONGS.map((s, i) => i).filter((i) => SONGS[i].loc === playlistLoc);
let songIdx = playlist()[0];
let beat = 0; // beats scheduled in the current song
let nextTime = 0;
let timer = null;
let playing = false;
let noiseBuf = null;
let tremolo = null;
let lfoDepth = null;
let secDry = null; // current section's dry + reverb-send inputs (see newSection)
let secWet = null;
let intense = false;
let intenseBar = 0;

const mtof = (m) => 440 * 2 ** ((m - 69) / 12);
const rnd = (a, b) => a + Math.random() * (b - a);

function impulse(sec = 2.6) {
  const len = Math.floor(ctx.sampleRate * sec);
  const buf = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 3;
  }
  return buf;
}

function setup() {
  ctx = audioCtx();
  const bus = musicOut();
  if (!ctx || !bus) return false;
  out = ctx.createGain();
  out.gain.value = 0.8;
  // gentle warmth: roll off the top end like an old bar speaker
  const tone = ctx.createBiquadFilter();
  tone.type = 'lowpass';
  tone.frequency.value = 5200;
  out.connect(tone).connect(bus);
  verb = ctx.createConvolver();
  verb.buffer = impulse();
  const wet = ctx.createGain();
  wet.gain.value = 0.32;
  verb.connect(wet).connect(tone);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  // tremolo LFO for the electric piano (each section gets its own tremolo gain)
  const lfo = ctx.createOscillator();
  lfo.frequency.value = 4.2;
  lfoDepth = ctx.createGain();
  lfoDepth.gain.value = 0.15;
  lfo.connect(lfoDepth);
  lfo.start();
  newSection();
  crackle();
  return true;
}

/**
 * Notes are queued well ahead (a whole bar), so to change the mood at once every note goes
 * through the current section's gains: switching fades the old section out and starts a new one.
 */
function newSection() {
  const t = ctx.currentTime;
  for (const g of [secDry, secWet]) {
    if (!g) continue;
    g.gain.setValueAtTime(g.gain.value, t);
    g.gain.linearRampToValueAtTime(0, t + 0.15);
    setTimeout(() => g.disconnect(), 4000);
  }
  secDry = ctx.createGain();
  secDry.gain.value = intense ? KNOCK_GAIN : 1;
  secDry.connect(out);
  secWet = ctx.createGain();
  secWet.connect(verb);
  tremolo = ctx.createGain();
  tremolo.gain.value = 0.85;
  lfoDepth.connect(tremolo.gain);
  tremolo.connect(secDry);
  tremolo.connect(secWet);
}

function send(node, wet = 0.5) {
  node.connect(secDry);
  if (wet > 0) {
    const w = ctx.createGain();
    w.gain.value = wet;
    node.connect(w).connect(secWet);
  }
}

// ---------------------------------------------------------------- instruments
/** Electric piano note (sine body + a soft bell partial that fades fast). */
function epiano(midi, t, dur, vel = 0.5) {
  const f = mtof(midi);
  const g = ctx.createGain();
  const peak = 0.075 * vel;
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(peak, t + 0.012);
  g.gain.exponentialRampToValueAtTime(peak * 0.45, t + 0.35);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.9);
  const o1 = ctx.createOscillator();
  o1.type = 'sine';
  o1.frequency.value = f;
  const o2 = ctx.createOscillator();
  o2.type = 'triangle';
  o2.frequency.value = f * 2.001;
  const g2 = ctx.createGain();
  g2.gain.setValueAtTime(0.35, t);
  g2.gain.exponentialRampToValueAtTime(0.02, t + 0.25);
  const bell = ctx.createOscillator();
  bell.type = 'sine';
  bell.frequency.value = f * 7.02;
  const gb = ctx.createGain();
  gb.gain.setValueAtTime(0.06 * vel, t);
  gb.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
  o1.connect(g);
  o2.connect(g2).connect(g);
  bell.connect(gb).connect(g);
  g.connect(tremolo);
  const end = t + dur + 1;
  for (const o of [o1, o2, bell]) {
    o.start(t);
    o.stop(end);
  }
}

/** Upright bass pluck. */
function bass(midi, t, dur) {
  const f = mtof(midi);
  const o = ctx.createOscillator();
  o.type = 'triangle';
  o.frequency.value = f;
  const sub = ctx.createOscillator();
  sub.type = 'sine';
  sub.frequency.value = f;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(900, t);
  lp.frequency.exponentialRampToValueAtTime(260, t + 0.25);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.22, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.09, t + 0.18);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur * 0.95);
  o.connect(lp);
  sub.connect(lp);
  lp.connect(g);
  send(g, 0.12);
  o.start(t);
  sub.start(t);
  o.stop(t + dur + 0.05);
  sub.stop(t + dur + 0.05);
}

function noiseHit(t, { dur, vol, freq, type = 'bandpass', q = 0.8, wet = 0.3, attack = 0.004 }) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  src.playbackRate.value = rnd(0.9, 1.1);
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g);
  send(g, wet);
  src.start(t, Math.random() * 0.5);
  src.stop(t + dur + 0.05);
}

const brush = (t, accent) => noiseHit(t, { dur: accent ? 0.32 : 0.18, vol: accent ? 0.05 : 0.025, freq: 2600, q: 0.6, attack: 0.03 });
const ride = (t, v = 1) => noiseHit(t, { dur: 0.22, vol: 0.016 * v, freq: 7800, type: 'highpass', q: 0.5, wet: 0.4 });

function kick(t) {
  const o = ctx.createOscillator();
  o.frequency.setValueAtTime(90, t);
  o.frequency.exponentialRampToValueAtTime(45, t + 0.15);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.09, t + 0.005);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25);
  o.connect(g);
  send(g, 0.05);
  o.start(t);
  o.stop(t + 0.3);
}

let driveCurve = null;
/** Soft-clipping curve for the knock groove's grit. */
function drive() {
  if (!driveCurve) {
    driveCurve = new Float32Array(1024);
    for (let i = 0; i < 1024; i++) {
      const x = (i / 1023) * 2 - 1;
      driveCurve[i] = Math.tanh(x * 4);
    }
  }
  const ws = ctx.createWaveShaper();
  ws.curve = driveCurve;
  ws.oversample = '2x';
  return ws;
}

/** Distorted synth bass for the knock groove (detuned saws + a sine sub, overdriven). */
function synthBass(midi, t, dur, vel = 1) {
  const f = mtof(midi);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = 8;
  lp.frequency.setValueAtTime(2200 * vel, t);
  lp.frequency.exponentialRampToValueAtTime(260, t + dur * 0.8);
  const pre = ctx.createGain();
  pre.gain.value = 0.5;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.12 * vel, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  const oscs = [-9, 9].map((cents) => {
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.value = f;
    o.detune.value = cents;
    o.connect(pre);
    return o;
  });
  const sub = ctx.createOscillator();
  sub.type = 'sine';
  sub.frequency.value = f / 2;
  const sg = ctx.createGain();
  sg.gain.value = 0.6;
  sub.connect(sg).connect(g);
  pre.connect(drive()).connect(lp).connect(g);
  send(g, 0.04);
  for (const o of [...oscs, sub]) {
    o.start(t);
    o.stop(t + dur + 0.05);
  }
}

/** Brassy stab: a stack of detuned saws, quick filter blat, a little drive. */
function brass(midis, t, dur, vel = 1) {
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.Q.value = 2;
  lp.frequency.setValueAtTime(600, t);
  lp.frequency.exponentialRampToValueAtTime(4200, t + 0.04);
  lp.frequency.exponentialRampToValueAtTime(1100, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.05 * vel, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.02 * vel, t + dur * 0.6);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.08);
  const pre = ctx.createGain();
  pre.gain.value = 0.35;
  pre.connect(drive()).connect(lp).connect(g);
  send(g, 0.35);
  for (const m of midis) {
    for (const cents of [-12, 12]) {
      const o = ctx.createOscillator();
      o.type = 'sawtooth';
      o.frequency.value = mtof(m);
      o.detune.value = cents;
      o.connect(pre);
      o.start(t);
      o.stop(t + dur + 0.12);
    }
  }
}

function tom(t, midi, v = 1) {
  const o = ctx.createOscillator();
  const f = mtof(midi);
  o.frequency.setValueAtTime(f * 1.6, t);
  o.frequency.exponentialRampToValueAtTime(f, t + 0.08);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.16 * v, t + 0.003);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.35);
  o.connect(g);
  send(g, 0.3);
  o.start(t);
  o.stop(t + 0.4);
}

/** Cinematic hit at the top of a phrase: a sub drop plus a long crash. */
function impact(t) {
  const o = ctx.createOscillator();
  o.frequency.setValueAtTime(110, t);
  o.frequency.exponentialRampToValueAtTime(30, t + 1.2);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.28, t + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 1.4);
  o.connect(g);
  send(g, 0.2);
  o.start(t);
  o.stop(t + 1.5);
  noiseHit(t, { dur: 1.6, vol: 0.05, freq: 6000, type: 'highpass', q: 0.3, wet: 0.6, attack: 0.002 });
}

/** Short, bright staccato pluck for the ticking ostinato. */
function pluck(midi, t, vel = 1) {
  const o = ctx.createOscillator();
  o.type = 'square';
  o.frequency.value = mtof(midi);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(3200, t);
  lp.frequency.exponentialRampToValueAtTime(600, t + 0.12);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.03 * vel, t + 0.004);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.14);
  o.connect(lp).connect(g);
  send(g, 0.25);
  o.start(t);
  o.stop(t + 0.18);
}

function punchKick(t) {
  const o = ctx.createOscillator();
  o.frequency.setValueAtTime(150, t);
  o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.2, t + 0.003);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
  o.connect(g);
  send(g, 0.03);
  o.start(t);
  o.stop(t + 0.35);
}

const snare = (t, v = 1) => {
  noiseHit(t, { dur: 0.18, vol: 0.12 * v, freq: 1900, q: 0.6, wet: 0.4, attack: 0.002 });
  tom(t, 50, 0.35 * v); // body
};
const hat = (t, v = 1) => noiseHit(t, { dur: 0.05, vol: 0.022 * v, freq: 9000, type: 'highpass', q: 0.5, wet: 0.1, attack: 0.001 });

/** A rising noise sweep into the next phrase. */
function riser(t, dur) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf;
  src.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass';
  f.Q.value = 3;
  f.frequency.setValueAtTime(400, t);
  f.frequency.exponentialRampToValueAtTime(6000, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.05, t + dur * 0.95);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.02);
  src.connect(f).connect(g);
  send(g, 0.3);
  src.start(t);
  src.stop(t + dur + 0.05);
}

/** Vinyl crackle: sparse clicks, forever (quietly). */
function crackle() {
  const tick = () => {
    if (playing && ctx) {
      const t = ctx.currentTime + 0.05;
      const n = Math.random() < 0.3 ? 2 : 1;
      for (let i = 0; i < n; i++) noiseHit(t + Math.random() * 0.1, { dur: 0.012, vol: rnd(0.004, 0.014), freq: rnd(1500, 6000), q: 2, wet: 0, attack: 0.001 });
    }
    setTimeout(tick, rnd(60, 420));
  };
  tick();
}

// ---------------------------------------------------------------- arrangement
function voicing(c) {
  // place the rootless voicing around middle C
  let notes = c.q.v.map((i) => c.root + 24 + i);
  while (Math.min(...notes) < 53) notes = notes.map((n) => n + 12);
  while (Math.min(...notes) > 64) notes = notes.map((n) => n - 12);
  return notes;
}

function scheduleBar(song, bar, t0, spb) {
  const chords = song.chords;
  const c = chords[bar % chords.length];
  const next = chords[(bar + 1) % chords.length];
  const swing = (b) => t0 + spb * (Math.floor(b) + (b % 1 ? 0.66 : 0)); // swung eighths
  const hum = () => rnd(-0.012, 0.012); // human timing
  // piano comping: a few rhythmic shapes, picked per bar
  const v = voicing(c);
  const shapes = [[[0, 1.6]], [[0, 0.9], [2.5, 1.2]], [[1.5, 1.2], [3, 0.8]], [[0, 0.6], [1.5, 0.6], [3.5, 0.5]], [[0.5, 1.4], [2.5, 1]]];
  const shape = shapes[Math.floor(Math.random() * shapes.length)];
  for (const [b, len] of shape) {
    const t = swing(b) + hum();
    v.forEach((m, i) => epiano(m, t + i * 0.008, len * spb, rnd(0.5, 0.75)));
  }
  // walking bass: root, chord tones, chromatic approach into the next root
  const tones = c.q.bass;
  const line = [c.root, c.root + tones[1], c.root + (Math.random() < 0.5 ? tones[2] + 12 : tones[3]), next.root + (Math.random() < 0.5 ? -1 : 1)];
  line.forEach((m, i) => bass(m, t0 + i * spb + hum(), spb * 0.92));
  // brushes on 2 & 4, swishing ride pattern, a feathered kick
  brush(t0 + spb + hum(), true);
  brush(t0 + spb * 3 + hum(), true);
  for (const b of [0, 1, 1.5, 2, 3, 3.5]) ride(swing(b) + hum(), b % 1 ? 0.6 : 1);
  if (bar % 2 === 0) kick(t0 + hum());
  // now and then a lazy melody phrase in the upper register
  if (bar % 4 === 1 || Math.random() < 0.18) {
    const pool = [...c.q.v.map((i) => c.root + 36 + i), c.root + 36 + 7, c.root + 48];
    let b = Math.random() < 0.5 ? 0.5 : 1;
    const n = 2 + Math.floor(Math.random() * 3);
    for (let k = 0; k < n && b < 4; k++) {
      const m = pool[Math.floor(Math.random() * pool.length)];
      epiano(m, swing(b) + hum(), spb * rnd(0.5, 1.2), rnd(0.55, 0.8));
      b += Math.random() < 0.5 ? 0.5 : 1;
    }
  }
}

function scheduleIntenseBar(song, bar, t0, spb) {
  const up = Math.floor(bar / 8) % 4; // climb a semitone every 8 bars (then start over)
  const base = song.chords[bar % song.chords.length];
  const c = { ...base, root: base.root + up };
  const s16 = spb / 4;
  const phraseEnd = bar % 4 === 3;
  if (bar % 4 === 0) impact(t0);
  // four on the floor (doubled into the next beat now and then), hard backbeat, 16th hats
  for (let b = 0; b < 4; b++) punchKick(t0 + b * spb);
  punchKick(t0 + 2.75 * spb);
  if (bar % 2 === 1) punchKick(t0 + 3.5 * spb);
  snare(t0 + spb);
  if (!phraseEnd) snare(t0 + spb * 3);
  for (let i = 0; i < 16; i++) hat(t0 + i * s16, i % 4 === 2 ? 1.3 : i % 2 ? 0.55 : 0.8);
  // relentless 16th-note distorted bass: root, octave jumps on the accents
  for (let i = 0; i < 16; i++) {
    const accent = [0, 3, 6, 10, 12].includes(i);
    synthBass(c.root + (i === 6 || i === 14 ? 12 : 0), t0 + i * s16, s16 * 0.9, accent ? 1 : 0.65);
  }
  // brass stabs: on 1, the "a" of 2 and the "and" of 3, with the root doubled up top
  const v = voicing(c);
  const stack = [...v, c.root + 36];
  brass(stack, t0, spb * 0.5, 1);
  brass(stack, t0 + spb * 1.75, spb * 0.3, 0.8);
  brass(stack, t0 + spb * 2.5, spb * 0.6, 0.9);
  // ticking arpeggio over the top, like a clock running out (an octave up for the last half bar)
  const arp = [c.root + 36, c.root + 36 + c.q.v[0], c.root + 36 + c.q.v[1], c.root + 36 + c.q.v[2]];
  for (let i = 0; i < 16; i++) pluck(arp[i % 4] + (i >= 8 && phraseEnd ? 12 : 0), t0 + i * s16, i % 4 === 0 ? 1.2 : 0.7);
  // end of every phrase: a tom run down into a snare roll, with a riser under it
  if (phraseEnd) {
    [62, 59, 55, 52, 48, 45].forEach((m, k) => tom(t0 + spb * 2 + k * s16, m, 0.9));
    for (let i = 14; i < 16; i++) snare(t0 + i * s16, 0.7 + (i - 14) * 0.3);
    riser(t0 + spb, spb * 3);
  }
}

function pump() {
  if (!playing || !ctx) return;
  if (intense) {
    const spb = 60 / KNOCK_SONG.bpm;
    while (nextTime < ctx.currentTime + LOOKAHEAD) {
      scheduleIntenseBar(KNOCK_SONG, intenseBar++, nextTime, spb);
      nextTime += spb * 4;
    }
    return;
  }
  const song = SONGS[songIdx];
  const spb = 60 / song.bpm;
  while (nextTime < ctx.currentTime + LOOKAHEAD) {
    const bar = Math.floor(beat / 4);
    scheduleBar(song, bar, nextTime, spb);
    nextTime += spb * 4;
    beat += 4;
    if (beat / 4 >= BARS_PER_SONG) {
      nextSong(true);
      break;
    }
  }
}

// ---------------------------------------------------------------- control
export function startMusic() {
  onAudioUnlocked(() => {
    if (playing) return;
    if (!out && !setup()) return;
    playing = true;
    nextTime = ctx.currentTime + 0.3;
    clearInterval(timer);
    timer = setInterval(pump, 120);
    pump();
    emit('music:song', currentSong());
  });
}

export function stopMusic() {
  playing = false;
  clearInterval(timer);
}

/** Skip to the next tune (a short gap, like a jukebox flipping records). */
export function nextSong(auto = false) {
  if (intense && !auto) return; // the knock groove plays until the showdown
  const list = playlist();
  songIdx = list[(list.indexOf(songIdx) + 1) % list.length];
  beat = 0;
  if (ctx) nextTime = Math.max(nextTime, ctx.currentTime) + (auto ? 1.2 : 0.6);
  emit('music:song', SONGS[songIdx]);
}

export const currentSong = () => (intense ? KNOCK_SONG : SONGS[songIdx]);

/** Knock mode on/off: the tense groove starts almost at once and the playlist resumes after. */
export function setMusicIntense(on) {
  on = !!on;
  if (on === intense) return;
  intense = on;
  intenseBar = 0;
  if (!on) beat = 0;
  if (ctx && out) {
    newSection();
    nextTime = ctx.currentTime + (on ? 0.12 : 0.9);
  }
  emit('music:song', currentSong());
}

/** Switch to a location's playlist (a random tune from it, after a short pause). */
export function setMusicLocation(loc) {
  if (!SONGS.some((s) => s.loc === loc) || loc === playlistLoc) return;
  playlistLoc = loc;
  const list = playlist();
  songIdx = list[Math.floor(Math.random() * list.length)];
  beat = 0;
  if (ctx) nextTime = Math.max(nextTime, ctx.currentTime) + 0.8;
  emit('music:song', SONGS[songIdx]);
}
export const musicWanted = () => getVolume('music') > 0;
