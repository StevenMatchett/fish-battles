// The canal: murky, slow water with reflections, scum along the walls, and a bend it flows round.
import * as THREE from 'three';
import { boxes, WATER_Y, BED_Y } from '@shared/map.js';
import { TEX, U } from './nature_foliage.js';

const X = 14, Z = 40, STEP = 0.125, W = (X * 2) / STEP, H = (Z * 2) / STEP;
/** Distance to the nearest thing standing in the water, in metres / 2. */
function shoreMap() {
  const d = new Float32Array(W * H).fill(9);
  for (const b of boxes) {
    if (b.y0 >= WATER_Y || b.y1 <= WATER_Y || b.m === 'none') continue;
    for (let j = Math.max(0, Math.round((b.z0 + Z) / STEP)); j < Math.min(H, Math.round((b.z1 + Z) / STEP)); j++) for (let i = Math.max(0, Math.round((b.x0 + X) / STEP)); i < Math.min(W, Math.round((b.x1 + X) / STEP)); i++) d[j * W + i] = 0;
  }
  // the banks carry on past the end of the map
  for (let j = 0; j < H; j++) { const z = (j + 0.5) * STEP - Z; if (Math.abs(z) > 38) for (let i = 0; i < W; i++) { const x = (i + 0.5) * STEP - X, c = z < 0 ? -8 : 8; if (Math.abs(x - c) > 3.5) d[j * W + i] = 0; } }
  const a = STEP, e = STEP * 1.414;
  for (let j = 1; j < H; j++) for (let i = 1; i < W - 1; i++) { const k = j * W + i; d[k] = Math.min(d[k], d[k - 1] + a, d[k - W] + a, d[k - W - 1] + e, d[k - W + 1] + e); }
  for (let j = H - 2; j >= 0; j--) for (let i = W - 2; i > 0; i--) { const k = j * W + i; d[k] = Math.min(d[k], d[k + 1] + a, d[k + W] + a, d[k + W + 1] + e, d[k + W - 1] + e); }
  const t = new THREE.DataTexture(Uint8Array.from(d, (v) => Math.min(255, v * 127)), W, H, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

// How the surface answers the light. The sun's own glitter is mostly lost in a sheltered, silty canal.
const LOOK = {
  day: { body: 0x23281a, rough: 0.09, glint: 0.05, mirror: 0.5, edge: 0.6, ripple: 0.13 },
  night: { body: 0x070a09, rough: 0.07, glint: 0.55, mirror: 0.85, edge: 0.8, ripple: 0.17 },
};
// stretches of open water: x0, z0, x1, z1
const WET = [[-11.5, -90, -4.5, -12], [-13.5, -12, 13.5, -7], [-13.5, -7, -7, 7], [7, -7, 13.5, 7], [-13.5, 7, 13.5, 12], [4.5, 12, 11.5, 90]];
const REACHES = WET.map(([a, b, c, d]) => new THREE.Box3(new THREE.Vector3(a, WATER_Y - 0.1, b), new THREE.Vector3(c, WATER_Y, d)));
export class Water {
  /** hide: objects left out of the mirror image (grass, loose leaves). */
  constructor(group, hide) {
    this.hide = hide;
    this.on = true;
    this.u = {
      uShore: { value: shoreMap() }, uScum: { value: TEX.scum }, uWaveN: { value: TEX.waterN }, uMirror: { value: null }, uMirrorOn: { value: 0 }, uMirrorM: { value: new THREE.Matrix4() }, uGlint: { value: 1 }, uGain: { value: 1 }, uEdge: { value: 1 }, uRipple: { value: 0.15 },
    };
    const mat = this.mat = new THREE.MeshStandardMaterial({ metalness: 0, transparent: true, depthWrite: true });
    mat.defines = { ...mat.defines, HL_REFLECT: '' }; // what is on screen, from the last picture (light_chunks.js), when the mirror is off
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, U, this.u);
      s.vertexShader = s.vertexShader.replace('void main() {', 'varying vec3 vP;\nvoid main() { vP = position;');
      s.fragmentShader = s.fragmentShader.replace('void main() {', /* glsl */`varying vec3 vP;
        uniform sampler2D uShore, uScum, uWaveN, uMirror; uniform mat4 uMirrorM; uniform float uTime, uMirrorOn, uGlint, uGain, uEdge, uRipple;
        // water runs down the north arm, across the middle and out of the south arm
        vec2 flowAt(vec2 p) { float mid = (1.0 - smoothstep(2.2, 5.0, abs(p.y))) * (1.0 - smoothstep(7.5, 11.0, abs(p.x))); return normalize(mix(vec2(0.0, 1.0), vec2(1.0, 0.25), mid)); }
        vec3 wave(vec2 p, vec2 f) {
          vec2 q = vec2(dot(p, vec2(-f.y, f.x)), dot(p, f)); // along the stream
          vec3 a = texture2D(uWaveN, q * 0.23 - vec2(uTime * 0.004, uTime * 0.022)).xyz * 2.0 - 1.0, b = texture2D(uWaveN, p.yx * 0.61 + vec2(uTime * 0.019, -uTime * 0.013)).xyz * 2.0 - 1.0, c = texture2D(uWaveN, p * 1.9 + uTime * vec2(0.03, 0.041)).xyz * 2.0 - 1.0;
          return vec3(a.xy * 0.55 + b.xy * 0.35 + c.xy * 0.12, 1.0);
        }
        void main() {`)
        .replace('#include <map_fragment>', /* glsl */`
          float shore = texture2D(uShore, (vP.xz + vec2(${X.toFixed(1)}, ${Z.toFixed(1)})) / ${(X * 2).toFixed(1)} * vec2(1.0, ${(X / Z).toFixed(5)})).r * 2.0;
          vec2 flow = flowAt(vP.xz); vec3 view = normalize(cameraPosition - vP); float far = length(cameraPosition - vP);
          vec2 drift = vP.xz - flow * uTime * 0.05;
          vec3 wv = wave(vP.xz, flow);
          vec3 sc = texture2D(uScum, drift * 0.42 + wv.xy * 0.02).rgb; float cloud = texture2D(uScum, vP.xz * 0.045 - flow * uTime * 0.002).b, cloud2 = texture2D(uScum, vP.xz * 0.17 + 0.3).b;
          float still = clamp((cloud2 - 0.5) * 2.2 + (cloud - 0.5) * 1.6 + 0.5, 0.0, 1.0);          // where the stream slackens
          float froth = smoothstep(0.42, 0.95, sc.r * (0.3 + 0.95 * exp(-shore * 7.0) + 0.3 * still * exp(-shore * 1.5))) * (0.35 + 0.65 * exp(-shore * 2.0));
          float weed = smoothstep(0.35, 0.6, sc.g) * smoothstep(0.32, 0.62, still * 0.75 + 0.62 * exp(-shore * 1.5) - 0.12);
          float film = smoothstep(0.35, 0.8, still) * exp(-shore * 0.9) * 0.35;
          // light lost on the way to the bed and back: brown-green water, clear for only a hand's depth
          float path = ${(WATER_Y - BED_Y).toFixed(3)} * (1.0 + 1.0 / max(0.68, view.y)); vec3 body = diffuseColor.rgb * (0.75 + 0.5 * cloud);
          diffuseColor.rgb = mix(body, body * vec3(1.35, 1.25, 1.0), film);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.115, 0.150, 0.030) * (0.7 + 0.6 * sc.g), weed);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.20, 0.185, 0.135), froth * 0.65);
          float cover = max(weed, froth * 0.8), glance = pow(1.0 - max(view.y, 0.0), 5.0);
          diffuseColor.a = max(1.0 - exp(-path * 1.35) * (1.0 - glance), cover);`)
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness + min(far * 0.0035, 0.12) + film * 0.12, 0.72, cover);')
        .replace('#include <normal_fragment_maps>', /* glsl */`
          vec2 tilt = wv.xy * uRipple / (1.0 + far * 0.045) * (1.0 - cover * 0.6);
          normal = normalize((viewMatrix * vec4(tilt.x, 1.0, tilt.y, 0.0)).xyz);`)
        .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
          material.specularF90 = uEdge;`) // small waves tip most of the surface away from true grazing
        .replace('#include <lights_fragment_end>', `radiance *= uGain;
          #include <lights_fragment_end>
          reflectedLight.directSpecular *= uGlint;`)
        .replace('#include <lights_fragment_maps>', /* glsl */`#include <lights_fragment_maps>
          #if defined(HL_REFLECT) && defined(USE_FOG)
          radiance *= hlSkyGain;
          if (uMirrorOn < 1.0) {
            vec3 rw = reflect(-view, normalize(vec3(tilt.x * 0.45, 1.0, tilt.y * 0.45))); rw.y = max(rw.y, 0.02);
            vec4 got = hlReflect(vP, normalize(rw)); radiance = mix(radiance, got.rgb, got.a * (1.0 - uMirrorOn) * (1.0 - cover * 0.8));
          }
          #endif
          if (uMirrorOn > 0.0) {
            vec4 mp = uMirrorM * vec4(vP, 1.0); vec2 muv = mp.xy / mp.w;
            muv += tilt * vec2(0.34, 0.75) * clamp(9.0 / (far + 3.0), 0.25, 1.6);
            vec3 seen = texture2D(uMirror, clamp(muv, 0.002, 0.998)).rgb;
            radiance = mix(radiance, min(seen, vec3(6.0)), uMirrorOn * (1.0 - cover * 0.8));
          }`);
    };
    // the arms run on out of the map
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(X * 2, 300, 1, 1).rotateX(-Math.PI / 2).translate(0, WATER_Y, 0), mat);
    this.mesh.receiveShadow = true;
    this.mesh.onBeforeRender = (r, s, c) => this.mirror(r, s, c);
    this.mesh.frustumCulled = false; // it also reports which camera is drawing
    group.add(this.mesh);
    this.cam = new THREE.PerspectiveCamera(); this.cam.isReflection = true;
    this.frustum = new THREE.Frustum(); this.pv = new THREE.Matrix4();
    this.pos = new THREE.Vector3(); this.plane = new THREE.Plane(); this.q = new THREE.Vector4(); this.clip = new THREE.Vector4(); this.size = new THREE.Vector2();
    this.flip = new THREE.Matrix4().makeScale(1, -1, 1); this.flip.elements[13] = 2 * WATER_Y;
  }
  /** Draw the scene upside down at half size. Skipped away from the canal, or when `on` is false. */
  mirror(renderer, scene, camera) {
    if (camera.isReflection || !camera.isPerspectiveCamera) return;
    this.onCamera?.(camera);
    this.pos.setFromMatrixPosition(camera.matrixWorld);
    const { x, z } = this.pos, c = Math.min(...WET.map(([a, b, p, q]) => Math.hypot(Math.max(0, a - x, x - p), Math.max(0, b - z, z - q))));
    // nothing to do when no stretch of the canal is in view
    this.frustum.setFromProjectionMatrix(this.pv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    if (!REACHES.some((b) => this.frustum.intersectsBox(b))) { this.fresh = false; return; }
    const k = this.on ? 1 - THREE.MathUtils.smoothstep(c, 9, 15) : 0;
    this.u.uMirrorOn.value = k;
    if (k <= 0 || this.pos.y < WATER_Y + 0.02) { this.u.uMirrorOn.value = 0; this.fresh = false; return; }
    // every second frame is enough: the picture is looked up by world position, so an old one still lines up
    this.turn = !this.turn;
    if (!this.turn && this.target && this.fresh) return;
    this.fresh = true;
    this.small ||= this.props(scene);
    renderer.getDrawingBufferSize(this.size);
    const w = Math.min(1024, Math.round(this.size.x / 2)), h = Math.round((w * this.size.y) / this.size.x);
    if (!this.target) this.target = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType });
    else this.target.setSize(w, h);
    const m = this.cam;
    m.fov = camera.fov; m.aspect = camera.aspect; m.near = camera.near; m.far = camera.far;
    // a mirrored view, with x flipped back so that triangles keep their winding
    m.matrixWorld.multiplyMatrices(this.flip, camera.matrixWorld).multiply(this.fx ||= new THREE.Matrix4().makeScale(1, -1, 1));
    m.matrixWorldInverse.copy(m.matrixWorld).invert(); m.matrixAutoUpdate = m.matrixWorldAutoUpdate = false;
    m.projectionMatrix.copy(camera.projectionMatrix); m.projectionMatrix.elements[9] *= -1;
    // cut off everything below the surface (Lengyel's oblique near plane)
    this.plane.set(this.pos.set(0, 1, 0), -WATER_Y - 0.0).applyMatrix4(m.matrixWorldInverse);
    const cl = this.clip.set(this.plane.normal.x, this.plane.normal.y, this.plane.normal.z, this.plane.constant), P = m.projectionMatrix.elements, q = this.q;
    q.set((Math.sign(cl.x) + P[8]) / P[0], (Math.sign(cl.y) + P[9]) / P[5], -1, (1 + P[10]) / P[14]); cl.multiplyScalar(2 / cl.dot(q));
    P[2] = cl.x; P[6] = cl.y; P[10] = cl.z + 1 - 0.003; P[14] = cl.w;
    m.projectionMatrixInverse.copy(m.projectionMatrix).invert();
    this.u.uMirrorM.value.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(m.projectionMatrix).multiply(m.matrixWorldInverse);
    const was = [renderer.getRenderTarget(), renderer.shadowMap.autoUpdate, renderer.shadowMap.needsUpdate, renderer.getActiveCubeFace(), renderer.getActiveMipmapLevel()], off = [...this.hide, ...this.small], shown = off.map((o) => o.visible);
    off.forEach((o) => { o.visible = false; }); this.mesh.visible = false;
    renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = false;
    renderer.setRenderTarget(this.target); renderer.clear(); renderer.render(scene, m);
    renderer.setRenderTarget(was[0], was[3], was[4]); renderer.shadowMap.autoUpdate = was[1]; renderer.shadowMap.needsUpdate = was[2];
    off.forEach((o, i) => { o.visible = shown[i]; }); this.mesh.visible = true;
    this.u.uMirror.value = this.target.texture;
  }
  /** Repeated props under about a metre: nobody can make them out in moving water. */
  props(scene) {
    const list = [];
    scene.traverse((o) => { if (!o.isInstancedMesh || this.hide.includes(o)) return; const g = o.geometry; if (!g.boundingSphere) g.computeBoundingSphere(); if (g.boundingSphere.radius < 1.3) list.push(o); });
    return list;
  }
  setNight(on) {
    const k = LOOK[on ? 'night' : 'day'], u = this.u;
    this.mat.color.set(k.body); this.mat.roughness = k.rough;
    u.uGlint.value = k.glint; u.uGain.value = k.mirror; u.uEdge.value = k.edge; u.uRipple.value = k.ripple;
  }
}
