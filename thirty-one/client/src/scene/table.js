// Everything at (and around) the table: seats laid out evenly around its edge (an oval at the
// bar, a long rounded rectangle in the kitchen — see locations.js), avatars on chairs, late
// joiners on stools, life tokens, the dealer button, held cards, the deck and
// the discard pile, showdown reveals, your own hand (attached to the camera) and the flights.
//
// The server's table state is authoritative: sync() puts every card where it belongs. Events
// (deal / swap / showdown ...) only add flights; a destination card stays hidden while a flight
// is heading to it, so animations never show a card twice.
import * as THREE from 'three';
import { Avatar } from './avatar.js';
import { Card3D, CARD_H } from './cards.js';
import { cloneModel, findPart } from '../models.js';
import { tween, ease } from './tween.js';
import { TABLE_Y } from './world.js';
import { locationOf } from '../locations.js';
import { evaluate, SUITS, isRed, fmtScore } from '@shared/cards.js';
import { EMOTES, DEAL_TIME, WIN_EMOTES, LOSE_EMOTES } from '@shared/constants.js';
import { sfx } from '../audio.js';
import { esc } from '../ui/dom.js';

const UP = new THREE.Vector3(0, 1, 0);
const CENTER = new THREE.Vector3(0, TABLE_Y, 0);
const STOOL_LIFT = 0.36;
const PILE_SCALE = 1.45;
const MAX_HELD = 4;
const LIFE_COLOR = '#e04848';
const HELD_SCALE = 0.8;
const CHIP_COLORS = ['#e04848', '#3a6fd8', '#2f9e5a', '#1f2026', '#f0b43c'];
export const DRESSING = { pos: new THREE.Vector3(-4.7, 0, 1.4), yaw: Math.PI / 2 };
// The winners' podium stands on the open floor by the neon wall, facing the table.
const PODIUM = { pos: new THREE.Vector3(-4.8, 0, 1.15), yaw: Math.PI / 6 }; // faces the open south floor: no chairs in the shot
// fallback stand spots (podium space, front = +z) if the model's podium__Spot anchors are missing
const PODIUM_SPOTS = [new THREE.Vector3(0, 0.72, 0.05), new THREE.Vector3(-0.84, 0.52, 0.05), new THREE.Vector3(0.84, 0.38, 0.05)];
const MEDALS = ['🥇', '🥈', '🥉'];
const CONFETTI_COLORS = ['#ff4d6d', '#ffd23f', '#3ddc97', '#5fe0ff', '#b48be0', '#ff9f43', '#ffffff'];

// Table and seat outlines are superellipses |x/a|^n + |z/b|^n = 1 (n = 2 is an ellipse).
function sePoint(sh, t) {
  const c = Math.cos(t);
  const si = Math.sin(t);
  return [sh.a * Math.sign(c) * Math.abs(c) ** (2 / sh.n), sh.b * Math.sign(si) * Math.abs(si) ** (2 / sh.n)];
}
const seValue = (sh, x, z) => Math.abs(x / sh.a) ** sh.n + Math.abs(z / sh.b) ** sh.n;

/** Angles at equal arc length around the seat outline; seat 0 sits at the front (+z). */
function seatAngles(n, sh) {
  const N = 1440;
  const pts = [];
  let L = 0;
  let prev = null;
  for (let i = 0; i <= N; i++) {
    const th = Math.PI / 2 + (i / N) * Math.PI * 2;
    const p = sePoint(sh, th);
    if (prev) L += Math.hypot(p[0] - prev[0], p[1] - prev[1]);
    pts.push({ th, s: L });
    prev = p;
  }
  const out = [];
  let j = 0;
  for (let k = 0; k < n; k++) {
    const want = (k / n) * L;
    while (j < N && pts[j + 1].s < want) j++;
    out.push(pts[j].th);
  }
  return out;
}

/** Frame of a seat at outline angle th: floor position, forward (into the table), right, and
 * the distance along forward to the table surface's edge. */
function seatFrame(th, loc) {
  const sh = loc.seats;
  const [x, z] = sePoint(sh, th);
  const pos = new THREE.Vector3(x, 0, z);
  // inward normal of the superellipse
  const gx = x ? (Math.sign(x) * Math.abs(x / sh.a) ** (sh.n - 1)) / sh.a : 0;
  const gz = z ? (Math.sign(z) * Math.abs(z / sh.b) ** (sh.n - 1)) / sh.b : 0;
  const fwd = new THREE.Vector3(-gx, 0, -gz).normalize();
  const right = new THREE.Vector3().crossVectors(fwd, UP).normalize();
  // distance to the felt / tablecloth edge: march, then bisect
  const felt = loc.felt;
  const inside = (t) => seValue(felt, pos.x + fwd.x * t, pos.z + fwd.z * t) <= 1;
  let lo = 0;
  let hi = 0;
  while (hi < 4 && !inside(hi)) {
    lo = hi;
    hi += 0.05;
  }
  for (let k = 0; k < 24; k++) {
    const mid = (lo + hi) / 2;
    if (inside(mid)) hi = mid;
    else lo = mid;
  }
  return { pos, fwd, right, yaw: Math.atan2(fwd.x, fwd.z), edge: hi, felt };
}

/**
 * Point on the felt in front of a seat: d meters past the felt edge, `side` to the player's
 * right — pulled back onto the table surface if that lands past the edge (the narrow ends of a
 * long table), keeping a small margin.
 */
function onFelt(f, d, side, y = TABLE_Y) {
  const p = f.pos.clone().addScaledVector(f.fwd, f.edge + d).addScaledVector(f.right, side).setY(y);
  if (f.felt) {
    const inner = { a: f.felt.a - 0.08, b: f.felt.b - 0.08, n: f.felt.n };
    let k = 0;
    while (seValue(inner, p.x, p.z) > 1 && k++ < 60) {
      p.x *= 0.98;
      p.z *= 0.98;
    }
  }
  return p;
}

/** Where late joiners sit (bar stools / kitchen island stools), facing the table. */
function stoolFrames(loc) {
  return loc.stools.map(([x, z]) => {
    const pos = new THREE.Vector3(x, 0, z);
    const fwd = new THREE.Vector3(-pos.x, 0, -pos.z).normalize();
    return { pos, fwd, right: new THREE.Vector3().crossVectors(fwd, UP).normalize(), yaw: Math.atan2(fwd.x, fwd.z), edge: 1, stool: true, lift: loc.stoolLift ?? STOOL_LIFT };
  });
}

const qFlatUp = (yaw) => new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0, 'YXZ')).premultiply(new THREE.Quaternion().setFromAxisAngle(UP, yaw));
const qFlatDown = (yaw) => new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI / 2, 0, 0, 'YXZ')).premultiply(new THREE.Quaternion().setFromAxisAngle(UP, yaw));

// ---------------------------------------------------------------- chips
const chipMats = new Map();
function chipMesh(color) {
  const m = cloneModel('chip') || new THREE.Mesh(new THREE.CylinderGeometry(0.026, 0.026, 0.01, 16), new THREE.MeshStandardMaterial());
  m.traverse((o) => {
    if (!o.isMesh) return;
    o.castShadow = true;
    if (o.material.name === 'Chip' || !o.material.name) {
      if (!chipMats.has(color)) {
        const mm = o.material.clone();
        mm.color.set(color);
        chipMats.set(color, mm);
      }
      o.material = chipMats.get(color);
    }
  });
  m.scale.setScalar(1.6);
  return m;
}
const CHIP_H = 0.0165;

class ChipPile {
  /** columns: how many stacks the chips spread over */
  constructor(columns = 3, spacing = 0.09, color = null) {
    this.color = color;
    this.group = new THREE.Group();
    this.columns = columns;
    this.spacing = spacing;
    this.count = -1;
  }
  slot(i) {
    const col = i % this.columns;
    const row = Math.floor(i / this.columns);
    const x = (col - (this.columns - 1) / 2) * this.spacing;
    return new THREE.Vector3(x, row * CHIP_H, (col % 2) * 0.03);
  }
  set(n) {
    n = Math.max(0, Math.min(60, n));
    if (n === this.count) return;
    while (this.group.children.length > n) this.group.remove(this.group.children[this.group.children.length - 1]);
    while (this.group.children.length < n) {
      const i = this.group.children.length;
      const c = chipMesh(this.color || CHIP_COLORS[Math.floor(i / this.columns) % CHIP_COLORS.length]);
      c.position.copy(this.slot(i));
      c.rotation.y = (i * 1.7) % 6.28;
      this.group.add(c);
    }
    this.count = n;
  }
  topWorld() {
    return this.group.localToWorld(this.slot(Math.max(0, this.count)));
  }
}

// ---------------------------------------------------------------- seats
class SeatView {
  constructor(table, slot, look) {
    this.slot = slot;
    this.avatar = new Avatar(look, { seed: slot });
    this.group = new THREE.Group();
    const loc = table.loc;
    this.chair = cloneModel(loc.chairs[slot % loc.chairs.length]);
    if (this.chair) {
      this.chair.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      this.group.add(this.chair);
    }
    this.avatarHolder = new THREE.Group();
    this.avatarHolder.add(this.avatar.root);
    this.group.add(this.avatarHolder);
    table.scene.add(this.group);
    // things on the felt, positioned in world space by layout()
    this.chips = new ChipPile(5, 0.07, LIFE_COLOR); // life tokens
    table.scene.add(this.chips.group);
    this.drink = cloneModel(loc.drinks[slot % loc.drinks.length]);
    if (this.drink) {
      this.drink.traverse((o) => { if (o.isMesh) { o.castShadow = true; if (o.material.transparent) o.material.depthWrite = false; } });
      this.drink.scale.setScalar(1.25);
      table.scene.add(this.drink);
    }
    this.held = [0, 1, 2, 3].map((i) => {
      const c = new Card3D({ shadows: true });
      c.scale.setScalar(HELD_SCALE);
      c.position.set((i - 1) * 0.06, 0.035 + (i === 1 ? 0.012 : 0), -0.016 + i * 0.004);
      c.rotation.set(-0.5, Math.PI, (i - 1) * -0.2, 'YXZ');
      c.visible = false;
      c.userData.pending = 0;
      this.avatar.held.add(c);
      return c;
    });
    this.reveal = [0, 1, 2].map(() => {
      const c = new Card3D({ shadows: true });
      c.visible = false;
      c.userData.pending = 0;
      table.scene.add(c);
      return c;
    });
    this.frame = null;
    this.stool = false;
  }

  place(f, snap) {
    const from = { p: this.group.position.clone(), yaw: this.group.rotation.y };
    const lift = f.stool ? f.lift ?? STOOL_LIFT : 0;
    const apply = (k) => {
      this.group.position.lerpVectors(from.p, f.pos, k);
      let dy = f.yaw - from.yaw;
      dy = Math.atan2(Math.sin(dy), Math.cos(dy));
      this.group.rotation.y = from.yaw + dy * k;
    };
    const changed = !this.frame || this.frame.pos.distanceTo(f.pos) > 1e-3;
    this.frame = f;
    this.stool = !!f.stool;
    if (this.chair) this.chair.visible = !f.stool;
    this.avatarHolder.position.y = lift;
    if (snap || !changed) apply(1);
    else tween({ dur: 0.7, ease: ease.inOut, update: apply });
    const felt = !f.stool;
    this.chips.group.visible = felt;
    if (this.drink) this.drink.visible = felt;
    if (felt) {
      this.chips.group.position.copy(onFelt(f, 0.1, 0.3, TABLE_Y + 0.002));
      this.chips.group.rotation.y = f.yaw;
      if (this.drink) {
        this.drink.position.copy(onFelt(f, 0.05, -0.36, TABLE_Y));
        this.drink.rotation.y = f.yaw + 0.6;
      }
    }
  }

  dispose(table) {
    for (const o of [this.group, this.chips.group, this.drink, ...this.reveal]) if (o) table.scene.remove(o);
  }
}

// ---------------------------------------------------------------- the table
export class TableView {
  /**
   * @param {import('./world.js').World} world
   * @param {import('./labels.js').Labels} labels
   */
  constructor(world, labels, locationKey = 'bar') {
    this.world = world;
    this.scene = world.scene;
    this.labels = labels;
    this.seats = new Map(); // slot -> SeatView
    this.frames = new Map(); // slot -> frame (current layout)
    this.you = -1;
    this.table = null;
    this.mode = 'dressing'; // dressing | seat | overview
    this.flights = 0;
    this.chipFlights = 0;
    this.sel = { hand: -1 };
    this.hover = null;
    this.lean = 0;
    this.sidePanel = false;
    this.loc = null;
    this.stoolMeshes = [];
    this.stoolFrames = [];
    this._buildStatic();
    this.preview = new Avatar(undefined, { seed: 99 });
    this.previewGroup = new THREE.Group();
    this.previewChair = null;
    this.previewGroup.add(this.preview.root);
    this.previewGroup.position.copy(DRESSING.pos);
    this.previewGroup.rotation.y = DRESSING.yaw;
    this.previewSpin = 0;
    this.scene.add(this.previewGroup);
    this.setLocation(locationKey);
    world.onFrame.add((dt, t) => this.update(dt, t));
  }

  /**
   * Switch to another location's chairs, drinks and stools (the World swaps the room itself).
   * Seat views are rebuilt on the next setPlayers().
   * @returns {boolean} whether anything changed
   */
  setLocation(key) {
    const loc = locationOf(key);
    if (this.loc === loc) return false;
    this.loc = loc;
    for (const m of this.stoolMeshes) this.scene.remove(m);
    this.stoolMeshes = [];
    this.stoolFrames = stoolFrames(loc);
    for (const f of this.stoolFrames) {
      const s = cloneModel(loc.stool);
      if (!s) continue;
      s.position.copy(f.pos);
      s.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
      this.scene.add(s);
      this.stoolMeshes.push(s);
    }
    for (const [slot, sv] of this.seats) {
      sv.dispose(this);
      this.labels.dropTag(slot);
    }
    this.seats.clear();
    this.frames = new Map();
    if (this.previewChair) this.previewGroup.remove(this.previewChair);
    this.previewChair = cloneModel(loc.chairs[0]);
    if (this.previewChair) this.previewGroup.add(this.previewChair);
    return true;
  }

  _buildStatic() {
    // the deck (stock) and the discard pile in the middle, turned toward this viewer
    this.piles = new THREE.Group();
    this.piles.position.set(0, TABLE_Y + 0.002, 0);
    this.scene.add(this.piles);
    this.stockGroup = new THREE.Group();
    this.stockGroup.position.set(-0.2, 0, 0);
    this.stockGroup.scale.setScalar(PILE_SCALE);
    const edge = new THREE.Mesh(new THREE.BoxGeometry(0.155, 1, CARD_H - 0.005), new THREE.MeshStandardMaterial({ color: '#efe6d2', roughness: 0.85 }));
    edge.castShadow = true;
    edge.receiveShadow = true;
    this.stockEdge = edge;
    this.stockTop = new Card3D({ shadows: true });
    this.stockTop.rotation.x = -Math.PI / 2; // unknown face = back on both sides; glow stays underneath
    this.stockTop.userData.pile = 'stock';
    this.stockTop.userData.pending = 0;
    this.stockGroup.add(edge, this.stockTop);
    this.piles.add(this.stockGroup);
    this.discardGroup = new THREE.Group();
    this.discardGroup.position.set(0.2, 0, 0.0);
    this.discardGroup.scale.setScalar(PILE_SCALE);
    this.discardUnder = new Card3D();
    this.discardUnder.rotation.set(-Math.PI / 2, 0, 0.12);
    this.discardUnder.position.y = 0.0005;
    this.discardCard = new Card3D({ shadows: true });
    this.discardCard.rotation.set(-Math.PI / 2, 0, -0.04);
    this.discardCard.position.y = 0.002;
    this.discardCard.userData.pile = 'discard';
    this.discardCard.userData.pending = 0;
    this.discardGroup.add(this.discardUnder, this.discardCard);
    this.piles.add(this.discardGroup);
    this._setStock(0);
    this.discardCard.visible = false;
    this.discardUnder.visible = false;
    // dealer button
    this.dealerBtn = cloneModel('dealer') || new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.02, 24), new THREE.MeshStandardMaterial({ color: '#fff' }));
    this.dealerBtn.scale.setScalar(1.3);
    this.dealerBtn.visible = false;
    this.scene.add(this.dealerBtn);
    // your own hand, attached to the camera
    this.fan = [0, 1, 2, 3].map((i) => {
      const c = new Card3D({ overlay: true });
      c.visible = false;
      c.userData.pending = 0;
      c.userData.hand = i;
      this.world.camera.add(c);
      return c;
    });
  }

  _setStock(n) {
    const h = Math.max(0.0005, Math.min(n, 104) * 0.0009);
    this.stockEdge.scale.y = h;
    this.stockEdge.position.y = h / 2;
    this.stockTop.position.y = h + 0.0006;
    this.stockGroup.visible = n > 0;
  }

  // ---------------------------------------------------------------- layout
  /**
   * @param {Map<number, any>} players slot -> {name, avatar, seated, ...}
   * @param {number[]} seated slots at the table in seat order
   */
  setPlayers(players, seated, you) {
    this.you = you;
    const angles = seatAngles(Math.max(1, seated.length), this.loc.seats);
    // rotate the ring so this viewer's own seat is at the front (+z) — same seat ORDER for all
    const mine = seated.indexOf(you);
    const frames = new Map();
    seated.forEach((slot, i) => {
      const k = mine >= 0 ? (i - mine + seated.length) % seated.length : i;
      frames.set(slot, seatFrame(angles[k], this.loc));
    });
    let stoolI = 0;
    for (const p of players.values()) if (!frames.has(p.slot)) frames.set(p.slot, this.stoolFrames[stoolI++ % this.stoolFrames.length]);
    for (const [slot, sv] of this.seats) {
      if (!players.has(slot)) {
        sv.dispose(this);
        this.labels.dropTag(slot);
        this.seats.delete(slot);
      }
    }
    for (const p of players.values()) {
      let sv = this.seats.get(p.slot);
      const fresh = !sv;
      if (!sv) {
        sv = new SeatView(this, p.slot, p.avatar);
        this.seats.set(p.slot, sv);
      } else sv.avatar.setLook(p.avatar);
      sv.place(frames.get(p.slot), fresh);
      sv.mine = p.slot === you;
    }
    this.frames = frames;
    const myF = frames.get(you);
    if (myF) this.piles.rotation.y = Math.atan2(-myF.fwd.x, -myF.fwd.z);
    this._placeDealer(false);
  }

  myFrame() {
    return this.frames.get(this.you) || null;
  }

  _heldCard(slot, i) {
    if (slot === this.you) return this.fan[i];
    return this.seats.get(slot)?.held[i] || null;
  }

  _placeDealer(animate) {
    const t = this.table;
    const f = t && t.dealer >= 0 ? this.frames.get(t.dealer) : null;
    if (!f || f.stool || !t || t.phase === 'over') {
      this.dealerBtn.visible = false;
      return;
    }
    const target = onFelt(f, 0.16, -0.1, TABLE_Y + 0.001);
    this.dealerBtn.visible = true;
    if (animate && this.dealerBtn.position.lengthSq() > 0) {
      const from = this.dealerBtn.position.clone();
      tween({ dur: 0.6, update: (k) => this.dealerBtn.position.lerpVectors(from, target, k).setY(TABLE_Y + 0.001 + Math.sin(k * Math.PI) * 0.15) });
    } else this.dealerBtn.position.copy(target);
  }

  // ---------------------------------------------------------------- authoritative sync
  sync(table) {
    const prev = this.table;
    this.table = table;
    if (!table) {
      for (const c of this.fan) c.visible = false;
      for (const sv of this.seats.values()) {
        for (const c of [...sv.held, ...sv.reveal]) c.visible = false;
        sv.chips.set(0);
        sv.avatar.pose = 'hold';
      }
      this._setStock(0);
      this.discardCard.visible = false;
      this.discardUnder.visible = false;
      this.dealerBtn.visible = false;
      this.labels.clearBadges();
      return;
    }
    // Faces always follow the server, even for a card a flight is still heading to: it stays
    // hidden until the flight lands, and must not land showing last hand's card.
    const show = (c, on) => {
      c.visible = on && c.userData.pending === 0;
    };
    const live = table.phase !== 'over';
    if (this.flights === 0 || !this.stockGroup.visible) this._setStock(live ? table.stock : 0);
    if (table.discard != null) this.discardCard.setFace(table.discard);
    show(this.discardCard, live && table.discard != null);
    this.discardUnder.visible = live && table.discardCount > 1;
    const reveal = table.phase === 'showdown' && table.result ? new Map(table.result.reveal.map((r) => [r.slot, r])) : null;
    for (const s of table.seats) {
      const sv = this.seats.get(s.slot);
      if (!sv) continue;
      const r = reveal?.get(s.slot);
      const holding = s.inHand && !r && live;
      if (s.slot === this.you) {
        const hand = table.you?.hand || [];
        this.fan.forEach((c, i) => {
          if (hand[i] != null) c.setFace(hand[i]);
          show(c, holding && hand[i] != null);
        });
      } else sv.held.forEach((c, i) => show(c, holding && i < s.cards));
      sv.reveal.forEach((c, i) => {
        if (r) c.setFace(r.cards[i]);
        show(c, !!r);
      });
      if (r) this._layoutReveal(sv);
      if (this.chipFlights === 0) sv.chips.set(s.out || s.left ? 0 : s.lives);
      const lost = table.phase === 'showdown' && table.result?.losers.includes(s.slot);
      sv.avatar.pose = s.out || s.left ? 'slump' : lost ? 'slump' : table.phase === 'showdown' ? 'happy' : 'hold';
    }
    if (table.phase !== 'showdown') this.labels.clearBadges();
    if (!prev || prev.dealer !== table.dealer || prev.phase !== table.phase) this._placeDealer(!!prev && prev.dealer !== table.dealer);
    if (!myTurnOf(table, this.you)) this.sel.hand = -1;
  }

  _layoutReveal(sv) {
    const f = sv.frame;
    const me = this.myFrame();
    if (!f || f.stool) return;
    const yaw = me ? Math.atan2(-me.fwd.x, -me.fwd.z) : f.yaw + Math.PI;
    sv.reveal.forEach((c, i) => {
      c.position.copy(onFelt(f, 0.3, (i - 1) * 0.175, TABLE_Y + 0.003 + i * 0.0008));
      c.quaternion.copy(qFlatUp(yaw));
      c.scale.setScalar(1.08);
    });
  }

  // ---------------------------------------------------------------- flights
  /**
   * Fly a stand-in card from `from` (Object3D or {pos, quat, scale}) to the Object3D `to`.
   * `to` is hidden until the flight lands.
   */
  fly(from, to, face, { dur = 0.55, delay = 0, arc = 0.25, sound = 'card', land, hideTo = true } = {}) {
    const overlay = !!to.overlay;
    const proxy = new Card3D({ overlay });
    proxy.setFace(face);
    proxy.visible = false;
    this.scene.add(proxy);
    if (hideTo) {
      to.userData.pending = (to.userData.pending || 0) + 1;
      to.visible = false;
    }
    this.flights++;
    const p0 = new THREE.Vector3(), q0 = new THREE.Quaternion(), s0 = new THREE.Vector3();
    const p1 = new THREE.Vector3(), q1 = new THREE.Quaternion(), s1 = new THREE.Vector3();
    const capture = () => {
      if (from.isObject3D) {
        from.updateWorldMatrix(true, false);
        from.matrixWorld.decompose(p0, q0, s0);
      } else {
        p0.copy(from.pos);
        q0.copy(from.quat);
        s0.setScalar(from.scale || 1);
      }
    };
    capture();
    tween({
      dur, delay, ease: ease.inOut,
      start: () => {
        if (from.isObject3D) capture();
        proxy.visible = true;
        if (sound) sfx(sound);
      },
      update: (k) => {
        to.updateWorldMatrix(true, false);
        to.matrixWorld.decompose(p1, q1, s1);
        proxy.position.lerpVectors(p0, p1, k);
        proxy.position.y += Math.sin(k * Math.PI) * arc;
        proxy.quaternion.slerpQuaternions(q0, q1, k);
        proxy.scale.lerpVectors(s0, s1, k);
      },
      done: () => {
        this.scene.remove(proxy);
        this.flights--;
        if (hideTo) {
          to.userData.pending = Math.max(0, to.userData.pending - 1);
          if (to.userData.pending === 0) to.visible = true;
        }
        land?.();
        if (this.flights === 0 && this.table) this.sync(this.table);
      },
    });
  }

  flyChip(fromPos, toPos, { delay = 0, color = LIFE_COLOR, land } = {}) {
    const c = chipMesh(color);
    c.visible = false;
    this.scene.add(c);
    this.chipFlights++;
    tween({
      dur: 0.7, delay, ease: ease.inOut,
      start: () => { c.visible = true; },
      update: (k) => {
        c.position.lerpVectors(fromPos, toPos, k);
        c.position.y += Math.sin(k * Math.PI) * 0.35;
        c.rotation.x = k * 8;
      },
      done: () => {
        this.scene.remove(c);
        this.chipFlights--;
        sfx('chip');
        land?.();
        if (this.chipFlights === 0 && this.table) this.sync(this.table);
      },
    });
  }

  _stockOrigin() {
    this.stockTop.updateWorldMatrix(true, false);
    const p = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
    this.stockTop.matrixWorld.decompose(p, q, sc);
    return { pos: p, quat: q, scale: sc.x };
  }

  // ---------------------------------------------------------------- events
  event(ev) {
    switch (ev.k) {
      case 'deal': return this._onDeal(ev);
      case 'draw': return this._onDraw(ev);
      case 'discard': return this._onDiscard(ev);
      case 'knock': {
        const sv = this.seats.get(ev.slot);
        sv?.avatar.play('knock');
        setTimeout(() => sfx('knock'), 250);
        this.labels.bubble(ev.slot, () => this._head(ev.slot), '👊 KNOCK KNOCK!', { cls: 'knock', dur: 2.6 });
        return;
      }
      case 'reshuffle':
        sfx('shuffle');
        return;
      case 'timeout':
        this.labels.bubble(ev.slot, () => this._head(ev.slot), '⏰ Too slow!', { dur: 1.8 });
        return;
      case 'showdown': return this._onShowdown(ev);
    }
  }

  _onDeal(ev) {
    this.labels.clearBadges();
    for (const sv of this.seats.values()) for (const c of [...sv.reveal, ...sv.held]) c.visible = false;
    for (const c of this.fan) c.visible = false;
    this.discardCard.visible = false;
    this.discardUnder.visible = false;
    this.table = { ...(this.table || {}), dealer: ev.dealer, phase: 'deal' };
    this._placeDealer(true);
    this._setStock(52 * (ev.decks || 1));
    sfx('shuffle');
    const n = ev.order.length;
    const step = Math.min(0.075, (DEAL_TIME - 0.9) / (n * 3 + 1));
    const origin = this._stockOrigin();
    let k = 0;
    for (let r = 0; r < 3; r++) {
      for (const slot of ev.order) {
        const to = this._heldCard(slot, r);
        if (to) this.fly(origin, to, null, { dur: 0.42, delay: 0.35 + k++ * step, arc: 0.18 });
      }
    }
    this.fly(origin, this.discardCard, ev.upcard, { dur: 0.5, delay: 0.45 + k * step, arc: 0.2, sound: 'flip', land: () => this.discardCard.setFace(ev.upcard) });
  }

  _onDraw(ev) {
    const sv = this.seats.get(ev.slot);
    sv?.avatar.play('reach');
    const to = this._heldCard(ev.slot, 3);
    if (!to) return;
    if (ev.from === 'discard') {
      this.discardCard.updateWorldMatrix(true, false);
      const p = new THREE.Vector3(), q = new THREE.Quaternion(), sc = new THREE.Vector3();
      this.discardCard.matrixWorld.decompose(p, q, sc);
      this.fly({ pos: p, quat: q, scale: sc.x }, to, ev.card, { dur: 0.5, arc: 0.25, sound: 'flip' });
      this.discardCard.visible = false;
    } else {
      this.fly(this._stockOrigin(), to, null, { dur: 0.5, arc: 0.25, sound: 'card' });
    }
  }

  _onDiscard(ev) {
    const from = this._heldCard(ev.slot, ev.slot === this.you ? ev.hi : Math.min(ev.hi, 3));
    if (!from) return;
    this.fly(from, this.discardCard, ev.card, { dur: 0.5, arc: 0.22, sound: 'card', land: () => this.discardCard.setFace(ev.card) });
    if (ev.slot === this.you) {
      // close the gap in your fan right away
      from.visible = false;
    }
    this.sel.hand = -1;
  }

  _onShowdown(ev) {
    const losers = new Set(ev.losers);
    ev.reveal.forEach((r, j) => {
      const sv = this.seats.get(r.slot);
      if (!sv) return;
      this._layoutReveal(sv);
      r.cards.forEach((id, i) => {
        const from = this._heldCard(r.slot, i);
        const to = sv.reveal[i];
        to.setFace(id);
        if (from && from.visible) {
          this.fly(from, to, id, { dur: 0.6, delay: 0.3 + j * 0.12 + i * 0.05, arc: 0.18, sound: i === 0 ? 'flip' : null });
          from.userData.pending = 0;
          from.visible = false;
        } else to.visible = true;
      });
      // everyone lays their hand down on the felt...
      setTimeout(() => sv.avatar.play('reach'), 150 + j * 120);
      const lost = losers.has(r.slot);
      const col = isRed(r.suit) ? 'red' : 'blk';
      const blitz = ev.blitz.includes(r.slot);
      // ...and their score sits on the table right above the cards
      setTimeout(() => {
        const score = r.trips ? `${fmtScore(r.total)}<span class="trips">three of a kind</span>` : `${fmtScore(r.total)}<span class="${col}">${SUITS[r.suit]}</span>`;
        const who = r.slot === this.you ? 'You' : esc(this.names?.(r.slot) ?? '');
        this.labels.badge(r.slot, () => sv.reveal[1].position, `<span class="sb-name">${who}</span><b>${score}</b>${blitz ? '<i>🎯 31!</i>' : lost ? `<i class="lost">−${ev.lost[r.slot]} ❤️</i>` : ''}`, (lost ? 'lose' : blitz ? 'win' : '') + (r.slot === this.you ? ' mine' : ''));
        if (blitz) sv.avatar.play('cheer');
        else if (lost) sv.avatar.play('facepalm');
      }, 700 + j * 110);
    });
    // life tokens fly off the losers' piles
    setTimeout(() => {
      for (const slot of ev.losers) {
        const sv = this.seats.get(slot);
        if (!sv) continue;
        const n = Math.min(ev.lost[slot] || 1, sv.chips.count);
        for (let i = 0; i < n; i++) {
          const from = sv.chips.topWorld();
          sv.chips.set(sv.chips.count - 1);
          const away = from.clone().add(new THREE.Vector3(0, 0.9, 0));
          this.flyChip(from, away, { delay: i * 0.15 });
        }
        this.labels.float(() => this._head(slot), `−${ev.lost[slot]} ❤️`, 'bad');
        if (ev.eliminated.includes(slot)) {
          setTimeout(() => this.labels.bubble(slot, () => this._head(slot), '💀 Out!', { dur: 3, cls: 'bad' }), 900);
        }
      }
    }, 1700);
  }
  emote(slot, id) {
    const sv = this.seats.get(slot);
    if (!sv) return;
    this.labels.bubble(slot, () => this._head(slot), `<span class="emo">${EMOTES[id] || '…'}</span>`, { dur: 2.2, cls: 'emote' });
    sv.avatar.play(['wave', 'bounce', 'bounce', 'facepalm', 'shrug', 'cheer', 'facepalm', 'bounce'][id] || 'bounce');
  }

  _head(slot) {
    const sv = this.seats.get(slot);
    return sv ? sv.avatar.headTop() : CENTER.clone();
  }

  // ---------------------------------------------------------------- picking
  pick(x, y) {
    const objs = [];
    for (const c of this.fan) if (c.visible) objs.push(c.front);
    if (this.stockGroup.visible) objs.push(this.stockTop.front, this.stockTop.back, this.stockEdge);
    if (this.discardCard.visible) objs.push(this.discardCard.front);
    if (!objs.length) return null;
    const hit = this.world.pick(x, y, objs)[0];
    if (!hit) return null;
    if (hit.object === this.stockEdge) return { type: 'stock' };
    const card = hit.object.userData.card;
    if (card.userData.hand != null) return { type: 'hand', i: card.userData.hand };
    if (card.userData.pile) return { type: card.userData.pile };
    return null;
  }

  setHover(h) {
    this.hover = h;
  }

  /** Your total if you throw away hand[hi] (while holding 4 cards). */
  previewDiscard(hi) {
    const t = this.table;
    if (!t || !t.you || t.you.hand.length < 4) return null;
    return evaluate(t.you.hand.filter((_, i) => i !== hi), t.trips);
  }

  // ---------------------------------------------------------------- per frame
  _layoutFan(dt) {
    const cam = this.world.camera;
    const aspect = cam.aspect || 1.6;
    const dist = 0.6;
    const halfH = Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * dist;
    const halfW = halfH * aspect;
    const narrow = aspect < 1.2;
    const t = this.table;
    const n = Math.max(3, t?.you?.hand.length || 3);
    const mine = myTurnOf(t, this.you);
    const discarding = mine && t.step === 'discard';
    const baseX = narrow ? 0 : Math.min(halfW * 0.42, 0.19);
    const spread = (narrow ? halfW * 0.45 : 0.1) * (n > 3 ? 0.85 : 1);
    this.fan.forEach((c, i) => {
      const id = t?.you?.hand[i];
      const forbidden = discarding && id != null && id === t.you.took;
      const hov = discarding && !forbidden && this.hover && this.hover.type === 'hand' && this.hover.i === i;
      const isNew = discarding && id != null && id === t.you.drawn;
      const lift = (hov ? 0.035 : 0) + (isNew ? 0.015 : 0);
      const k = i - (n - 1) / 2;
      const target = new THREE.Vector3(baseX + k * spread, -halfH + 0.1 + lift - Math.abs(k) * 0.008, -dist + i * 0.002);
      c.position.lerp(target, Math.min(1, dt * 14));
      c.rotation.set(-0.12, 0, -k * 0.08);
      c.scale.setScalar(narrow ? 0.55 : 0.62);
      c.setGlow(hov ? '#ff7a6b' : forbidden ? null : isNew ? '#ffd84a' : null);
    });
  }

  update(dt, time) {
    // preview avatar on the dressing chair
    this.previewSpin *= Math.exp(-dt * 0.6);
    this.previewGroup.rotation.y = DRESSING.yaw + this.previewSpin;
    this.preview.lookAt = this.world.camera.position.clone();
    this.preview.update(dt, time);
    this.previewGroup.visible = this.mode === 'dressing';
    const t = this.table;
    const turnSlot = t && t.phase === 'turn' ? t.turn : -1;
    const lookTarget = turnSlot >= 0 ? this._head(turnSlot).setY(1.2) : CENTER.clone().setY(0.9);
    for (const sv of this.seats.values()) {
      // your own hat would block your view from right behind your head
      if (sv.avatar.parts.hat) sv.avatar.parts.hat.visible = !(sv.mine && this.mode === 'seat');
      sv.avatar.lookAt = sv.slot === turnSlot ? CENTER.clone() : lookTarget;
      // the cards in your character's hands follow your on-screen hand, flights and all
      // (seen from behind, their left to right is reversed)
      if (sv.mine) {
        const n = Math.max(3, t?.you?.hand.length || 3);
        sv.held.forEach((c, i) => {
          const shown = this.fan[n - 1 - i];
          c.visible = !!shown?.visible;
          if (c.visible) c.setFace(shown.face);
        });
      }
      sv.avatar.update(dt, time);
    }
    // pile highlights when it's your turn to draw
    const mine = myTurnOf(t, this.you);
    const drawing = mine && t.step === 'draw';
    const hs = drawing && this.hover?.type === 'stock';
    const hd = drawing && this.hover?.type === 'discard';
    this.stockTop.setGlow(hs ? '#9ee6ff' : drawing ? '#3ad17a' : null);
    this.discardCard.setGlow(hd ? '#9ee6ff' : drawing ? '#3ad17a' : null);
    this.stockGroup.position.y = hs ? 0.015 : 0;
    this.discardGroup.position.y = hd ? 0.015 : 0;
    this._layoutFan(dt);
    // camera
    this.lean += ((mine ? 1 : 0) - this.lean) * Math.min(1, dt * 2.5);
    if (this.mode === 'seat') this._seatCamera();
    else if (this.mode === 'dressing') this._dressingCamera();
    else if (this.mode === 'overview') this._overviewCamera(time);
    else if (this.mode === 'podium') this._podiumCamera();
    if (this.podium) this._updatePodium(dt, time);
  }

  _seatCamera() {
    const f = this.myFrame();
    if (!f) return this._overviewCamera(this.world.time);
    const lift = f.stool ? f.lift ?? STOOL_LIFT : 0;
    const lean = this.lean;
    const pos = f.pos.clone().addScaledVector(f.fwd, -0.85 + lean * 0.3).addScaledVector(f.right, 0.55 - lean * 0.12).setY(1.9 + lift - lean * 0.12);
    const look = f.stool ? CENTER.clone() : f.pos.clone().lerp(new THREE.Vector3(0, 0, 0), 0.62 + lean * 0.1).addScaledVector(f.right, 0.12).setY(TABLE_Y - lean * 0.05);
    this.world.setCamera(pos, look, { fov: 54, viewOffsetX: this.sidePanel && window.innerWidth > 900 ? -0.13 : 0 });
  }

  _dressingCamera() {
    const fwd = new THREE.Vector3(Math.sin(DRESSING.yaw), 0, Math.cos(DRESSING.yaw));
    const side = new THREE.Vector3().crossVectors(fwd, UP);
    const pos = DRESSING.pos.clone().addScaledVector(fwd, 2.7).setY(1.15);
    const look = DRESSING.pos.clone().setY(0.72);
    this.world.setCamera(pos, look, { fov: 42, viewOffsetX: window.innerWidth > 900 ? -0.22 : 0 });
  }

  _overviewCamera(time) {
    const a = time * 0.05;
    this.world.setCamera(new THREE.Vector3(Math.cos(a) * 5.2, 3.4, Math.sin(a) * 4.0), new THREE.Vector3(0, 0.6, 0), { fov: 50 });
  }

  _podiumCamera() {
    const fwd = new THREE.Vector3(Math.sin(PODIUM.yaw), 0, Math.cos(PODIUM.yaw));
    const pos = PODIUM.pos.clone().addScaledVector(fwd, 4.7).setY(2.0);
    // never let the camera leave the room (the south wall is close behind it)
    const r = this.loc.room;
    pos.x = THREE.MathUtils.clamp(pos.x, r.minX + 0.3, r.maxX - 0.3);
    pos.z = THREE.MathUtils.clamp(pos.z, -r.maxY + 0.3, -r.minY - 0.3);
    const look = PODIUM.pos.clone().setY(1.4);
    this.world.setCamera(pos, look, { fov: 50, viewOffsetX: window.innerWidth > 900 ? -0.18 : 0 });
  }

  // ---------------------------------------------------------------- game over podium
  /**
   * Top 3 drop onto the podium under confetti; everyone cycles through the funny emotes the
   * server picked for them (podium players emote up there, the rest at their seats).
   * @param {{standings:any[], winners:number[], fun?:Record<string, number[]>}} g
   * @param {Map<number, any>} players
   */
  showPodium(g, players) {
    this.hidePodium();
    const group = new THREE.Group();
    group.position.copy(PODIUM.pos);
    group.rotation.y = PODIUM.yaw;
    // the Blender podium, or a simple stand-in so the winners never stand on thin air
    const model = cloneModel('podium') || fallbackPodium();
    model.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });
    group.add(model);
    this.scene.add(group);
    const top = g.standings.filter((s) => !s.left && players.has(s.slot)).slice(0, 3);
    const onPodium = top.map((s, i) => {
      const p = players.get(s.slot);
      const avatar = new Avatar(p.avatar, { seed: 50 + i, standing: true });
      avatar.showHeld = false;
      avatar.pose = i === 0 ? 'champ' : 'stand';
      const holder = new THREE.Group();
      // standing on top of their block (anchors come from the Blender model)
      const anchorNode = model && findPart(model, `Spot${i + 1}`);
      const rest = anchorNode ? anchorNode.position.clone() : PODIUM_SPOTS[i].clone();
      holder.position.copy(rest).setY(rest.y + 2.5);
      holder.add(avatar.root);
      group.add(holder);
      tween({ dur: 0.75, delay: 0.5 + (2 - i) * 0.45, ease: ease.outBack, update: (k) => holder.position.set(rest.x, rest.y + 2.5 * (1 - k), rest.z), done: () => { sfx(i === 0 ? 'blitz' : 'chip'); avatar.play(i === 0 ? 'cheer' : 'bounce'); } });
      return { slot: s.slot, place: i, avatar, holder, name: p.name };
    });
    // emote queues: [entity, emote list, next time]
    const fun = g.fun || {};
    const queue = [];
    for (const [slotStr, list] of Object.entries(fun)) {
      const slot = Number(slotStr);
      const pool = g.winners.includes(slot) ? WIN_EMOTES : LOSE_EMOTES;
      const emotes = list.map((i) => pool[i]).filter(Boolean);
      if (!emotes.length) continue;
      const pod = onPodium.find((o) => o.slot === slot);
      const seat = this.seats.get(slot);
      const avatar = pod ? pod.avatar : seat?.avatar;
      if (!avatar) continue;
      queue.push({ slot, key: pod ? 1000 + slot : slot, avatar, emotes, i: 0, next: (pod ? 2.4 + pod.place * 0.7 : 3.2) + Math.random() * 2.2 });
    }
    this.podium = { group, onPodium, queue, t: 0, confetti: this._makeConfetti() };
  }

  hidePodium() {
    const P = this.podium;
    if (!P) return;
    this.scene.remove(P.group);
    if (P.confetti) this.scene.remove(P.confetti.mesh);
    for (const o of P.onPodium) this.labels.dropTag(2000 + o.slot);
    this.podium = null;
  }

  _makeConfetti() {
    const N = 260;
    const mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.035, 0.05), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), N);
    mesh.frustumCulled = false;
    const bits = [];
    const color = new THREE.Color();
    for (let i = 0; i < N; i++) {
      bits.push({
        p: new THREE.Vector3((Math.random() - 0.5) * 2.6, 2.4 + Math.random() * 2.5, (Math.random() - 0.5) * 1.6),
        v: new THREE.Vector3((Math.random() - 0.5) * 0.3, -0.5 - Math.random() * 0.5, (Math.random() - 0.5) * 0.3),
        r: new THREE.Euler(Math.random() * 6, Math.random() * 6, 0),
        spin: (Math.random() - 0.5) * 9,
      });
      mesh.setColorAt(i, color.set(CONFETTI_COLORS[i % CONFETTI_COLORS.length]));
    }
    mesh.instanceColor.needsUpdate = true;
    mesh.position.copy(PODIUM.pos);
    mesh.rotation.y = PODIUM.yaw;
    this.scene.add(mesh);
    return { mesh, bits, m: new THREE.Matrix4(), q: new THREE.Quaternion(), one: new THREE.Vector3(1, 1, 1) };
  }

  _updatePodium(dt, time) {
    const P = this.podium;
    P.t += dt;
    for (const o of P.onPodium) {
      o.avatar.lookAt = this.world.camera.position.clone();
      o.avatar.update(dt, time);
      if (this.mode === 'podium') this.labels.tag(2000 + o.slot, o.avatar.headTop(), { name: `${MEDALS[o.place]} ${o.name}`, winner: o.place === 0, me: o.slot === this.you });
      else this.labels.dropTag(2000 + o.slot);
    }
    // funny emotes, one after another, each player on their own clock
    for (const q of P.queue) {
      if (P.t < q.next) continue;
      const [text, gesture] = q.emotes[q.i % q.emotes.length];
      q.i++;
      q.next = P.t + 3.4 + Math.random() * 1.8;
      q.avatar.play(gesture);
      const av = q.avatar;
      this.labels.bubble(q.key, () => av.headTop(), text, { dur: 3, cls: 'fun' });
    }
    // confetti: falls for ~9 s, then settles away
    const C = P.confetti;
    if (C) {
      const raining = P.t < 9;
      for (let i = 0; i < C.bits.length; i++) {
        const b = C.bits[i];
        b.p.addScaledVector(b.v, dt);
        b.p.x += Math.sin(time * 2 + i) * dt * 0.15;
        b.r.x += b.spin * dt;
        b.r.y += b.spin * 0.7 * dt;
        if (b.p.y < 0.02) {
          if (raining) b.p.set((Math.random() - 0.5) * 2.6, 2.6 + Math.random() * 0.8, (Math.random() - 0.5) * 1.6);
          else b.p.y = -10;
        }
        C.q.setFromEuler(b.r);
        C.m.compose(b.p, C.q, C.one);
        C.mesh.setMatrixAt(i, C.m);
      }
      C.mesh.instanceMatrix.needsUpdate = true;
    }
  }

  setMode(mode) {
    if (mode !== this.mode) {
      this.world.resetLook();
      // the table zoom is a preference (remembered); other views start at their framing
      if (this.mode === 'seat') this.seatZoom = this.world.cam.goalZoom;
      this.world.setZoom(mode === 'seat' ? this.seatZoom ?? 1 : 1);
    }
    if (this.mode === 'podium' && mode !== 'podium' && mode !== 'dressing') this.hidePodium();
    this.mode = mode;
    for (const c of this.fan) c.visible = c.visible && mode === 'seat';
  }

  spinPreview(dx) {
    this.previewSpin += dx;
  }
}

/** Plain podium blocks at the PODIUM_SPOTS heights (used only if the podium model is missing). */
function fallbackPodium() {
  const g = new THREE.Group();
  const white = new THREE.MeshStandardMaterial({ color: '#f5f1e8', roughness: 0.5 });
  const tops = ['#f2c14e', '#d3dae2', '#d08a4e'].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.35, metalness: 0.6 }));
  PODIUM_SPOTS.forEach((p, i) => {
    const h = p.y - 0.04;
    const block = new THREE.Mesh(new THREE.BoxGeometry(0.82, h, 0.8), white);
    block.position.set(p.x, h / 2, 0);
    const top = new THREE.Mesh(new THREE.BoxGeometry(0.78, 0.04, 0.76), tops[i]);
    top.position.set(p.x, h + 0.02, 0);
    g.add(block, top);
  });
  return g;
}

function myTurnOf(t, you) {
  return !!t && t.phase === 'turn' && t.turn === you;
}
