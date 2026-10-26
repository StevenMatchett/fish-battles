// Procedural fallbacks for the co-op models (player pleco, enemies, tank items).
// Same contract as the GLBs: creatures face +X (crab faces the camera), named animated
// nodes (Tail, ClawL/ClawR, Tentacles, Tentacle0..7, Strand0..), "Glow" emissive materials.
import * as THREE from 'three';
import { stdMat, mesh, finGeo, ellipsoid, addEyes, tailGroup } from './procedural.js';

const BODY = () => stdMat('Body', '#ffffff', { roughness: 0.45 });
const FIN = () => stdMat('BodyFin', '#ffffff', { roughness: 0.5 });
const glowMat = (c) => stdMat('Glow', c, { emissive: c, emissiveIntensity: 1.6 });

function brows(g, x, y, z, r = 0.2) {
  const m = stdMat('Brow', '#1d1b2e');
  for (const s of [1, -1]) {
    const b = mesh(new THREE.BoxGeometry(r * 1.6, r * 0.35, r * 0.4), m, x, y + r * 1.0, z * s + r * 0.2 * s);
    b.rotation.z = -0.45;
    g.add(b);
  }
}

function pleco() {
  const g = new THREE.Group();
  g.add(mesh(ellipsoid(0.95, 0.42, 0.5), BODY(), 0, 0, 0));
  g.add(mesh(ellipsoid(0.5, 0.42, 0.45), BODY(), 0.55, -0.02, 0));
  const plate = stdMat('Plate', '#c9b48c', { roughness: 0.6 });
  for (let i = 0; i < 5; i++) g.add(mesh(ellipsoid(0.12, 0.1, 0.3), plate, 0.35 - i * 0.22, 0.38 - i * 0.02, 0));
  g.add(mesh(finGeo([[0.3, 0.35], [0.2, 1.1], [-0.2, 1.0], [-0.4, 0.6], [-0.5, 0.35]], 0.05), FIN()));
  addEyes(g, 0.62, 0.25, 0.28, 0.17);
  g.add(mesh(ellipsoid(0.12, 0.08, 0.2), stdMat('Mouth', '#ff9aa8'), 0.98, -0.25, 0));
  const t = tailGroup(-0.8);
  t.add(mesh(finGeo([[0.1, 0], [-0.3, 0.5], [-0.6, 0.55], [-0.5, 0], [-0.6, -0.5], [-0.3, -0.5], [0.1, 0]], 0.05), FIN()));
  g.add(t);
  return g;
}

function piranha() {
  const g = new THREE.Group();
  const silver = stdMat('Silver', '#8f9aa6', { roughness: 0.35, metalness: 0.3 });
  const red = stdMat('Red', '#e0252d');
  g.add(mesh(ellipsoid(0.85, 0.7, 0.42), silver, 0, 0.05, 0));
  g.add(mesh(ellipsoid(0.7, 0.4, 0.38), red, 0.1, -0.3, 0));
  addEyes(g, 0.55, 0.25, 0.3, 0.16);
  brows(g, 0.55, 0.25, 0.3, 0.16);
  const tooth = new THREE.ConeGeometry(0.05, 0.14, 4);
  const tm = stdMat('Teeth', '#ffffff');
  for (let i = 0; i < 5; i++) {
    const m = mesh(tooth, tm, 0.75 + i * 0.03, -0.15, -0.2 + i * 0.1);
    m.rotation.z = Math.PI;
    g.add(m);
  }
  g.add(mesh(finGeo([[0.2, 0.6], [0, 1.0], [-0.4, 0.75], [-0.3, 0.55]], 0.05), stdMat('SilverDark', '#4f5a66')));
  const t = tailGroup(-0.75);
  t.add(mesh(finGeo([[0.1, 0], [-0.3, 0.55], [-0.55, 0.5], [-0.4, 0], [-0.55, -0.5], [-0.3, -0.55], [0.1, 0]], 0.05), red));
  g.add(t);
  return g;
}

function algae() {
  const g = new THREE.Group();
  const slime = stdMat('Slime', '#5fae3a', { roughness: 0.35 });
  const dark = stdMat('SlimeDark', '#2f6b25', { roughness: 0.5 });
  const body = new THREE.IcosahedronGeometry(1, 2);
  const p = body.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = 1 + 0.15 * Math.sin(x * 5 + y * 3) * Math.cos(z * 4);
    p.setXYZ(i, x * n * 0.95, y * n * 0.8, z * n * 0.7);
  }
  body.computeVertexNormals();
  g.add(mesh(body, slime));
  for (let i = 0; i < 6; i++) g.add(mesh(new THREE.SphereGeometry(0.16, 8, 6), dark, Math.cos(i) * 0.7, Math.sin(i * 2) * 0.5, 0.45));
  addEyes(g, 0.5, 0.3, 0.35, 0.2);
  brows(g, 0.5, 0.3, 0.35, 0.2);
  const t = tailGroup(-0.8);
  t.add(mesh(ellipsoid(0.35, 0.2, 0.2), dark, -0.2, -0.1, 0));
  g.add(t);
  return g;
}

function crab() {
  // faces the camera (+Z), claws along ±X
  const g = new THREE.Group();
  const shell = stdMat('Shell', '#e2502e', { roughness: 0.5 });
  const light = stdMat('ShellLight', '#ff8a5c', { roughness: 0.5 });
  g.add(mesh(ellipsoid(0.75, 0.42, 0.55), shell, 0, 0, 0));
  g.add(mesh(ellipsoid(0.6, 0.2, 0.45), light, 0, -0.2, 0.05));
  const white = stdMat('Eye', '#ffffff');
  const black = stdMat('Pupil', '#141414');
  for (const s of [1, -1]) {
    g.add(mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.35), shell, 0.22 * s, 0.5, 0.25));
    g.add(mesh(new THREE.SphereGeometry(0.13, 10, 8), white, 0.22 * s, 0.7, 0.28));
    g.add(mesh(new THREE.SphereGeometry(0.07, 8, 6), black, 0.22 * s, 0.7, 0.4));
    for (let i = 0; i < 3; i++) {
      const leg = mesh(new THREE.CylinderGeometry(0.05, 0.03, 0.7), shell, (0.55 + i * 0.1) * s, -0.4, -0.2 + i * 0.2);
      leg.rotation.z = 0.6 * s;
      g.add(leg);
    }
  }
  for (const [name, s] of [['ClawL', -1], ['ClawR', 1]]) {
    const c = new THREE.Group();
    c.name = name;
    c.position.set(0.85 * s, -0.1, 0.25);
    c.add(mesh(ellipsoid(0.32, 0.22, 0.2), shell, 0.2 * s, 0.15, 0));
    const pincer = mesh(new THREE.ConeGeometry(0.1, 0.4, 6), light, 0.3 * s, 0.45, 0);
    pincer.rotation.z = -0.4 * s;
    c.add(pincer);
    g.add(c);
  }
  return g;
}

function jelly() {
  const g = new THREE.Group();
  const bell = stdMat('Bell', '#f26fc2', { roughness: 0.2, transparent: true, opacity: 0.8 });
  const dome = new THREE.SphereGeometry(0.9, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2);
  dome.scale(1, 0.85, 1);
  g.add(mesh(dome, bell, 0, 0.1, 0));
  g.add(mesh(new THREE.SphereGeometry(0.5, 12, 8), stdMat('BellInner', '#b04be0', { transparent: true, opacity: 0.8 }), 0, 0.3, 0));
  const white = stdMat('Eye', '#ffffff');
  const black = stdMat('Pupil', '#141414');
  for (const s of [1, -1]) {
    g.add(mesh(new THREE.SphereGeometry(0.14, 10, 8), white, 0.25 * s, 0.4, 0.78));
    g.add(mesh(new THREE.SphereGeometry(0.07, 8, 6), black, 0.25 * s, 0.4, 0.9));
  }
  const tn = new THREE.Group();
  tn.name = 'Tentacles';
  tn.position.y = 0.15;
  const tm = stdMat('Tentacle', '#c46ae8', { transparent: true, opacity: 0.85 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(Math.cos(a) * 0.55, 0, Math.sin(a) * 0.55),
      new THREE.Vector3(Math.cos(a) * 0.6 + 0.1, -0.5, Math.sin(a) * 0.6),
      new THREE.Vector3(Math.cos(a) * 0.5 - 0.1, -1.0, Math.sin(a) * 0.5),
      new THREE.Vector3(Math.cos(a) * 0.55, -1.5, Math.sin(a) * 0.55),
    ]);
    tn.add(mesh(new THREE.TubeGeometry(curve, 12, 0.06, 5), tm));
  }
  g.add(tn);
  return g;
}

function angler() {
  const g = new THREE.Group();
  const navy = stdMat('Navy', '#2b3a67', { roughness: 0.5 });
  g.add(mesh(ellipsoid(0.85, 0.72, 0.6), navy, 0, 0, 0));
  g.add(mesh(ellipsoid(0.4, 0.15, 0.45), stdMat('Mouth', '#5a1030'), 0.65, -0.2, 0));
  const tooth = new THREE.ConeGeometry(0.04, 0.18, 4);
  const tm = stdMat('Teeth', '#ffffff');
  for (let i = 0; i < 6; i++) g.add(mesh(tooth, tm, 0.8, -0.1, -0.3 + i * 0.12));
  addEyes(g, 0.45, 0.3, 0.45, 0.14);
  brows(g, 0.45, 0.3, 0.45, 0.14);
  const curve = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0.3, 0.65, 0), new THREE.Vector3(0.8, 1.5, 0), new THREE.Vector3(1.2, 0.9, 0));
  g.add(mesh(new THREE.TubeGeometry(curve, 10, 0.035, 5), navy));
  g.add(mesh(new THREE.SphereGeometry(0.17, 12, 8), glowMat('#d8ff3a'), 1.2, 0.85, 0));
  const t = tailGroup(-0.75);
  t.add(mesh(finGeo([[0.1, 0], [-0.3, 0.45], [-0.5, 0.4], [-0.4, 0], [-0.5, -0.4], [-0.3, -0.45], [0.1, 0]], 0.05), stdMat('NavyDark', '#1a2244')));
  g.add(t);
  return g;
}

function gulper() {
  const g = new THREE.Group();
  const sludge = stdMat('Sludge', '#6b6b3a', { roughness: 0.6 });
  const gunk = stdMat('Gunk', '#9bbf3a', { roughness: 0.3 });
  g.add(mesh(ellipsoid(0.9, 0.75, 0.65), sludge, 0, 0, 0));
  g.add(mesh(ellipsoid(0.35, 0.45, 0.5), stdMat('Mouth', '#3a1a10'), 0.75, -0.05, 0));
  for (let i = 0; i < 5; i++) g.add(mesh(new THREE.SphereGeometry(0.1 + (i % 2) * 0.05, 8, 6), gunk, 0.9 + i * 0.05, -0.4 - i * 0.12, (i - 2) * 0.1));
  addEyes(g, 0.35, 0.45, 0.45, 0.17);
  brows(g, 0.35, 0.45, 0.45, 0.17);
  const can = mesh(new THREE.CylinderGeometry(0.15, 0.15, 0.4, 10), stdMat('Can', '#c0392b', { metalness: 0.5 }), -0.2, 0.75, 0);
  can.rotation.z = 0.8;
  g.add(can);
  const t = tailGroup(-0.8);
  t.add(mesh(finGeo([[0.1, 0], [-0.3, 0.5], [-0.55, 0.45], [-0.4, 0], [-0.55, -0.45], [-0.3, -0.5], [0.1, 0]], 0.06), sludge));
  g.add(t);
  return g;
}

function octopus() {
  const g = new THREE.Group();
  const purple = stdMat('Purple', '#8e44ad', { roughness: 0.45 });
  const head = mesh(ellipsoid(0.75, 0.9, 0.7), purple, 0, 0.6, 0);
  g.add(head);
  const white = stdMat('Eye', '#ffffff');
  const black = stdMat('Pupil', '#141414');
  for (const s of [1, -1]) {
    g.add(mesh(new THREE.SphereGeometry(0.2, 12, 8), white, 0.55, 0.45, 0.3 * s));
    g.add(mesh(new THREE.SphereGeometry(0.1, 8, 6), black, 0.72, 0.45, 0.32 * s));
  }
  brows(g, 0.6, 0.45, 0.3, 0.2);
  const sucker = stdMat('Sucker', '#f5b7e8');
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2;
    const t = new THREE.Group();
    t.name = 'Tentacle' + k;
    t.position.set(Math.cos(a) * 0.55, -0.15, -Math.sin(a) * 0.55);
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(Math.cos(a) * 0.5, -0.5, -Math.sin(a) * 0.5),
      new THREE.Vector3(Math.cos(a) * 1.0, -0.8, -Math.sin(a) * 1.0),
      new THREE.Vector3(Math.cos(a) * 1.4, -0.6, -Math.sin(a) * 1.4),
    ]);
    t.add(mesh(new THREE.TubeGeometry(curve, 12, 0.16, 6), purple));
    for (let i = 1; i < 4; i++) {
      const p = curve.getPoint(i / 4);
      t.add(mesh(new THREE.SphereGeometry(0.07, 6, 4), sucker, p.x, p.y - 0.12, p.z));
    }
    g.add(t);
  }
  return g;
}

// ---------------------------------------------------------------- items (base at y=0)
function skull() {
  const g = new THREE.Group();
  const bone = stdMat('Bone', '#efe6d0', { roughness: 0.7 });
  g.add(mesh(ellipsoid(2.2, 2.0, 2.0), bone, 0, 2.5, 0));
  g.add(mesh(new THREE.BoxGeometry(2.4, 1.2, 1.8), bone, 0, 0.8, 0.6));
  const sock = stdMat('Socket', '#1a1420');
  const glow = glowMat('#7dffb0');
  for (const s of [1, -1]) {
    g.add(mesh(new THREE.SphereGeometry(0.6, 12, 8), sock, 0.8 * s, 2.6, 1.6));
    g.add(mesh(new THREE.SphereGeometry(0.28, 10, 8), glow, 0.8 * s, 2.6, 1.95));
  }
  g.add(mesh(new THREE.ConeGeometry(0.3, 0.5, 3), sock, 0, 1.8, 1.9));
  for (let i = 0; i < 4; i++) g.add(mesh(new THREE.BoxGeometry(0.35, 0.45, 0.2), stdMat('BoneDark', '#d4c8aa'), -0.6 + i * 0.4, 0.55, 1.5));
  return g;
}

function seaweed() {
  const g = new THREE.Group();
  const kelp = [stdMat('Kelp', '#2e9e4b', { side: THREE.DoubleSide }), stdMat('KelpLight', '#59c45a', { side: THREE.DoubleSide })];
  for (let i = 0; i < 11; i++) {
    const s = new THREE.Group();
    s.name = 'Strand' + i;
    s.position.set(-4 + i * 0.8 + (Math.random() - 0.5) * 0.4, 0, (Math.random() - 0.5) * 1.2);
    const h = 6 + Math.random() * 6;
    const geo = new THREE.PlaneGeometry(0.7, h, 1, 10);
    geo.translate(0, h / 2, 0);
    const p = geo.attributes.position;
    for (let j = 0; j < p.count; j++) {
      const y = p.getY(j);
      p.setX(j, p.getX(j) * (1 - (y / h) * 0.6) + Math.sin(y * 0.8 + i) * 0.3);
    }
    geo.computeVertexNormals();
    s.add(new THREE.Mesh(geo, kelp[i % 2]));
    g.add(s);
  }
  return g;
}

function snails() {
  const g = new THREE.Group();
  const cols = ['#e6a23c', '#d35d8a', '#5dade2'];
  for (let i = 0; i < 3; i++) {
    const s = new THREE.Group();
    s.position.set(-2 + i * 2, 0, (i - 1) * 0.6);
    s.add(mesh(ellipsoid(0.7, 0.25, 0.3), stdMat('Snailbody', '#d8c7a0'), 0, 0.25, 0));
    const shell = new THREE.TorusGeometry(0.35, 0.25, 8, 14);
    s.add(mesh(shell, stdMat('Shell' + i, cols[i]), -0.1, 0.75, 0));
    for (const z of [0.1, -0.1]) s.add(mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.4), stdMat('Snailbody', '#d8c7a0'), 0.55, 0.55, z));
    g.add(s);
  }
  return g;
}

function filter() {
  const g = new THREE.Group();
  const plastic = stdMat('Plastic', '#3d4a5c', { roughness: 0.5 });
  g.add(mesh(new THREE.BoxGeometry(3, 4.5, 2), plastic, 0, 2.25, 0));
  g.add(mesh(new THREE.BoxGeometry(3.3, 0.5, 2.3), stdMat('Lid', '#2a3340'), 0, 4.7, 0));
  for (let i = 0; i < 5; i++) g.add(mesh(new THREE.BoxGeometry(2.2, 0.15, 0.1), stdMat('Slot', '#11161d'), 0, 1 + i * 0.6, 1.02));
  g.add(mesh(new THREE.CylinderGeometry(0.3, 0.3, 3), plastic, 1.2, 6.2, 0));
  return g;
}

function heater() {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(0.6, 0.6, 7, 14), stdMat('Glass', '#bfe8ff', { transparent: true, opacity: 0.45, roughness: 0.1 }), 0, 4, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.35, 0.35, 6, 10), glowMat('#ff7a2a'), 0, 3.8, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.7, 0.7, 1, 14), stdMat('CapRed', '#c0392b'), 0, 7.8, 0));
  g.add(mesh(new THREE.BoxGeometry(2, 0.4, 1.2), stdMat('Stand', '#555'), 0, 0.2, 0));
  return g;
}

function feeder() {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(1.2, 1.2, 2, 16), stdMat('Drum', '#f0f0f0', { roughness: 0.4 }), 0, 1.5, 0));
  g.add(mesh(new THREE.CylinderGeometry(1.25, 1.25, 0.4, 16), stdMat('Cap', '#e74c3c'), 0, 2.6, 0));
  g.add(mesh(new THREE.BoxGeometry(1.4, 0.5, 1.4), stdMat('Base', '#555'), 0, 0.25, 0));
  for (let i = 0; i < 6; i++) g.add(mesh(new THREE.SphereGeometry(0.15, 6, 4), stdMat('PelletA', '#e0883a'), Math.cos(i) * 0.6, 1.2 + (i % 3) * 0.3, 1.1));
  return g;
}

function fireCoral() {
  const g = new THREE.Group();
  const fire = stdMat('Fire', '#ff5a1f', { roughness: 0.5, emissive: '#ff3a00', emissiveIntensity: 0.35 });
  const tip = stdMat('FireTip', '#ffd23f', { emissive: '#ffaa00', emissiveIntensity: 0.8 });
  g.add(mesh(new THREE.DodecahedronGeometry(1.2), stdMat('Rock', '#7d6f66', { flatShading: true }), 0, 0.4, 0));
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    const h = 2.5 + (i % 3) * 0.8;
    const b = mesh(new THREE.CylinderGeometry(0.15, 0.3, h, 6), fire, Math.cos(a) * 0.7, 0.8 + h / 2, Math.sin(a) * 0.5);
    b.rotation.z = Math.cos(a) * 0.35;
    b.rotation.x = Math.sin(a) * 0.3;
    g.add(b);
    const t = mesh(new THREE.SphereGeometry(0.25, 8, 6), tip, Math.cos(a) * (0.7 + h * 0.17), 0.8 + h * 0.95, Math.sin(a) * (0.5 + h * 0.14));
    g.add(t);
  }
  return g;
}

export const PROCEDURAL_CREATURES = { pleco, piranha, algae, crab, jelly, angler, gulper, octopus };
export const PROCEDURAL_ITEMS = { skull, seaweed, snails, filter, heater, feeder, coral: fireCoral };
