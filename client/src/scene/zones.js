// Capture zones: decoration model + translucent bubble dome + progress arc.
import * as THREE from 'three';
import { ZONES, NEUTRAL } from '@shared/constants.js';
import { getProp } from '../models.js';
import { addCaustics, globalUniforms } from './shaders.js';

const NEUTRAL_COLOR = new THREE.Color('#dff6ff');

function domeMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uTime: globalUniforms.uTime,
      uColor: { value: NEUTRAL_COLOR.clone() },
      uContested: { value: 0 },
      uFlash: { value: 0 },
      uOwned: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime; uniform vec3 uColor; uniform float uContested; uniform float uFlash; uniform float uOwned;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float d = length(p);
        if (d > 1.0) discard;
        float rim = smoothstep(0.82, 0.97, d) * (1.0 - smoothstep(0.97, 1.0, d));
        float fill = 0.05 + 0.13 * d * d;
        float sheen = smoothstep(0.42, 0.0, length(p - vec2(-0.38, 0.45))) * 0.22;
        float wob = 0.5 + 0.5 * sin(uTime * 2.0 + d * 10.0);
        vec3 col = uColor;
        float pulse = uContested * (0.5 + 0.5 * sin(uTime * 12.0));
        col = mix(col, vec3(1.0, 0.3, 0.35), pulse * 0.6);
        float a = (fill * (0.6 + uOwned * 0.7) + rim * (0.45 + uOwned * 0.35) + sheen + pulse * 0.15 * rim) * (0.9 + 0.1 * wob);
        a += uFlash * 0.4 * (1.0 - d * 0.5);
        gl_FragColor = vec4(mix(col, vec3(1.0), sheen * 1.5 + uFlash * 0.5), clamp(a, 0.0, 0.85));
      }`,
  });
}

function arcMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: {
      uColor: { value: new THREE.Color('#ffffff') },
      uProgress: { value: 0 },
      uInner: { value: 0.9 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uProgress; uniform float uInner;
      varying vec2 vUv;
      void main() {
        vec2 p = vUv * 2.0 - 1.0;
        float d = length(p);
        float band = smoothstep(uInner - 0.01, uInner + 0.01, d) * (1.0 - smoothstep(0.99, 1.0, d));
        if (band <= 0.0) discard;
        float ang = atan(p.x, p.y); // 0 at top, clockwise positive
        float t = fract(ang / 6.28318530718 + 1.0);
        float on = step(t, uProgress);
        vec3 col = mix(vec3(0.05, 0.12, 0.2), uColor, on);
        float a = mix(0.28, 0.95, on) * band;
        gl_FragColor = vec4(col, a);
      }`,
  });
}

function floorGlowMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: { uColor: { value: new THREE.Color('#000000') }, uTime: globalUniforms.uTime },
    vertexShader: 'varying vec2 vUv; void main(){ vUv=uv; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uTime; varying vec2 vUv;
      void main(){
        float d = length(vUv*2.0-1.0);
        float ring = smoothstep(0.7, 0.92, d) * (1.0 - smoothstep(0.92, 1.0, d));
        float a = (ring * 0.9 + (1.0 - d) * 0.25) * (0.8 + 0.2 * sin(uTime * 3.0));
        gl_FragColor = vec4(uColor * a, 1.0);
      }`,
  });
}

export class Zones {
  constructor(scene, colorOf) {
    this.colorOf = colorOf;
    this.group = new THREE.Group();
    scene.add(this.group);
    this.zones = ZONES.map((z) => this.buildZone(z));
  }

  buildZone(z) {
    const deco = getProp(z.key, z.radius * 2);
    const box = new THREE.Box3().setFromObject(deco);
    const behind = -box.max.z - 0.9;
    deco.position.set(z.x, 0, behind);
    const caustic = new Map();
    deco.traverse((o) => {
      if (o.isMesh) {
        const m = Array.isArray(o.material) ? o.material[0] : o.material;
        if (!caustic.has(m.uuid)) {
          const mm = m.clone();
          addCaustics(mm, 0.45, 'top');
          caustic.set(m.uuid, mm);
        }
        o.material = caustic.get(m.uuid);
      }
    });
    this.group.add(deco);

    const dome = new THREE.Mesh(new THREE.PlaneGeometry(z.radius * 2, z.radius * 2), domeMaterial());
    dome.position.set(z.x, z.y, -0.5);
    dome.renderOrder = 4;
    this.group.add(dome);

    const arcR = z.radius + 0.7;
    const arcMat = arcMaterial();
    arcMat.uniforms.uInner.value = (z.radius + 0.15) / arcR;
    const arc = new THREE.Mesh(new THREE.PlaneGeometry(arcR * 2, arcR * 2), arcMat);
    arc.position.set(z.x, z.y, -0.45);
    arc.renderOrder = 5;
    this.group.add(arc);

    const glow = new THREE.Mesh(new THREE.PlaneGeometry(z.radius * 2.4, z.radius * 1.2), floorGlowMaterial());
    glow.rotation.x = -Math.PI / 2;
    glow.position.set(z.x, 0.6, behind + 1);
    glow.renderOrder = 1;
    this.group.add(glow);

    return {
      def: z,
      deco,
      dome,
      arc,
      glow,
      owner: NEUTRAL,
      capturer: NEUTRAL,
      progress: 0,
      shownProgress: 0,
      contested: false,
      flash: 0,
      color: NEUTRAL_COLOR.clone(),
      targetColor: NEUTRAL_COLOR.clone(),
    };
  }

  /** zones: snapshot zone array */
  setState(zones) {
    if (!zones) return;
    for (let i = 0; i < this.zones.length && i < zones.length; i++) {
      const z = this.zones[i];
      const s = zones[i];
      if (s.owner !== z.owner) z.flash = 1;
      z.owner = s.owner;
      z.capturer = s.capturer;
      z.progress = s.progress;
      z.contested = s.contested;
    }
  }

  reset() {
    for (const z of this.zones) {
      z.owner = NEUTRAL;
      z.capturer = NEUTRAL;
      z.progress = 0;
      z.contested = false;
    }
  }

  update(dt) {
    const k = 1 - Math.exp(-dt * 6);
    for (const z of this.zones) {
      z.shownProgress += (z.progress - z.shownProgress) * k;
      const owned = z.owner !== NEUTRAL;
      z.targetColor.set(owned ? this.colorOf(z.owner) : '#dff6ff');
      z.color.lerp(z.targetColor, k);
      const du = z.dome.material.uniforms;
      du.uColor.value.copy(z.color);
      du.uContested.value += ((z.contested ? 1 : 0) - du.uContested.value) * k;
      du.uOwned.value += ((owned ? 1 : 0) - du.uOwned.value) * k;
      z.flash = Math.max(0, z.flash - dt * 1.5);
      du.uFlash.value = z.flash;
      const s = 1 + z.flash * 0.08 * Math.sin(z.flash * 12);
      z.dome.scale.setScalar(s);
      const au = z.arc.material.uniforms;
      au.uProgress.value = z.shownProgress / 100;
      const arcOwner = owned ? z.owner : z.capturer;
      au.uColor.value.set(arcOwner === NEUTRAL ? '#ffffff' : this.colorOf(arcOwner));
      z.glow.material.uniforms.uColor.value.copy(z.color).multiplyScalar(owned ? 0.6 : 0.12);
    }
  }
}
