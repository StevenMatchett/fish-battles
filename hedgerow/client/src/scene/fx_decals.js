// Bullet marks and scorches: lit, normal-mapped quads in one instanced draw, cut off at the edge of the face they're on.
import * as THREE from 'three';
import { texture } from './assets.js';

const map = texture('fx_decals.webp', { srgb: true, repeat: false }), normalMap = texture('fx_decals_n.webp', { repeat: false });
const HOLES = 130, BURNS = 10, N = HOLES + BURNS;
// cell in the 4x4 atlas, size in metres
const MARK = { stone: [[0, 7], 0.13], plaster: [[1], 0.16], brick: [[2], 0.13], wood: [[3], 0.12], metal: [[4], 0.07], dirt: [[5], 0.17], grass: [[5], 0.15], cloth: [[6], 0.1], straw: [[6], 0.1] };
const O = new THREE.Object3D(), Q = new THREE.Quaternion(), Z = new THREE.Vector3(0, 0, 1);

export class Decals {
  constructor(scene) {
    const g = new THREE.PlaneGeometry(1, 1);
    this.cell = new THREE.InstancedBufferAttribute(new Float32Array(N * 4), 4);
    this.lo = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3);
    this.hi = new THREE.InstancedBufferAttribute(new Float32Array(N * 3), 3);
    g.setAttribute('iCell', this.cell); g.setAttribute('iLo', this.lo); g.setAttribute('iHi', this.hi);
    const mat = new THREE.MeshStandardMaterial({ map, normalMap, normalScale: new THREE.Vector2(1.3, 1.3), roughness: 0.95, metalness: 0, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    mat.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 iCell; attribute vec3 iLo, iHi; varying vec3 vLo, vHi, vDw;')
        .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = iCell.xy + uv * iCell.z; vNormalMapUv = vMapUv; vLo = iLo; vHi = iHi; vDw = (modelMatrix * instanceMatrix * vec4(position, 1.0)).xyz;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vLo, vHi, vDw;')
        .replace('#include <map_fragment>', 'if (any(lessThan(vDw, vLo)) || any(greaterThan(vDw, vHi))) discard;\n#include <map_fragment>');
    };
    this.mesh = new THREE.InstancedMesh(g, mat, N);
    this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.renderOrder = 1;
    scene.add(this.mesh);
    this.clear();
  }
  clear() { this.mesh.instanceMatrix.array.fill(0); this.mesh.instanceMatrix.needsUpdate = true; this.h = this.b = 0; this.mesh.visible = false; }
  put(i, x, y, z, n, size, s, cell, w) {
    O.position.set(x + n.x * 0.006, y + n.y * 0.006, z + n.z * 0.006);
    O.quaternion.setFromUnitVectors(Z, n);
    // wood fibres stay upright; everything else at random
    if (s.kind !== 'wood') O.quaternion.multiply(Q.setFromAxisAngle(Z, Math.random() * 6.283));
    O.scale.set(size, size, 1); O.updateMatrix();
    this.mesh.setMatrixAt(i, O.matrix);
    const cy = Math.floor(cell / 4), pad = 0.002;
    this.cell.setXYZ(i, (cell % 4) / 4 + pad, 1 - cy / 4 - w + pad, w - pad * 2);
    const e = (k) => (n['xyz'[k]] ? 0.05 : 0.001);
    this.lo.setXYZ(i, s.lo[0] - e(0), s.lo[1] - e(1), s.lo[2] - e(2));
    this.hi.setXYZ(i, s.hi[0] + e(0), s.hi[1] + e(1), s.hi[2] + e(2));
    this.mesh.instanceMatrix.needsUpdate = this.cell.needsUpdate = this.lo.needsUpdate = this.hi.needsUpdate = true;
    this.mesh.visible = true;
  }
  hole(x, y, z, n, s) {
    const m = MARK[s.kind];
    if (!m) return;
    this.put(this.h, x, y, z, n, m[1] * (0.8 + Math.random() * 0.5), s, m[0][Math.floor(Math.random() * m[0].length)], 0.25);
    this.h = (this.h + 1) % HOLES;
  }
  burn(x, y, z, n, s, size) {
    this.put(HOLES + this.b, x, y, z, n, size, s, Math.random() < 0.5 ? 8 : 10, 0.5);
    this.b = (this.b + 1) % BURNS;
  }
}
