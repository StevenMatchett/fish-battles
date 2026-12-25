// Dev only: poses soldiers on a floor, optionally with the server's hit capsules.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { ready } from './scene/assets.js';
import { People } from './scene/people.js';
import { eyeOf } from '@shared/physics.js';
import { STANCES, PRONE } from '@shared/constants.js';
const r = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); r.setSize(innerWidth, innerHeight); r.toneMapping = THREE.ACESFilmicToneMapping; r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; document.body.append(r.domElement);
const scene = new THREE.Scene(); scene.background = new THREE.Color(0x9aa3a8);
scene.environment = new THREE.PMREMGenerator(r).fromScene(new RoomEnvironment(), 0.04).texture; scene.environmentIntensity = 0.55;
const sun = new THREE.DirectionalLight(0xffe6c4, 3.2); sun.position.set(-4, 7, -5); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0005; sun.shadow.normalBias = 0.02; Object.assign(sun.shadow.camera, { left: -5, right: 5, top: 5, bottom: -5 }); scene.add(sun, sun.target);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(200, 200), new THREE.MeshStandardMaterial({ color: 0x7a7266, roughness: 1 })); floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
const cam = new THREE.PerspectiveCamera(30, innerWidth / innerHeight, 0.05, 200);
const caps = new THREE.Group(); scene.add(caps); const capMat = new THREE.MeshBasicMaterial({ color: 0xff2020, wireframe: true, transparent: true, opacity: 0.35 });
function cap(p, q, rad) { const a = new THREE.Vector3(...p), b = new THREE.Vector3(...q), m = new THREE.Mesh(new THREE.CapsuleGeometry(rad, a.distanceTo(b), 6, 12), capMat); m.position.copy(a).add(b).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); caps.add(m); }
await ready();
const people = new People(scene);
const Y0 = -50; // well below the town, so floorUnder finds nothing and feet use y
window.run = ({ list, t = 2, at = [0, 0.9, 0], from = [0, 1.3, -5], fov = 30, hit = false, death = 0, dt = 1 / 60, team = null }) => {
  people.clear(); caps.clear(); floor.position.y = Y0; sun.position.set(-4, Y0 + 7, -5); sun.target.position.set(0, Y0, 0);
  const st = list.map((s, i) => ({ slot: s.slot ?? i, alive: true, x: 0, z: 0, yaw: 0, pitch: 0, stance: 0, lean: 0, gun: 0, ...s, y: Y0 + (s.y || 0) }));
  const tm = (slot) => (team !== null ? team : (list[st.findIndex((q) => q.slot === slot)].team ?? 0));
  const n = Math.round(t / dt);
  for (let i = 0; i <= n; i++) {
    const back = (n - i) * dt;
    people.update(dt, st.map((s, j) => { const v = s.v || [0, 0], c = Math.cos(s.yaw), q = Math.sin(s.yaw), wx = v[0] * c + v[1] * q, wz = -v[0] * q + v[1] * c; const o = { ...s, x: s.x - wx * back, z: s.z - wz * back }; if (s.fire && i === n - 1) people.soldiers.get(s.slot).kick = 1; if (s.swing && i === n - Math.round((1 - s.swing) / 1.9 / dt)) people.soldiers.get(s.slot).swing = 1; return o; }), [], -1, tm);
  }
  if (death) for (let i = 0; i < death / dt; i++) people.update(dt, [], [], -1, tm);
  if (hit) for (const s of st) {
    const b = { ...s, eyeH: STANCES[s.stance].eye }, e = eyeOf(b);
    cap([e.x, e.y - 0.02, e.z], [e.x, e.y + 0.07, e.z], 0.16);
    if (s.stance === PRONE) { const bx = Math.sin(s.yaw), bz = Math.cos(s.yaw); cap([e.x + bx * 0.3, s.y + 0.26, e.z + bz * 0.3], [s.x + bx * 1.45, s.y + 0.16, s.z + bz * 1.45], 0.24); } else { const hip = s.y + b.eyeH * 0.52; cap([e.x, e.y - 0.36, e.z], [s.x, hip, s.z], 0.27); cap([s.x, hip, s.z], [s.x, s.y + 0.15, s.z], 0.2); }
  }
  cam.fov = fov; cam.position.set(from[0], from[1] + Y0, from[2]); cam.lookAt(at[0], at[1] + Y0, at[2]); cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  r.render(scene, cam); r.render(scene, cam); return { calls: r.info.render.calls, tris: r.info.render.triangles };
};
window.people = people; window.THREE = THREE; window.ok = true;
