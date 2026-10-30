// Procedural aquarium fishing net: a tilted hoop with a mesh bag below it and a long
// handle that reaches up out of the tank. Built in world units (hoop radius ~2).
import * as THREE from 'three';

const HANDLE_LEN = 70;

export function buildNet(handleLen = HANDLE_LEN) {
  const root = new THREE.Group();
  const inner = new THREE.Group();
  root.add(inner);
  const frameMat = new THREE.MeshStandardMaterial({ color: '#2fbf71', roughness: 0.45, emissive: new THREE.Color(0, 0, 0) });
  const bagMat = new THREE.MeshBasicMaterial({ color: '#f2f7ff', wireframe: true, transparent: true, opacity: 0.75 });
  const bagFill = new THREE.MeshBasicMaterial({ color: '#dff3ff', transparent: true, opacity: 0.12, depthWrite: false, side: THREE.DoubleSide });

  // hoop opening faces up, tilted toward the camera so it reads as an ellipse
  const hoopGroup = new THREE.Group();
  hoopGroup.rotation.x = 0.45;
  inner.add(hoopGroup);
  const hoop = new THREE.Mesh(new THREE.TorusGeometry(2, 0.13, 8, 32), frameMat);
  hoop.rotation.x = Math.PI / 2;
  hoopGroup.add(hoop);

  // bag: a lathe profile hanging below the hoop
  const pts = [];
  for (let i = 0; i <= 8; i++) {
    const k = i / 8;
    pts.push(new THREE.Vector2(2 * Math.sin((1 - k) * Math.PI * 0.5) * (0.35 + 0.65 * (1 - k * k * 0.6)) + 0.05, -k * 2.8));
  }
  pts.reverse();
  const bagGeo = new THREE.LatheGeometry(pts, 14);
  const bag = new THREE.Mesh(bagGeo, bagMat);
  const bagSkin = new THREE.Mesh(bagGeo, bagFill);
  bag.renderOrder = 4;
  bagSkin.renderOrder = 3;
  const bagGroup = new THREE.Group();
  bagGroup.add(bagSkin, bag);
  hoopGroup.add(bagGroup);

  // handle: from the back of the hoop straight up (slightly leaning) out of the water
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, handleLen, 8), frameMat);
  handle.position.set(0.9, handleLen / 2 + 0.2, -0.6);
  handle.rotation.z = -0.03;
  inner.add(handle);
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 1.2, 8), new THREE.MeshStandardMaterial({ color: '#1f8a52', roughness: 0.6 }));
  grip.position.set(0.9, 0.9, -0.6);
  inner.add(grip);

  return {
    root, inner, mats: [frameMat], glowMats: [],
    nodes: { tail: null, clawL: null, clawR: null, tentacles: null, tent: [], bag: bagGroup, hoop: hoopGroup },
  };
}
