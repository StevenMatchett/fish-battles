// Your own hands and gun, drawn in a second pass so they never poke through walls.
import * as THREE from 'three';
import { bx, rod, ball, merge } from './build.js';
import { makeGun } from './guns.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const HIP = V(0.17, -0.19, -0.36);

export class ViewModel {
  constructor() {
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(58, 1, 0.01, 10);
    this.hemi = new THREE.HemisphereLight(0xffffff, 0x887755, 2.2);
    this.sun = new THREE.DirectionalLight(0xfff0d0, 2);
    this.sun.position.set(-1, 2, 1);
    this.scene.add(this.hemi, this.sun);
    this.holder = new THREE.Group();
    this.scene.add(this.holder);
    this.flash = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.26), new THREE.MeshBasicMaterial({ map: flashTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.flash.visible = false;
    this.guns = {};
    this.key = '';
    this.kick = 0; this.flashT = 0; this.bob = 0; this.swayX = 0; this.swayY = 0; this.run = 0; this.low = 1; this.melee = 0; this.toss = 0;
    this.mat = new THREE.MeshLambertMaterial({ vertexColors: true });
    this.sleeve = 0x5d6b52;
  }

  setNight(on) { this.hemi.intensity = on ? 0.9 : 2.2; this.sun.intensity = on ? 0.6 : 2; }
  setSleeve(c) { if (c === this.sleeve) return; this.sleeve = c; for (const g of Object.values(this.guns)) this.holder.remove(g); this.guns = {}; this.key = ''; }

  select(key) {
    if (this.key === key) return;
    if (this.guns[this.key]) this.guns[this.key].visible = false;
    this.key = key;
    this.low = 1;
    if (!this.guns[key]) {
      const g = new THREE.Group(), gun = makeGun(key), f = gun.userData.fore, skin = 0xe3b088;
      const hands = merge([
        ball(0.035, 0.0, -0.04, 0.02, skin, 0.9, 1.2, 1), bx(0.018, 0.018, 0.05, -0.012, -0.012, -0.02, skin), rod(V(0.01, -0.06, 0.05), V(0.12, -0.24, 0.34), 0.036, this.sleeve, 0.052),
        ball(0.036, f[0] - 0.012, f[1] - 0.018, f[2], skin, 1, 0.9, 1.4), rod(V(f[0] - 0.03, f[1] - 0.045, f[2] + 0.04), V(-0.2, -0.26, f[2] + 0.42), 0.035, this.sleeve, 0.052),
      ]);
      g.add(gun, new THREE.Mesh(hands, this.mat));
      g.userData = gun.userData;
      this.guns[key] = g;
      this.holder.add(g);
    }
    this.guns[key].visible = true;
  }

  fire(k) { this.kick = Math.min(1.6, this.kick + k); this.flashT = 0.045; this.flash.rotation.z = Math.random() * 6; }

  update(dt, o) {
    const g = this.guns[this.key];
    if (!g) return;
    const u = g.userData, ads = o.ads;
    this.kick *= Math.exp(-dt * 13);
    this.low = Math.max(0, this.low - dt * 3.4);
    this.run += ((o.sprint ? 1 : 0) - this.run) * Math.min(1, dt * 9);
    this.melee = Math.max(0, this.melee - dt * 3);
    this.toss = Math.max(0, this.toss - dt * 2.4);
    this.swayX += (Math.max(-0.05, Math.min(0.05, o.dx * 0.0011)) - this.swayX) * Math.min(1, dt * 9);
    this.swayY += (Math.max(-0.05, Math.min(0.05, o.dy * 0.0011)) - this.swayY) * Math.min(1, dt * 9);
    if (o.moving) this.bob += dt * (o.sprint ? 12.5 : 8.5);
    const amp = (o.moving ? 1 : 0.1) * (1 - ads * 0.9) * (o.sprint ? 2 : 1);
    const reload = o.reload > 0 ? Math.sin(Math.min(1, o.reload) * Math.PI) : 0;
    const e = ads * ads * (3 - 2 * ads);
    const p = g.position;
    p.set(HIP.x * (1 - e), HIP.y * (1 - e) - u.sight * e, HIP.z * (1 - e) - 0.36 * e);
    p.x += Math.cos(this.bob * 0.5) * 0.008 * amp + this.swayX * (1 - e * 0.8);
    p.y += Math.abs(Math.sin(this.bob * 0.5)) * -0.01 * amp - this.swayY * (1 - e * 0.8) - this.low * 0.3 - reload * 0.11 - this.run * 0.03 - Math.sin(this.toss * Math.PI) * 0.25;
    p.z += this.kick * 0.045 - Math.sin(this.melee * Math.PI) * 0.22;
    g.rotation.set(this.kick * 0.05 * (1 - e * 0.75) + this.low * -0.6 - reload * 0.35 - this.run * 0.22, (1 - e) * 0.03 + this.run * 0.75 + Math.sin(this.melee * Math.PI) * 0.5, reload * 0.5 + this.run * 0.15 + (o.lean || 0) * -0.05);
    this.flashT -= dt;
    this.flash.visible = this.flashT > 0;
    if (this.flash.visible) { if (this.flash.parent !== g) g.add(this.flash); this.flash.position.set(0, u.muzzleY, u.muzzle - 0.04); this.flash.scale.setScalar(0.7 + Math.random() * 0.6); }
    g.visible = !(u.scope && ads > 0.85) && !o.hidden;
  }

  render(renderer, aspect) {
    if (this.camera.aspect !== aspect) { this.camera.aspect = aspect; this.camera.updateProjectionMatrix(); }
    renderer.clearDepth();
    renderer.render(this.scene, this.camera);
  }
}

export function flashTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 1, 32, 32, 30);
  r.addColorStop(0, 'rgba(255,250,220,1)'); r.addColorStop(0.35, 'rgba(255,200,90,.75)'); r.addColorStop(1, 'rgba(255,120,20,0)');
  g.fillStyle = r;
  g.beginPath();
  for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2, q = i % 2 ? 12 : 31; g.lineTo(32 + Math.cos(a) * q, 32 + Math.sin(a) * q); }
  g.fill();
  return new THREE.CanvasTexture(c);
}
