// The aquarium environment: back wall, gravel with caustics, light rays, water surface,
// glass edges and swaying scenery.
import * as THREE from 'three';
import { TANK, ZONES } from '@shared/constants.js';
import { getProp } from '../models.js';
import { addCaustics, addSway, globalUniforms } from './shaders.js';
import { staticBatch } from './batch.js';

const W = TANK.W;
const H = TANK.H;
const D = TANK.DEPTH;
export const WATER_FOG = '#17648c';

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function backWallTexture() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const g = c.getContext('2d');
  // world mapping: x [-W/2-40, W/2+40], y [-10, H+30]
  const x0 = -W / 2 - 40, x1 = W / 2 + 40, y0 = -10, y1 = H + 30;
  const px = (x) => ((x - x0) / (x1 - x0)) * c.width;
  const py = (y) => c.height - ((y - y0) / (y1 - y0)) * c.height;
  // room (outside the tank)
  // outside the side glass: a blurry, refracted view of the room (darker teal)
  const room = g.createLinearGradient(0, 0, 0, c.height);
  room.addColorStop(0, '#26344e');
  room.addColorStop(0.35, '#1d4a66');
  room.addColorStop(1, '#0c2236');
  g.fillStyle = room;
  g.fillRect(0, 0, c.width, c.height);
  // water
  const wg = g.createLinearGradient(0, py(H), 0, py(0));
  wg.addColorStop(0, '#5fd0f0');
  wg.addColorStop(0.18, '#2fa3d4');
  wg.addColorStop(0.6, '#16679a');
  wg.addColorStop(1, '#0c3f69');
  g.fillStyle = wg;
  g.fillRect(px(-W / 2), py(H), px(W / 2) - px(-W / 2), py(0) - py(H) + 30);
  // soft blobs for depth variety
  const r = rng(7);
  for (let i = 0; i < 40; i++) {
    const x = px(-W / 2 + r() * W), y = py(r() * H);
    const rad = 30 + r() * 90;
    const rg = g.createRadialGradient(x, y, 0, x, y, rad);
    rg.addColorStop(0, `rgba(${r() > 0.5 ? '120,220,255' : '20,60,120'},0.12)`);
    rg.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = rg;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // air gap above the water, lit room behind
  const ag = g.createLinearGradient(0, py(H + 30), 0, py(H));
  ag.addColorStop(0, '#2c3350');
  ag.addColorStop(1, '#4a5a7a');
  g.fillStyle = ag;
  g.fillRect(px(-W / 2), py(H + 30), px(W / 2) - px(-W / 2), py(H) - py(H + 30));
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return { tex, x0, x1, y0, y1 };
}

function gravelTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  g.fillStyle = '#a8977f';
  g.fillRect(0, 0, 512, 512);
  const palette = ['#f1e3c8', '#e8c9a0', '#d9b48a', '#f5d0d8', '#c9e4f2', '#fff6e8', '#b8a28a', '#e0a8b8', '#a8d8e8', '#cfc2e8'];
  const r = rng(42);
  for (let i = 0; i < 1500; i++) {
    const x = r() * 512, y = r() * 512;
    const rx = 5 + r() * 9, ry = rx * (0.6 + r() * 0.4);
    const rot = r() * Math.PI;
    const col = palette[Math.floor(r() * palette.length)];
    for (const [ox, oy] of [[0, 0], [512, 0], [-512, 0], [0, 512], [0, -512]]) {
      if (x + ox < -20 || x + ox > 532 || y + oy < -20 || y + oy > 532) continue;
      g.save();
      g.translate(x + ox, y + oy);
      g.rotate(rot);
      g.fillStyle = 'rgba(40,30,20,0.35)';
      g.beginPath();
      g.ellipse(1.5, 2, rx, ry, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = col;
      g.beginPath();
      g.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.45)';
      g.beginPath();
      g.ellipse(-rx * 0.3, -ry * 0.35, rx * 0.35, ry * 0.25, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

function rayMaterial(phase) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uTime: globalUniforms.uTime, uPhase: { value: phase } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform float uPhase; varying vec2 vUv;
      void main() {
        float edge = smoothstep(0.0, 0.35, vUv.x) * smoothstep(1.0, 0.65, vUv.x);
        float fall = pow(vUv.y, 1.6);
        float flick = 0.55 + 0.45 * sin(uTime * 0.6 + uPhase) * sin(uTime * 0.23 + uPhase * 2.0);
        float a = edge * fall * flick * 0.13;
        gl_FragColor = vec4(vec3(0.75, 0.95, 1.0) * a, 1.0);
      }`,
  });
}

function surfaceMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    uniforms: { uTime: globalUniforms.uTime },
    vertexShader: /* glsl */ `
      varying vec2 vW; uniform float uTime;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vW = wp.xz;
        wp.y += sin(wp.x * 0.35 + uTime * 1.4) * 0.12 + cos(wp.z * 0.5 + uTime) * 0.08;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vW; uniform float uTime;
      void main() {
        float r = sin(vW.x * 0.6 + uTime * 1.2) * sin(vW.y * 0.7 - uTime * 0.9) + sin((vW.x + vW.y) * 0.31 + uTime * 0.7);
        float hl = smoothstep(0.9, 1.7, r);
        // underside of the surface: a rippling mirror of the water, with thin bright glints
        vec3 col = mix(vec3(0.20, 0.62, 0.82), vec3(0.75, 0.95, 1.0), hl * 0.8);
        gl_FragColor = vec4(col, 0.72 + hl * 0.2);
      }`,
  });
}

export class Tank {
  constructor(scene) {
    this.scene = scene;
    this.group = new THREE.Group();
    scene.add(this.group);
    scene.fog = new THREE.Fog(WATER_FOG, 38, 125);
    scene.background = new THREE.Color('#0d1220');

    this.buildLights();
    this.buildBackWall();
    this.buildGravel();
    this.buildGlass();
    this.buildSurface();
    this.buildRays();
    this.buildScenery();
    this.bubblerPositions = [
      new THREE.Vector3(-41, 0.2, -5),
      new THREE.Vector3(41, 0.2, -5),
      new THREE.Vector3(-70, 0.2, -8),
    ];
  }

  buildLights() {
    const hemi = new THREE.HemisphereLight('#c8f2ff', '#2a5266', 1.7);
    this.group.add(hemi);
    const sun = new THREE.DirectionalLight('#fff4dc', 1.9);
    sun.position.set(25, 90, 45);
    this.group.add(sun);
    const fill = new THREE.DirectionalLight('#7fd0ff', 0.6);
    fill.position.set(-30, 10, 60);
    this.group.add(fill);
  }

  buildBackWall() {
    const { tex, x0, x1, y0, y1 } = backWallTexture();
    const geo = new THREE.PlaneGeometry(x1 - x0, y1 - y0);
    const mat = new THREE.MeshBasicMaterial({ map: tex, fog: false });
    addCaustics(mat, 0.12, 'front');
    const m = new THREE.Mesh(geo, mat);
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, -D / 2 - 0.5);
    this.group.add(m);
  }

  buildGravel() {
    const tex = gravelTexture();
    tex.repeat.set(W / 11, D / 11);
    const geo = new THREE.PlaneGeometry(W + 2, D + 2, 200, 36);
    geo.rotateX(-Math.PI / 2);
    const p = geo.attributes.position;
    const uv = geo.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      let y = Math.sin(x * 0.21) * 0.25 + Math.sin(x * 0.07 + z * 0.3) * 0.35 + Math.cos(z * 0.9 + x * 0.5) * 0.08;
      y += THREE.MathUtils.smoothstep(-z, 0, D / 2) * 2.2; // slope up toward the back
      y -= THREE.MathUtils.smoothstep(z, 4, D / 2) * 0.8;
      p.setY(i, y - 0.25);
      uv.setXY(i, uv.getX(i), uv.getY(i));
    }
    geo.computeVertexNormals();
    const mat = new THREE.MeshLambertMaterial({ map: tex, color: '#e8e0d8' });
    addCaustics(mat, 0.9, 'top');
    const m = new THREE.Mesh(geo, mat);
    this.group.add(m);
    // under-layer seen through the front glass
    const front = new THREE.Mesh(
      new THREE.PlaneGeometry(W + 2, 6),
      new THREE.MeshLambertMaterial({ map: tex.clone(), color: '#b8a890' }),
    );
    front.material.map.repeat.set(W / 11, 0.5);
    front.position.set(0, -3.2, D / 2 + 1);
    this.group.add(front);
  }

  buildGlass() {
    const frame = new THREE.MeshStandardMaterial({ color: '#1a1f2c', roughness: 0.4, metalness: 0.3 });
    const glass = new THREE.MeshBasicMaterial({ color: '#3f9fcc', transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide });
    for (const s of [-1, 1]) {
      const wall = new THREE.Mesh(new THREE.PlaneGeometry(D + 2, H + 6), glass);
      wall.rotation.y = Math.PI / 2;
      wall.position.set((s * W) / 2 + s * 0.6, H / 2 - 1, 0);
      this.group.add(wall);
      // vertical silicone/frame posts
      for (const z of [D / 2 + 1, -D / 2 - 0.4]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(1.2, H + 10, 1.2), frame);
        post.position.set((s * W) / 2 + s * 1.2, H / 2 + 1, z);
        this.group.add(post);
      }
      // highlight edge line
      const edge = new THREE.Mesh(
        new THREE.PlaneGeometry(0.25, H + 4),
        new THREE.MeshBasicMaterial({ color: '#d6f6ff', transparent: true, opacity: 0.35, fog: false }),
      );
      edge.position.set((s * W) / 2 + s * 0.55, H / 2, D / 2 + 1.7);
      this.group.add(edge);
    }
    // top rim and bottom frame
    const rim = new THREE.Mesh(new THREE.BoxGeometry(W + 4, 1.4, 1.4), frame);
    rim.position.set(0, H + 4.2, D / 2 + 1);
    this.group.add(rim);
    const base = new THREE.Mesh(new THREE.BoxGeometry(W + 4, 3, 1.6), frame);
    base.position.set(0, -6.2, D / 2 + 1.2);
    this.group.add(base);
  }

  buildSurface() {
    const geo = new THREE.PlaneGeometry(W + 1, D + 1, 80, 12);
    geo.rotateX(Math.PI / 2);
    const m = new THREE.Mesh(geo, surfaceMaterial());
    m.position.y = H + 0.05;
    m.renderOrder = 2;
    this.group.add(m);
    // bright meniscus line at the front
    const line = new THREE.Mesh(
      new THREE.PlaneGeometry(W, 0.35),
      new THREE.MeshBasicMaterial({ color: '#e6fbff', transparent: true, opacity: 0.6, fog: false }),
    );
    line.position.set(0, H + 0.05, 2);
    this.group.add(line);
    // a soft glow band just under the surface
    const band = new THREE.Mesh(
      new THREE.PlaneGeometry(W, 6),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
        fragmentShader: 'varying vec2 vUv; void main(){ float a=pow(vUv.y,3.0)*0.25; gl_FragColor=vec4(vec3(0.7,0.95,1.0)*a,1.0);}',
      }),
    );
    band.position.set(0, H - 3, -6);
    this.group.add(band);
  }

  buildRays() {
    const r = rng(99);
    for (let i = 0; i < 11; i++) {
      const w = 4 + r() * 7;
      const geo = new THREE.PlaneGeometry(w, H + 6);
      geo.translate(0, -(H + 6) / 2, 0);
      const m = new THREE.Mesh(geo, rayMaterial(r() * 10));
      m.position.set(-W / 2 + 8 + (i / 10) * (W - 16) + (r() - 0.5) * 8, H + 1, -12 + r() * 9);
      m.rotation.z = 0.18 + (r() - 0.5) * 0.12;
      m.renderOrder = 3;
      this.group.add(m);
    }
  }

  buildScenery() {
    const r = rng(1234);
    const nearZone = (x, pad) => ZONES.some((z) => Math.abs(z.x - x) < z.radius * 0.6 + pad);
    const plants = [];
    const solids = [];
    const place = (name, x, z, scale, rotY = r() * Math.PI * 2) => {
      const o = getProp(name);
      o.position.set(x, 0, z);
      o.scale.setScalar(scale);
      o.rotation.y = rotY;
      return o;
    };
    // back row: tall kelp and plants
    for (let i = 0; i < 46; i++) {
      const x = -W / 2 + 2 + r() * (W - 4);
      const z = -D / 2 + 1 + r() * 7;
      const kind = r() < 0.35 ? 'plant_c' : r() < 0.6 ? 'plant_a' : 'plant_b';
      plants.push(place(kind, x, z, 0.8 + r() * 0.7));
    }
    // mid row, between zones
    for (let i = 0; i < 24; i++) {
      const x = -W / 2 + 2 + r() * (W - 4);
      if (ZONES.some((zz) => Math.abs(zz.x - x) < zz.radius + 1)) continue;
      const z = -7 + r() * 4;
      plants.push(place(r() < 0.5 ? 'plant_a' : 'plant_b', x, z, 0.7 + r() * 0.5));
    }
    // front: short grass tufts low near the glass
    for (let i = 0; i < 26; i++) {
      const x = -W / 2 + 2 + r() * (W - 4);
      const z = 5 + r() * 7;
      plants.push(place('plant_b', x, z, 0.4 + r() * 0.35));
    }
    // rocks & coral
    for (let i = 0; i < 26; i++) {
      const x = -W / 2 + 2 + r() * (W - 4);
      const front = r() < 0.4;
      if (front && nearZone(x, 3)) continue;
      const z = front ? 5 + r() * 7 : -D / 2 + 2 + r() * 8;
      const s = front ? 0.35 + r() * 0.4 : 0.6 + r() * 1.1;
      solids.push(place(r() < 0.5 ? 'rock_a' : 'rock_b', x, z, s));
    }
    for (let i = 0; i < 9; i++) {
      const x = -W / 2 + 4 + r() * (W - 8);
      if (nearZone(x, 1)) continue;
      solids.push(place('coral_a', x, -9 - r() * 4, 0.9 + r() * 0.8));
    }
    for (const [x, z] of [[-41, -5], [41, -5], [-70, -8]]) solids.push(place('bubbler', x, z, 1.2, 0));

    const swayMats = new Map();
    const plantBatch = staticBatch(plants, (m) => {
      if (!swayMats.has(m.uuid)) {
        const mm = m.clone();
        mm.side = THREE.DoubleSide;
        addSway(mm, 8, 0.9);
        swayMats.set(m.uuid, mm);
      }
      return swayMats.get(m.uuid);
    });
    this.group.add(plantBatch);
    const causticMats = new Map();
    const solidBatch = staticBatch(solids, (m) => {
      if (!causticMats.has(m.uuid)) {
        const mm = m.clone();
        addCaustics(mm, 0.5, 'top');
        causticMats.set(m.uuid, mm);
      }
      return causticMats.get(m.uuid);
    });
    this.group.add(solidBatch);
  }

  update() {}
}
