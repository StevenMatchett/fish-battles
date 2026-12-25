// Your own hands and gun, drawn in a second pass so they never poke through walls. Camera space: right +x, up +y, forward -z.
import * as THREE from 'three';
import { makeGunFP } from './guns.js';
import { Arms, Grip, grips } from './arms.js';
import { RELOADS, CYCLES, FEEL } from './arms_moves.js';
import { skyMap, smokeTexture } from './arms_fx.js';
import { texture, preload, model } from './assets.js';

const SPRITES = texture('fx_sprites.webp', { repeat: false });   // cells 0-3: end-on flashes, 4: flame from the side
preload('fx_grenade');
const cell = (t, i) => t.offset.set((i % 4) / 4, 1 - (Math.floor(i / 4) + 1) / 4);

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), ease = (t) => t * t * (3 - 2 * t);

/** Damped spring towards a target: w = angular frequency, z = damping (1 = critical). Stable at any frame time. */
class Spring {
  constructor(w, z = 1) { this.x = 0; this.v = 0; this.w = w; this.z = z; }
  step(dt, to = 0) {
    for (let left = dt; left > 1e-6; left -= 1 / 120) { const h = Math.min(left, 1 / 120); this.v += (-this.w * this.w * (this.x - to) - 2 * this.z * this.w * this.v) * h; this.x += this.v * h; }
    return this.x;
  }
}
/** Piecewise track of [time, ...numbers], eased between keys. */
function track(keys, t, out) {
  let i = 0;
  while (i < keys.length - 1 && keys[i + 1][0] <= t) i++;
  const k0 = keys[i], k1 = keys[Math.min(i + 1, keys.length - 1)], k = k1 === k0 ? 0 : ease(clamp((t - k0[0]) / (k1[0] - k0[0]), 0, 1));
  for (let n = 0; n < out.length; n++) out[n] = k0[n + 1] + (k1[n + 1] - k0[n + 1]) * k;
  return out;
}

const tmp = V(), tmp2 = V(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), e0 = new THREE.Euler(), gA = new Grip(), gB = new Grip(), gAim = new Grip(), handL = new Grip(), handR = new Grip(), n6 = [0, 0, 0, 0, 0, 0], n7 = [0, 0, 0, 0, 0, 0, 0];

export class ViewModel {
  constructor() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(58, 1, 0.01, 10);
    this.sun = new THREE.DirectionalLight(0xfff0dc, 3);
    this.sun.position.set(-0.55, 0.95, 0.35);
    this.sun.target.position.set(0, -0.16, -0.45);
    this.sun.castShadow = true;
    Object.assign(this.sun.shadow.camera, { left: -0.55, right: 0.55, top: 0.55, bottom: -0.55, near: 0.1, far: 2.4 });
    this.sun.shadow.mapSize.set(1024, 1024);
    this.sun.shadow.bias = -0.0012; this.sun.shadow.normalBias = 0.0022; this.sun.shadow.radius = 2.5;
    this.fill = new THREE.HemisphereLight(0xdfe8f2, 0x6e6250, 0.35);
    this.flare = new THREE.PointLight(0xffb468, 0, 2.2, 1.6);
    this.scene.add(this.sun, this.sun.target, this.fill, this.flare);
    this.holder = new THREE.Group();
    this.scene.add(this.holder);
    this.arms = new Arms();
    this.arms.setSleeve(0x5d6b52);
    this.holder.add(this.arms.group);
    this.sleeve = 0x5d6b52;
    this.guns = {};
    this.key = '';
    // fields main.js pokes
    this.low = 1; this.melee = 0; this.toss = 0;
    this.lowWas = 1; this.flashT = 0; this.run = 0; this.move = 0; this.phase = 0; this.t = 0; this.cycle = -1; this.ejected = true; this.reloadK = 0; this.night = false;
    this.back = new Spring(26); this.rise = new Spring(21, 0.85); this.twist = new Spring(18, 0.7); this.side = new Spring(20, 0.8);
    this.lagX = new Spring(11, 0.8); this.lagY = new Spring(11, 0.8); this.dip = new Spring(13, 0.62); this.tilt = new Spring(9, 0.8);
    this.env = {}; this.given = null; this.fist = grips('hand');
    this.makeFx();
  }

  /** Use the world's sky for reflections. texture: PMREM or equirect; null goes back to the built-in one. */
  setEnvironment(texture, intensity = 1) { this.given = texture ? { texture, intensity } : null; }
  /** Optional: match the world's sun. dir points from the ground to the sun, in world space. */
  setSun(color, intensity, dir) { this.sun.color.set(color); this.sun.intensity = intensity; if (dir) this.sunDir = dir.clone().normalize(); }
  setNight(on) {
    this.night = on;
    this.sun.color.set(on ? 0x9db6e8 : 0xfff0dc); this.sun.intensity = on ? 1 : 3;
    this.fill.color.set(on ? 0x8fa6d8 : 0xdfe8f2); this.fill.groundColor.set(on ? 0x3a332c : 0x6e6250); this.fill.intensity = on ? 0.18 : 0.3;
  }
  setSleeve(c) { if (c === this.sleeve) return; this.sleeve = c; this.arms.setSleeve(c); }

  select(key) {
    if (this.key === key) return;
    if (this.guns[this.key]) this.guns[this.key].visible = false;
    this.key = key;
    this.low = this.lowWas = 1; this.cycle = -1; this.reloadK = 0;
    if (!this.guns[key]) {
      const g = this.guns[key] = makeGunFP(key);
      g.userData.grips = grips(key);
      g.userData.feel = FEEL[key]; g.userData.reload = RELOADS[key]; g.userData.cycle = CYCLES[key];
      this.holder.add(g);
    }
    this.guns[key].visible = true;
  }

  fire(k) {
    const g = this.guns[this.key], f = g?.userData.feel;
    if (!f) return;
    const r = () => Math.random() * 2 - 1, a = this.adsK || 0;
    this.back.v += f.back * (1 - 0.25 * a); this.rise.v += f.rise * (1 - 0.72 * a); this.twist.v += f.twist * (0.7 + 0.5 * Math.random()) * (Math.random() < 0.75 ? 1 : -1) * (1 - 0.6 * a); this.side.v += r() * f.side * (1 - 0.8 * a);
    this.flashT = 0.05; this.flash.rotation.z = Math.random() * 6.3; cell(this.flash.material.map, (Math.random() * 4) | 0); this.flashS = f.flash * (0.8 + Math.random() * 0.45); this.flames.rotation.z = Math.random() * 3;
    this.cycle = 0; this.ejected = false; this.pull = 0.09;
    this.puff(g);
  }

  // ---------------------------------------------------------------- small effects
  makeFx() {
    const fire = (i) => { const map = SPRITES.clone(); map.repeat.set(0.25, 0.25); cell(map, i); map.needsUpdate = true; return new THREE.MeshBasicMaterial({ map, color: new THREE.Color(3.4, 1.9, 0.85), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, toneMapped: false }); };
    this.flash = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.42), fire(0));
    this.flames = new THREE.Group();
    const side = new THREE.PlaneGeometry(0.3, 0.3).translate(0.15, 0, 0).rotateY(Math.PI / 2), fm = fire(4);
    for (let i = 0; i < 2; i++) { const m = new THREE.Mesh(side, fm); m.rotation.z = (i * Math.PI) / 2; this.flames.add(m); }
    this.flash.visible = this.flames.visible = false;
    this.holder.add(this.flash, this.flames);
    const st = smokeTexture();
    this.smoke = Array.from({ length: 6 }, () => { const m = new THREE.Sprite(new THREE.SpriteMaterial({ map: st, transparent: true, opacity: 0, depthWrite: false, color: 0x9a958c })); m.visible = false; m.userData = { t: 9, v: V() }; this.scene.add(m); return m; });
    this.smokeAt = 0;
    // brass
    const lathe = (pts, seg = 14) => new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), seg);
    const brass = new THREE.MeshStandardMaterial({ color: 0xc9994e, metalness: 1, roughness: 0.28 }), red = new THREE.MeshStandardMaterial({ color: 0x7d2a20, roughness: 0.6 });
    const shell = (r, L, neck) => lathe([[0, 0], [r * 1.02, 0], [r * 1.02, L * 0.03], [r * 0.85, L * 0.05], [r, L * 0.07], [r, L * (neck ? 0.72 : 1)], ...(neck ? [[r * 0.64, L * 0.82], [r * 0.64, L]] : []), [r * 0.55, L], [r * 0.55, L * 0.6]]);
    const kinds = { rifle: [shell(0.0058, 0.05, true), brass], small: [shell(0.0048, 0.021), brass], shot: [shell(0.0098, 0.06), red] };
    const cap = new THREE.Mesh(lathe([[0, -0.0006], [0.0108, -0.0006], [0.0108, 0.002], [0.0101, 0.003], [0.0101, 0.014]]), brass);
    this.cases = Array.from({ length: 12 }, () => { const m = new THREE.Group(); for (const [k, [geo, mat]] of Object.entries(kinds)) { const c = new THREE.Mesh(geo, mat); c.name = k; if (k === 'shot') c.add(cap.clone()); c.castShadow = true; m.add(c); } m.visible = false; m.userData = { t: 9, v: V(), w: V() }; this.scene.add(m); return m; });
    this.caseAt = 0;
    // the thing you throw
    this.nade = new THREE.Group();
    const src = model('fx_grenade').scene.getObjectByProperty('isMesh', true), box = new THREE.Box3().setFromBufferAttribute(src.geometry.attributes.position), pin = new THREE.Mesh(src.geometry, src.material);
    pin.position.copy(box.getCenter(V())).negate(); pin.castShadow = pin.receiveShadow = true;
    this.nade.add(pin);
    this.nade.visible = false;
    this.holder.add(this.nade);
  }
  puff(g) {
    const s = this.smoke[this.smokeAt++ % this.smoke.length];
    s.position.copy(tmp.set(0, g.userData.muzzleY, g.userData.muzzle - 0.05).applyMatrix4(g.matrix)); s.userData.t = 0; s.userData.v.set((Math.random() - 0.5) * 0.12, 0.1 + Math.random() * 0.08, -0.35); s.material.rotation = Math.random() * 6; s.visible = true;
  }
  eject(g) {
    const c = this.cases[this.caseAt++ % this.cases.length], f = g.userData.feel;
    for (const m of c.children) m.visible = m.name === f.brass;
    c.position.copy(tmp.set(...g.userData.port).applyMatrix4(g.matrix)); c.quaternion.copy(g.quaternion); c.rotateX(-Math.PI / 2);
    const r = Math.random; c.userData.t = 0; c.userData.v.set(0.9 + r() * 0.5, 0.75 + r() * 0.45, 0.25 + r() * 0.3).applyQuaternion(g.quaternion); c.userData.w.set(9 + r() * 14, r() * 8, 12 + r() * 12); c.visible = true;
  }
  stepFx(dt, g) {
    const u = g.userData;
    this.flashT -= dt;
    const on = this.flashT > 0 && g.visible;
    this.flash.visible = this.flames.visible = on;
    if (on) {
      const k = this.flashS * (0.75 + 5 * this.flashT);
      this.flash.position.set(0, u.muzzleY, u.muzzle - 0.045).applyMatrix4(g.matrix); this.flash.scale.setScalar(k);
      this.flames.position.set(0, u.muzzleY, u.muzzle - 0.005).applyMatrix4(g.matrix); q0.setFromAxisAngle(tmp.set(0, 0, 1), this.flames.rotation.z); this.flames.quaternion.copy(g.quaternion).multiply(q0); this.flames.scale.setScalar(k * 0.9);
      this.flare.position.copy(this.flash.position).add(tmp.set(-0.02, 0.06, 0.04));
    }
    this.flare.intensity = on ? 1.7 * this.flashS : Math.max(0, this.flare.intensity * Math.exp(-dt * 40) - 0.01);
    for (const s of this.smoke) {
      if (!s.visible) continue;
      const d = s.userData; d.t += dt; d.v.multiplyScalar(Math.exp(-dt * 3.5)); d.v.y += dt * 0.12; s.position.addScaledVector(d.v, dt);
      s.scale.setScalar(0.05 + d.t * 0.42); s.material.opacity = 0.17 * Math.max(0, 1 - d.t / 0.75) * Math.min(1, d.t * 22); s.visible = d.t < 0.75;
    }
    for (const c of this.cases) {
      if (!c.visible) continue;
      const d = c.userData; d.t += dt; d.v.y -= 7.5 * dt; c.position.addScaledVector(d.v, dt); c.rotation.x += d.w.x * dt; c.rotation.y += d.w.y * dt; c.rotation.z += d.w.z * dt; c.visible = d.t < 0.9;
    }
  }

  // ---------------------------------------------------------------- frame
  /** o: ads 0..1, sprint, moving, dx, dy, reload 1..0, lean, hidden; optional yaw/pitch turn the light and reflections with you. */
  update(dt, o) {
    const g = this.guns[this.key];
    if (!g) return;
    const u = g.userData, f = u.feel, ads = o.ads, e = ease(ads), hip = 1 - e;
    this.adsK = e; this.t += dt;
    // timers
    if (this.low > this.lowWas + 0.02 && this.low < 0.5) this.dip.v -= 0.55;       // just landed
    this.low = Math.max(0, this.low - dt * (this.low > 0.3 ? 2.6 : 3)); this.lowWas = this.low;
    this.melee = Math.max(0, this.melee - dt * 2.6);
    this.toss = Math.max(0, this.toss - dt * 1.9);
    this.run += ((o.sprint ? 1 : 0) - this.run) * (1 - Math.exp(-dt * 9)); this.move += ((o.moving ? 1 : 0) - this.move) * (1 - Math.exp(-dt * 8));
    this.reloadK += ((o.reload > 0 ? 1 : 0) - this.reloadK) * (1 - Math.exp(-dt * 11));
    if (o.moving) this.phase += dt * (o.sprint ? 10.6 : 7.7);

    // springs
    const lx = this.lagX.step(dt, clamp((o.dx || 0) * 0.0016 / Math.max(1, dt * 60), -0.07, 0.07)), ly = this.lagY.step(dt, clamp((o.dy || 0) * 0.0016 / Math.max(1, dt * 60), -0.06, 0.06));
    const back = this.back.step(dt), rise = this.rise.step(dt), twist = this.twist.step(dt), side = this.side.step(dt), dip = this.dip.step(dt), tilt = this.tilt.step(dt, (o.lean || 0) * -0.12);

    // base pose: hip -> sights
    const H = f.hip, p = g.position, sprint = this.run * hip;
    p.set(H[0] * hip, H[1] * hip - u.sight * e, H[2] * hip - f.adsZ * e);
    let rx = H[3] * hip, ry = H[4] * hip, rz = H[5] * hip;
    // breathing, steps
    const b = this.t, ph = this.phase, w = this.move * (1 - 0.93 * e), steady = 1 - 0.965 * e, W = 1 + this.run * 1.1;
    p.x += (Math.sin(b * 0.9) * 0.0012 + Math.sin(b * 0.37) * 0.0014) * steady; p.y += Math.sin(b * 1.45) * 0.0021 * steady; rx += Math.sin(b * 1.45 - 0.6) * 0.0045 * steady; rz += Math.sin(b * 0.6) * 0.004 * steady;
    p.x += Math.sin(ph) * 0.0072 * w * W; p.y += (-Math.abs(Math.cos(ph)) + 0.6) * 0.0085 * w * W; p.z += Math.sin(ph * 2 + 0.6) * 0.0035 * w * W; rz += Math.sin(ph + 0.5) * 0.017 * w * W; rx += Math.sin(ph * 2 + 1.2) * 0.009 * w * W; ry += Math.sin(ph - 0.4) * 0.012 * w * W;
    // running: the gun comes across the chest and rolls with the shoulders
    const S = f.run; p.x += S[0] * sprint; p.y += S[1] * sprint; p.z += S[2] * sprint; rx += S[3] * sprint; ry += S[4] * sprint; rz += S[5] * sprint;
    // turning: the muzzle trails the view, the whole gun drifts
    const lag = 1 - 0.8 * e; ry += lx * 0.9 * lag; rx += ly * 0.8 * lag; rz += lx * 1.1 * lag; p.x += lx * 0.16 * lag; p.y -= ly * 0.14 * lag;
    // recoil: along the bore first, then up and round
    p.z += back; rx += rise; rz += twist; ry += side; p.y += rise * 0.05 * hip - back * 0.12 * hip;
    p.y += dip * 0.6; rx += dip * -0.5; rz += tilt; p.x += tilt * 0.05;
    // raise, swing, throw
    const low = ease(this.low); p.y -= low * 0.27; p.z += low * 0.05; rx -= low * 0.55; rz += low * 0.35; ry += low * 0.25;
    const m = this.melee > 0 ? 1 - this.melee : 0, jab = this.melee > 0 ? (m < 0.22 ? -ease(m / 0.22) * 0.35 : m < 0.42 ? -0.35 + ease((m - 0.22) / 0.2) * 1.35 : 1 - ease((m - 0.42) / 0.58)) : 0;
    p.z -= jab * 0.1; p.x -= jab * 0.05; p.y -= jab * 0.05; p.x += jab * 0.02; ry += jab * 0.2; rz -= jab * 0.6; rx += jab * 0.12;
    const tk = this.toss > 0 ? 1 - this.toss : 0, away = this.toss > 0 ? ease(clamp(tk / 0.18, 0, 1)) * (1 - ease(clamp((tk - 0.68) / 0.32, 0, 1))) : 0;
    p.x += away * 0.07; p.y -= away * 0.07; rz -= away * 0.3; ry -= away * 0.12; rx -= away * 0.1;
    // reload: script time runs 0 -> 1
    const rt = o.reload > 0 ? 1 - o.reload : 1, R = u.reload, live = o.reload > 0;
    if (live) { track(R.gun, rt, n6); p.x += n6[0]; p.y += n6[1]; p.z += n6[2]; rx += n6[3]; ry += n6[4]; rz += n6[5]; }
    const C = u.cycle; let cyc = -1;
    if (this.cycle >= 0) { this.cycle += dt; cyc = this.cycle / C.time; if (cyc >= 1) { this.cycle = -1; cyc = -1; } }
    if (cyc >= 0 && C.gun) { track(C.gun, cyc, n6); const k = 1 - 0.5 * e; p.x += n6[0] * k; p.y += n6[1] * k; p.z += n6[2] * k; rx += n6[3] * k; ry += n6[4] * k; rz += n6[5] * k; }
    g.rotation.set(rx, ry, rz, 'YXZ');
    g.updateMatrix();

    // moving parts
    const P = u.parts;
    for (const n in P) if (P[n].userData.home) { P[n].position.copy(P[n].userData.home); P[n].rotation.set(0, 0, 0); }
    if (P.mag) P.mag.visible = true;
    if (P.shell) P.shell.visible = false;
    this.pull = Math.max(0, (this.pull || 0) - dt);
    if (P.trigger) P.trigger.rotation.x = this.pull > 0 ? -0.22 : 0;
    if (!this.ejected && (this.cycle >= C.eject || this.cycle < 0)) { this.ejected = true; this.eject(g); }
    const drive = (tr, t) => { for (const [n, keys] of Object.entries(tr)) { const o2 = P[n]; if (!o2) continue; track(keys, t, n7); o2.position.x += n7[0]; o2.position.y += n7[1]; o2.position.z += n7[2]; o2.rotation.set(n7[3], n7[4], n7[5]); o2.visible = n7[6] > 0; } };
    if (cyc >= 0) drive(C.parts, cyc);
    if (live) drive(R.parts, rt);
    g.updateMatrixWorld(true);

    // hands
    this.arms.tuck = e; this.aim = e;
    this.hand('L', live ? R.L : cyc >= 0 && C.L ? C.L : null, live ? rt : cyc, g, handL);
    this.hand('R', live ? R.R : cyc >= 0 && C.R ? C.R : null, live ? rt : cyc, g, handR);
    // aiming: the firing hand sinks below the frame so it never covers the target
    if (u.scope === undefined || !u.scope) { const sink = this.key === 'pip' ? 0 : 0.055 * e * (live ? 0 : 1); handR.p.y -= sink; handR.p.x += sink * 0.3; }
    if (away > 0 || this.toss > 0) this.throwing(tk, handL);
    this.nade.visible = this.toss > 0 && tk > 0.2 && tk < 0.47;
    this.arms.pose('L', handL); this.arms.pose('R', handR);
    if (this.nade.visible) { this.nade.position.set(-0.004, -0.047, -0.098).applyQuaternion(handL.q).add(handL.p); this.nade.quaternion.copy(handL.q).multiply(q0.setFromAxisAngle(tmp.set(0, 0, 1), 1.4)); }

    this.holder.visible = !(u.scope && ads > 0.85) && !o.hidden;
    this.stepFx(dt, g);
    if (o.yaw !== undefined) { this.yaw = o.yaw; this.pitch = o.pitch || 0; }
  }

  /** Follow a list of keys [time, grip, part?, dx, dy, dz]: the hand travels between grips, riding on the part it holds. */
  hand(side, keys, t, g, out) {
    const G = g.userData.grips, low = G[side + 'ads'], base = low && this.aim > 0 ? gAim.copy(G[side]).mix(low, this.aim) : G[side], rides = side === 'L' && g.userData.parts.pump ? 'pump' : null, at = (k, o) => {
      o.copy(k && k[1] !== side && G[k[1]] || base);
      const ride = k?.[2] || (!k || k[1] === side ? rides : null), n = ride && g.userData.parts[ride];
      if (n) { tmp.copy(n.userData.home).negate().add(o.p).applyQuaternion(n.quaternion).add(n.position); o.p.copy(tmp); o.q.premultiply(n.quaternion); }
      if (k && k.length > 3) o.p.add(tmp.set(k[3], k[4], k[5]));
      return o;
    };
    if (!keys) at(null, out);
    else {
      let i = 0;
      while (i < keys.length - 1 && keys[i + 1][0] <= t) i++;
      const k0 = keys[i], k1 = keys[Math.min(i + 1, keys.length - 1)], k = k0 === k1 ? 0 : clamp((t - k0[0]) / (k1[0] - k0[0]), 0, 1);
      at(k0, out);
      if (k > 0) {
        const s = ease(k), far = k0[1] !== k1[1];
        at(k1, gB); out.mix(gB, s, far ? ease(clamp((k - 0.45) / 0.55, 0, 1)) : s);
        if (far) { const op = Math.sin(Math.PI * clamp(k / 0.85, 0, 1)) * 0.8, open = this.fist[side + 'open'].f; for (let q = 0; q < 15; q++) out.f[q].slerp(open[q], op); }
      }
    }
    out.p.applyMatrix4(g.matrix); out.q.premultiply(g.quaternion);
  }

  /** Left hand: down to the belt, back past the ear, over and away. */
  throwing(t, out) {
    track(TOSS, t, n6);
    gA.copy(out); gA.p.set(n6[0], n6[1], n6[2]); gA.q.setFromEuler(e0.set(n6[3], n6[4], n6[5], 'YXZ'));
    const k = ease(clamp(t / 0.16, 0, 1)) * (1 - ease(clamp((t - 0.72) / 0.28, 0, 1))), src = t > 0.46 ? this.fist.Lopen : this.fist.Lball;
    for (let i = 0; i < 15; i++) gA.f[i].copy(src.f[i]);
    out.mix(gA, k);
  }

  render(renderer, aspect) {
    if (this.camera.aspect !== aspect) { this.camera.aspect = aspect; this.camera.updateProjectionMatrix(); }
    const s = this.scene;
    if (this.given) { s.environment = this.given.texture; s.environmentIntensity = this.given.intensity * (this.night ? 0.5 : 0.8); } else {
      const k = this.night ? 'night' : 'day';
      s.environment = this.env[k] ||= skyMap(renderer, this.night); s.environmentIntensity = 1;
    }
    if (this.yaw !== undefined) {
      s.environmentRotation.set(-this.pitch, -this.yaw, 0, 'XYZ');
      if (this.sunDir) { q1.setFromEuler(e0.set(this.pitch, this.yaw, 0, 'YXZ')).invert(); tmp2.copy(this.sunDir).applyQuaternion(q1); this.sun.position.copy(this.sun.target.position).addScaledVector(tmp2, 1.2); }
    }
    renderer.clearDepth();
    renderer.render(s, this.camera);
  }
}
const TOSS = [[0, -0.16, -0.3, -0.38, 0.3, -0.4, 0.4], [0.2, -0.2, -0.36, -0.2, 0.6, -0.5, 0.8], [0.34, -0.24, -0.02, -0.16, 1.9, -0.2, 0.5], [0.47, -0.1, 0.07, -0.5, 0.7, -0.15, 0.2], [0.62, -0.03, -0.12, -0.56, -0.35, -0.1, 0.1], [1, -0.14, -0.3, -0.4, 0.1, -0.4, 0.4]];

/** The star seen end-on; fx.js uses it for other people's shots. */
export function flashTexture() {
  const c = document.createElement('canvas'), N = 256;
  c.width = c.height = N;
  const g = c.getContext('2d'), rnd = ((s) => () => (s = (s * 16807) % 2147483647) / 2147483647)(77);
  g.translate(N / 2, N / 2); g.globalCompositeOperation = 'lighter';
  const glow = (r, stops) => { const q = g.createRadialGradient(0, 0, 0, 0, 0, r); stops.forEach(([a, s]) => q.addColorStop(a, s)); g.fillStyle = q; g.fillRect(-r, -r, 2 * r, 2 * r); };
  glow(N / 2, [[0, 'rgba(255,150,50,.5)'], [0.35, 'rgba(255,110,25,.16)'], [1, 'rgba(255,90,10,0)']]);
  for (let i = 0; i < 26; i++) {      // ragged tongues of burning gas, longer on five of the spokes
    const long = i % 5 === 0, a = (i / 26) * 6.283 + (rnd() - 0.5) * 0.3, L = (long ? 0.36 + rnd() * 0.13 : 0.14 + rnd() * 0.16) * N, w = (0.03 + rnd() * 0.05) * N;
    g.save(); g.rotate(a);
    const q = g.createLinearGradient(0, 0, L, 0); q.addColorStop(0, 'rgba(255,236,190,.65)'); q.addColorStop(0.45, 'rgba(255,176,82,.34)'); q.addColorStop(1, 'rgba(255,96,20,0)'); g.fillStyle = q;
    g.beginPath(); g.moveTo(0, -w * 0.4); g.bezierCurveTo(L * 0.3, -w, L * 0.6, -w * 0.35, L, (rnd() - 0.5) * w); g.bezierCurveTo(L * 0.6, w * 0.5, L * 0.3, w * 0.9, 0, w * 0.4); g.fill(); g.restore();
  }
  glow(N * 0.2, [[0, 'rgba(255,252,240,1)'], [0.4, 'rgba(255,226,160,.75)'], [1, 'rgba(255,150,50,0)']]);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
