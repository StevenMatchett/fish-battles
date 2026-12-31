// The survey map (Saint-Merle, or Haut-Merle), inked from the very boxes players collide with (shared/map.js), so
// it can never disagree with the town. The HUD draws it live; hedgerow/art/ui/bake.cjs bakes the
// menu sheet from the same function.
import { MAP, boxes, decor, BOUNDS, BED_Y } from '@shared/map.js';
import { town } from '@shared/map_town.js';
import { weir } from '@shared/map_weir.js';

export const PAPER = { paper: '#d5cbb0', ink: '#26261f', soft: 'rgba(38,38,31,0.5)', faint: 'rgba(38,38,31,0.17)', water: '#a3b4b2', shore: '#2c4a50', green: '#8c9570', roof: '#c2b18f', road: '#e3dbc4' };
export const NIGHT_PAPER = { paper: '#1b2422', ink: '#c9d2c3', soft: 'rgba(201,210,195,0.5)', faint: 'rgba(201,210,195,0.13)', water: '#0f1a20', shore: '#7fa6ae', green: '#37452f', roof: '#3a4039', road: '#263029' };
export const PLACES = MAP.id === 'weir' ? [
  ['The landing', 32.5, 13.6], ['Boathouse', 45.5, 12.3], ['School', 33.5, -11.5], ['Post office', 14.5, -9], ['Butcher', 15.5, -24.5], ['Priest', 3.8, -8.8], ['Church', -8.5, -21.3], ['Graveyard', -21, -19.5],
  ['Linen house', -8.5, 12], ['Pump house', 5.2, 13], ['Barn', 12.5, 24.7], ['Weir', -44.5, 0.5], ['Cabin', -35.5, -24.8],
] : [
  ['Market', 0, 0], ['Mill', -17, -23], ['Row house', -21.5, -7], ['South house', -21.5, 8.5], ['Barn', -21.5, 22.3], ['Boat barn', -7, 21.3],
  ['Bakery', 17, 23], ['Terrace', 21.5, 7], ['North house', 21.5, -8.5], ['East barn', 21.5, -22.3], ['Chapel', 7, -21.3],
];

const dry = (b) => b.y0 <= BED_Y && (Math.abs(b.y1) < 0.05 || b.draw === 'mass'); // the banks: everything else is canal

/** Distance in pixels from every water pixel to the nearest shore (chamfer), 0 on land. */
function shoreDistance(W, H, k) {
  const d = new Float32Array(W * H).fill(1e6);
  for (const b of boxes) if (dry(b)) {
    const x0 = Math.max(0, Math.round((b.x0 + BOUNDS.x) * k)), x1 = Math.min(W, Math.round((b.x1 + BOUNDS.x) * k));
    const z0 = Math.max(0, Math.round((b.z0 + BOUNDS.z) * k)), z1 = Math.min(H, Math.round((b.z1 + BOUNDS.z) * k));
    for (let z = z0; z < z1; z++) d.fill(0, z * W + x0, Math.max(z * W + x0, z * W + x1));
  }
  const relax = (i, x, z, s) => {
    let v = d[i];
    if (!v) return;
    if (z - s >= 0 && z - s < H) {
      v = Math.min(v, d[i - s * W] + 1);
      if (x > 0) v = Math.min(v, d[i - s * W - 1] + 1.414);
      if (x < W - 1) v = Math.min(v, d[i - s * W + 1] + 1.414);
    }
    if (x - s >= 0 && x - s < W) v = Math.min(v, d[i - s] + 1);
    d[i] = v;
  };
  for (let z = 0; z < H; z++) for (let x = 0; x < W; x++) relax(z * W + x, x, z, 1);
  for (let z = H - 1; z >= 0; z--) for (let x = W - 1; x >= 0; x--) relax(z * W + x, x, z, -1);
  return d;
}

/** The town at k pixels per metre on a new canvas. `ground: false` leaves the paper transparent. */
export function drawSurvey(k = 16, c = PAPER, { ground = true, labels = false } = {}) {
  const canvas = document.createElement('canvas');
  const W = canvas.width = Math.round(BOUNDS.x * 2 * k), H = canvas.height = Math.round(BOUNDS.z * 2 * k);
  const g = canvas.getContext('2d');
  let seed = 7;
  const rnd = () => ((seed = Math.imul(seed ^ (seed >>> 15), 1 | seed) + 0x6d2b79f5 | 0) >>> 0) / 4294967296; // same tufts every time
  if (ground) { g.fillStyle = c.paper; g.fillRect(0, 0, W, H); }

  // water: a wash, then lines following the shore that thin out towards mid-stream
  const d = shoreDistance(W, H, k), wash = document.createElement('canvas');
  wash.width = W; wash.height = H;
  const wg = wash.getContext('2d'), img = wg.createImageData(W, H), rgb = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16));
  const wc = rgb(c.water), sc = rgb(c.shore), rings = [0.45, 1.0, 1.65, 2.4, 3.2];
  for (let i = 0; i < d.length; i++) if (d[i]) {
    const m = d[i] / k;
    let a = 0;
    for (let r = 0; r < rings.length; r++) a = Math.max(a, (0.85 - r * 0.13) * Math.max(0, 1 - Math.abs(m - rings[r]) * k / Math.max(0.8, k * 0.06)));
    for (let q = 0; q < 3; q++) img.data[i * 4 + q] = wc[q] + (sc[q] - wc[q]) * a;
    img.data[i * 4 + 3] = 255 * Math.max(a, ground ? 1 : 0.55);
  }
  wg.putImageData(img, 0, 0);
  g.drawImage(wash, 0, 0);

  g.setTransform(k, 0, 0, k, BOUNDS.x * k, BOUNDS.z * k); // metres from here on
  const px = 1 / k, thin = Math.max(px, 0.07), line = Math.max(1.4 * px, 0.14), bold = Math.max(2 * px, 0.24);
  const rect = (b, grow = 0) => [b.x0 - grow, b.z0 - grow, b.x1 - b.x0 + grow * 2, b.z1 - b.z0 + grow * 2];
  const stroke = (style, w) => { g.strokeStyle = style; g.lineWidth = w; };
  g.lineJoin = 'miter';

  // roads are left as clean paper between fine casings
  const roads = boxes.filter((b) => b.m === 'cobble' && b.y1 > 0 && b.y1 < 0.05);
  stroke(c.soft, thin * 2); g.beginPath(); for (const b of roads) g.rect(...rect(b)); g.stroke();
  g.fillStyle = c.road; for (const b of roads) g.fillRect(...rect(b));

  // grass tufts, kept off roads, water and roofs
  const roofs = decor.filter((e) => e.type === 'gable').map((e) => ({ x0: e.x - e.w / 2, x1: e.x + e.w / 2, z0: e.z - e.d / 2, z1: e.z + e.d / 2, ridge: e.ridge }));
  const inside = (list, x, z, m = 0) => list.some((b) => x > b.x0 - m && x < b.x1 + m && z > b.z0 - m && z < b.z1 + m);
  const wet = (x, z) => d[Math.min(H - 1, Math.max(0, Math.round((z + BOUNDS.z) * k))) * W + Math.min(W - 1, Math.max(0, Math.round((x + BOUNDS.x) * k)))] > 0;
  stroke(c.soft, thin); g.beginPath();
  for (let i = 0; i < 520; i++) {
    const x = (rnd() * 2 - 1) * BOUNDS.x, z = (rnd() * 2 - 1) * BOUNDS.z;
    if (wet(x, z) || inside(roads, x, z, 0.5) || inside(roofs, x, z, 0.6)) continue;
    for (const [a, h] of [[-0.3, 0.34], [0, 0.5], [0.3, 0.34]]) { g.moveTo(x + a * 0.5, z); g.lineTo(x + a, z - h); }
  }
  g.stroke();

  // survey grid, every 8 m
  stroke(c.faint, thin); g.beginPath();
  for (let x = -Math.floor(BOUNDS.x / 8.01) * 8; x < BOUNDS.x; x += 8) { g.moveTo(x, -BOUNDS.z); g.lineTo(x, BOUNDS.z); }
  for (let z = -24; z < BOUNDS.z; z += 8) { g.moveTo(-BOUNDS.x, z); g.lineTo(BOUNDS.x, z); }
  g.stroke();

  // bridges: the deck, then planking or parapets
  for (const b of boxes) if (Math.abs(b.y1) < 0.01 && b.y0 > BED_Y && b.y0 < -0.1) {
    g.fillStyle = c.road; g.fillRect(...rect(b));
    stroke(c.ink, line); g.strokeRect(...rect(b));
    if (b.m === 'planks') { stroke(c.soft, thin); g.beginPath(); for (let x = b.x0 + 0.5; x < b.x1; x += 0.5) { g.moveTo(x, b.z0); g.lineTo(x, b.z1); } g.stroke(); }
  }
  // a dam, seen from above; raised ground
  for (const b of boxes) if (b.draw === 'mass' && b.y0 < BED_Y && b.y1 >= 3) { g.fillStyle = c.road; g.fillRect(...rect(b)); stroke(c.ink, bold); g.strokeRect(...rect(b, -bold / 2)); stroke(c.soft, thin); g.beginPath(); for (let z = Math.max(b.z0, -BOUNDS.z) + 0.8; z < b.z1; z += 0.8) { g.moveTo(b.x0 + 0.5, z); g.lineTo(b.x1 - 0.5, z); } g.stroke(); }
  for (const b of boxes) if (b.m === 'grass' && b.y1 === 1) { stroke(c.ink, line); g.strokeRect(...rect(b)); }
  // the drawbridge
  for (const b of boxes) if (b.lowered && b.x1 - b.x0 > 2) { g.fillStyle = c.road; g.fillRect(...rect(b)); g.setLineDash([0.6, 0.4]); stroke(c.ink, line); g.strokeRect(...rect(b)); g.setLineDash([]); }
  // steps down to the water
  stroke(c.ink, thin); for (const b of boxes) if (b.m === 'stone' && b.y0 === BED_Y && b.y1 < 0.05) g.strokeRect(...rect(b));

  // hedges: a scalloped edge round a green wash, with a shadow side
  for (const b of boxes) if (b.m === 'hedge') {
    const w = b.x1 - b.x0, l = b.z1 - b.z0, r = 0.42;
    g.beginPath();
    const run = (x, z, dx, dz, len, a) => { const n = Math.max(1, Math.round(len / (r * 1.8))), s = len / n; for (let i = 0; i < n; i++) g.arc(x + dx * s * (i + 0.5), z + dz * s * (i + 0.5), s / 2, a, a + Math.PI); };
    run(b.x0, b.z0, 1, 0, w, Math.PI); run(b.x1, b.z0, 0, 1, l, -Math.PI / 2); run(b.x1, b.z1, -1, 0, w, 0); run(b.x0, b.z1, 0, -1, l, Math.PI / 2);
    g.closePath();
    g.fillStyle = c.green; g.fill(); stroke(c.ink, thin * 1.2); g.stroke();
  }
  // trees
  for (const t of decor) if (t.type === 'tree') {
    g.beginPath();
    for (let i = 0; i < 9; i++) { const a = (i / 9) * Math.PI * 2; g.arc(t.x + Math.cos(a) * 1.35, t.z + Math.sin(a) * 1.35, 0.52, a - 1.5, a + 1.5); }
    g.closePath(); g.fillStyle = c.green; g.fill(); stroke(c.ink, thin * 1.2); g.stroke();
    g.fillStyle = c.ink; g.beginPath(); g.arc(t.x, t.z, 0.22, 0, 7); g.fill();
  }

  // roofs: hatched, closer on the slope turned from the light
  for (const b of roofs) {
    const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2, alongX = b.ridge === 'x';
    g.fillStyle = c.roof; g.fillRect(...rect(b));
    const halves = alongX ? [[b.x0, b.z0, b.x1, cz, 0.95], [b.x0, cz, b.x1, b.z1, 0.48]] : [[b.x0, b.z0, cx, b.z1, 0.95], [cx, b.z0, b.x1, b.z1, 0.48]];
    for (const [x0, z0, x1, z1, gap] of halves) {
      g.save(); g.beginPath(); g.rect(x0, z0, x1 - x0, z1 - z0); g.clip();
      stroke(c.soft, thin); g.beginPath();
      for (let s = x0 - (z1 - z0); s < x1; s += gap) { g.moveTo(s, z1); g.lineTo(s + (z1 - z0), z0); }
      g.stroke(); g.restore();
    }
    stroke(c.ink, thin * 1.4); g.beginPath();
    if (alongX) { g.moveTo(b.x0, cz); g.lineTo(b.x1, cz); } else { g.moveTo(cx, b.z0); g.lineTo(cx, b.z1); }
    g.stroke();
    stroke(c.ink, bold); g.strokeRect(...rect(b, -bold / 2));
  }
  // ways in: a gap in the wall line
  for (const o of decor) if (o.type === 'door' && o.y < 0.1) {
    const side = Math.abs(Math.sin(o.rot)) > 0.5, w = o.w * 0.92, t = bold * 2.4;
    g.fillStyle = c.road; g.fillRect(o.x - (side ? t : w) / 2, o.z - (side ? w : t) / 2, side ? t : w, side ? w : t);
  }

  // walls, sandbags, crates and carts: whatever you can hide behind out of doors
  for (const b of boxes) {
    if (b.draw === 'mass' && b.y0 < BED_Y || b.y0 > 0.05 || b.y0 < -0.6 || b.y1 < 0.5 || inside(roofs, (b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2)) continue;
    const w = b.x1 - b.x0, l = b.z1 - b.z0;
    if (b.m === 'sandbag') {
      g.fillStyle = c.ink; const n = Math.max(2, Math.round(Math.max(w, l) / 0.55));
      for (let i = 0; i < n; i++) { g.beginPath(); g.arc(w > l ? b.x0 + (w * (i + 0.5)) / n : (b.x0 + b.x1) / 2, w > l ? (b.z0 + b.z1) / 2 : b.z0 + (l * (i + 0.5)) / n, 0.24, 0, 7); g.fill(); }
    } else if (b.m === 'stone' && Math.min(w, l) > 2) { // fountain basin
      g.fillStyle = c.water; g.fillRect(...rect(b)); stroke(c.ink, bold); g.strokeRect(...rect(b, -bold / 2)); stroke(c.shore, thin); g.strokeRect(...rect(b, -0.75));
    } else if (b.m === 'stone') { g.fillStyle = c.ink; g.fillRect(...rect(b)); } else if (['crate', 'cart', 'truck', 'hay'].includes(b.m)) {
      g.fillStyle = c.roof; g.fillRect(...rect(b)); stroke(c.ink, thin * 1.4); g.strokeRect(...rect(b));
      g.beginPath(); g.moveTo(b.x0, b.z0); g.lineTo(b.x1, b.z1); g.moveTo(b.x1, b.z0); g.lineTo(b.x0, b.z1); g.stroke();
    }
  }
  if (labels) {
    g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const [name, x, z] of PLACES) {
      g.font = "700 1.75px 'Courier Prime', monospace";
      const w = g.measureText(name).width + 0.9;
      g.fillStyle = c.paper; g.fillRect(x - w / 2, z - 1.05, w, 2.1);
      g.fillStyle = c.ink; g.fillText(name, x, z + 0.12);
    }
  }
  return canvas;
}

const sheets = {};
/** Grease-pencil marks for a mode, as an SVG to lay over the sheet (same frame as the drawing). */
export function overlayMarks(mode) {
  const map = (sheets[mode === 'story'] ||= mode === 'story' ? weir() : town()), { x: X, z: Z } = map.BOUNDS, out = []; // the menu shows either map, whichever is loaded
  // a loop drawn by hand: it overshoots where it started
  const ring = (x, z, rx, rz, col) => out.push(`<path d="M${x - rx} ${z + 0.4}C${x - rx * 1.05} ${z - rz * 1.2} ${x + rx * 0.9} ${z - rz * 1.3} ${x + rx} ${z - 0.6}S${x + 1} ${z + rz * 1.15} ${x - rx * 0.4} ${z + rz}S${x - rx * 1.12} ${z + 1} ${x - rx * 0.92} ${z - rz * 0.7}" stroke="${col}"/>`);
  const arrow = (x0, z0, x1, z1, col, s = 1.7) => {
    const a = Math.atan2(z1 - z0, x1 - x0), p = (t) => `${(x1 - Math.cos(a + t) * s).toFixed(2)} ${(z1 - Math.sin(a + t) * s).toFixed(2)}`;
    out.push(`<path d="M${x0} ${z0}Q${(x0 + x1) / 2 + 0.6} ${(z0 + z1) / 2 - 0.7} ${x1} ${z1}M${p(0.5)}L${x1} ${z1}L${p(-0.5)}" stroke="${col}"/>`);
  };
  const blue = '#23558a', red = '#b3301f';
  if (mode === 'tdm') {
    ring(-33, 0.5, 2.6, 11.5, blue); ring(33, -0.5, 2.6, 11.5, red);
    for (const [s, col] of [[1, blue], [-1, red]]) for (const [a, b, c, d] of [[-29, 2.6, -14, 3], [-30, -13, -13, -16], [-30, 14, -13, 14]]) arrow(a * s, b * s, c * s, d * s, col);
  } else if (mode === 'story') { // five loops, and the way between them
    for (const s of map.STAGES) { const [a, b, c, d] = s.hold; ring((a + c) / 2, (b + d) / 2, (c - a) / 2 + 1.6, (d - b) / 2 + 1.6, red); }
    for (const [a, b, c, d] of [[46, 22, 29.5, 10], [23, 3, 23, -4], [27, -15, 10, -16.6], [6, -16.6, -3, -18], [-13, -10, -20, -4], [-20, 5, -3, 10], [-3, 18.5, -26, 16], [-30, 15.6, -39, 11]]) arrow(a, b, c, d, blue);
  } else if (mode === 'night') {
    for (const [x, z, u, v] of [[-10, -9, -15, -7.5], [-10, 9, -10, 14], [-6, 10, -6, 6], [6, 22, 1.4, 21.5]]) for (const s of [1, -1]) arrow(x * s, z * s, u * s, v * s, red);
    ring(0, 0, 5.6, 5.8, blue);
  } else for (const { x, z } of map.SPAWNS.dm) out.push(`<path d="M${x - 1} ${z - 0.9}L${x + 1} ${z + 1}M${x + 0.9} ${z - 1}L${x - 1} ${z + 0.9}" stroke="${red}"/>`);
  return `<svg viewBox="${-X} ${-Z} ${X * 2} ${Z * 2}" fill="none" stroke-width="0.55" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${out.join('')}</svg>`;
}
