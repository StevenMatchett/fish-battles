// Night Tide shop stalls (shown only in that mode).
import * as THREE from 'three';
import { SHOP } from '@shared/constants.js';
import { bx, cyl, merge } from './build.js';
import { makeGun } from './guns.js';

// ---------------------------------------------------------------- Night Tide stalls
export function makeStall(s) {
  const g = new THREE.Group();
  g.position.set(s.x, s.y, s.z);
  const wood = 0x6d4d2e, parts = [];
  if (s.key === 'ammo') parts.push(bx(0.9, 0.5, 0.55, 0, 0.25, 0, 0x55603c), bx(0.94, 0.08, 0.6, 0, 0.53, 0, 0x3e472b), bx(0.4, 0.25, 0.3, -0.1, 0.7, 0, 0xb58a3c));
  else if (s.key === 'vest') parts.push(cyl(0.05, 0.05, 1.3, 0, 0.65, 0, wood), bx(0.5, 0.04, 0.4, 0, 0.02, 0, wood), bx(0.5, 0.62, 0.28, 0, 1.15, 0, 0x8d7b52), bx(0.52, 0.06, 0.3, 0, 1.05, 0, 0x4c4128), bx(0.52, 0.06, 0.3, 0, 1.25, 0, 0x4c4128));
  else if (s.key === 'forge') parts.push(cyl(0.3, 0.36, 0.55, 0, 0.27, 0, wood), bx(0.7, 0.2, 0.26, 0, 0.7, 0, 0x3c4147), bx(0.3, 0.14, 0.2, 0, 0.56, 0, 0x3c4147), cyl(0.09, 0.02, 0.3, 0.45, 0.72, 0, 0x3c4147, 0, 0, Math.PI / 2));
  else if (s.key === 'bell') parts.push(cyl(0.02, 0.02, 5, 0, 2.6, 0, 0xc9b98a), cyl(0.05, 0.05, 0.4, 0, 0.9, 0, 0xa33b2b));
  else parts.push(bx(1.3, 0.08, 0.36, 0, 0.75, 0, wood), bx(0.08, 0.75, 0.3, -0.5, 0.37, 0, wood), bx(0.08, 0.75, 0.3, 0.5, 0.37, 0, wood));
  g.add(new THREE.Mesh(merge(parts), new THREE.MeshLambertMaterial({ vertexColors: true })));
  if (!['ammo', 'vest', 'forge', 'bell'].includes(s.key)) { const gun = makeGun(s.key); gun.rotation.set(0, Math.PI / 2, 0); gun.position.set(0.1, 0.88, 0); g.add(gun); }
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const x = c.getContext('2d');
  x.fillStyle = 'rgba(16,20,22,.8)'; x.beginPath(); x.arc(64, 64, 58, 0, 7); x.fill();
  x.strokeStyle = '#e8c15a'; x.lineWidth = 6; x.stroke();
  x.font = '64px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(SHOP[s.key].icon, 64, 70);
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), fog: false }));
  sp.scale.setScalar(0.42);
  sp.position.y = 2;
  g.add(sp);
  return g;
}

