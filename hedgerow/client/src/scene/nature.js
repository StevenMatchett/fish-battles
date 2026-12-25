// Trees, ground cover and the canal's water.
import * as THREE from 'three';
import { decor, BOUNDS, WATER_Y } from '@shared/map.js';
import { ball, merge } from './build.js';

function waterTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d'), R = (a, b) => a + Math.random() * (b - a), S = 256;
  g.fillStyle = '#3f5d56'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 90; i++) { g.strokeStyle = `rgba(190,220,205,${R(0.05, 0.22)})`; g.lineWidth = R(1, 3); const x = R(0, S), y = R(0, S), w = R(10, 40); g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + w / 2, y + R(-6, 6), x + w, y); g.stroke(); }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Nature {
  constructor(scene) {
    this.map = waterTexture();
    this.map.repeat.set(24, 18);
    this.water = new THREE.Mesh(new THREE.PlaneGeometry(BOUNDS.x * 2 + 12, BOUNDS.z * 2 + 12).rotateX(-Math.PI / 2), new THREE.MeshPhongMaterial({ map: this.map, transparent: true, opacity: 0.86, shininess: 80, specular: 0x8899a0 }));
    this.water.position.y = WATER_Y;
    this.water.receiveShadow = true;
    const leaves = [];
    for (const d of decor) if (d.type === 'tree') for (const [x, y, z, r, q] of [[0, 4.2, 0, 1.7, 0x4d6b2f], [0.9, 3.7, 0.5, 1.15, 0x587836], [-0.9, 3.9, -0.4, 1.2, 0x446028], [0.1, 5.3, -0.2, 1.15, 0x638541]]) leaves.push(ball(r, d.x + x, y, d.z + z, q, 1, 0.82, 1));
    this.trees = new THREE.Mesh(merge(leaves), new THREE.MeshLambertMaterial({ vertexColors: true }));
    this.trees.castShadow = true;
    scene.add(this.water, this.trees);
  }
  setNight(on) { this.water.material.color.set(on ? 0x7fa89a : 0xffffff); }
  /** cam: THREE.Vector3 */
  update(dt, t, cam) { this.map.offset.set(t * 0.012, t * 0.02); }
}
