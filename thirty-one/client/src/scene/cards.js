// Playing cards: faces are drawn on canvases (cartoon style, big indices, a value badge for
// newcomers), backs carry the house "31". Card3D = front + back planes + a selection glow.
import * as THREE from 'three';
import { cardSuit, cardRank, rankLabel, rankValue, isRed } from '@shared/cards.js';

export const CARD_W = 0.16;
export const CARD_H = 0.23;
const TEX_W = 256;
const TEX_H = 368;
const RED = '#d4283b';
const BLACK = '#1d1f2a';

let anisotropy = 4;
export function initCards(renderer) {
  anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
}

// ---------------------------------------------------------------- drawing
function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

/** Suit glyph centered at (x, y) with height ~s. */
export function drawSuit(g, suit, x, y, s, color) {
  g.save();
  g.translate(x, y);
  g.scale(s / 100, s / 100);
  g.fillStyle = color;
  g.beginPath();
  if (suit === 1) {
    g.moveTo(0, 38);
    g.bezierCurveTo(-60, -5, -48, -55, -24, -50);
    g.bezierCurveTo(-10, -48, -2, -38, 0, -26);
    g.bezierCurveTo(2, -38, 10, -48, 24, -50);
    g.bezierCurveTo(48, -55, 60, -5, 0, 38);
  } else if (suit === 2) {
    g.moveTo(0, -50);
    g.quadraticCurveTo(14, -18, 38, 0);
    g.quadraticCurveTo(14, 18, 0, 50);
    g.quadraticCurveTo(-14, 18, -38, 0);
    g.quadraticCurveTo(-14, -18, 0, -50);
  } else if (suit === 0) {
    g.moveTo(0, -50);
    g.bezierCurveTo(-60, -5, -48, 40, -22, 34);
    g.bezierCurveTo(-10, 32, -4, 24, -3, 18);
    g.lineTo(-14, 48);
    g.lineTo(14, 48);
    g.lineTo(3, 18);
    g.bezierCurveTo(4, 24, 10, 32, 22, 34);
    g.bezierCurveTo(48, 40, 60, -5, 0, -50);
  } else {
    g.arc(0, -24, 22, 0, Math.PI * 2);
    g.moveTo(-18, 10);
    g.arc(-24, 10, 22, 0, Math.PI * 2);
    g.moveTo(46, 10);
    g.arc(24, 10, 22, 0, Math.PI * 2);
    g.moveTo(-4, 8);
    g.lineTo(-14, 48);
    g.lineTo(14, 48);
    g.lineTo(4, 8);
  }
  g.closePath();
  g.fill();
  g.restore();
}

const FONT = '"Fredoka", "Baloo 2", "Nunito", ui-rounded, "Arial Rounded MT Bold", system-ui, sans-serif';

function drawFace(face) {
  const c = document.createElement('canvas');
  c.width = TEX_W;
  c.height = TEX_H;
  const g = c.getContext('2d');
  const suit = cardSuit(face);
  const rank = cardRank(face);
  const col = isRed(suit) ? RED : BLACK;
  const label = rankLabel(rank);
  roundRect(g, 4, 4, TEX_W - 8, TEX_H - 8, 26);
  g.fillStyle = '#fffaf0';
  g.fill();
  g.lineWidth = 5;
  g.strokeStyle = '#d9cdb4';
  g.stroke();
  // corner indices (top-left + rotated bottom-right)
  const corner = () => {
    g.fillStyle = col;
    g.font = `700 ${label.length > 1 ? 58 : 66}px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.fillText(label, 44, 72);
    drawSuit(g, suit, 44, 108, 44, col);
  };
  corner();
  g.save();
  g.translate(TEX_W, TEX_H);
  g.rotate(Math.PI);
  corner();
  g.restore();
  // centerpiece
  const cx = TEX_W / 2;
  const cy = TEX_H / 2;
  if (rank >= 11 && rank <= 13) {
    roundRect(g, 64, 92, 128, 184, 18);
    g.fillStyle = isRed(suit) ? '#ffe3e3' : '#e6e9f5';
    g.fill();
    g.lineWidth = 4;
    g.strokeStyle = col;
    g.stroke();
    // crown doodle
    g.fillStyle = '#f2b53a';
    g.beginPath();
    g.moveTo(cx - 34, cy - 30);
    g.lineTo(cx - 34, cy - 58);
    g.lineTo(cx - 17, cy - 42);
    g.lineTo(cx, cy - 66);
    g.lineTo(cx + 17, cy - 42);
    g.lineTo(cx + 34, cy - 58);
    g.lineTo(cx + 34, cy - 30);
    g.closePath();
    g.fill();
    g.fillStyle = col;
    g.font = `700 92px ${FONT}`;
    g.textAlign = 'center';
    g.fillText(label, cx, cy + 46);
    drawSuit(g, suit, cx, cy + 70, 30, col);
  } else if (rank === 14) {
    g.beginPath();
    g.arc(cx, cy, 78, 0, Math.PI * 2);
    g.fillStyle = isRed(suit) ? '#fff0f0' : '#f0f2fa';
    g.fill();
    g.lineWidth = 4;
    g.strokeStyle = '#f2b53a';
    g.stroke();
    drawSuit(g, suit, cx, cy + 4, 130, col);
  } else {
    drawSuit(g, suit, cx, cy - 4, 128, col);
    g.fillStyle = '#fffaf0';
    g.font = `700 ${rank >= 10 ? 46 : 54}px ${FONT}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    if (suit !== 2) g.fillText(label, cx, cy - 2);
    else {
      g.fillStyle = '#fffaf0';
      g.fillText(label, cx, cy);
    }
  }
  // value badge (A = 11, faces = 10)
  const v = rankValue(rank);
  g.beginPath();
  g.arc(TEX_W - 40, 40, 24, 0, Math.PI * 2);
  g.fillStyle = '#f2b53a';
  g.fill();
  g.fillStyle = '#4a2a00';
  g.font = `700 26px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(v), TEX_W - 40, 42);
  return c;
}

function drawBack() {
  const c = document.createElement('canvas');
  c.width = TEX_W;
  c.height = TEX_H;
  const g = c.getContext('2d');
  roundRect(g, 4, 4, TEX_W - 8, TEX_H - 8, 26);
  g.fillStyle = '#fffaf0';
  g.fill();
  roundRect(g, 16, 16, TEX_W - 32, TEX_H - 32, 18);
  g.fillStyle = '#a8212f';
  g.fill();
  g.save();
  g.clip();
  g.strokeStyle = 'rgba(255, 210, 120, 0.35)';
  g.lineWidth = 3;
  for (let k = -TEX_H; k < TEX_W + TEX_H; k += 26) {
    g.beginPath();
    g.moveTo(k, 0);
    g.lineTo(k - TEX_H, TEX_H);
    g.stroke();
    g.beginPath();
    g.moveTo(k - TEX_H, 0);
    g.lineTo(k, TEX_H);
    g.stroke();
  }
  g.restore();
  g.beginPath();
  g.ellipse(TEX_W / 2, TEX_H / 2, 70, 92, 0, 0, Math.PI * 2);
  g.fillStyle = '#7d1622';
  g.fill();
  g.lineWidth = 6;
  g.strokeStyle = '#f2c25a';
  g.stroke();
  g.fillStyle = '#f7d27a';
  g.font = `700 78px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText('31', TEX_W / 2, TEX_H / 2 + 4);
  return c;
}

// ---------------------------------------------------------------- materials
const faceMats = new Map(); // `${face}|${overlay}` -> material
let backMats = null;

function texFrom(canvas) {
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = anisotropy;
  return t;
}

function makeMat(map, overlay) {
  const m = new THREE.MeshStandardMaterial({ map, alphaTest: 0.5, roughness: 0.85, metalness: 0, color: overlay ? '#ffffff' : '#d8d2c6' });
  if (overlay) {
    // transparent so it sorts with its glow by renderOrder (glow behind, card on top)
    m.transparent = true;
    m.toneMapped = false;
    m.color.set('#e6e0d4');
    m.depthTest = false;
    m.depthWrite = false;
  }
  return m;
}

export function faceMaterial(face, overlay = false) {
  const key = face + '|' + overlay;
  let m = faceMats.get(key);
  if (!m) {
    const other = faceMats.get(face + '|' + !overlay);
    m = makeMat(other ? other.map : texFrom(drawFace(face)), overlay);
    faceMats.set(key, m);
  }
  return m;
}

function backMaterial(overlay = false) {
  if (!backMats) {
    const map = texFrom(drawBack());
    backMats = { false: makeMat(map, false), true: makeMat(map, true) };
  }
  return backMats[overlay];
}

/** Data URL of a card face (HUD previews). */
export function cardImage(id) {
  return drawFace(((id % 52) + 52) % 52).toDataURL();
}

const geo = new THREE.PlaneGeometry(CARD_W, CARD_H);
const glowGeo = new THREE.PlaneGeometry(CARD_W * 1.18, CARD_H * 1.13);
const glowMats = new Map();
function glowMat(color, overlay) {
  const key = color + overlay;
  if (!glowMats.has(key)) {
    glowMats.set(key, new THREE.MeshBasicMaterial({
      color, transparent: true, opacity: 0.55, depthWrite: false, depthTest: !overlay, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    }));
  }
  return glowMats.get(key);
}

export class Card3D extends THREE.Group {
  /** @param {{overlay?:boolean, shadows?:boolean}} [o] overlay: drawn on top of everything (your hand) */
  constructor(o = {}) {
    super();
    this.overlay = !!o.overlay;
    this.front = new THREE.Mesh(geo, backMaterial(this.overlay));
    this.front.position.z = 0.0006;
    this.back = new THREE.Mesh(geo, backMaterial(this.overlay));
    this.back.rotation.y = Math.PI;
    this.back.position.z = -0.0006;
    this.glow = new THREE.Mesh(glowGeo, glowMat('#ffd84a', this.overlay));
    this.glow.position.z = -0.002;
    this.glow.visible = false;
    this.add(this.front, this.back, this.glow);
    for (const m of [this.front, this.back]) {
      m.castShadow = !!o.shadows;
      m.receiveShadow = false;
      m.userData.card = this;
    }
    if (this.overlay) {
      this.front.renderOrder = 20;
      this.back.renderOrder = 20;
      this.glow.renderOrder = 19;
    }
    this.face = null;
  }

  /** id = physical card id (any deck) or null for an unknown card (back on both sides). */
  setFace(id) {
    const face = id == null ? null : ((id % 52) + 52) % 52;
    if (face === this.face) return this;
    this.face = face;
    this.front.material = face == null ? backMaterial(this.overlay) : faceMaterial(face, this.overlay);
    return this;
  }

  setGlow(color) {
    this.glow.visible = !!color;
    if (color) this.glow.material = glowMat(color, this.overlay);
  }
}
