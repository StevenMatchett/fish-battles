// Procedural hats. Origin at the base of the hat, ~0.8 units wide.
import * as THREE from 'three';
import { stdMat } from './procedural.js';

function crown() {
  const g = new THREE.Group();
  const gold = stdMat('HatGold', '#ffd23f', { metalness: 0.75, roughness: 0.25, emissive: '#5a4000', emissiveIntensity: 0.35 });
  const band = new THREE.CylinderGeometry(0.36, 0.34, 0.24, 16, 1, true);
  band.translate(0, 0.12, 0);
  const bm = new THREE.Mesh(band, stdMat('HatGoldDS', '#ffd23f', { metalness: 0.75, roughness: 0.25, side: THREE.DoubleSide, emissive: '#5a4000', emissiveIntensity: 0.35 }));
  g.add(bm);
  const spike = new THREE.ConeGeometry(0.09, 0.26, 6);
  const ball = new THREE.SphereGeometry(0.05, 8, 6);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const s = new THREE.Mesh(spike, gold);
    s.position.set(Math.cos(a) * 0.33, 0.34, Math.sin(a) * 0.33);
    g.add(s);
    const b = new THREE.Mesh(ball, gold);
    b.position.set(Math.cos(a) * 0.33, 0.48, Math.sin(a) * 0.33);
    g.add(b);
  }
  const gemColors = ['#ff4d6d', '#2ec4f1', '#3ddc97'];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.5;
    const gm = new THREE.Mesh(new THREE.OctahedronGeometry(0.06), stdMat('Gem' + i, gemColors[i], { emissive: gemColors[i], emissiveIntensity: 0.4 }));
    gm.position.set(Math.cos(a) * 0.36, 0.12, Math.sin(a) * 0.36);
    g.add(gm);
  }
  return g;
}

function tophat() {
  const g = new THREE.Group();
  const black = stdMat('HatBlack', '#222230', { roughness: 0.6 });
  const brim = new THREE.CylinderGeometry(0.5, 0.5, 0.05, 20);
  brim.translate(0, 0.025, 0);
  g.add(new THREE.Mesh(brim, black));
  const crownG = new THREE.CylinderGeometry(0.3, 0.28, 0.6, 20);
  crownG.translate(0, 0.35, 0);
  g.add(new THREE.Mesh(crownG, black));
  const band = new THREE.CylinderGeometry(0.29, 0.29, 0.1, 20);
  band.translate(0, 0.12, 0);
  g.add(new THREE.Mesh(band, stdMat('HatRed', '#e0245e')));
  return g;
}

function party() {
  const g = new THREE.Group();
  const cone = new THREE.ConeGeometry(0.3, 0.8, 18, 6);
  cone.translate(0, 0.4, 0);
  // stripes via vertex colors
  const pos = cone.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const a = new THREE.Color('#ff4dc4');
  const b = new THREE.Color('#ffe14d');
  for (let i = 0; i < pos.count; i++) {
    const c = Math.floor((pos.getY(i) + Math.atan2(pos.getZ(i), pos.getX(i)) * 0.08) * 7) % 2 ? a : b;
    col.set([c.r, c.g, c.b], i * 3);
  }
  cone.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.add(new THREE.Mesh(cone, stdMat('HatParty', '#ffffff', { vertexColors: true, flatShading: true })));
  const pom = new THREE.Mesh(new THREE.IcosahedronGeometry(0.11, 1), stdMat('HatPom', '#4dd2ff'));
  pom.position.y = 0.82;
  g.add(pom);
  return g;
}

function pirate() {
  const g = new THREE.Group();
  const black = stdMat('HatPirate', '#1e1e28', { roughness: 0.7 });
  const shape = new THREE.Shape();
  shape.moveTo(-0.6, 0);
  shape.quadraticCurveTo(-0.4, 0.15, -0.3, 0.35);
  shape.quadraticCurveTo(0, 0.62, 0.3, 0.35);
  shape.quadraticCurveTo(0.4, 0.15, 0.6, 0);
  shape.quadraticCurveTo(0, 0.12, -0.6, 0);
  const geo = new THREE.ExtrudeGeometry(shape, { depth: 0.36, bevelEnabled: true, bevelSize: 0.04, bevelThickness: 0.05, bevelSegments: 2 });
  geo.translate(0, 0, -0.18);
  g.add(new THREE.Mesh(geo, black));
  const trim = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.04, 0.42), stdMat('HatTrim', '#ffd23f', { metalness: 0.6, roughness: 0.3 }));
  trim.position.y = 0.03;
  g.add(trim);
  const skull = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), stdMat('HatSkull', '#ffffff'));
  skull.position.set(0, 0.3, 0.24);
  skull.scale.set(1, 1, 0.5);
  g.add(skull);
  // crossbones
  for (const s of [1, -1]) {
    const bone = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.03, 0.02), stdMat('HatSkull', '#ffffff'));
    bone.position.set(0, 0.2, 0.25);
    bone.rotation.z = 0.6 * s;
    g.add(bone);
  }
  // align so the long axis runs along the fish (looks like a bicorne from the side)
  g.rotation.y = Math.PI / 2;
  const wrap = new THREE.Group();
  wrap.add(g);
  return wrap;
}

function propeller() {
  const g = new THREE.Group();
  const cap = new THREE.SphereGeometry(0.34, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2);
  const pos = cap.attributes.position;
  const col = new Float32Array(pos.count * 3);
  const cs = ['#ff4d6d', '#ffd23f', '#3ddc97', '#4361ee'].map((c) => new THREE.Color(c));
  for (let i = 0; i < pos.count; i++) {
    const q = Math.floor(((Math.atan2(pos.getZ(i), pos.getX(i)) + Math.PI) / (Math.PI * 2)) * 4) % 4;
    col.set([cs[q].r, cs[q].g, cs[q].b], i * 3);
  }
  cap.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.add(new THREE.Mesh(cap, stdMat('HatBeanie', '#ffffff', { vertexColors: true })));
  const visor = new THREE.CylinderGeometry(0.3, 0.3, 0.03, 16, 1, false, -0.9, 1.8);
  const vm = new THREE.Mesh(visor, stdMat('HatVisor', '#4361ee'));
  vm.position.set(0.18, 0.02, 0);
  g.add(vm);
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.18), stdMat('HatStick', '#dddddd'));
  stick.position.y = 0.42;
  g.add(stick);
  const prop = new THREE.Group();
  prop.name = 'Propeller';
  prop.position.y = 0.52;
  const blade = new THREE.BoxGeometry(0.62, 0.02, 0.1);
  for (let i = 0; i < 2; i++) {
    const b = new THREE.Mesh(blade, stdMat('HatBlade' + i, i ? '#ff4d6d' : '#2ec4f1'));
    b.rotation.y = i * Math.PI / 2;
    b.rotation.x = 0.25;
    prop.add(b);
  }
  g.add(prop);
  return g;
}

const BUILDERS = { crown, tophat, party, pirate, propeller };
const cache = new Map();

/** Returns a fresh hat instance (shared geometry) or null for 'none'. */
export function makeHat(name) {
  if (!BUILDERS[name]) return null;
  if (!cache.has(name)) cache.set(name, BUILDERS[name]());
  const h = cache.get(name).clone(true);
  h.userData.propeller = h.getObjectByName('Propeller') || null;
  return h;
}

export const HAT_LABELS = {
  none: 'No hat',
  crown: 'Crown',
  tophat: 'Top hat',
  party: 'Party hat',
  pirate: 'Pirate hat',
  propeller: 'Propeller cap',
};
