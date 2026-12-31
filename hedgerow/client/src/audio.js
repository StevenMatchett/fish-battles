// Sound. Every take is mixed offline (art/fx/make_sounds.py), mostly from recordings, into one bank; this file places
// them: distance, delay, walls in the way, and the echo of the street or the room you're standing in.
import { fileUrl } from './url.js';
import { settings, state } from './state.js';
import { WEAPONS } from '@shared/constants.js';
import { rayWorld } from '@shared/physics.js';
import { groundAt } from './scene/fx_surface.js';
import { BANK, MARK, ROOMS } from './audio_sprite.js';
import { VOICE } from './voice_lines.js';

let ctx = null, master = null, muffle = null, street = null, room = null, bank = null, bankAt = 0;
const ear = { x: 0, y: 1.6, z: 0, yaw: 0, indoor: 0, look: 0 };
const files = {};
const fetchFile = (f) => (files[f] ||= fetch(fileUrl(`snd/${f}`)).then((r) => r.arrayBuffer()));
const decode = async (f) => ctx.decodeAudioData((await fetchFile(f)).slice(0));
if (typeof window !== 'undefined') { fetchFile('fx_bank.mp3').catch(() => { delete files['fx_bank.mp3']; }); }

/** Where the marker click really landed after decoding, as an offset for the whole table. The takes start at 0.3 s: look no further than 0.2. */
function findMark(buf) {
  const d = buf.getChannelData(0), n = Math.min(d.length, buf.sampleRate * 0.2);
  let best = 0, at = 0;
  for (let i = 0; i < n; i++) if (Math.abs(d[i]) > best) { best = Math.abs(d[i]); at = i; }
  return at / buf.sampleRate - MARK;
}
async function load() {
  try {
    const b = await decode('fx_bank.mp3');
    bankAt = findMark(b); bank = b;
    const r = await decode('fx_rooms.mp3'), off = findMark(r);
    const cut = ([t, d]) => {
      const c = ctx.createBuffer(2, Math.floor(d * r.sampleRate), r.sampleRate);
      for (let ch = 0; ch < 2; ch++) { const src = r.getChannelData(Math.min(ch, r.numberOfChannels - 1)), o = Math.floor((t + off) * r.sampleRate), dst = c.getChannelData(ch); for (let i = 0; i < dst.length; i++) dst[i] = (src[o + i] || 0) * ROOMS.gain; }
      return c;
    };
    street.conv.buffer = cut(ROOMS.street); room.conv.buffer = cut(ROOMS.room);
    if (bed.want) ambience(bed.want);
  } catch (e) { console.warn('sound failed to load', e); }
}

export function unlock() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    ctx = new AC();
    // glue the mix a little, then a hard ceiling so a grenade on top of a firefight can't clip
    const comp = ctx.createDynamicsCompressor(), limit = ctx.createDynamicsCompressor(), trim = ctx.createGain();
    comp.threshold.value = -14; comp.ratio.value = 3; comp.knee.value = 10; comp.attack.value = 0.004; comp.release.value = 0.16;
    limit.threshold.value = -4; limit.ratio.value = 20; limit.knee.value = 0; limit.attack.value = 0.001; limit.release.value = 0.08;
    trim.gain.value = 0.8;
    muffle = ctx.createBiquadFilter(); muffle.type = 'lowpass'; muffle.frequency.value = 20000; muffle.Q.value = 0.3;
    master = ctx.createGain();
    master.connect(muffle).connect(comp).connect(limit).connect(trim).connect(ctx.destination);
    const space = (g) => { const send = ctx.createGain(), conv = ctx.createConvolver(), back = ctx.createGain(); conv.normalize = false; back.gain.value = g; send.connect(conv).connect(back).connect(master); return { send, conv, back }; };
    street = space(0.5); room = space(0);
    speech.out = ctx.createGain(); speech.out.connect(limit); // past the muffling and the mix, so a firefight can't bury it
    setVolume();
    load();
  }
  if (ctx.state === 'suspended') ctx.resume();
}
export function setVolume(slow = 0.02) {
  if (!master) return;
  master.gain.setTargetAtTime(settings.volume * (speech.now ? 1 - 0.5 * settings.voice : 1), ctx.currentTime, slow); // everything else steps back while someone talks
  speech.out.gain.setTargetAtTime(settings.volume * settings.voice * 2, ctx.currentTime, 0.02);
}

// ---------------------------------------------------------------- the story, spoken (art/voice/make_voice.py)
const speech = { out: null, now: null, turn: 0 };
/** Fetch these lines ahead of time (they stay packed until they are spoken). */
export const cueVoices = (ids) => ids.forEach((id) => { if (VOICE[id]) fetchFile(`voice/${id}.mp3`).catch(() => { delete files[`voice/${id}.mp3`]; }); });
/** Speak a line, over any other. Returns its length in seconds, or 0 when it won't be heard. */
export function speak(id) {
  hush();
  if (!ctx || ctx.state !== 'running' || !VOICE[id] || settings.volume <= 0 || settings.voice <= 0) return 0;
  const turn = speech.turn;
  decode(`voice/${id}.mp3`).then((b) => {
    if (turn !== speech.turn) return;
    const src = ctx.createBufferSource(), g = ctx.createGain();
    src.buffer = b; src.connect(g).connect(speech.out); src.start();
    speech.now = { src, g }; setVolume(0.12);
    src.onended = () => { g.disconnect(); if (speech.now?.src === src) { speech.now = null; setVolume(0.4); } };
  }).catch(() => { delete files[`voice/${id}.mp3`]; });
  return VOICE[id];
}
/** Whether a line spoken now would be heard; a page is silent until its first click or tap. */
export const audible = () => ctx?.state === 'running' || settings.volume <= 0 || settings.voice <= 0;
export function hush() {
  speech.turn++;
  const n = speech.now; if (!n) return;
  speech.now = null; n.g.gain.setTargetAtTime(0, ctx.currentTime, 0.06); n.src.stop(ctx.currentTime + 0.4); setVolume(0.4);
}
/** Ear position. y is optional: the effects layer keeps it up to date from the camera. */
export function listen(x, z, yaw, y) {
  ear.x = x; ear.z = z; ear.yaw = yaw;
  if (y !== undefined) ear.y = y;
  if (!ctx || ctx.currentTime < ear.look) return;
  ear.look = ctx.currentTime + 0.2;
  // a roof overhead means indoors; a doorway or market hall counts by how closed-in it is
  let roof = 0;
  for (const [dx, dz] of [[0, 0], [1.2, 0], [-1.2, 0], [0, 1.2], [0, -1.2]]) if (rayWorld(ear.x + dx, ear.y, ear.z + dz, 0, 1, 0, 8) < 8) roof += 0.2;
  let walls = 0;
  for (let i = 0; i < 6; i++) if (rayWorld(ear.x, ear.y, ear.z, Math.cos(i * 1.047), 0, Math.sin(i * 1.047), 9) < 9) walls += 1 / 6;
  ear.indoor = roof * Math.min(1, walls * 1.3);
  street.back.gain.setTargetAtTime(0.5 * (1 - ear.indoor * 0.85), ctx.currentTime, 0.15);
  room.back.gain.setTargetAtTime(0.75 * ear.indoor, ctx.currentTime, 0.15);
  if (bed.gain) { bed.gain.gain.setTargetAtTime(bed.level * (1 - 0.6 * ear.indoor), ctx.currentTime, 0.3); bed.lp.frequency.setTargetAtTime(ear.indoor > 0.5 ? 1300 : 18000, ctx.currentTime, 0.3); }
}
export function earHeight(y) { ear.y = y; }

// ---------------------------------------------------------------- one voice
const pick = {};
let voices = 0;
/**
 * Play a take of `name`. o: gain, rate (pitch), wait s, send (echo), near (metres at full level),
 * at {x,y,z}, range (silent beyond), dull (Hz ceiling at the source), late: delay by distance.
 */
function play(name, o = {}) {
  const takes = BANK[name];
  if (!takes || !bank || (voices > 44 && !o.key)) return 0;
  const { at, range = 60, near = 2.5 } = o;
  let gain = o.gain ?? 1, pan = 0, cut = o.dull || 20000, send = o.send ?? 0.25, wait = o.wait || 0, d = 0;
  if (at) {
    const dx = at.x - ear.x, dz = at.z - ear.z, dy = (at.y ?? ear.y) - ear.y;
    d = Math.hypot(dx, dy, dz);
    if (d > range) return 0;
    const edge = Math.min(1, (range - d) / (range * 0.25));
    gain *= Math.min(1, near / Math.max(near, d)) ** 0.85 * edge;
    pan = d < 0.4 ? 0 : Math.max(-0.88, Math.min(0.88, ((dx * Math.cos(ear.yaw) - dz * Math.sin(ear.yaw)) / d) * Math.min(1, d / 2)));
    cut = Math.min(cut, 21000 * Math.exp(-d / 38));
    if (d > 2.5) { // walls between us
      const from = { x: at.x, y: (at.y ?? 0) + 0.4, z: at.z }, q = Math.hypot(dx, from.y - ear.y, dz);
      const hit = rayWorld(ear.x, ear.y, ear.z, dx / q, (from.y - ear.y) / q, dz / q, q);
      if (hit < q - 0.6) { cut = Math.min(cut, 1500); gain *= 0.62; send *= 1.5; }
    }
    send *= 1 + Math.min(1.6, d / 22); // further off, more of what you hear is echo
    if (o.late) wait += d / 343;
  }
  if (gain < 0.004) return 0;
  let i = Math.floor(Math.random() * takes.length);
  if (i === pick[name]) i = (i + 1) % takes.length;
  pick[name] = i;
  const [t0, dur] = takes[i], t = ctx.currentTime + wait;
  const src = ctx.createBufferSource(), g = ctx.createGain();
  src.buffer = bank; src.playbackRate.value = (o.rate || 1) * (o.exact ? 1 : 0.965 + Math.random() * 0.07);
  g.gain.value = gain;
  let tip = src;
  if (cut < 16000) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = Math.max(220, cut); f.Q.value = 0.4; tip = tip.connect(f); }
  tip = tip.connect(g);
  if (pan) { const p = ctx.createStereoPanner(); p.pan.value = pan; tip = tip.connect(p); }
  tip.connect(master);
  if (send > 0.01) { const s = ctx.createGain(); s.gain.value = send; tip.connect(s); s.connect(street.send); s.connect(room.send); }
  src.start(t, Math.max(0, t0 + bankAt), dur);
  voices++;
  src.onended = () => { voices--; tip.disconnect(); };
  return gain;
}

// ---------------------------------------------------------------- what the game asks for
const LOUD = { rifle: 0.86, smg: 0.62, lmg: 0.74, shotgun: 0.95, sniper: 1, pistol: 0.62 };
const HEAVY = new Set(['rifle', 'lmg', 'shotgun', 'sniper']);
/** The gun in your hands, from the server's latest word. */
const held = () => { const m = state.me, k = m?.gu?.[m.cur]?.[0]; return WEAPONS[k] ? k : 'warden'; };
/** Reload, spelled out over the time the gun really takes: [fraction of the reload, take]. */
const RELOAD = {
  warden: [[0.04, 'bolt_open'], [0.36, 'clip'], [0.8, 'bolt_close']],
  wasp: [[0.05, 'mag_out'], [0.42, 'mag_in'], [0.76, 'bolt']],
  anvil: [[0.03, 'lid'], [0.17, 'mag_out'], [0.42, 'mag_in'], [0.52, 'belt'], [0.72, 'lid'], [0.86, 'bolt']],
  knocker: [[0.05, 'shell'], [0.2, 'shell'], [0.35, 'shell'], [0.5, 'shell'], [0.65, 'shell'], [0.82, 'pump']],
  heron: [[0.04, 'bolt_open'], [0.28, 'clip'], [0.52, 'shell'], [0.82, 'bolt_close']],
  pip: [[0.06, 'mag_out'], [0.42, 'mag_in'], [0.78, 'bolt_close']],
};
const UNDER = { stone: 'stone', plaster: 'stone', brick: 'stone', wood: 'wood', metal: 'metal', dirt: 'dirt', grass: 'grass', cloth: 'dirt', straw: 'grass', leaf: 'grass' };
const STRUCK = { stone: 'stone', brick: 'stone', plaster: 'plaster', wood: 'wood', metal: 'metal' };

/** A breath of filtered noise: seconds, centre frequency, level, how narrow, delay. */
let hiss = null;
function noise(d, f, level, q = 1, wait = 0) {
  if (!hiss) { hiss = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate); const a = hiss.getChannelData(0); for (let i = 0; i < a.length; i++) a[i] = Math.random() * 2 - 1; }
  const t = ctx.currentTime + wait, s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = hiss; s.loop = true; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level, t + Math.min(0.03, d / 4)); g.gain.exponentialRampToValueAtTime(0.0005, t + d);
  s.connect(b).connect(g).connect(master); s.start(t, Math.random()); s.stop(t + d + 0.02);
}
/** A gliding note: [[at, Hz], ...]. */
function tone(path, d, level, type, ceiling) {
  const t = ctx.currentTime, o = ctx.createOscillator(), b = ctx.createBiquadFilter(), g = ctx.createGain();
  o.type = type; b.type = 'lowpass'; b.frequency.value = ceiling; o.frequency.setValueAtTime(path[0][1], t); for (const [at, f] of path.slice(1)) o.frequency.linearRampToValueAtTime(f, t + at);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(level, t + 0.05); g.gain.exponentialRampToValueAtTime(0.0005, t + d);
  o.connect(b).connect(g).connect(master); o.start(t); o.stop(t + d + 0.02);
}

const SOUNDS = {
  shot(at, kind = 'rifle', range) {
    const g = LOUD[kind] || 0.8, big = HEAVY.has(kind);
    if (!at) {
      play(`shot_${kind}`, { gain: g * 0.85, send: big ? 0.4 : 0.24, key: 1 });
      if (kind === 'shotgun') play('pump', { wait: 0.3, gain: 0.42, send: 0.12 });
      if (kind === 'sniper') { play('bolt_open', { wait: 0.34, gain: 0.4, send: 0.12 }); play('bolt_close', { wait: 0.64, gain: 0.42, send: 0.12 }); }
      return;
    }
    const d = Math.hypot(at.x - ear.x, at.z - ear.z), far = Math.min(1, Math.max(0, (d - 14) / 40));
    play(`shot_${kind}`, { at, range, gain: g * (1 - 0.45 * far), near: 15, send: 0.35, late: 1, key: 1 });
    if (far > 0) play(big ? 'far_big' : 'far_small', { at, range: range * 1.2, gain: g * 0.95 * far, near: 36, send: 0.3, late: 1 });
  },
  step(at, wet, range) {
    const p = at || { x: ear.x, y: ear.y - 1.5, z: ear.z }, s = groundAt(p.x, p.y ?? 0, p.z);
    play(`step_${wet || s.wet ? 'water' : UNDER[s.kind] || 'dirt'}`, { at, range, gain: at ? 0.62 : 0.2, near: 2.2, send: 0.16, dull: at ? 0 : 7000 });
  },
  reload(at, arg, range) {
    const k = at ? arg || 'wasp' : held(), T = WEAPONS[k].reload;
    for (const [f, take] of RELOAD[k]) play(take, { at, range, wait: f * T, gain: at ? 0.4 : 0.46, send: 0.14 });
  },
  empty(at) { play('dry', { at, gain: 0.45, send: 0.1 }); },
  hit() { play('hit', { gain: 0.3, send: 0, exact: 1, key: 1 }); },
  head() { play('head', { gain: 0.34, send: 0, exact: 1, key: 1 }); },
  kill() { play('kill', { gain: 0.42, send: 0, exact: 1, key: 1 }); },
  hurt(at) { play('hurt', { at, gain: 0.75, send: 0.05, key: 1 }); },
  boom(at, arg, range) {
    play('boom', { at, range, gain: 1.1, near: 11, send: 0.5, late: 1, key: 1 });
    if (!at) return;
    const d = Math.hypot(at.x - ear.x, at.z - ear.z);
    play('far_big', { at, range, gain: 0.55, near: 16, rate: 0.6, send: 0.5, late: 1 });
    if (d < 9) { // deafened for a moment
      const k = 1 - d / 9, t = ctx.currentTime + 0.04, f = muffle.frequency;
      f.cancelScheduledValues(t); f.setValueAtTime(20000, t); f.exponentialRampToValueAtTime(20000 * 0.03 ** k, t + 0.09); f.exponentialRampToValueAtTime(20000, t + 0.6 + 2.4 * k);
      play('ringing', { gain: 0.28 * k, send: 0, wait: 0.05, exact: 1 });
    }
  },
  melee(at, a, range) { play('swish', { at, range, gain: 0.5, send: 0.1 }); },
  throw(at, a, range) { play('pin', { at, range, gain: 0.45, send: 0.1 }); play('swish', { at, range, wait: 0.16, rate: 0.75, gain: 0.32, send: 0.1 }); },
  groan(at, a, range) { play(Math.random() < 0.55 ? 'growl' : 'groan', { at, range, gain: 0.7, near: 4, rate: 0.8 + Math.random() * 0.35, send: 0.4 }); },
  splat(at, a, range) { play('splat', { at, range, gain: 0.7, near: 4, send: 0.22 }); play('growl', { at, range, gain: 0.45, near: 4, rate: 0.62, send: 0.35 }); },
  bell() { play('bell', { gain: 0.7, send: 0.5, exact: 1, key: 1 }); },
  wave() { play('horn', { gain: 0.5, send: 0.6, exact: 1, key: 1 }); play('groan', { wait: 2.6, gain: 0.3, rate: 0.7, send: 1 }); },
  clear() { play('clear', { gain: 0.36, send: 0.3, exact: 1 }); },
  buy() { play('coins', { gain: 0.42, send: 0.08 }); },
  mark(at, foe) { // two short notes: up for a place, down for an enemy
    for (const [i, f] of (foe ? [988, 740] : [740, 988]).entries()) {
      const t = ctx.currentTime + i * 0.085, o = ctx.createOscillator(), g = ctx.createGain();
      o.type = 'triangle'; o.frequency.value = f;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.16, t + 0.006); g.gain.exponentialRampToValueAtTime(0.001, t + 0.16);
      o.connect(g).connect(master); o.start(t); o.stop(t + 0.18);
    }
  },
  // ---- the campaign
  paper() { noise(0.16, 3200, 0.10, 0.5); noise(0.12, 4600, 0.07, 0.6, 0.11); },
  /** The field telephone: a click and a second of line noise under the first words. */
  line() { play('click', { gain: 0.3, rate: 0.7, send: 0 }); noise(1.3, 1700, 0.035, 1.6, 0.02); noise(0.05, 2600, 0.12, 1, 0.3); noise(0.04, 2300, 0.1, 1, 0.62); },
  call() { noise(0.06, 1500, 0.07, 1.2); },
  winch() { for (let i = 0; i < 9; i++) play(i % 2 ? 'bolt_open' : 'bolt_close', { wait: i * 0.21, gain: 0.34, rate: 0.55, send: 0.4 }); },
  gate() { play('bolt_open', { gain: 0.6, rate: 0.4, send: 0.6 }); tone([[0, 210], [0.5, 262], [1.1, 188]], 1.2, 0.035, 'sawtooth', 700); play('boom', { wait: 1.3, gain: 0.22, rate: 0.55, dull: 500, send: 0.5 }); },
  pump() { for (let i = 0; i < 12; i++) play('boom', { wait: 0.2 + i * (0.5 - i * 0.02), gain: 0.16, rate: 0.7 + i * 0.02, dull: 420, send: 0.3 }); noise(4, 500, 0.05, 0.7, 0.4); },
  shut() { play('boom', { gain: 0.5, rate: 0.42, dull: 700, send: 0.8 }); play('bell', { gain: 0.12, rate: 0.5, send: 0.8, wait: 0.05 }); noise(2.2, 900, 0.09, 0.6, 0.1); },
  /** The Keeper's own bell: the church's, two octaves down and under water. */
  toll() { play('bell', { gain: 0.75, rate: 0.42, dull: 1100, send: 0.9, exact: 1, key: 1 }); play('groan', { wait: 0.5, gain: 0.5, rate: 0.5, send: 0.8 }); },
  lob(at, a, range) { play('swish', { at, range, gain: 0.7, near: 6, rate: 0.55, send: 0.3 }); play('growl', { at, range, gain: 0.5, near: 5, rate: 0.7, send: 0.3 }); },
  click() { play('click', { gain: 0.26, send: 0, exact: 1 }); },
  // asked for by the effects
  strike(at, kind, range) { const s = STRUCK[kind] || 'soft'; play(`strike_${s}`, { at, range, gain: 0.5, near: 3, send: 0.2, late: 1 }); },
  ricochet(at, a, range) { play('ricochet', { at, range, gain: 0.2, near: 5, wait: 0.012, rate: 0.85 + Math.random() * 0.35, send: 0.5, late: 1 }); },
  whizz(at, miss, range) { play('whizz', { at, range, gain: 0.62 * (1 - miss / 3.4), near: 4, rate: 0.85 + Math.random() * 0.35, send: 0.12 }); },
  plip(at, a, range) { play('plip', { at, range, gain: 0.5, near: 4, send: 0.2, late: 1 }); },
  clink(at, k = 1, range) { play('clink', { at, range, gain: 0.5 * k, near: 3, send: 0.2 }); },
};
// how close together two of the same may start (shotgun pellets, a wall full of bullets)
const GAP = { strike: 0.02, whizz: 0.05, ricochet: 0.12, plip: 0.03, shot: 0.012 };
const last = {};
export function sfx(name, at = null, arg = undefined, range = 60) {
  if (!ctx || ctx.state !== 'running' || !bank || settings.volume <= 0) return;
  const now = ctx.currentTime;
  if (at && now - (last[name] ?? -1) < (GAP[name] ?? 0.012)) return;
  last[name] = now;
  SOUNDS[name]?.(at, arg, range);
}

// ---------------------------------------------------------------- the air of the place
const bed = { want: null, playing: null, gain: null, lp: null, level: 0.32, timer: 0 };
/** 'day' (birds, wind, distant guns), 'night' (canal, owl, wind) or null. Safe to call every frame. */
export function ambience(kind) {
  bed.want = kind;
  if (!ctx || !bank || bed.playing === kind) return;
  bed.playing = kind;
  clearTimeout(bed.timer);
  const old = bed.gain, now = ctx.currentTime;
  if (old) { old.gain.cancelScheduledValues(now); old.gain.setTargetAtTime(0, now, 0.6); setTimeout(() => old.disconnect(), 4000); }
  bed.gain = null;
  if (!kind) return;
  decode(`fx_${kind}.mp3`).then((b) => {
    if (bed.playing !== kind) return;
    const g = ctx.createGain(), lp = ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 18000;
    g.gain.value = 0; g.gain.setTargetAtTime(bed.level, ctx.currentTime, 1);
    lp.connect(g).connect(master);
    bed.gain = g; bed.lp = lp;
    // overlap each pass with the next: no seam, whatever the decoder did to the ends
    const X = 3, turn = (t) => {
      if (bed.gain !== g) return;
      const s = ctx.createBufferSource(), v = ctx.createGain(), end = b.duration - 0.1;
      s.buffer = b; v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(1, t + X); v.gain.setValueAtTime(1, t + end - X); v.gain.linearRampToValueAtTime(0, t + end);
      s.connect(v).connect(lp); s.start(t, 0.05, end);
      const next = t + end - X;
      bed.timer = setTimeout(() => turn(next), Math.max(0, (next - ctx.currentTime - 1) * 1000));
    };
    turn(ctx.currentTime + 0.05);
  }).catch(() => { bed.playing = null; });
}
