// Draw one of everything while the loading screen is still up. The first time a material or texture is drawn the
// browser builds its shader and sends it to the graphics chip, which can hold up a frame for a long time: better here
// than when the first Drowned climbs out of the canal.
import * as THREE from 'three';
import { WEAPON_KEYS, DROWNED_KEYS } from '@shared/constants.js';

const AT = [0, 0]; // the picture is thrown away, so where they stand does not matter
const breathe = () => new Promise((r) => setTimeout(r)); // lets the loading bar move

export async function warm({ scene, camera, world, people, vm, fx, post, w = 64, h = 36 }) {
  post.resize(w, h);
  fx.setDepth?.(post.p.msaa ? post.depth.value : null, camera.near, camera.far, post.w, post.h);
  camera.aspect = w / h; camera.position.set(AT[0], 1.6, AT[1] + 5); camera.rotation.set(0, 0, 0); camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  const guns = WEAPON_KEYS.map((_, i) => i), fwd = new THREE.Vector3(0, 0, -1);
  const soldiers = guns.map((gun, i) => ({ slot: i, x: AT[0] - 2 + i * 0.8, y: 0, z: AT[1], yaw: 0, pitch: 0, stance: 0, lean: 0, alive: true, down: false, ads: false, sprint: false, air: false, reload: false, gun }));
  const tide = DROWNED_KEYS.map((_, kind) => ({ id: -1 - kind, kind, x: AT[0] - 1 + kind, y: 0, z: AT[1] + 1, yaw: 0, hp: 1 }));
  const draw = (hands) => post.render({ ...world.frameInfo(), dt: 0.016, time: 1, vm: hands ? vm : null, ads: 0 });
  // things off screen are skipped, and those are exactly the ones that would turn up later
  const seen = []; const everything = () => scene.traverse((o) => { if (o.frustumCulled) { o.frustumCulled = false; seen.push(o); } });
  try {
    for (const night of [true, false]) {
      world.setNight(night); vm.setNight(night); vm.setEnvironment?.(scene.environment, scene.environmentIntensity);
      for (const team of night ? [0] : [0, 1]) {
        people.clear();
        people.update(0.016, soldiers, night ? tide : [], -1, () => team);
        fx.setNades([[-1, AT[0], 1, AT[1]]]); fx.chip(AT[0], 1, AT[1], [0, 0, 0], 0.05, 1, [1, 1, 1]); fx.decals.mesh.visible = true; // no holes yet, but its shader is wanted
        fx.update(0.016); world.update(0.016, 1, camera.position, fwd);
        everything(); draw(false);
        await breathe();
      }
      for (const key of night ? WEAPON_KEYS : WEAPON_KEYS.slice(0, 1)) {
        vm.select(key);
        vm.update(0.016, { ads: 0, sprint: false, moving: false, dx: 0, dy: 0, reload: 0, lean: 0, yaw: 0, pitch: 0, hidden: false });
        draw(true);
        await breathe();
      }
    }
  } finally {
    for (const o of seen) o.frustumCulled = true;
    people.clear(); fx.clear(); world.setNight(false);
  }
}
