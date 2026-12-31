// The kill cam. The client already hears where everyone is 20 times a second, so it keeps the last few seconds of
// that and, when you are killed, plays them back through the killer's eyes. No extra traffic and no server work.
import { STANCES, PRONE } from '@shared/constants.js';

const LENGTH = 3000; // ms before the kill
const AFTER = 750; // ms past it, to see yourself drop
const WAIT = 0.6; // s on the ground first; LENGTH, AFTER and this must fit inside PLAYER.respawn
const KEEP = LENGTH + 700;
const SHOWN = new Set(['shot', 'boom', 'melee', 'throw', 'reload']);

export class KillCam {
  constructor() { this.clear(); }

  /** Forget everything: a new match, or leaving one. */
  clear() { this.snaps = []; this.acts = []; this.clip = null; }
  /** Playing right now (not merely about to). */
  get on() { return !!this.clip && this.clip.wait <= 0; }
  get by() { return this.clip.by; }

  /** Every snapshot, before its events are handled. */
  record(snap, events) {
    const { snaps, acts } = this;
    snaps.push(snap);
    while (snaps[0].ts < snap.ts - KEEP) snaps.shift();
    for (const e of events) if (SHOWN.has(e.k)) acts.push({ ts: snap.ts - 50, e });
    while (acts.length && acts[0].ts < snap.ts - KEEP) acts.shift();
    const c = this.clip;
    if (c && snap.ts <= c.end + 60) { c.snaps.push(snap); for (const a of acts) if (a.ts === snap.ts - 50) c.acts.push(a); }
  }

  /** You were killed by `by` in the newest snapshot. False if there is too little to show. */
  start(by) {
    const { snaps } = this, at = snaps.at(-1)?.ts;
    // back through the killer's present life only: a respawn would throw the camera across town
    let i = snaps.length - 1;
    while (i >= 0 && !snaps[i].p.get(by)?.alive) i--; // they may have died first and got you with a grenade
    let from = i;
    for (; from > 0; from--) {
      const a = snaps[from - 1].p.get(by), b = snaps[from].p.get(by);
      if (!a?.alive || Math.hypot(a.x - b.x, a.z - b.z) > 4 || snaps[from - 1].ts < at - LENGTH) break;
    }
    if (i < 0 || snaps[i].ts - snaps[from].ts < 500) return false;
    const t = snaps[from].ts;
    this.clip = { by, t, end: at + AFTER, wait: WAIT, snaps: snaps.slice(from), acts: this.acts.filter((a) => a.ts >= t), eye: null, reload: 0 };
    return true;
  }

  /** Move on by dt seconds. Returns what happened in that time, and whether the picture just started. */
  step(dt) {
    const c = this.clip, out = { began: false, acts: [] };
    if (!c) return out;
    if (c.wait > 0) { c.wait -= dt; out.began = c.wait <= 0; return out; }
    c.t = Math.min(c.end, c.t + dt * 1000); // then it holds on the last moment until you are back
    while (c.acts.length && c.acts[0].ts <= c.t) out.acts.push(c.acts.shift().e);
    return out;
  }
  stop() { const was = this.on; this.clip = null; return was; }

  /** The grenades in the air at this point of the film. */
  get nades() { let g = []; for (const s of this.clip.snaps) { if (s.ts > this.clip.t) break; g = s.g; } return g; }

  /** The killer's body, for the camera; `p` is this moment's people. Eye height eases as it does for you. */
  look(p, dt) {
    const c = this.clip, now = p.find((q) => q.slot === c.by && q.alive);
    if (now) {
      const want = STANCES[now.down ? PRONE : now.stance].eye, was = c.eye;
      c.eye = { ...now, eyeH: was ? was.eyeH + Math.max(-6 * dt, Math.min(6 * dt, want - was.eyeH)) : want };
      c.eye.speed = was ? was.speed + (Math.hypot(now.x - was.x, now.z - was.z) / Math.max(dt, 1e-3) - was.speed) * Math.min(1, dt * 10) : 0;
      c.eye.aim = was ? Math.max(0, Math.min(1, was.aim + (now.ads ? dt : -dt) * 5)) : now.ads ? 1 : 0;
      c.eye.turn = was ? { x: was.yaw - now.yaw, y: was.pitch - now.pitch } : { x: 0, y: 0 };
      c.reload = now.reload ? c.reload + dt : 0;
    }
    return c.eye;
  }
}
