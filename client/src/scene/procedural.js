// Procedural three.js fallbacks for every model. Fish follow the model contract:
// face +X, centered at origin, body length ~2, material named "Body" (tinted),
// child node "Tail" with origin at the tail joint.
import * as THREE from 'three';

const matCache = new Map();
export function stdMat(name, color, opts = {}) {
  const key = name + '|' + color + '|' + JSON.stringify(opts);
  if (matCache.has(key)) return matCache.get(key);
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.0, ...opts });
  m.name = name;
  matCache.set(key, m);
  return m;
}

export function mesh(geo, mat, x = 0, y = 0, z = 0) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  return m;
}

function finShape(points) {
  const s = new THREE.Shape();
  s.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i += 2) {
    const c = points[i];
    const p = points[i + 1];
    s.quadraticCurveTo(c[0], c[1], p[0], p[1]);
  }
  return s;
}

export function finGeo(points, thick = 0.05) {
  const g = new THREE.ExtrudeGeometry(finShape(points), {
    depth: thick,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.02,
    bevelSegments: 1,
    curveSegments: 8,
  });
  g.translate(0, 0, -thick / 2);
  return g;
}

export function ellipsoid(rx, ry, rz, ws = 20, hs = 14) {
  const g = new THREE.SphereGeometry(1, ws, hs);
  g.scale(rx, ry, rz);
  return g;
}

export function addEyes(group, x, y, z, r = 0.2) {
  const white = stdMat('Eye', '#ffffff', { roughness: 0.25 });
  const black = stdMat('Pupil', '#141414', { roughness: 0.2 });
  const eg = new THREE.SphereGeometry(r, 14, 10);
  const pg = new THREE.SphereGeometry(r * 0.55, 10, 8);
  for (const s of [1, -1]) {
    group.add(mesh(eg, white, x, y, z * s));
    group.add(mesh(pg, black, x + r * 0.35, y + r * 0.08, (z + r * 0.62) * s));
  }
}

export function tailGroup(x) {
  const t = new THREE.Group();
  t.name = 'Tail';
  t.position.x = x;
  return t;
}

const BODY = () => stdMat('Body', '#ffffff', { roughness: 0.45 });
const FIN = () => stdMat('BodyFin', '#ffffff', { roughness: 0.5 });

function goldfish() {
  const g = new THREE.Group();
  g.add(mesh(ellipsoid(0.95, 0.7, 0.55), BODY(), 0.05, 0, 0));
  // cheeks / face bump
  g.add(mesh(ellipsoid(0.45, 0.45, 0.42), BODY(), 0.55, -0.05, 0));
  addEyes(g, 0.58, 0.2, 0.38, 0.21);
  g.add(mesh(ellipsoid(0.08, 0.06, 0.1), stdMat('Mouth', '#6b2020'), 0.98, -0.12, 0));
  // dorsal
  const d = mesh(finGeo([[0.25, 0.55], [0.05, 1.15], [-0.45, 0.95], [-0.3, 0.75], [-0.45, 0.45]], 0.05), FIN());
  g.add(d);
  // pectoral fins
  for (const s of [1, -1]) {
    const p = mesh(ellipsoid(0.28, 0.08, 0.16), FIN(), 0.15, -0.35, 0.45 * s);
    p.rotation.set(0.5 * s, 0.4 * s, -0.5);
    g.add(p);
  }
  // belly fins
  g.add(mesh(finGeo([[-0.1, -0.6], [-0.25, -0.95], [-0.45, -0.8], [-0.35, -0.65], [-0.3, -0.5]], 0.04), FIN()));
  const t = tailGroup(-0.78);
  t.add(mesh(finGeo([[0.1, 0], [-0.4, 0.65], [-1.0, 0.8], [-0.7, 0.25], [-0.78, 0], [-0.7, -0.25], [-1.0, -0.8], [-0.4, -0.65], [0.1, 0]], 0.05), FIN()));
  g.add(t);
  return g;
}

function guppy() {
  const g = new THREE.Group();
  g.add(mesh(ellipsoid(0.75, 0.42, 0.32), BODY(), 0.2, 0, 0));
  addEyes(g, 0.62, 0.12, 0.22, 0.15);
  g.add(mesh(finGeo([[0.2, 0.35], [0.0, 0.7], [-0.35, 0.6], [-0.2, 0.45], [-0.3, 0.3]], 0.04), FIN()));
  const t = tailGroup(-0.45);
  t.add(mesh(finGeo([[0.1, 0], [-0.3, 0.75], [-0.95, 0.65], [-0.55, 0], [-0.95, -0.65], [-0.3, -0.75], [0.1, 0]], 0.04), FIN()));
  g.add(t);
  return g;
}

function puffer() {
  const g = new THREE.Group();
  g.add(mesh(ellipsoid(0.85, 0.8, 0.75, 24, 18), BODY(), 0.05, 0, 0));
  g.add(mesh(ellipsoid(0.7, 0.5, 0.65), stdMat('Belly', '#fff4d6'), 0.1, -0.33, 0));
  addEyes(g, 0.55, 0.3, 0.45, 0.24);
  { const _r = mesh(new THREE.TorusGeometry(0.1, 0.04, 6, 12), stdMat('Mouth', '#6b2020'), 0.88, -0.1, 0); _r.rotation.y = Math.PI / 2; g.add(_r); }
  const spike = new THREE.ConeGeometry(0.06, 0.24, 5);
  const sm = stdMat('Spike', '#fff2c4');
  const n = 46;
  for (let i = 0; i < n; i++) {
    const yv = 1 - (i / (n - 1)) * 2;
    const r = Math.sqrt(1 - yv * yv);
    const th = i * 2.399963;
    const dir = new THREE.Vector3(Math.cos(th) * r, yv, Math.sin(th) * r);
    if (dir.x > 0.75) continue; // keep the face clear
    const m = mesh(spike, sm, 0.05 + dir.x * 0.85, dir.y * 0.8, dir.z * 0.75);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    g.add(m);
  }
  for (const s of [1, -1]) {
    const p = mesh(ellipsoid(0.2, 0.06, 0.14), FIN(), 0.15, -0.1, 0.78 * s);
    p.rotation.set(0.3 * s, 0.6 * s, 0);
    g.add(p);
  }
  const t = tailGroup(-0.78);
  t.add(mesh(finGeo([[0.05, 0], [-0.2, 0.4], [-0.5, 0.38], [-0.38, 0], [-0.5, -0.38], [-0.2, -0.4], [0.05, 0]], 0.05), FIN()));
  g.add(t);
  return g;
}

function swordfish() {
  const g = new THREE.Group();
  g.add(mesh(ellipsoid(0.85, 0.36, 0.28), BODY(), 0.0, 0, 0));
  g.add(mesh(ellipsoid(0.7, 0.18, 0.24), stdMat('Belly', '#e8f1f8'), 0.05, -0.17, 0));
  const sword = new THREE.ConeGeometry(0.07, 0.95, 8);
  sword.rotateZ(-Math.PI / 2);
  g.add(mesh(sword, stdMat('Sword', '#d9dee6', { metalness: 0.6, roughness: 0.25 }), 1.2, 0.02, 0));
  addEyes(g, 0.55, 0.1, 0.2, 0.13);
  g.add(mesh(finGeo([[0.35, 0.3], [0.1, 1.0], [-0.2, 0.95], [-0.05, 0.6], [-0.35, 0.3]], 0.04), FIN()));
  for (const s of [1, -1]) {
    const p = mesh(ellipsoid(0.3, 0.05, 0.1), FIN(), 0.2, -0.2, 0.28 * s);
    p.rotation.set(0.4 * s, 0.3 * s, -0.6);
    g.add(p);
  }
  const t = tailGroup(-0.78);
  t.add(mesh(ellipsoid(0.22, 0.12, 0.12), BODY(), -0.05, 0, 0));
  t.add(mesh(finGeo([[0, 0], [-0.2, 0.3], [-0.45, 0.75], [-0.3, 0.2], [-0.25, 0], [-0.3, -0.2], [-0.45, -0.75], [-0.2, -0.3], [0, 0]], 0.04), FIN()));
  g.add(t);
  return g;
}

function eel() {
  const g = new THREE.Group();
  const front = new THREE.CapsuleGeometry(0.24, 0.9, 6, 14);
  front.rotateZ(Math.PI / 2);
  g.add(mesh(front, BODY(), 0.45, 0, 0));
  addEyes(g, 0.85, 0.1, 0.16, 0.12);
  const glow = stdMat('Glow', '#fff35c', { emissive: '#ffe94a', emissiveIntensity: 0.9 });
  const spot = new THREE.SphereGeometry(0.075, 8, 6);
  for (let i = 0; i < 4; i++) g.add(mesh(spot, glow, 0.6 - i * 0.28, 0.2, 0));
  g.add(mesh(finGeo([[0.6, 0.18], [0.0, 0.42], [-0.15, 0.2]], 0.03), FIN()));
  const t = tailGroup(-0.05);
  const back = new THREE.CylinderGeometry(0.24, 0.08, 1.0, 14, 4);
  back.rotateZ(Math.PI / 2);
  t.add(mesh(back, BODY(), -0.5, 0, 0));
  t.add(mesh(new THREE.SphereGeometry(0.24, 14, 10), BODY(), 0, 0, 0));
  for (let i = 0; i < 3; i++) t.add(mesh(spot, glow, -0.2 - i * 0.28, 0.17 - i * 0.04, 0));
  t.add(mesh(finGeo([[-0.6, 0], [-0.95, 0.35], [-1.1, 0], [-0.95, -0.35], [-0.6, 0]], 0.03), FIN()));
  g.add(t);
  return g;
}

function shark() {
  const g = new THREE.Group();
  const body = ellipsoid(1.0, 0.42, 0.38, 24, 16);
  g.add(mesh(body, BODY(), 0, 0, 0));
  g.add(mesh(ellipsoid(0.85, 0.22, 0.32), stdMat('Belly', '#eef2f4'), 0.08, -0.18, 0));
  const eye = stdMat('Pupil', '#111111');
  for (const s of [1, -1]) g.add(mesh(new THREE.SphereGeometry(0.06, 8, 6), eye, 0.68, 0.1, 0.24 * s));
  // grin
  const tooth = new THREE.ConeGeometry(0.03, 0.08, 4);
  tooth.rotateZ(Math.PI);
  const tm = stdMat('Teeth', '#ffffff');
  for (let i = 0; i < 7; i++) {
    const a = (i / 6 - 0.5) * 1.6;
    g.add(mesh(tooth, tm, 0.78 + Math.cos(a) * 0.05, -0.12, Math.sin(a) * 0.18));
  }
  g.add(mesh(finGeo([[0.25, 0.35], [0.0, 0.85], [-0.25, 0.95], [-0.15, 0.6], [-0.3, 0.32]], 0.06), BODY()));
  for (const s of [1, -1]) {
    const p = mesh(finGeo([[0.2, 0], [0, -0.4], [-0.35, -0.55], [-0.2, -0.2], [-0.15, 0]], 0.04), BODY(), 0.25, -0.2, 0.28 * s);
    p.rotation.x = 0.7 * s;
    g.add(p);
  }
  const t = tailGroup(-0.9);
  t.add(mesh(ellipsoid(0.25, 0.14, 0.12), BODY(), -0.05, 0, 0));
  t.add(mesh(finGeo([[0, 0], [-0.2, 0.35], [-0.5, 0.85], [-0.35, 0.2], [-0.3, 0], [-0.35, -0.15], [-0.45, -0.5], [-0.2, -0.25], [0, 0]], 0.06), BODY()));
  g.add(t);
  return g;
}

export const PROCEDURAL_FISH = { goldfish, guppy, puffer, swordfish, eel, shark };

// ---------------------------------------------------------------- decorations
const stone = () => stdMat('Stone', '#9b97b8', { roughness: 0.9, flatShading: true });
const stoneDark = () => stdMat('StoneDark', '#6f6a94', { roughness: 0.9, flatShading: true });
const roofMat = () => stdMat('Roof', '#e0567a', { roughness: 0.7, flatShading: true });
const darkMat = () => stdMat('Dark', '#1d1b2e', { roughness: 1 });
const gold = () => stdMat('Gold', '#ffcc33', { metalness: 0.7, roughness: 0.3, emissive: '#4a3300', emissiveIntensity: 0.4 });
const wood = () => stdMat('Wood', '#8a5a33', { roughness: 0.85, flatShading: true });
const woodDark = () => stdMat('WoodDark', '#5c3a20', { roughness: 0.9, flatShading: true });

function castle() {
  const g = new THREE.Group();
  const W = 14;
  // main keep
  g.add(mesh(new THREE.BoxGeometry(8, 7, 6), stone(), 0, 3.5, 0));
  g.add(mesh(new THREE.BoxGeometry(3.2, 5, 3.2), stone(), 0, 9.5, 0));
  const merlon = new THREE.BoxGeometry(0.8, 0.8, 0.8);
  for (let i = 0; i < 5; i++) {
    g.add(mesh(merlon, stone(), -3.6 + i * 1.8, 7.4, 2.6));
    g.add(mesh(merlon, stone(), -3.6 + i * 1.8, 7.4, -2.6));
  }
  const cone = new THREE.ConeGeometry(2.3, 3.2, 8);
  g.add(mesh(cone, roofMat(), 0, 13.6, 0));
  // towers
  const tower = new THREE.CylinderGeometry(1.6, 1.8, 9.5, 10);
  const roof = new THREE.ConeGeometry(2.1, 3, 10);
  for (const [x, z] of [[-W / 2 + 1.5, 1.5], [W / 2 - 1.5, 1.5], [-W / 2 + 2.5, -2.0], [W / 2 - 2.5, -2.0]]) {
    g.add(mesh(tower, z > 0 ? stone() : stoneDark(), x, 4.75, z));
    g.add(mesh(roof, roofMat(), x, 11, z));
    g.add(mesh(new THREE.BoxGeometry(0.5, 1, 0.3), darkMat(), x, 7, z + 1.65));
  }
  // flag
  g.add(mesh(new THREE.CylinderGeometry(0.06, 0.06, 2), stdMat('Pole', '#ddd'), 0, 16, 0));
  const flag = mesh(new THREE.PlaneGeometry(1.2, 0.7), stdMat('Flag', '#ffd23f', { side: THREE.DoubleSide }), 0.6, 16.6, 0);
  g.add(flag);
  // door arch
  { const _r = mesh(new THREE.CylinderGeometry(1.4, 1.4, 0.4, 16, 1, false, 0, Math.PI), darkMat(), 0, 2.6, 3.0); _r.rotation.set(Math.PI / 2, 0, Math.PI / 2 * 0); g.add(_r); }
  g.add(mesh(new THREE.BoxGeometry(2.8, 2.6, 0.4), darkMat(), 0, 1.3, 3.0));
  for (const x of [-2.5, 2.5]) g.add(mesh(new THREE.BoxGeometry(0.8, 1.3, 0.3), darkMat(), x, 5, 3.05));
  return g;
}

function chest() {
  const g = new THREE.Group();
  g.add(mesh(new THREE.BoxGeometry(9, 4, 5.5), wood(), 0, 2, 0));
  const lid = new THREE.CylinderGeometry(2.75, 2.75, 9, 16, 1, false, 0, Math.PI);
  lid.rotateZ(Math.PI / 2);
  lid.rotateX(Math.PI / 2);
  const lidM = mesh(lid, woodDark(), 0, 4, 0);
  lidM.rotation.x = 0;
  const lidGroup = new THREE.Group();
  lidGroup.position.set(0, 4, -2.75);
  lidM.position.set(0, 0, 2.75);
  lidGroup.add(lidM);
  lidGroup.rotation.x = -0.45; // propped open
  g.add(lidGroup);
  for (const x of [-3.6, 0, 3.6]) g.add(mesh(new THREE.BoxGeometry(0.5, 4.1, 5.6), gold(), x, 2, 0));
  g.add(mesh(new THREE.BoxGeometry(1, 1.2, 0.4), gold(), 0, 3.4, 2.85));
  // treasure heap
  const coin = new THREE.CylinderGeometry(0.4, 0.4, 0.12, 12);
  for (let i = 0; i < 26; i++) {
    const c = mesh(coin, gold(), (Math.random() - 0.5) * 7, 4 + Math.random() * 1.2, (Math.random() - 0.5) * 3.5);
    c.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
    g.add(c);
  }
  g.add(mesh(new THREE.OctahedronGeometry(0.7), stdMat('Gem', '#ff4d6d', { emissive: '#ff2050', emissiveIntensity: 0.5, roughness: 0.2 }), 1.5, 5.2, 0.5));
  g.add(mesh(new THREE.OctahedronGeometry(0.55), stdMat('Gem2', '#2ec4f1', { emissive: '#1090ff', emissiveIntensity: 0.5, roughness: 0.2 }), -2, 5, 0));
  // spilled coins
  for (let i = 0; i < 10; i++) {
    const c = mesh(coin, gold(), (Math.random() - 0.5) * 12, 0.08, 2.5 + Math.random() * 2);
    g.add(c);
  }
  return g;
}

function pineapple() {
  const g = new THREE.Group();
  const body = new THREE.SphereGeometry(1, 24, 18);
  body.scale(4.8, 5.6, 4.8);
  body.translate(0, 5.2, 0);
  // diamond pattern via vertex colors
  const pos = body.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const c1 = new THREE.Color('#f5a623');
  const c2 = new THREE.Color('#c7781a');
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const a = Math.atan2(z, x);
    const v = Math.sin(a * 8 + y * 1.6) * Math.sin(a * 8 - y * 1.6);
    tmp.copy(c1).lerp(c2, v > 0.6 ? 1 : 0.15);
    colors.set([tmp.r, tmp.g, tmp.b], i * 3);
  }
  body.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.add(mesh(body, stdMat('Pineapple', '#ffffff', { vertexColors: true, roughness: 0.8 })));
  const leaf = new THREE.ConeGeometry(0.9, 5, 4);
  const lm = stdMat('Leaf', '#3aa845', { flatShading: true, roughness: 0.8 });
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const l = mesh(leaf, lm, Math.cos(a) * 0.8, 12.3, Math.sin(a) * 0.8);
    l.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5);
    g.add(l);
  }
  g.add(mesh(new THREE.ConeGeometry(0.8, 4, 4), lm, 0, 13.5, 0));
  // door + windows
  const door = new THREE.CylinderGeometry(1.1, 1.1, 0.5, 16);
  door.rotateX(Math.PI / 2);
  g.add(mesh(door, stdMat('Door', '#4a6fa5'), 0, 1.8, 4.6));
  g.add(mesh(new THREE.BoxGeometry(2.2, 1.8, 0.5), stdMat('Door', '#4a6fa5'), 0, 0.9, 4.6));
  const win = new THREE.TorusGeometry(0.75, 0.22, 8, 16);
  const wm = stdMat('WinFrame', '#4a6fa5');
  const glass = stdMat('WinGlass', '#bfefff', { emissive: '#7fd6ff', emissiveIntensity: 0.6 });
  for (const [x, y] of [[-2.3, 6.5], [2.0, 8.2]]) {
    const z = Math.sqrt(Math.max(0, 1 - (x / 4.8) ** 2 - ((y - 5.2) / 5.6) ** 2)) * 4.8;
    g.add(mesh(win, wm, x, y, z));
    g.add(mesh(new THREE.CircleGeometry(0.72, 16), glass, x, y, z - 0.05));
  }
  return g;
}

function helmet() {
  const g = new THREE.Group();
  const brass = stdMat('Brass', '#d4a94a', { metalness: 0.75, roughness: 0.3 });
  const copper = stdMat('Copper', '#b8733a', { metalness: 0.7, roughness: 0.35 });
  const dome = new THREE.SphereGeometry(4.6, 26, 18, 0, Math.PI * 2, 0, Math.PI * 0.62);
  g.add(mesh(dome, brass, 0, 3.6, 0));
  g.add(mesh(new THREE.CylinderGeometry(4.3, 5.4, 3.0, 26), copper, 0, 1.5, 0));
  { const _r = mesh(new THREE.TorusGeometry(4.3, 0.35, 8, 28), brass, 0, 3.0, 0); _r.rotation.x = Math.PI / 2; g.add(_r); }
  // portholes
  const ring = new THREE.TorusGeometry(1.5, 0.35, 10, 24);
  const glass = stdMat('Glass', '#9fe8ff', { emissive: '#3aa8d8', emissiveIntensity: 0.5, roughness: 0.1, metalness: 0.2 });
  g.add(mesh(ring, brass, 0, 5.4, 4.15));
  g.add(mesh(new THREE.CircleGeometry(1.45, 20), glass, 0, 5.4, 4.05));
  for (const s of [1, -1]) {
    const r = mesh(ring, brass, 3.8 * s, 5.0, 1.2);
    r.rotation.y = 1.25 * s;
    r.scale.setScalar(0.65);
    g.add(r);
  }
  // grill
  for (let i = -2; i <= 2; i++) g.add(mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.9), brass, i * 0.6, 5.4, 4.3));
  // bolts
  const bolt = new THREE.SphereGeometry(0.22, 8, 6);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    g.add(mesh(bolt, brass, Math.cos(a) * 4.9, 2.6, Math.sin(a) * 4.9));
  }
  // air hose
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(2, 8.0, -1),
    new THREE.Vector3(3.5, 9.5, -2),
    new THREE.Vector3(6, 9, -3),
    new THREE.Vector3(7.5, 4, -3),
    new THREE.Vector3(8.5, 0.3, -2),
  ]);
  g.add(mesh(new THREE.TubeGeometry(curve, 24, 0.35, 8), stdMat('Hose', '#3d3d48')));
  return g;
}

function ship() {
  const g = new THREE.Group();
  const shape = new THREE.Shape();
  shape.moveTo(-7.5, 3.5);
  shape.quadraticCurveTo(-7, 0, -4, 0);
  shape.lineTo(5, 0);
  shape.quadraticCurveTo(7.5, 0.5, 8.5, 4.5);
  shape.lineTo(-7.5, 4.0);
  const hull = new THREE.ExtrudeGeometry(shape, { depth: 5, bevelEnabled: true, bevelSize: 0.3, bevelThickness: 0.3, bevelSegments: 2 });
  hull.translate(0, 0, -2.5);
  const hm = mesh(hull, wood());
  const gg = new THREE.Group();
  gg.add(hm);
  // planks
  for (let i = 0; i < 4; i++) gg.add(mesh(new THREE.BoxGeometry(14.5, 0.12, 5.4), woodDark(), 0.5, 0.9 + i * 0.85, 0.1));
  // deck + cabin
  gg.add(mesh(new THREE.BoxGeometry(14.5, 0.3, 5), woodDark(), 0.3, 4.0, 0));
  gg.add(mesh(new THREE.BoxGeometry(3.5, 2.2, 4), wood(), -5, 5.2, 0));
  for (const x of [-2, 1, 4]) {
    const p = new THREE.CylinderGeometry(0.45, 0.45, 0.3, 14);
    p.rotateX(Math.PI / 2);
    gg.add(mesh(p, darkMat(), x, 2.4, 2.85));
  }
  // broken mast
  const mast = mesh(new THREE.CylinderGeometry(0.3, 0.38, 7.5, 8), woodDark(), 0.8, 7.5, 0);
  mast.rotation.z = -0.25;
  gg.add(mast);
  const sail = mesh(new THREE.PlaneGeometry(4, 3.2, 4, 4), stdMat('Sail', '#efe6cf', { side: THREE.DoubleSide, roughness: 1 }), 1.9, 8.2, 0.3);
  sail.rotation.z = -0.25;
  const sp = sail.geometry.attributes.position;
  for (let i = 0; i < sp.count; i++) sp.setZ(i, Math.sin(sp.getX(i) * 0.9) * 0.4 + (Math.random() - 0.5) * 0.2);
  sail.geometry.computeVertexNormals();
  gg.add(sail);
  // skull flag
  { const _r = mesh(new THREE.PlaneGeometry(1.4, 0.9), stdMat('Jolly', '#222222', { side: THREE.DoubleSide }), 2.6, 10.6, 0); _r.rotation.z = -0.25; gg.add(_r); }
  gg.rotation.z = 0.12;
  gg.rotation.y = 0.15;
  gg.position.y = -0.4;
  g.add(gg);
  return g;
}

function plant(kind = 'a') {
  const g = new THREE.Group();
  const conf = {
    a: { n: 5, h: [4, 7], w: 0.55, color: '#3fbf5a' },
    b: { n: 9, h: [2, 3.5], w: 0.35, color: '#78d64b' },
    c: { n: 3, h: [9, 14], w: 0.8, color: '#2e9e6b' },
  }[kind];
  const mat = stdMat('Plant_' + kind, conf.color, { side: THREE.DoubleSide, roughness: 0.8 });
  for (let i = 0; i < conf.n; i++) {
    const h = conf.h[0] + Math.random() * (conf.h[1] - conf.h[0]);
    const geo = new THREE.PlaneGeometry(conf.w, h, 1, 10);
    geo.translate(0, h / 2, 0);
    const p = geo.attributes.position;
    const bend = (Math.random() - 0.5) * 1.2;
    for (let j = 0; j < p.count; j++) {
      const y = p.getY(j);
      const tt = y / h;
      // taper to a point and curve
      p.setX(j, p.getX(j) * (1 - tt * 0.85) + bend * tt * tt * 2);
      p.setZ(j, Math.sin(tt * 3 + i) * 0.3);
    }
    geo.computeVertexNormals();
    const m = new THREE.Mesh(geo, mat);
    m.position.set((Math.random() - 0.5) * 1.6, 0, (Math.random() - 0.5) * 1.2);
    m.rotation.y = Math.random() * Math.PI;
    g.add(m);
  }
  return g;
}

function rock(kind = 'a') {
  const geo = new THREE.IcosahedronGeometry(1, 1);
  const p = geo.attributes.position;
  const seed = kind === 'a' ? 1.7 : 3.1;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    const n = 1 + 0.18 * Math.sin(x * 4.1 * seed + z * 2.3) * Math.cos(y * 3.3 + seed);
    p.setXYZ(i, x * n * 1.3, Math.max(y * n * 0.8, -0.2), z * n);
  }
  geo.computeVertexNormals();
  geo.translate(0, 0.2, 0);
  const g = new THREE.Group();
  g.add(new THREE.Mesh(geo, stdMat('Rock_' + kind, kind === 'a' ? '#8a8f9e' : '#7d6f66', { flatShading: true, roughness: 0.95 })));
  return g;
}

function coral() {
  const g = new THREE.Group();
  const m = stdMat('Coral', '#ff7f7f', { roughness: 0.7 });
  const tip = stdMat('CoralTip', '#ffc2d1', { roughness: 0.6 });
  function branch(parent, len, r, depth) {
    const geo = new THREE.CylinderGeometry(r * 0.7, r, len, 7);
    geo.translate(0, len / 2, 0);
    const b = new THREE.Mesh(geo, m);
    parent.add(b);
    if (depth <= 0) {
      const t = new THREE.Mesh(new THREE.SphereGeometry(r * 0.9, 8, 6), tip);
      t.position.y = len;
      b.add(t);
      return;
    }
    for (let i = 0; i < 2; i++) {
      const c = new THREE.Group();
      c.position.y = len;
      c.rotation.set((Math.random() - 0.5) * 0.6, Math.random() * 3, (i ? 1 : -1) * (0.4 + Math.random() * 0.3));
      b.add(c);
      branch(c, len * 0.75, r * 0.7, depth - 1);
    }
  }
  branch(g, 1.6, 0.35, 3);
  return g;
}

function bubbler() {
  const g = new THREE.Group();
  g.add(mesh(new THREE.CylinderGeometry(0.9, 1.1, 0.7, 14), stdMat('BubblerBase', '#5b6b7a', { metalness: 0.5, roughness: 0.4 }), 0, 0.35, 0));
  g.add(mesh(new THREE.CylinderGeometry(0.55, 0.7, 0.5, 14), stdMat('BubblerStone', '#d8dde3', { roughness: 0.9 }), 0, 0.9, 0));
  const chestG = mesh(new THREE.BoxGeometry(1.6, 0.25, 0.25), stdMat('Hose', '#3d3d48'), -1.4, 0.15, 0);
  g.add(chestG);
  return g;
}

function hand() {
  const g = new THREE.Group();
  const skin = stdMat('Skin', '#f2c4a0', { roughness: 0.7 });
  const palm = mesh(ellipsoid(1.6, 0.7, 1.4), skin, 0, 0, 0);
  g.add(palm);
  const finger = new THREE.CapsuleGeometry(0.32, 1.2, 4, 10);
  for (let i = 0; i < 4; i++) {
    const f = new THREE.Group();
    f.position.set(1.3, -0.1, -0.9 + i * 0.6);
    const fm = mesh(finger, skin, 0.5, -0.5, 0);
    fm.rotation.z = 0.9;
    f.add(fm);
    f.rotation.z = -0.6 - i * 0.05;
    g.add(f);
  }
  const thumb = mesh(finger, skin, 0.9, -0.9, 1.2);
  thumb.rotation.set(0.6, 0, 1.6);
  g.add(thumb);
  const sleeve = new THREE.CylinderGeometry(1.2, 1.3, 6, 14);
  sleeve.rotateZ(Math.PI / 2 - 0.6);
  g.add(mesh(sleeve, stdMat('Sleeve', '#4361ee', { roughness: 0.9 }), -3.4, 2.4, 0));
  // pinch of food
  g.add(mesh(new THREE.SphereGeometry(0.35, 6, 5), stdMat('Pinch', '#c97b2a'), 1.5, -1.1, 0.3));
  return g;
}

function paw() {
  // Unit-sized paw (width ~1), pointing down. Scaled by the effect to CAT.width.
  const g = new THREE.Group();
  const fur = stdMat('Fur', '#f0a04b', { roughness: 0.95 });
  const stripe = stdMat('FurStripe', '#c76d1f', { roughness: 0.95 });
  const pad = stdMat('Pad', '#ff9fb8', { roughness: 0.6 });
  const claw = stdMat('Claw', '#ffffff', { roughness: 0.3 });
  g.add(mesh(ellipsoid(0.5, 0.36, 0.42), fur, 0, 0, 0));
  const arm = new THREE.CylinderGeometry(0.4, 0.44, 3.2, 16);
  g.add(mesh(arm, fur, 0, 1.6, 0));
  for (let i = 0; i < 4; i++) { const _r = mesh(new THREE.TorusGeometry(0.42, 0.05, 6, 16), stripe, 0, 0.9 + i * 0.55, 0); _r.rotation.x = Math.PI / 2; g.add(_r); }
  g.add(mesh(ellipsoid(0.24, 0.12, 0.2), pad, 0, -0.3, 0.05));
  const bean = ellipsoid(0.1, 0.07, 0.1);
  for (let i = 0; i < 4; i++) {
    const x = -0.3 + i * 0.2;
    g.add(mesh(ellipsoid(0.14, 0.14, 0.14), fur, x, -0.22, 0.25 - Math.abs(x) * 0.2));
    g.add(mesh(bean, pad, x, -0.34, 0.28 - Math.abs(x) * 0.2));
    const c = mesh(new THREE.ConeGeometry(0.04, 0.2, 6), claw, x, -0.45, 0.32 - Math.abs(x) * 0.2);
    c.rotation.x = Math.PI;
    g.add(c);
  }
  return g;
}

export const PROCEDURAL_PROPS = {
  castle,
  chest,
  pineapple,
  helmet,
  ship,
  plant_a: () => plant('a'),
  plant_b: () => plant('b'),
  plant_c: () => plant('c'),
  rock_a: () => rock('a'),
  rock_b: () => rock('b'),
  coral_a: coral,
  bubbler,
  hand,
  paw,
};
