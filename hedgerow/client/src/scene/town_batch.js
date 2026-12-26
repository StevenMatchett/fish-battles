// One draw call per material for the whole town. Every piece belongs to a chunk (a map cell of merged geometry, or the
// repeats standing in that cell); chunks are culled and switched between near and far versions for each camera, and
// shadow maps get only the far (plain) versions.
import * as THREE from 'three';
import { GRID } from './light_const.js';

const TOP = GRID.y + GRID.ny * GRID.s;

const frustum = new THREE.Frustum(), mat4 = new THREE.Matrix4(), eye = new THREE.Vector3();
let last = null; // set while a shadow map is being drawn: where the viewer stands does not matter there

export class Chunks extends THREE.BatchedMesh {
  /** chunks: [{ geos: [geometry], items: [[geoIndex, matrix, [r,g,b]] | [geoIndex]], sphere, cell, near, far, shadow }] */
  constructor(name, material, chunks) {
    let v = 0, n = 0, count = 0;
    const geos = new Set(chunks.flatMap((c) => c.geos));
    for (const g of geos) { v += g.attributes.position.count; n += g.index.count; }
    for (const c of chunks) count += c.items.length;
    super(count, v, n, material);
    this.name = name; this.chunks = chunks; this.frustumCulled = false; this.sortObjects = false; this.matrixAutoUpdate = false;
    // The tints are one more texture, and some chips stop at 16 in all: leave them out where every piece is plain.
    const tinted = chunks.some((c) => c.items.some(([, , t]) => t && t.some((v) => v !== 1)));
    const ids = new Map(), white = new THREE.Color(1, 1, 1), tint = new THREE.Color();
    for (const g of geos) ids.set(g, this.addGeometry(g));
    for (const c of chunks) c.draws = c.items.map(([gi, m, t]) => {
      const id = this.addInstance(ids.get(c.geos[gi])), range = this.getGeometryRangeAt(ids.get(c.geos[gi]));
      if (m) this.setMatrixAt(id, m);
      if (tinted) this.setColorAt(id, t ? tint.setRGB(...t) : white);
      return [id, range.start, range.count];
    });
    for (const c of chunks) { c.tris = c.draws.reduce((a, d) => a + d[2] / 3, 0); c.items = c.geos = null; }
    this.casts = chunks.some((c) => c.shadow); this.castShadow = this.casts; this.receiveShadow = true;
    this._indirectTexture.needsUpdate = true; // sent once whatever happens; after that only when the list changes
  }
  /** Is chunk c drawn from `at` (null: into a shadow map)? */
  wants(c, at) {
    if (!at) return c.shadow;
    if (!c.near && !c.far) return true;
    const d = Math.hypot(at.x - c.cell[0], at.z - c.cell[1]) - c.cell[2];
    return c.near ? d < c.near : d >= c.far;
  }
  onBeforeRender(renderer, scene, camera, geometry) {
    const at = scene ? eye.setFromMatrixPosition(camera.matrixWorld) : last, bytes = geometry.index.array.BYTES_PER_ELEMENT;
    frustum.setFromProjectionMatrix(mat4.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
    const ids = this._indirectTexture.image.data, starts = this._multiDrawStarts, counts = this._multiDrawCounts;
    let n = 0, changed = false;
    for (const c of this.chunks) {
      if (!this.wants(c, at) || !frustum.intersectsSphere(c.sphere)) continue;
      for (const d of c.draws) { if (ids[n] !== d[0]) { ids[n] = d[0]; changed = true; } starts[n] = d[1] * bytes; counts[n] = d[2]; n++; }
    }
    this._multiDrawCount = n;
    if (changed) this._indirectTexture.needsUpdate = true; // the same pieces as last time: nothing to send
  }
}
/** Surface shaders place their patterns by world position: teach them about batched pieces too. */
export function batchable(m) {
  if (m.userData.batchable) return m;
  m.userData.batchable = true;
  const was = m.onBeforeCompile, key = m.customProgramCacheKey;
  m.onBeforeCompile = function (s, r) {
    was.call(this, s, r);
    s.vertexShader = s.vertexShader.replace('mat4 w = modelMatrix;', `mat4 w = modelMatrix;
    #ifdef USE_BATCHING
      w = w * batchingMatrix;
    #endif`).replace('vSo = vec3(0.0);', `vSo = vec3(0.0);
      #ifdef USE_BATCHING
        vSo = vec3(fract(w[3].xz * 7.31 + w[3].y * 3.7), 1.0) * step(0.001, abs(w[3].x) + abs(w[3].z));
      #endif`);
    // The light grid ends below the ridges, and up there it would answer with its top layer: the dark inside of the
    // lofts. Above it there is only sky.
    s.fragmentShader = s.fragmentShader.replace('#include <aomap_fragment>', () => THREE.ShaderChunk.aomap_fragment.replace('vec2 gd = g.ba', `g = mix( g, vec4( 1.0, 0.0, 0.5, 0.5 ), smoothstep( ${(TOP - 0.7).toFixed(2)}, ${(TOP - 0.1).toFixed(2)}, ( cameraPosition + vFogW + wn * 0.32 ).y ) ); vec2 gd = g.ba`));
  };
  m.customProgramCacheKey = function () { return `${key.call(this)} batch`; };
  return m;
}
