// A seated character assembled from Blender parts: body_<outfit> (with arms + Neck/Cards
// anchors), head_<species> on the neck (Hat/Face/Mouth anchors), then hat, hair, glasses,
// facial hair, mouth item and neckwear. Tinted materials are swapped for cached copies, so 12
// players share materials whenever their colors match.
import * as THREE from 'three';
import { cloneModel, findPart } from '../models.js';
import { SKIN, CLOTH, HAIR, EYES, sanitizeAvatar } from '@shared/avatar.js';

const TINT = {
  Skin: (a) => SKIN[a.skin],
  Iris: (a) => EYES[a.eye],
  Skin2: (a) => SKIN[a.skin2],
  Shirt: (a) => CLOTH[a.shirt],
  Trim: (a) => CLOTH[a.trim],
  Pants: (a) => CLOTH[a.pants],
  Hat: (a) => CLOTH[a.hatColor],
  Hair: (a) => HAIR[a.hairColor],
  Neck: (a) => CLOTH[a.neckColor],
};
const tintCache = new Map();
const plainCache = new Map();

function tinted(base, hex) {
  const key = base.uuid + hex;
  let m = tintCache.get(key);
  if (!m) {
    m = base.clone();
    m.color.set(hex);
    // the sheen follows the fabric's own color (a white sheen washes dark clothes out to gray)
    if (m.sheen) m.sheenColor.set(hex).multiplyScalar(0.7);
    m.side = THREE.DoubleSide;
    tintCache.set(key, m);
  }
  return m;
}

function plain(base) {
  let m = plainCache.get(base.uuid);
  if (!m) {
    m = base.clone();
    m.side = THREE.DoubleSide;
    if (m.transparent) m.depthWrite = false;
    plainCache.set(base.uuid, m);
  }
  return m;
}

function dress(obj, look) {
  obj.traverse((o) => {
    if (o.name.endsWith('__Blink')) o.visible = false; // closed lids: only shown mid-blink
    if (!o.isMesh) return;
    const f = TINT[o.material.name];
    o.material = f ? tinted(o.material, f(look)) : plain(o.material);
    o.castShadow = true;
    o.receiveShadow = false; // overhead lamps would put every face in its own shadow; creases are baked in
  });
  return obj;
}

/** A dressed (tinted) clone of any avatar part, or null. */
export function dressedClone(name, look) {
  const m = cloneModel(name);
  return m ? dress(m, sanitizeAvatar(look)) : null;
}

function attach(parent, name, look) {
  if (!parent || !name) return null;
  const m = cloneModel(name);
  if (!m) return null;
  m.position.set(0, 0, 0);
  dress(m, look);
  parent.add(m);
  return m;
}

function fallbackBody(look) {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.3, 6, 12), new THREE.MeshStandardMaterial({ color: CLOTH[look.shirt] }));
  body.position.y = 0.68;
  g.add(body);
  const neck = new THREE.Group();
  neck.name = 'fallback__Neck';
  neck.position.y = 0.9;
  g.add(neck);
  return g;
}

function fallbackHead(look) {
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.2, 20, 14), new THREE.MeshStandardMaterial({ color: SKIN[look.skin] }));
  m.position.y = 0.2;
  const g = new THREE.Group();
  g.add(m);
  return g;
}

const _v = new THREE.Vector3();
const _q = new THREE.Quaternion();

// Heads are modeled large; this keeps the proportions of a person rather than a bobblehead.
const HEAD_SCALE = 0.88;
const EYE_RANGE = 0.42;

/** One-shot gestures layered on the base pose. */
const GESTURES = {
  knock: { dur: 1.0 },
  reach: { dur: 0.7 },
  wave: { dur: 1.4 },
  cheer: { dur: 2.2 },
  bounce: { dur: 0.6 },
  facepalm: { dur: 1.6 },
  shrug: { dur: 1.1 },
  dance: { dur: 2.6 },
  cry: { dur: 2.2 },
};

export class Avatar {
  /** standing: use the body_<outfit>_stand models (podium) instead of the seated ones. */
  constructor(look, { seed = 0, standing = false } = {}) {
    this.standing = standing;
    this.root = new THREE.Group();
    this.look = null;
    this.parts = null;
    this.seed = seed;
    this.phase = seed * 1.7;
    this.pose = 'hold'; // hold | rest | slump | happy | stand | champ
    this.gesture = null; // { kind, t }
    this.lookAt = null; // world point to turn the head toward
    this.headYaw = 0;
    this.headPitch = 0;
    this.eyeYaw = 0;
    this.eyePitch = 0;
    this.glance = { yaw: 0, pitch: 0, next: 0 };
    this.blink = { next: 1 + seed % 4, left: 0 };
    this.showHeld = true;
    this.setLook(look);
  }

  setLook(look) {
    look = sanitizeAvatar(look);
    if (this.look && JSON.stringify(look) === JSON.stringify(this.look)) return false;
    this.look = look;
    if (this.parts) this.root.remove(this.parts.body);
    const body = dress((this.standing && cloneModel(`body_${look.outfit}_stand`)) || cloneModel('body_' + look.outfit) || fallbackBody(look), look);
    const neckA = findPart(body, 'Neck') || body;
    const cardsA = findPart(body, 'Cards');
    const armL = findPart(body, 'ArmL');
    const armR = findPart(body, 'ArmR');
    const headPivot = new THREE.Group();
    neckA.add(headPivot);
    const head = dress(cloneModel('head_' + look.species) || fallbackHead(look), look);
    headPivot.add(head);
    headPivot.scale.setScalar(HEAD_SCALE);
    const hatA = findPart(head, 'Hat');
    const faceA = findPart(head, 'Face');
    const mouthA = findPart(head, 'Mouth');
    const hat = look.hat !== 'none' ? attach(hatA || head, 'hat_' + look.hat, look) : null;
    if (look.hair !== 'none') attach(head, 'hair_' + look.hair, look);
    if (look.glasses !== 'none') attach(faceA || head, 'glasses_' + look.glasses, look);
    if (look.facial !== 'none') attach(mouthA || head, 'facial_' + look.facial, look);
    if (look.mouth !== 'none') attach(mouthA || head, 'mouth_' + look.mouth, look);
    if (look.neck !== 'none') attach(neckA, 'neck_' + look.neck, look);
    const held = new THREE.Group(); // cards in hand go here (filled by the table)
    (cardsA || body).add(held);
    this.parts = {
      body, head, headPivot, armL, armR, held, hat,
      eyeL: findPart(head, 'EyeL'),
      eyeR: findPart(head, 'EyeR'),
      lids: findPart(head, 'Blink'),
      spin: hat ? findPart(hat, 'Spin') : null,
      armLRest: armL ? armL.quaternion.clone() : null,
      armRRest: armR ? armR.quaternion.clone() : null,
    };
    this.root.add(body);
    return true;
  }

  get held() {
    return this.parts.held;
  }

  /** World position just above the head (labels, emotes). */
  headTop(out = new THREE.Vector3()) {
    this.parts.headPivot.getWorldPosition(out);
    out.y += 0.62;
    return out;
  }

  play(kind) {
    if (!GESTURES[kind]) return;
    this.gesture = { kind, t: 0 };
  }

  update(dt, time) {
    const P = this.parts;
    if (!P) return;
    const t = time + this.phase;
    // breathing + a little sway
    P.body.scale.y = 1 + Math.sin(t * 1.9) * 0.008;
    let bodyY = 0;
    let lean = Math.sin(t * 0.6) * 0.012;
    // arm targets (radians about the shoulder's X axis: + = down/forward, - = up)
    let lx = 0, rx = 0, lz = 0, rz = 0;
    let pitch = 0;
    if (this.pose === 'slump') {
      lx = rx = 0.55;
      pitch = 0.35;
      lean += 0.08;
    } else if (this.pose === 'happy') {
      bodyY = Math.abs(Math.sin(t * 5)) * 0.02;
    } else if (this.pose === 'rest') {
      lx = rx = 0.25;
    } else if (this.pose === 'stand' || this.pose === 'champ') {
      // standing: arms relaxed at the sides (the champ bounces on their toes)
      lx = rx = 0.95;
      lz = 0.12;
      rz = -0.12;
      if (this.pose === 'champ') bodyY = Math.abs(Math.sin(t * 4)) * 0.025;
    }
    const g = this.gesture;
    if (g) {
      g.t += dt;
      const d = GESTURES[g.kind].dur;
      const k = g.t / d;
      const env = Math.sin(Math.min(1, k) * Math.PI);
      switch (g.kind) {
        case 'knock': {
          // raise the right fist, rap the table twice
          const rap = k < 0.25 ? -0.9 * (k / 0.25) : k < 0.85 ? -0.9 + 1.45 * Math.abs(Math.sin((k - 0.25) / 0.6 * Math.PI * 2)) : -0.9 * (1 - (k - 0.85) / 0.15);
          rx = rap;
          rz = 0.15 * env;
          pitch = 0.15 * env;
          break;
        }
        case 'reach':
          rx = -0.25 * env;
          lean -= 0.12 * env;
          break;
        case 'wave':
          rx = -2.3 * env;
          rz = -0.3 * env + Math.sin(g.t * 16) * 0.35 * env;
          break;
        case 'cheer':
          lx = rx = -2.4 * env;
          lz = 0.35 * env;
          rz = -0.35 * env;
          bodyY += Math.abs(Math.sin(g.t * 9)) * 0.05 * env;
          break;
        case 'bounce':
          bodyY += Math.sin(Math.min(1, k) * Math.PI) * 0.08;
          break;
        case 'facepalm':
          rx = -1.5 * env;
          rz = 0.6 * env;
          pitch = 0.3 * env;
          break;
        case 'dance': {
          // arms take turns pumping up, body bobs and sways
          const beat = g.t * 7;
          lx = (-1.6 - Math.sin(beat) * 0.9) * env;
          rx = (-1.6 + Math.sin(beat) * 0.9) * env;
          lz = 0.3 * env;
          rz = -0.3 * env;
          bodyY += Math.abs(Math.sin(beat)) * 0.06 * env;
          lean += Math.sin(beat * 0.5) * 0.12 * env;
          break;
        }
        case 'cry':
          // both hands to the face, shoulders shaking
          lx = rx = -1.35 * env;
          lz = -0.55 * env;
          rz = 0.55 * env;
          pitch = 0.35 * env;
          bodyY += Math.sin(g.t * 30) * 0.008 * env;
          break;
        case 'shrug':
          lx = rx = 0.3 * env;
          lz = -0.5 * env;
          rz = 0.5 * env;
          bodyY += 0.03 * env;
          break;
      }
      if (k >= 1) this.gesture = null;
    }
    const s = Math.min(1, dt * 12);
    if (P.armL) {
      P.armL.rotation.x += (lx - P.armL.rotation.x) * s;
      P.armL.rotation.z += (lz - P.armL.rotation.z) * s;
    }
    if (P.armR) {
      P.armR.rotation.x += (rx - P.armR.rotation.x) * s;
      P.armR.rotation.z += (rz - P.armR.rotation.z) * s;
    }
    P.body.position.y += (bodyY - P.body.position.y) * Math.min(1, dt * 20);
    P.body.rotation.x += (lean - P.body.rotation.x) * s;
    // head looks toward the action
    let yaw = Math.sin(t * 0.37) * 0.15;
    if (this.lookAt) {
      P.headPivot.parent.getWorldPosition(_v);
      const dir = this.lookAt.clone().sub(_v);
      this.root.getWorldQuaternion(_q);
      dir.applyQuaternion(_q.invert());
      yaw = THREE.MathUtils.clamp(Math.atan2(dir.x, dir.z), -1.1, 1.1);
      if (this.pose !== 'slump') pitch += THREE.MathUtils.clamp(-Math.atan2(dir.y, Math.hypot(dir.x, dir.z)) * 0.5, -0.2, 0.35);
    }
    this.headYaw += (yaw - this.headYaw) * Math.min(1, dt * 4);
    this.headPitch += (pitch - this.headPitch) * Math.min(1, dt * 5);
    P.headPivot.rotation.set(this.headPitch, this.headYaw, Math.sin(t * 0.8) * 0.04);
    this._eyes(dt, time, yaw, pitch, g);
    if (P.spin) P.spin.rotation.y += dt * 9;
    P.held.visible = this.showHeld;
  }

  /** The eyes lead the head toward what it's turning to, with small darts and blinks. */
  _eyes(dt, time, yaw, pitch, g) {
    const P = this.parts;
    if (!P.eyeL || !P.eyeR) return;
    const G = this.glance;
    if (time > G.next) {
      G.next = time + 0.6 + Math.random() * 2.6;
      G.yaw = (Math.random() - 0.5) * 0.24;
      G.pitch = (Math.random() - 0.5) * 0.1;
    }
    const wantYaw = THREE.MathUtils.clamp(yaw - this.headYaw + G.yaw, -EYE_RANGE, EYE_RANGE);
    const wantPitch = THREE.MathUtils.clamp(pitch - this.headPitch + G.pitch, -EYE_RANGE * 0.6, EYE_RANGE * 0.6);
    const s = Math.min(1, dt * 22); // eyes snap, heads drift
    this.eyeYaw += (wantYaw - this.eyeYaw) * s;
    this.eyePitch += (wantPitch - this.eyePitch) * s;
    P.eyeL.rotation.set(this.eyePitch, this.eyeYaw, 0);
    P.eyeR.rotation.set(this.eyePitch, this.eyeYaw, 0);
    const B = this.blink;
    if (time > B.next) {
      B.next = time + 1.8 + Math.random() * 4.5;
      B.left = 0.13;
    }
    B.left -= dt;
    if (P.lids) P.lids.visible = B.left > 0 || this.pose === 'slump' || (g != null && (g.kind === 'cry' || g.kind === 'facepalm'));
  }

  dispose() {
    this.root.removeFromParent();
  }
}
