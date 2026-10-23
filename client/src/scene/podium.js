// End-of-round podium scene (rendered with the main renderer while the end screen shows).
import * as THREE from 'three';
import { buildFish } from '../models.js';
import { makeHat } from './hats.js';

function numberTexture(n, color) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = color;
  g.fillRect(0, 0, 128, 128);
  g.fillStyle = 'rgba(255,255,255,0.9)';
  g.font = 'bold 84px "Baloo 2", "Trebuchet MS", sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(n), 64, 70);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function bgTexture() {
  const c = document.createElement('canvas');
  c.width = 4;
  c.height = 256;
  const g = c.getContext('2d');
  const gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, '#5fd0f0');
  gr.addColorStop(0.5, '#1f80b8');
  gr.addColorStop(1, '#0b3560');
  g.fillStyle = gr;
  g.fillRect(0, 0, 4, 256);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

const PLACES = [
  { x: 0, h: 2.6, color: '#ffcc33', n: 1 },
  { x: -3.3, h: 1.8, color: '#c9d4e0', n: 2 },
  { x: 3.3, h: 1.2, color: '#d9915a', n: 3 },
];

export class Podium {
  constructor() {
    this.scene = new THREE.Scene();
    this.scene.background = bgTexture();
    this.camera = new THREE.PerspectiveCamera(35, 1, 0.1, 100);
    this.scene.add(new THREE.HemisphereLight('#e8fbff', '#24506a', 2.0));
    const sun = new THREE.DirectionalLight('#fff2d8', 2.0);
    sun.position.set(3, 10, 8);
    this.scene.add(sun);
    const spot = new THREE.SpotLight('#fff6c0', 40, 30, 0.5, 0.6);
    spot.position.set(0, 12, 6);
    spot.target.position.set(0, 2, 0);
    this.scene.add(spot, spot.target);
    // floor
    const floor = new THREE.Mesh(new THREE.CircleGeometry(9, 40), new THREE.MeshStandardMaterial({ color: '#cdb995', roughness: 1 }));
    floor.rotation.x = -Math.PI / 2;
    this.scene.add(floor);
    this.blocks = PLACES.map((p) => {
      const mats = [];
      const side = new THREE.MeshStandardMaterial({ color: p.color, roughness: 0.4, metalness: 0.3 });
      const front = new THREE.MeshStandardMaterial({ map: numberTexture(p.n, p.color), roughness: 0.4, metalness: 0.2 });
      for (let i = 0; i < 6; i++) mats.push(i === 4 ? front : side);
      const m = new THREE.Mesh(new THREE.BoxGeometry(3, p.h, 2.4), mats);
      m.position.set(p.x, p.h / 2, 0);
      this.scene.add(m);
      return m;
    });
    this.fish = [];
    this.t = 0;
    this._v = new THREE.Vector3();
  }

  /** @param {{name:string,color:string,hat:string}[]} top up to 3 entries */
  setWinners(top) {
    for (const f of this.fish) this.scene.remove(f.root);
    this.fish = top.slice(0, 3).map((w, i) => {
      const f = buildFish('goldfish', w.color, false);
      const h = makeHat(w.hat);
      if (h) {
        h.scale.setScalar(0.85);
        h.rotation.z = 0.22;
        f.hatAnchor.add(h);
        f.hat = h;
      }
      const p = PLACES[i];
      f.root.position.set(p.x, p.h + 1.2, 0.2);
      f.inner.scale.setScalar(i === 0 ? 1.25 : 1.05);
      f.place = i;
      this.scene.add(f.root);
      return f;
    });
  }

  resize(w, h) {
    this.camera.aspect = w / h;
    this.camera.clearViewOffset();
    // fit ~11 units of width (podium + fish) and keep the podium in the upper-middle band
    const tanH = Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const d = Math.max(24, 6.5 / (tanH * this.camera.aspect));
    this.camera.position.set(0, 3.6, d);
    this.camera.lookAt(0, 2.75 - 0.12 * d * tanH, 0);
    this.camera.updateProjectionMatrix();
    this.w = w;
    this.h = h;
  }

  /** screen positions for name labels (CSS px) */
  labelPositions() {
    return this.fish.map((f) => {
      const v = this._v.set(f.root.position.x, f.root.position.y + 1.7, f.root.position.z).project(this.camera);
      return { x: (v.x * 0.5 + 0.5) * this.w, y: (-v.y * 0.5 + 0.5) * this.h };
    });
  }

  render(renderer, dt) {
    this.t += dt;
    const t = this.t;
    for (const f of this.fish) {
      const p = PLACES[f.place];
      const hop = f.place === 0 ? Math.abs(Math.sin(t * 3)) * 0.5 : Math.abs(Math.sin(t * 2.2 + f.place)) * 0.2;
      f.root.position.y = p.h + 1.2 + hop;
      f.inner.rotation.y = -0.6 + Math.sin(t * 0.8 + f.place) * 0.35;
      f.inner.rotation.z = Math.sin(t * 2 + f.place) * 0.08;
      f.tail.rotation.y = Math.sin(t * 9 + f.place) * 0.4;
      if (f.hat?.userData?.propeller) f.hat.userData.propeller.rotation.y += dt * 14;
    }
    renderer.render(this.scene, this.camera);
  }
}
