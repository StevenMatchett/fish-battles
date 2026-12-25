// Puts the scene together: town, nature, stalls, sky, sun/moon, street lamps, day and night.
import * as THREE from 'three';
import { lamps, STATIONS } from '@shared/map.js';
import { buildTown } from './town.js';
import { Nature } from './nature.js';
import { makeStall } from './stalls.js';

// ---------------------------------------------------------------- sky
function skyMesh() {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { night: { value: 0 }, sun: { value: new THREE.Vector3(0.5, 0.6, 0.35).normalize() }, time: { value: 0 } },
    vertexShader: 'varying vec3 d; void main(){ d = position; vec4 p = projectionMatrix * mat4(mat3(modelViewMatrix)) * vec4(position, 1.0); gl_Position = p.xyww; }',
    fragmentShader: `varying vec3 d; uniform float night, time; uniform vec3 sun;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
      void main(){
        vec3 v = normalize(d); float y = max(v.y, 0.0);
        vec3 day = mix(vec3(0.86, 0.83, 0.74), vec3(0.36, 0.55, 0.76), pow(y, 0.55));
        vec3 dark = mix(vec3(0.075, 0.11, 0.14), vec3(0.012, 0.02, 0.05), pow(y, 0.5));
        vec3 c = mix(day, dark, night);
        vec2 q = v.xz / (y + 0.18) * 1.6 + time * 0.006;
        float cl = smoothstep(0.48, 0.85, n(q) * 0.55 + n(q * 2.1) * 0.3 + n(q * 4.3) * 0.15) * smoothstep(0.0, 0.2, y);
        c = mix(c, mix(vec3(0.97, 0.95, 0.9), vec3(0.09, 0.12, 0.16), night), cl * 0.75);
        float s = max(dot(v, sun), 0.0);
        c += mix(vec3(1.0, 0.85, 0.6) * (pow(s, 350.0) * 2.0 + pow(s, 12.0) * 0.18), vec3(0.75, 0.85, 1.0) * (smoothstep(0.9988, 0.9992, s) + pow(s, 40.0) * 0.16), night);
        c += night * (1.0 - cl) * step(0.9975, h(floor(v.xz / (y + 0.3) * 160.0))) * y * 0.9;
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(100, 24, 16), mat);
  m.frustumCulled = false;
  m.renderOrder = -1;
  return m;
}
export class World {
  constructor(scene, renderer) {
    this.scene = scene;
    this.renderer = renderer;
    this.town = buildTown();
    scene.add(this.town);
    this.sky = skyMesh();
    scene.add(this.sky);
    this.nature = new Nature(scene);

    this.hemi = new THREE.HemisphereLight(0xffffff, 0x887755, 1);
    this.sun = new THREE.DirectionalLight(0xffffff, 1);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    Object.assign(this.sun.shadow.camera, { left: -34, right: 34, top: 34, bottom: -34, near: 1, far: 140 });
    this.sun.shadow.bias = -0.0006;
    this.sun.shadow.normalBias = 0.04;
    scene.add(this.hemi, this.sun, this.sun.target);
    scene.fog = new THREE.Fog(0xd8d2bf, 40, 130);

    this.glow = new THREE.Group();
    const bulb = new THREE.SphereGeometry(0.11, 8, 6);
    this.bulbMat = new THREE.MeshBasicMaterial({ color: 0xffd48a });
    for (const l of lamps) { const b = new THREE.Mesh(bulb, this.bulbMat); b.position.set(l.x, l.y + 0.18, l.z); this.glow.add(b); }
    scene.add(this.glow);
    this.pool = Array.from({ length: 5 }, () => { const l = new THREE.PointLight(0xffb866, 0, 15, 1.6); scene.add(l); return l; });

    this.stalls = new THREE.Group();
    for (const s of STATIONS) this.stalls.add(makeStall(s));
    scene.add(this.stalls);
    this.dir = new THREE.Vector3();
    this.setNight(false);
  }

  setNight(on) {
    this.night = on;
    this.sky.material.uniforms.night.value = on ? 1 : 0;
    this.dir.set(on ? -0.45 : 0.5, on ? 0.62 : 0.6, 0.35).normalize();
    this.sky.material.uniforms.sun.value.copy(this.dir);
    this.hemi.color.set(on ? 0x5f7f9c : 0xdfe9f2);
    this.hemi.groundColor.set(on ? 0x36453f : 0x8f8262);
    this.hemi.intensity = on ? 2.3 : 2.1;
    this.sun.color.set(on ? 0x8fb4dd : 0xffe2b0);
    this.sun.intensity = on ? 1.3 : 2.9;
    this.scene.fog.color.set(on ? 0x141d24 : 0xd8d2bf);
    this.scene.fog.near = on ? 10 : 45;
    this.scene.fog.far = on ? 62 : 150;
    this.nature.setNight(on);
    this.bulbMat.color.set(on ? 0xffd48a : 0xb9b39f);
    this.stalls.visible = on;
    for (const l of this.pool) l.visible = on;
  }

  update(dt, t, cam) {
    this.sky.position.copy(cam);
    this.sky.material.uniforms.time.value = t;
    this.nature.update(dt, t, cam);
    // keep the shadow box round the viewer, snapped so edges don't shimmer
    const sx = Math.round(cam.x / 4) * 4, sz = Math.round(cam.z / 4) * 4;
    this.sun.target.position.set(sx, 0, sz);
    this.sun.position.set(sx, 0, sz).addScaledVector(this.dir, 70);
    if (!this.night) return;
    for (const s of this.stalls.children) s.children.at(-1).position.y = 2 + Math.sin(t * 2 + s.position.x) * 0.06;
    const near = lamps.map((l) => [l, (l.x - cam.x) ** 2 + (l.z - cam.z) ** 2 + (l.y - cam.y) ** 2]).sort((a, b) => a[1] - b[1]);
    this.pool.forEach((l, i) => {
      const p = near[i];
      if (!p) return;
      l.position.set(p[0].x, p[0].y, p[0].z);
      l.intensity = 26 * (0.94 + 0.06 * Math.sin(t * 9 + p[0].x * 3));
    });
  }
}
