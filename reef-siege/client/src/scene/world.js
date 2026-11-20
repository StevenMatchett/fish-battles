// The 3D seabed: renderer, the first-person camera (or a slow orbit behind the menus), lights,
// the tile map (sand, trench paths with flowing current chevrons, decor), the Coral Heart,
// spawn caves, the water surface and light shafts above, caustics, drifting bubbles, the
// build-grid overlay and aiming at the ground.
import * as THREE from 'three';
import { MAP_W, MAP_H } from '@shared/constants.js';
import { buildMap, TILE, pathPos } from '@shared/rules.js';

/** Tile coords (x right, y down) -> world (x right, z toward camera). */
export const toWorld = (x, y, out = new THREE.Vector3()) => out.set(x - MAP_W / 2, 0, y - MAP_H / 2);

const rnd = (a, b) => a + Math.random() * (b - a);

function canvasTex(w, h, draw, repeat = false) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export class World {
  constructor(canvas) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color('#0d4a6b');
    this.scene.fog = new THREE.Fog('#0d4a6b', 5, 34);
    this.camera = new THREE.PerspectiveCamera(72, 1, 0.03, 120);
    this.camera.rotation.order = 'YXZ';
    this.scene.add(this.camera); // the first-person weapon hangs off it
    this.clock = 0;
    this.raycaster = new THREE.Raycaster();
    this.groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    this.mapGroup = new THREE.Group();
    this.scene.add(this.mapGroup);
    this.kelps = [];
    this.flow = null;

    const hemi = new THREE.HemisphereLight('#bff4ff', '#c9a86b', 1.5);
    this.scene.add(hemi);
    const sun = new THREE.DirectionalLight('#fff6dc', 2.2);
    sun.position.set(-8, 22, 10);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -16; sc.right = 16; sc.top = 12; sc.bottom = -12; sc.near = 1; sc.far = 60;
    sun.shadow.bias = -0.0005;
    this.scene.add(sun);

    this._seabed();
    this._caustics();
    this._bubbles();
    this._overlays();
    this._surface();
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  // ---------------------------------------------------------------- static scenery
  _seabed() {
    const tex = canvasTex(512, 512, (g, w, h) => {
      g.fillStyle = '#d8bf8a';
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 2500; i++) {
        g.fillStyle = `rgba(${Math.random() < 0.5 ? '255,240,200' : '150,120,70'},${rnd(0.05, 0.18)})`;
        g.beginPath();
        g.arc(Math.random() * w, Math.random() * h, rnd(1, 4), 0, Math.PI * 2);
        g.fill();
      }
      // ripples
      g.strokeStyle = 'rgba(255,245,210,0.12)';
      g.lineWidth = 3;
      for (let i = 0; i < 40; i++) {
        const y = Math.random() * h;
        g.beginPath();
        for (let x = 0; x <= w; x += 16) g.lineTo(x, y + Math.sin(x / 40 + i) * 6);
        g.stroke();
      }
    }, true);
    tex.repeat.set(10, 10);
    // well below the play area (with a raised rim around it): huge triangles a few cm under the
    // transparent map plane lose the depth test on some GPUs and blank half the map
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(120, 120, 24, 24), new THREE.MeshStandardMaterial({ map: tex, color: '#b9a780', roughness: 1 }));
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.4;
    ground.receiveShadow = true;
    this.scene.add(ground);
    // distant rock silhouettes around the play area so it feels like a reef basin
    const rockMat = new THREE.MeshStandardMaterial({ color: '#5d6e73', roughness: 1, flatShading: true });
    for (let i = 0; i < 46; i++) {
      const a = (i / 46) * Math.PI * 2;
      const rx = Math.cos(a) * rnd(17, 24), rz = Math.sin(a) * rnd(11, 17);
      const m = new THREE.Mesh(new THREE.DodecahedronGeometry(rnd(1.2, 3.2), 0), rockMat);
      m.position.set(rx, rnd(-0.6, 0.3), rz);
      m.scale.y = rnd(0.5, 1.2);
      m.rotation.set(Math.random(), Math.random() * 6, Math.random());
      this.scene.add(m);
    }
  }

  _caustics() {
    const tex = canvasTex(256, 256, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.strokeStyle = 'rgba(255,255,255,0.9)';
      g.lineCap = 'round';
      for (let i = 0; i < 60; i++) {
        g.lineWidth = rnd(1, 3.5);
        g.beginPath();
        const cx = Math.random() * w, cy = Math.random() * h, r = rnd(10, 30);
        for (let k = 0; k <= 7; k++) {
          const a = (k / 7) * Math.PI * 2;
          const rr = r * rnd(0.7, 1.3);
          const x = cx + Math.cos(a) * rr, y = cy + Math.sin(a) * rr;
          if (k === 0) g.moveTo(x, y); else g.lineTo(x, y);
        }
        g.stroke();
      }
    }, true);
    tex.colorSpace = THREE.NoColorSpace;
    this.causticTex = [tex, tex.clone()];
    this.causticTex[1].needsUpdate = true;
    this.causticTex[0].repeat.set(7, 4.5);
    this.causticTex[1].repeat.set(5, 3.3);
    for (let i = 0; i < 2; i++) {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(MAP_W + 8, MAP_H + 6), new THREE.MeshBasicMaterial({
        map: this.causticTex[i], transparent: true, opacity: 0.09, blending: THREE.AdditiveBlending, depthWrite: false, color: '#bff8ff',
      }));
      m.rotation.x = -Math.PI / 2;
      m.position.y = 0.03 + i * 0.005;
      m.renderOrder = 2;
      this.scene.add(m);
    }
  }

  _bubbles() {
    const n = 160;
    const geo = new THREE.BufferGeometry();
    const pos = new Float32Array(n * 3);
    this.bubbleSpeed = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = rnd(-16, 16);
      pos[i * 3 + 1] = rnd(0, 14);
      pos[i * 3 + 2] = rnd(-10, 10);
      this.bubbleSpeed[i] = rnd(0.6, 1.6);
    }
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const tex = canvasTex(32, 32, (g) => {
      g.strokeStyle = 'rgba(255,255,255,0.9)';
      g.lineWidth = 3;
      g.beginPath(); g.arc(16, 16, 12, 0, Math.PI * 2); g.stroke();
      g.fillStyle = 'rgba(255,255,255,0.8)';
      g.beginPath(); g.arc(11, 11, 3, 0, Math.PI * 2); g.fill();
    });
    this.bubbles = new THREE.Points(geo, new THREE.PointsMaterial({ map: tex, size: 0.22, transparent: true, opacity: 0.55, depthWrite: false }));
    this.scene.add(this.bubbles);
  }

  _surface() {
    const tex = canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#7fd8f0';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(255,255,255,0.55)';
      g.lineWidth = 3;
      for (let i = 0; i < 70; i++) {
        g.beginPath();
        const x = Math.random() * w, y = Math.random() * h, r = rnd(8, 26);
        g.ellipse(x, y, r, r * 0.6, Math.random() * 3, 0, Math.PI * 2);
        g.stroke();
      }
    }, true);
    tex.repeat.set(8, 8);
    this.surfaceTex = tex;
    const surface = new THREE.Mesh(new THREE.PlaneGeometry(140, 140), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.55, side: THREE.DoubleSide, fog: false, depthWrite: false }));
    surface.rotation.x = Math.PI / 2;
    surface.position.y = 9;
    this.scene.add(surface);
    // soft light shafts slanting down through the water
    const shaftMat = new THREE.MeshBasicMaterial({ color: '#dff8ff', transparent: true, opacity: 0.05, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });
    this.shafts = [];
    for (let i = 0; i < 14; i++) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.4, rnd(1.2, 2.2), 10, 10, 1, true), shaftMat);
      m.position.set(rnd(-14, 14), 4.5, rnd(-9, 9));
      m.rotation.z = 0.25;
      m.userData.phase = Math.random() * 6;
      this.scene.add(m);
      this.shafts.push(m);
    }
  }

  _overlays() {
    // hover tile + range ring + grid
    this.hover = new THREE.Mesh(new THREE.PlaneGeometry(0.94, 0.94), new THREE.MeshBasicMaterial({ color: '#3ddc97', transparent: true, opacity: 0.4, depthWrite: false }));
    this.hover.rotation.x = -Math.PI / 2;
    this.hover.position.y = 0.05;
    this.hover.visible = false;
    this.hover.renderOrder = 3;
    this.scene.add(this.hover);
    this.ring = new THREE.Mesh(new THREE.RingGeometry(0.96, 1, 64), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.75, depthWrite: false }));
    this.ringFill = new THREE.Mesh(new THREE.CircleGeometry(1, 64), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.1, depthWrite: false }));
    for (const m of [this.ring, this.ringFill]) {
      m.rotation.x = -Math.PI / 2;
      m.position.y = 0.06;
      m.visible = false;
      m.renderOrder = 3;
      this.scene.add(m);
    }
  }

  /** Build the meshes for a map (call again to switch maps). */
  setMap(key) {
    if (this.mapKey === key) return;
    this.mapKey = key;
    this.map = buildMap(key);
    for (const c of [...this.mapGroup.children]) this.mapGroup.remove(c);
    this.kelps = [];
    const map = this.map;
    const S = 64;
    // the tile map as one texture: sand tiles, trench paths
    const tex = canvasTex(map.w * S, map.h * S, (g) => {
      g.clearRect(0, 0, map.w * S, map.h * S);
      for (let y = 0; y < map.h; y++) {
        for (let x = 0; x < map.w; x++) {
          const t = map.grid[y * map.w + x];
          if (t === TILE.SAND || t === TILE.DECOR) {
            g.fillStyle = (x + y) % 2 ? 'rgba(255,240,205,0.16)' : 'rgba(255,240,205,0.06)';
            g.fillRect(x * S, y * S, S, S);
          }
        }
      }
      for (const p of map.paths) {
        const line = (w, color) => {
          g.strokeStyle = color;
          g.lineWidth = w;
          g.lineJoin = 'round';
          g.lineCap = 'round';
          g.beginPath();
          p.pts.forEach((pt, i) => (i ? g.lineTo(pt.x * S, pt.y * S) : g.moveTo(pt.x * S, pt.y * S)));
          g.stroke();
        };
        line(S * 1.0, '#7d6a48');
        line(S * 0.86, '#3d7f8c');
        line(S * 0.6, '#2f6f80');
      }
      // pebbles along the trench edges
      for (let i = 0; i < 900; i++) {
        const x = Math.random() * map.w, y = Math.random() * map.h;
        if (map.grid[Math.floor(y) * map.w + Math.floor(x)] !== TILE.PATH) continue;
        g.fillStyle = `rgba(${Math.random() < 0.5 ? '200,230,230' : '20,60,70'},0.25)`;
        g.beginPath();
        g.arc(x * S, y * S, rnd(2, 5), 0, Math.PI * 2);
        g.fill();
      }
    });
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(map.w, map.h, 12, 7), new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 1, depthWrite: false }));
    plane.rotation.x = -Math.PI / 2;
    plane.position.y = 0.01;
    plane.receiveShadow = true;
    this.mapGroup.add(plane);
    // a low sandy rim around the play area
    const rim = new THREE.Mesh(new THREE.BoxGeometry(map.w + 0.6, 0.4, map.h + 0.6, 12, 1, 8), new THREE.MeshStandardMaterial({ color: '#c2a56f', roughness: 1 }));
    rim.position.y = -0.24;
    rim.receiveShadow = true;
    this.mapGroup.add(rim);

    this._grid(map);
    this._flow(map);
    this._decor(map);
    this._heart(map);
    this._caves(map);
  }

  _grid(map) {
    const S = 64;
    const tex = canvasTex(map.w * S, map.h * S, (g) => {
      g.clearRect(0, 0, map.w * S, map.h * S);
      g.strokeStyle = 'rgba(255,255,255,0.35)';
      g.lineWidth = 2;
      for (let y = 0; y < map.h; y++) {
        for (let x = 0; x < map.w; x++) {
          if (map.grid[y * map.w + x] !== TILE.SAND) continue;
          g.strokeRect(x * S + 3, y * S + 3, S - 6, S - 6);
        }
      }
    });
    this.grid = new THREE.Mesh(new THREE.PlaneGeometry(map.w, map.h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
    this.grid.rotation.x = -Math.PI / 2;
    this.grid.position.y = 0.04;
    this.grid.visible = false;
    this.grid.renderOrder = 2;
    this.mapGroup.add(this.grid);
  }

  _flow(map) {
    // chevrons drifting along each path toward the Heart show which way enemies swim
    const shape = new THREE.Shape();
    shape.moveTo(-0.12, -0.16); shape.lineTo(0.1, 0); shape.lineTo(-0.12, 0.16); shape.lineTo(-0.04, 0);
    const geo = new THREE.ShapeGeometry(shape);
    geo.rotateX(-Math.PI / 2);
    const mat = new THREE.MeshBasicMaterial({ color: '#bff6ff', transparent: true, opacity: 0.35, depthWrite: false });
    const per = map.paths.map((p) => Math.floor(p.len / 1.6));
    const total = per.reduce((a, b) => a + b, 0);
    const mesh = new THREE.InstancedMesh(geo, mat, total);
    mesh.renderOrder = 2;
    this.flow = { mesh, per, paths: map.paths, tmp: new THREE.Object3D(), pp: { x: 0, y: 0, dir: 0 } };
    this.mapGroup.add(mesh);
  }

  _decor(map) {
    const rock = new THREE.MeshStandardMaterial({ color: '#7a8a8f', roughness: 0.9, flatShading: true });
    const corals = ['#ff6f91', '#ff9f43', '#c56cf0', '#ff5e57', '#ffd166'].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7 }));
    const kelpMat = new THREE.MeshStandardMaterial({ color: '#3f9b4a', roughness: 0.8, side: THREE.DoubleSide });
    for (const d of map.decor) {
      const g = new THREE.Group();
      toWorld(d.x + 0.5, d.y + 0.5, g.position);
      if (d.kind === 0) {
        for (let i = 0; i < 3; i++) {
          const m = new THREE.Mesh(new THREE.DodecahedronGeometry(rnd(0.18, 0.38), 0), rock);
          m.position.set(rnd(-0.25, 0.25), 0.1, rnd(-0.25, 0.25));
          m.scale.y = rnd(0.6, 1);
          m.rotation.set(Math.random(), Math.random() * 6, 0);
          m.castShadow = true;
          g.add(m);
        }
      } else if (d.kind === 1) {
        const mat = corals[Math.floor(Math.random() * corals.length)];
        for (let i = 0; i < 5; i++) {
          const h = rnd(0.3, 0.7);
          const m = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.07, h, 6), mat);
          m.position.set(rnd(-0.2, 0.2), h / 2, rnd(-0.2, 0.2));
          m.rotation.set(rnd(-0.5, 0.5), 0, rnd(-0.5, 0.5));
          m.castShadow = true;
          g.add(m);
          const tip = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), mat);
          tip.position.set(0, h / 2, 0);
          m.add(tip);
        }
      } else {
        for (let i = 0; i < 3; i++) {
          const h = rnd(0.9, 1.6);
          const geo = new THREE.PlaneGeometry(0.16, h, 1, 6);
          geo.translate(0, h / 2, 0);
          const m = new THREE.Mesh(geo, kelpMat);
          m.position.set(rnd(-0.25, 0.25), 0, rnd(-0.25, 0.25));
          m.rotation.y = Math.random() * Math.PI;
          m.castShadow = true;
          m.userData.phase = Math.random() * 6;
          g.add(m);
          this.kelps.push(m);
        }
      }
      this.mapGroup.add(g);
    }
  }

  _heart(map) {
    const g = new THREE.Group();
    toWorld(map.heart.x + 0.5, map.heart.y + 0.5, g.position);
    const shellMat = new THREE.MeshStandardMaterial({ color: '#ffd6e4', roughness: 0.5 });
    const bottom = new THREE.Mesh(new THREE.SphereGeometry(0.75, 20, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), shellMat);
    bottom.scale.y = 0.45;
    bottom.position.y = 0.3;
    bottom.castShadow = true;
    g.add(bottom);
    const top = new THREE.Mesh(new THREE.SphereGeometry(0.75, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), shellMat);
    top.scale.y = 0.45;
    top.position.set(0, 0.3, 0);
    const hinge = new THREE.Group();
    hinge.position.set(0, 0.3, -0.7);
    top.position.set(0, 0, 0.7);
    hinge.add(top);
    hinge.rotation.x = -0.9;
    g.add(hinge);
    this.heartPearl = new THREE.Mesh(new THREE.SphereGeometry(0.34, 24, 16), new THREE.MeshStandardMaterial({ color: '#ff7aa5', emissive: '#ff3d7f', emissiveIntensity: 0.9, roughness: 0.2 }));
    this.heartPearl.position.y = 0.55;
    g.add(this.heartPearl);
    this.heartLight = new THREE.PointLight('#ff6fa0', 6, 5, 1.5);
    this.heartLight.position.y = 1;
    g.add(this.heartLight);
    // coral crown around it
    const coral = new THREE.MeshStandardMaterial({ color: '#ff8fab', roughness: 0.6 });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const h = rnd(0.4, 0.9);
      const m = new THREE.Mesh(new THREE.ConeGeometry(0.08, h, 6), coral);
      m.position.set(Math.cos(a) * 0.95, h / 2, Math.sin(a) * 0.95);
      m.rotation.set(Math.sin(a) * 0.3, 0, -Math.cos(a) * 0.3);
      m.castShadow = true;
      g.add(m);
    }
    this.heartGroup = g;
    this.mapGroup.add(g);
  }

  _caves(map) {
    const mat = new THREE.MeshStandardMaterial({ color: '#4f5d63', roughness: 1, flatShading: true });
    const dark = new THREE.MeshBasicMaterial({ color: '#06131a' });
    for (const p of map.paths) {
      const a = p.pts[0], b = p.pts[1];
      const g = new THREE.Group();
      toWorld(a.x, a.y, g.position);
      g.rotation.y = -Math.atan2(b.y - a.y, b.x - a.x) + Math.PI / 2;
      const arch = new THREE.Mesh(new THREE.TorusGeometry(0.62, 0.28, 6, 10, Math.PI), mat);
      arch.position.z = -0.35;
      arch.castShadow = true;
      g.add(arch);
      const hole = new THREE.Mesh(new THREE.CircleGeometry(0.6, 16, 0, Math.PI), dark);
      hole.position.z = -0.4;
      g.add(hole);
      this.mapGroup.add(g);
    }
  }

  // ---------------------------------------------------------------- camera
  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** First-person view from tile coords (x, y) at eye height h, looking along yaw/pitch. */
  setView(x, y, h, yaw, pitch) {
    toWorld(x, y, this.camera.position).setY(h);
    this.camera.rotation.set(pitch, yaw + Math.PI, 0);
  }

  /** Slow cinematic orbit around the map (behind the join screen and lobby). */
  orbit(t) {
    const a = t * 0.05;
    this.camera.position.set(Math.sin(a) * 15, 7.5, Math.cos(a) * 11);
    this.camera.lookAt(0, 0, 0);
  }

  /** Where the crosshair hits the seabed (tile coords + distance), or null past maxDist. */
  aimGround(maxDist = 40) {
    this.raycaster.setFromCamera(new THREE.Vector2(0, 0), this.camera);
    const hit = new THREE.Vector3();
    if (!this.raycaster.ray.intersectPlane(this.groundPlane, hit)) return null;
    const dist = hit.distanceTo(this.camera.position);
    if (dist > maxDist) return null;
    return { x: hit.x + MAP_W / 2, y: hit.z + MAP_H / 2, dist };
  }

  /** World position -> screen px. */
  project(v) {
    const p = v.clone().project(this.camera);
    return { x: (p.x * 0.5 + 0.5) * window.innerWidth, y: (-p.y * 0.5 + 0.5) * window.innerHeight, behind: p.z > 1 };
  }

  // ---------------------------------------------------------------- per frame
  showHover(tx, ty, ok, range, color = '#ffffff') {
    if (tx == null) {
      this.hover.visible = false;
      this.ring.visible = this.ringFill.visible = false;
      return;
    }
    this.hover.visible = true;
    toWorld(tx + 0.5, ty + 0.5, this.hover.position).setY(0.05);
    this.hover.material.color.set(ok ? '#3ddc97' : '#ff4d6d');
    this.showRing(tx + 0.5, ty + 0.5, range, color);
  }

  showRing(x, y, range, color = '#ffffff') {
    const vis = !!range;
    this.ring.visible = this.ringFill.visible = vis;
    if (!vis) return;
    for (const m of [this.ring, this.ringFill]) {
      toWorld(x, y, m.position).setY(0.06);
      m.scale.setScalar(range);
      m.material.color.set(color);
    }
  }

  update(dt, heartFrac = 1) {
    this.clock += dt;
    const t = this.clock;
    this.causticTex[0].offset.set(t * 0.012, t * 0.008);
    this.causticTex[1].offset.set(-t * 0.009, t * 0.011);
    this.surfaceTex.offset.set(t * 0.01, t * 0.006);
    for (const m of this.shafts) m.material.opacity = 0.04 + Math.sin(t * 0.5 + m.userData.phase) * 0.015;
    const pos = this.bubbles.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      let y = pos.getY(i) + this.bubbleSpeed[i] * dt;
      if (y > 14) y = 0;
      pos.setY(i, y);
      pos.setX(i, pos.getX(i) + Math.sin(t * 2 + i) * 0.003);
    }
    pos.needsUpdate = true;
    for (const k of this.kelps) k.rotation.z = Math.sin(t * 1.3 + k.userData.phase) * 0.18;
    if (this.flow) {
      const { mesh, per, paths, tmp, pp } = this.flow;
      let n = 0;
      paths.forEach((p, pi) => {
        for (let i = 0; i < per[pi]; i++) {
          const d = ((i * 1.6 + t * 0.9) % p.len);
          pathPos(p, d, pp);
          toWorld(pp.x, pp.y, tmp.position).setY(0.035);
          tmp.rotation.set(0, -pp.dir, 0);
          tmp.updateMatrix();
          mesh.setMatrixAt(n++, tmp.matrix);
        }
      });
      mesh.instanceMatrix.needsUpdate = true;
    }
    if (this.heartPearl) {
      const beat = 1 + Math.max(0, Math.sin(t * (2 + (1 - heartFrac) * 5))) * 0.08;
      this.heartPearl.scale.setScalar(beat);
      const c = new THREE.Color('#ff3d7f').lerp(new THREE.Color('#552233'), 1 - heartFrac);
      this.heartPearl.material.emissive.copy(c);
      this.heartLight.intensity = 2 + heartFrac * 5;
    }
    if (this.ring.visible) this.ring.material.opacity = 0.55 + Math.sin(t * 5) * 0.2;
    this.renderer.render(this.scene, this.camera);
  }
}
