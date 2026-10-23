// Static batching: merges many static props into one mesh per material.
import * as THREE from 'three';
import { mergeGroup } from '../models.js';

/**
 * @param {THREE.Object3D[]} objects already positioned (world transforms are baked)
 * @param {(mat: THREE.Material) => THREE.Material} [remap] optional material replacement
 * @returns {THREE.Group}
 */
export function staticBatch(objects, remap) {
  const groups = new Map();
  for (const obj of objects) {
    obj.updateMatrixWorld(true);
    obj.traverse((o) => {
      if (!o.isMesh || !o.geometry) return;
      const material = Array.isArray(o.material) ? o.material[0] : o.material;
      const g = o.geometry.clone();
      for (const k of Object.keys(g.attributes)) {
        if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
      }
      if (!g.attributes.normal) g.computeVertexNormals();
      g.applyMatrix4(o.matrixWorld);
      if (!groups.has(material.uuid)) groups.set(material.uuid, { material, geos: [] });
      groups.get(material.uuid).geos.push(g);
    });
  }
  const out = new THREE.Group();
  for (const { material, geos } of groups.values()) {
    const mat = remap ? remap(material) : material;
    // ensure consistent vertex color presence
    const hasColor = geos.some((g) => g.attributes.color);
    if (hasColor) {
      for (const g of geos) {
        if (!g.attributes.color) {
          const c = new Float32Array(g.attributes.position.count * 3).fill(1);
          g.setAttribute('color', new THREE.BufferAttribute(c, 3));
        }
      }
    }
    const merged = mergeGroup(geos);
    if (merged) {
      merged.computeBoundingSphere();
      out.add(new THREE.Mesh(merged, mat));
    } else {
      for (const g of geos) out.add(new THREE.Mesh(g, mat));
    }
  }
  return out;
}
