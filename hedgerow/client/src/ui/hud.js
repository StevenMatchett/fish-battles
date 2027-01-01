// In-match overlay: crosshair, ammo, health, scores, kill feed, compass, survey minimap, prompts,
// scope and death screen. Quiet by default: panels dim when nothing about them has changed for a while.
import { WEAPONS, MARK as MARKS, MARK_KINDS, DROWNED, DROWNED_KEYS, CLASSES, TEAMS, MODES, SHOP, NIGHT, STANCES, GRENADE } from '@shared/constants.js';
import { MAP, BOUNDS, STATIONS } from '@shared/map.js';
import { h, fmtTime } from './dom.js';
import { binds } from './keys.js';
import { state, settings, myInfo, nameOf, isMate, isCoop, isStory } from '../state.js';
import { Story } from './story.js';
import { scoreTable } from './menu.js';
import { touch } from './touch.js';
import { icon, stanceIcon } from './icons.js';
import { drawSurvey, PAPER, NIGHT_PAPER, PLACES } from './survey.js';

const HOW = { grenade: 'grenade', melee: 'melee', tide: 'the Drowned' };
const YOU = '#fff6d6', MATE = '#a9dba6', FOE = '#ff9d86';
const colorOf = (slot) => {
  if (slot === state.you) return YOU;
  if (state.options.mode === 'tdm') return TEAMS[state.players.get(slot)?.team ?? 0].color;
  return isMate(slot) ? MATE : FOE;
};
const isNight = isCoop;
const TAU = Math.PI * 2;
const POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];

/** Sight picture for the scope. One user unit is one mil, so it measures true at any field of view. */
const RETICLE = (() => {
  let s = '';
  const post = (d) => { s += `<path d="${d}" fill="#050605"/>`; };
  post('M-170 -1.9H-62L-58 0L-62 1.9H-170Z'); post('M170 -1.9H62L58 0L62 1.9H170Z'); post('M-1.9 170V62L0 58L1.9 62V170Z');
  s += '<path d="M-60 0H-3M3 0H60M0 3V60M0 -170V-3" stroke="#050605" stroke-width=".55"/><circle r=".7" fill="#8f1d12"/>';
  for (let i = 10; i <= 50; i += 10) {
    const l = i === 50 ? 4 : 2.4;
    s += `<path d="M${i} ${-l}V${l}M${-i} ${-l}V${l}M${-l} ${i}H${l}" stroke="#050605" stroke-width=".6"/>`;
    s += `<path d="M${i - 5} -1.2V1.2M${5 - i} -1.2V1.2M-1.2 ${i - 5}H1.2" stroke="#050605" stroke-width=".45"/>`;
  }
  return `<svg viewBox="-170 -170 340 340" aria-hidden="true">${s}<g font-family="Archivo Narrow" font-size="5" fill="#050605"><text x="5.5" y="21.8">2</text><text x="5.5" y="41.8">4</text></g></svg>`;
})();
const MARK = '<svg viewBox="-20 -20 40 40" aria-hidden="true"><path d="M-6 -6L-13 -13M6 -6L13 -13M-6 6L-13 13M6 6L13 13"/></svg>';
const ARC = '<svg viewBox="-100 -100 200 200" aria-hidden="true"><path d="M-45 -78A90 90 0 0 1 45 -78A172 172 0 0 0 -45 -78Z"/></svg>';

/** Diagonal hatching for whatever lies outside the survey. */
function hatch(pal) {
  const c = document.createElement('canvas'), n = c.width = c.height = 14, g = c.getContext('2d');
  g.fillStyle = pal.paper; g.fillRect(0, 0, n, n);
  g.strokeStyle = pal.soft; g.lineWidth = 1.4; g.beginPath();
  for (const o of [-n, 0, n]) { g.moveTo(o - 2, n + 2); g.lineTo(o + n + 2, -2); }
  g.stroke();
  return g.createPattern(c, 'repeat');
}

export class Hud {
  constructor(el) {
    this.el = el;
    const cross = h('div.cross', {}, h('i.t'), h('i.b'), h('i.l'), h('i.r'), h('i.dot'), h('i.ring'));
    Object.assign(this, {
      cross, marker: h('div.marker', { html: MARK }), confirm: h('div.confirm'), chamber: h('div.chamber'),
      scope: h('div.scope.hidden', { html: `<div class="glass">${RETICLE}</div>` }), drain: h('div.drain'), hurt: h('div.hurt'), dirs: h('div.dirs'),
      top: h('div.top'), compass: h('canvas.compass', { 'aria-hidden': 'true' }), feed: h('div.feed'), banner: h('div.banner', { role: 'status' }), prompt: h('div.prompt'), names: h('div.names'), reel: h('div.reel.hidden'), marksBox: h('div.marks'),
      gunPic: h('div.gun-pic'), gunName: h('span.gun-name'), rounds: h('b.rounds'), reserve: h('span.reserve'), mag: h('div.mag'), kit: h('div.nades'), scrap: h('div.scrap', {}, icon('scrap'), h('b')),
      hpFill: h('b'), arFill: h('b'), hpText: h('span.hp-text'), stance: h('div.stance', { role: 'img' }),
      curtain: h('div.curtain'), board: h('div.board.hidden'), dead: h('div.dead.hidden'), map: h('canvas.map', { 'aria-hidden': 'true' }), net: h('div.net'),
    });
    this.vitals = h('div.vitals', {}, this.stance, h('div.bars', {}, h('div.bar.ar', {}, this.arFill), h('div.bar.hp', {}, this.hpFill)), this.hpText);
    this.arms = h('div.arms', {}, h('div.gun-line', {}, this.gunName, this.gunPic), h('div.count', {}, this.kit, this.mag, this.rounds, this.reserve));
    el.append(this.drain, this.scope, this.hurt, this.curtain, this.dirs, this.names, this.marksBox, cross, this.marker, this.confirm, this.chamber,
      h('div.topbar', {}, this.top, this.compass), this.feed, this.banner, this.prompt,
      h('div.bl', {}, this.map, this.vitals), h('div.br', {}, this.scrap, this.arms), this.board, this.dead, this.reel, this.net);
    this.story = new Story(this);
    this.tags = new Map();
    this.marks = new Map(); // slot -> { x, y, z, ty, id, foe, until, node }: one per player
    this.pings = new Map(); // slot -> time an enemy last fired
    this.arcs = []; // { node, world } damage directions, fixed in the world so they turn with you
    this.cache = {};
    this.woke = {};
    this.view = null;
    this.plans = { false: drawSurvey(12, PAPER), true: drawSurvey(12, NIGHT_PAPER) };
    this.beyond = { false: hatch(PAPER), true: hatch(NIGHT_PAPER) };
  }

  set(node, key, text) { if (this.cache[key] !== text) { this.cache[key] = text; node.textContent = text; return true; } return false; }
  /** Rebuild a node only when `key` changes. */
  build(node, name, key, make) { if (this.cache[name] === key) return false; this.cache[name] = key; node.replaceChildren(...make().flat().filter(Boolean)); return true; }
  /** Show a panel fully for a few seconds after `key` changes, or for as long as `hold`. */
  wake(node, name, key, hold = false, secs = 4) {
    const w = this.woke[name] ||= { key: null, t: 0 }, now = performance.now();
    if (w.key !== key || hold) { w.key = key; w.t = now; }
    const quiet = now - w.t > secs * 1000;
    if (w.quiet !== quiet) { w.quiet = quiet; node.classList.toggle('quiet', quiet); }
  }
  reset() {
    this.feed.replaceChildren(); this.dirs.replaceChildren(); this.arcs = [];
    this.banner.className = 'banner'; this.confirm.className = 'confirm'; this.pings.clear(); this.board.classList.add('hidden');
    this.el.classList.remove('boarded');
    this.marksBox.replaceChildren(); this.marks.clear(); this.film('');
    this.cache = {}; this.woke = {}; this.story.reset();
    this.el.classList.toggle('night', isNight());
    this.restart(this.curtain, 'curtain on'); // covers the cut from menu to match
  }

  // ---------------------------------------------------------------- map and compass
  /** Match a canvas to its CSS size in device pixels; returns its context scaled to CSS pixels. */
  fit(c) {
    const now = performance.now();
    if (!c.cssW || now - c.checked > 1000) { c.checked = now; c.cssW = c.clientWidth; c.cssH = c.clientHeight; }
    const r = Math.min(2, devicePixelRatio || 1) * 1.25, w = Math.round(c.cssW * r), hh = Math.round(c.cssH * r);
    if (!w || !hh) return null;
    if (c.width !== w || c.height !== hh) { c.width = w; c.height = hh; }
    const g = c.getContext('2d');
    g.setTransform(w / c.cssW, 0, 0, hh / c.cssH, 0, 0);
    return g;
  }

  minimap(view, players, tide) {
    this.view = view;
    for (const a of this.arcs) a.node.style.transform = `rotate(${view.yaw - a.world}rad)`;
    this.drawCompass(view, players);
    const g = this.fit(this.map);
    if (!g) return;
    const night = isNight(), pal = night ? NIGHT_PAPER : PAPER;
    const W = this.map.cssW, H = this.map.cssH, k = W / 52, cos = Math.cos(view.yaw), sin = Math.sin(view.yaw);
    const to = (x, z) => { const dx = (x - view.x) * k, dz = (z - view.z) * k; return [W / 2 + dx * cos - dz * sin, H / 2 + dx * sin + dz * cos]; };
    g.save();
    g.translate(W / 2, H / 2); g.rotate(view.yaw); g.scale(k, k); g.translate(-view.x, -view.z);
    g.save(); g.scale(1 / 12, 1 / 12); g.fillStyle = this.beyond[night]; g.fillRect((view.x - 50) * 12, (view.z - 50) * 12, 1200, 1200); g.restore(); // unsurveyed country
    g.drawImage(this.plans[night], -BOUNDS.x, -BOUNDS.z, BOUNDS.x * 2, BOUNDS.z * 2);
    g.restore();

    // everything below is drawn upright, whichever way you face
    const s = W / 190; // marks grow with the map
    const font = `700 ${10.5 * s}px 'Archivo Narrow', sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineJoin = 'round'; g.font = font;
    const off = (px, py, m) => px < m || py < m || px > W - m || py > H - m;
    for (const [name, x, z] of PLACES) {
      const [px, py] = to(x, z);
      if (off(px, py, 10 * s)) continue;
      g.lineWidth = 3 * s; g.strokeStyle = pal.paper; g.strokeText(name, px, py);
      g.fillStyle = pal.ink; g.fillText(name, px, py);
    }
    const red = night ? '#ff6b52' : '#b3261a', halo = night ? '#0b100f' : '#f4efdf';
    const seal = (fill, w = 1.8) => { g.strokeStyle = halo; g.lineWidth = w * s; g.stroke(); g.fillStyle = fill; g.fill(); };
    const dot = (x, z, color, r) => { const [px, py] = to(x, z); g.beginPath(); g.arc(px, py, r * s, 0, TAU); seal(color); };
    if (night) for (const st of STATIONS) {
      const [px, py] = to(st.x, st.z), r = 3.8 * s;
      if (off(px, py, 3)) continue;
      g.beginPath(); g.moveTo(px, py - r); g.lineTo(px + r, py); g.lineTo(px, py + r); g.lineTo(px - r, py); g.closePath(); seal('#e2b85c');
    }
    const c = isStory() && state.snap?.c;
    if (c) { // the stronghold you are after
      const st = MAP.STAGES?.[c[0]], d = st?.devices?.[c[6]] || st?.device;
      if (d) { const m = 9 * s, [dx, dy] = to(d.x, d.z), px = Math.max(m, Math.min(W - m, dx)), py = Math.max(m, Math.min(H - m, dy)); g.beginPath(); g.arc(px, py, 5.6 * s, 0, TAU); g.strokeStyle = halo; g.lineWidth = 4.4 * s; g.stroke(); g.strokeStyle = '#ffcf4a'; g.lineWidth = 2.2 * s; g.stroke(); }
    }
    const now = performance.now(), mateC = state.options.mode === 'tdm' ? ['#1f5f9e', '#b55312'][myInfo()?.team ?? 0] : '#a9dba6';
    for (const z of tide) if (Math.hypot(z.x - view.x, z.z - view.z) < 26) dot(z.x, z.z, red, DROWNED[DROWNED_KEYS[z.kind]].scale > 1.2 ? 4 : 2.5);
    for (const p of players) {
      if (p.slot === state.you || !p.alive) continue;
      if (!isMate(p.slot)) {
        const age = now - (this.pings.get(p.slot) || -1e9);
        if (age < 1800) { g.globalAlpha = Math.min(1, (1800 - age) / 500); dot(p.x, p.z, red, 3.4); g.globalAlpha = 1; }
        continue;
      }
      let [px, py] = to(p.x, p.z);
      if (p.down) { // stays on the edge of the map when out of range
        const m = 7 * s, a = 5 * s, b = 1.8 * s;
        px = Math.max(m, Math.min(W - m, px)); py = Math.max(m, Math.min(H - m, py));
        g.beginPath(); g.rect(px - a, py - b, a * 2, b * 2); g.rect(px - b, py - a, b * 2, a * 2); seal(red, 2);
      } else { // a pointed bead that shows which way they face
        g.save(); g.translate(px, py); g.rotate(view.yaw - p.yaw);
        g.beginPath(); g.arc(0, 0, 3.1 * s, -0.5, Math.PI + 0.5); g.lineTo(0, -6.4 * s); g.closePath(); seal(mateC); g.restore();
      }
    }
    for (const k of this.marks.values()) {
      const m = 6 * s, r = 4.6 * s, [mx, my] = to(k.x, k.z), px = Math.max(m, Math.min(W - m, mx)), py = Math.max(m, Math.min(H - m, my));
      g.beginPath(); g.moveTo(px, py - r); g.lineTo(px + r, py); g.lineTo(px, py + r); g.lineTo(px - r, py); g.closePath(); seal(k.foe ? red : '#ffcf4a', 2);
    }
    // you, and north
    const cx = W / 2, cy = H / 2;
    g.beginPath(); g.moveTo(cx, cy - 9 * s); g.lineTo(cx + 6 * s, cy + 6.5 * s); g.lineTo(cx, cy + 3 * s); g.lineTo(cx - 6 * s, cy + 6.5 * s); g.closePath(); seal(night ? '#fff6d6' : '#14150f', 2.6);
    const m = Math.min((cx - 9 * s) / Math.max(1e-6, Math.abs(sin)), (cy - 9 * s) / Math.max(1e-6, Math.abs(cos)));
    g.beginPath(); g.arc(cx + sin * m, cy - cos * m, 7.5 * s, 0, TAU); g.fillStyle = pal.ink; g.fill();
    g.fillStyle = pal.paper; g.font = font; g.fillText('N', cx + sin * m, cy - cos * m + 0.5 * s);
  }

  drawCompass(view, players) {
    const g = this.fit(this.compass);
    if (!g) return;
    const W = this.compass.cssW, H = this.compass.cssH, per = W / 130, em = H / 2.5; // 130 degrees across
    g.clearRect(0, 0, W, H);
    const head = (((-view.yaw * 180) / Math.PI) % 360 + 360) % 360;
    g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    g.shadowColor = 'rgba(0,0,0,0.9)'; g.shadowBlur = 3;
    for (let a = Math.ceil((head - 65) / 5) * 5; a <= head + 65; a += 5) {
      const x = W / 2 + (a - head) * per, deg = (a + 360) % 360, big = deg % 45 === 0;
      g.globalAlpha = Math.max(0, 1 - (Math.abs(a - head) / 65) ** 2.2);
      g.fillStyle = deg === 0 ? '#ff8d76' : '#f4efdf';
      g.fillRect(x - 0.75, 0, 1.5, big ? H * 0.3 : deg % 15 === 0 ? H * 0.22 : H * 0.12);
      if (big) { g.font = `700 ${em * 1.15}px 'Archivo Narrow', sans-serif`; g.fillText(POINTS[deg / 45], x, H * 0.86); } else if (deg % 15 === 0) { g.font = `500 ${em * 0.8}px 'Archivo Narrow', sans-serif`; g.fillText(String(deg), x, H * 0.8); }
    }
    // a fallen teammate stays on the strip until someone reaches them
    for (const p of players) if (p.down && p.slot !== state.you && isMate(p.slot)) {
      let d = ((Math.atan2(p.x - view.x, -(p.z - view.z)) * 180) / Math.PI - head + 900) % 360 - 180;
      d = Math.max(-60, Math.min(60, d));
      const x = W / 2 + d * per, y = H * 0.6, r = em * 0.45;
      g.globalAlpha = 1; g.fillStyle = '#ff6b52'; g.fillRect(x - r, y - r / 3, r * 2, r / 1.5); g.fillRect(x - r / 3, y - r, r / 1.5, r * 2);
    }
    g.globalAlpha = 1; g.shadowBlur = 0; g.fillStyle = '#ff8d76';
    g.beginPath(); g.moveTo(W / 2 - 4, H); g.lineTo(W / 2 + 4, H); g.lineTo(W / 2, H - 5); g.fill();
  }

  // ---------------------------------------------------------------- every frame
  frame(v) {
    const { me, snap } = state, c = this.cache;
    if (!me || !snap) return;
    const night = isNight(), w = WEAPONS[v.key];
    const scoped = !!(w?.scope && v.ads > 0.85 && (v.alive || v.film));
    const gap = Math.round(v.spreadPx);
    if (c.gap !== gap) { c.gap = gap; this.cross.style.setProperty('--gap', `${gap}px`); }
    this.cross.classList.toggle('shot', !!w?.pellets);
    this.cross.style.opacity = (v.alive || v.film) && !v.sprint && !v.reloading ? Math.max(0, 1 - v.ads * 1.6) : 0;
    this.scope.classList.toggle('hidden', !scoped);
    this.el.classList.toggle('scoped', scoped);
    if (scoped && c.fov !== settings.fov) {
      c.fov = settings.fov; // the reticle spans 340 mil of the magnified view
      this.scope.style.setProperty('--mils', `${((0.17 * w.zoom) / Math.tan((settings.fov * Math.PI) / 360)) * 100}vh`);
    }

    // health: the picture drains at the edges, then pulses; the bar is there when you want the number
    const hp = me.al ? me.hp / me.mx : 0;
    const bad = Math.round((v.alive ? Math.max(0, 1 - hp * 1.25) : me.dn ? 0.8 : me.al ? 0 : 0.9) * 50) / 50;
    if (c.bad !== bad || c.lying !== !me.al) {
      c.bad = bad; c.lying = !me.al;
      this.hurt.style.setProperty('--bad', me.al || me.dn ? bad : 0);
      this.drain.style.setProperty('--bad', bad);
      this.drain.classList.toggle('hidden', bad < 0.04);
      this.hurt.classList.toggle('pulse', bad > 0.5 && (me.al || me.dn));
    }
    this.hpFill.style.width = `${hp * 100}%`;
    this.arFill.style.width = `${Math.min(1, me.ar / NIGHT.vest) * 100}%`;
    this.arFill.parentNode.classList.toggle('none', !me.ar);
    this.vitals.classList.toggle('low', hp < 0.35);
    this.set(this.hpText, 'hp', me.al ? String(me.hp) : '');
    if (this.build(this.stance, 'st', v.stance, () => [stanceIcon(v.stance)])) this.stance.setAttribute('aria-label', STANCES[v.stance].name);
    this.wake(this.vitals, 'vitals', `${me.hp}|${me.ar}|${v.stance}`, hp < 1 || v.stance > 0);

    // weapon
    this.build(this.gunPic, 'gun', v.key, () => [icon(v.key || 'pip')]);
    this.set(this.gunName, 'gn', w ? `${w.name}${night && me.fg ? ` +${me.fg}` : ''}` : '');
    const low = !!w && !v.reloading && v.ammo <= w.mag * 0.25;
    this.set(this.rounds, 'am', String(v.ammo));
    this.set(this.reserve, 'rs', String(v.reserve));
    this.arms.classList.toggle('low', low);
    if (w) { // one cell per round, or a share of the magazine for the big ones
      const cells = Math.min(w.mag, 25), full = Math.ceil((v.ammo / w.mag) * cells - 1e-6);
      if (this.build(this.mag, 'mag', w.mag, () => Array.from({ length: cells }, () => h('i')))) { this.mag.className = `mag${w.mag > 10 ? ' fine' : ''}`; c.full = -1; }
      if (c.full !== full) { c.full = full; [...this.mag.children].forEach((x, i) => x.classList.toggle('spent', i >= full)); }
    }
    this.build(this.kit, 'kit', me.nd, () => Array.from({ length: Math.min(GRENADE.max, me.nd) }, () => icon('grenade')));
    this.set(this.chamber, 'ch', !v.alive ? '' : v.reloading ? 'Reloading' : !low ? '' : v.ammo + v.reserve === 0 ? 'Out of ammunition' : v.reserve === 0 ? 'Last rounds' : v.ammo === 0 ? 'Empty. R to reload' : 'R to reload');
    this.chamber.classList.toggle('bad', low);
    this.wake(this.arms, 'arms', `${v.key}|${v.ammo}|${me.nd}`, low || v.reloading || v.ads > 0.1);
    this.scrap.classList.toggle('hidden', !night);
    if (night && this.set(this.scrap.lastChild, 'sc', String(me.sc))) { if (me.sc > (this.scrapWas ?? me.sc)) this.restart(this.scrap, 'scrap up'); this.scrapWas = me.sc; }
    this.set(this.net, 'net', state.connected ? `${state.ping} ms` : 'Reconnecting…');
    this.net.classList.toggle('bad', !state.connected || state.ping > 180);

    this.scoreline(snap, night);
    this.fallen(me, snap);
  }

  scoreline(snap, night) {
    this.top.classList.toggle('hidden', isStory()); // the campaign has its own panel
    if (isStory()) return;
    if (night) {
      const [wave, prep, left, stun] = snap.n;
      this.build(this.top, 'top', `n|${wave}|${prep}|${left}|${stun > 0}`, () => (prep > 0
        ? [h('span.lead', {}, `Night ${wave + 1}`), h('span', {}, 'begins in'), h('b', {}, `${prep}s`)]
        : [h('span.lead', {}, `Night ${wave}`), h('b', {}, String(left)), h('span', {}, 'Drowned left'), stun > 0 ? h('span.stun', {}, icon('bell'), 'stunned') : null]));
      return;
    }
    const goal = state.options.score, clock = fmtTime(snap.left), late = snap.left < 30 ? '.late' : '';
    const side = (name, n, color, cls = '') => h(`span.side${cls}`, { style: { '--c': color, '--n': Math.min(1, n / goal) } }, h('span', {}, name), h('b', {}, String(n)), h('i'));
    if (state.options.mode === 'tdm') {
      const mine = myInfo()?.team ?? 0, a = snap.sc[mine], b = snap.sc[1 - mine];
      this.build(this.top, 'top', `t|${mine}|${a}|${b}|${clock}`, () => [side(TEAMS[mine].name, a, TEAMS[mine].color), h(`span.clock${late}`, {}, clock), side(TEAMS[1 - mine].name, b, TEAMS[1 - mine].color, '.right')]);
    } else {
      let my = 0, best = 0, who = -1;
      for (const p of snap.p) if (p[0] === state.you) my = p[10]; else if (who < 0 || p[10] > best) { best = p[10]; who = p[0]; }
      this.build(this.top, 'top', `d|${my}|${best}|${who}|${clock}`, () => [side('You', my, YOU), h(`span.clock${late}`, {}, clock), side(who < 0 ? 'Nobody' : nameOf(who), best, FOE, '.right')]);
    }
  }

  fallen(me, snap) {
    const out = (!me.al || me.dn) && !state.gameover;
    this.dead.classList.toggle('hidden', !out);
    this.el.classList.toggle('out', out);
    if (!out) { if (this.cache.dead) this.restart(this.curtain, 'curtain wake'); this.cache.dead = ''; return; }
    const secs = me.dn ? snap.p.find((p) => p[0] === state.you)?.[14] ?? 0 : Math.ceil(me.rs);
    this.build(this.dead, 'dead', `${me.dn}|${me.rs < 0}|${secs}|${me.nc}|${this.killedBy}`, () => {
      if (me.dn) {
        return [h('h2', {}, "You're down"), h('p', {}, touch.on ? 'A teammate can reach you and get you up.' : 'A teammate can reach you and get you up.'),
          h('div.bleed', { style: { '--n': secs / NIGHT.bleedOut } }, h('i')), h('p.count-in', {}, `${secs} seconds left`)];
      }
      return [h('h2', {}, me.rs < 0 ? 'Lost to the tide' : 'You fell'), this.killedBy ? h('p', {}, this.killedBy) : null,
        h('p.count-in', {}, me.rs < 0 ? isStory() ? 'You return when this stronghold is won, or lost' : 'You return when this night is over' : `Back in ${secs}`),
        h('div.deadclasses', {}, CLASSES.map((c, i) => h(`span${i === me.nc ? '.sel' : ''}`, { onclick: () => this.onClass?.(i) }, h('kbd', {}, String(i + 1)), icon(c.primary), h('b', {}, c.name))))];
    });
  }

  /** Title over the kill cam, or '' when it is over. */
  film(name, color, onSkip) {
    this.el.classList.toggle('film', !!name);
    this.reel.classList.toggle('hidden', !name);
    if (name) this.reel.replaceChildren(h('span', {}, 'Kill cam'), h('b', { style: { color } }, name), h('button', { type: 'button', tabIndex: -1, onclick: onSkip }, touch.on ? null : h('kbd', {}, binds.label('jump')), 'Skip'));
  }

  // ---------------------------------------------------------------- marks
  /** A teammate (or you) marked something. */
  mark(e) {
    this.marks.get(e.s)?.node.remove();
    const foe = e.ty === MARK_KINDS.foe || e.ty === MARK_KINDS.drowned, who = e.s === state.you ? 'You' : nameOf(e.s);
    const stall = e.ty === MARK_KINDS.shop ? STATIONS[e.id]?.key : null;
    const what = e.ty === MARK_KINDS.foe ? 'Enemy' : e.ty === MARK_KINDS.drowned ? 'Drowned' : e.ty === MARK_KINDS.fallen ? `${nameOf(e.id)} is down` : stall ? WEAPONS[stall]?.name || stall[0].toUpperCase() + stall.slice(1) : '';
    const far = h('i'), node = h(`div.mark${foe ? '.foe' : ''}`, {}, h('span.point'), icon(e.ty === MARK_KINDS.drowned ? 'tide' : e.ty === MARK_KINDS.fallen ? 'revive' : 'mark'), h('b', {}, what || who), h('small', {}, what ? `${who} · ` : '', far));
    this.marksBox.append(node);
    this.marks.set(e.s, { ...e, foe, node, far, until: performance.now() + MARKS.life * 1000 });
    return foe;
  }
  /**
   * Put the marks on screen; the ones out of view wait at the edge with an arrow. place(x, y, z) gives
   * { x, y, behind } with x and y -1..1, and tide is where the Drowned are, since their marks follow them.
   */
  placeMarks(place, tide, W, H) {
    const now = performance.now();
    for (const [slot, k] of this.marks) {
      const z = k.ty === MARK_KINDS.drowned && tide.find((q) => q.id === k.id);
      if (z) { k.x = z.x; k.y = z.y + 2.1 * DROWNED[DROWNED_KEYS[z.kind]].scale; k.z = z.z; k.met = true; }
      if (now > k.until || (k.met && !z) || !state.players.has(slot)) { k.node.remove(); this.marks.delete(slot); continue; }
      let { x, y, behind, d } = place(k.x, k.y, k.z);
      if (behind) { x = -x; y = -Math.abs(y); }
      const l = Math.hypot(x / 0.86, y / 0.66), out = behind || l > 1;
      if (out) { const f = 1 / (l || 1); x *= f; y *= f; }
      k.node.classList.toggle('out', out); k.node.classList.toggle('low', out && y < 0 && Math.abs(y * H) > Math.abs(x * W) * 0.3);
      if (out) k.node.style.setProperty('--turn', `${Math.atan2(x * W, y * H)}rad`);
      const m = `${Math.round(d)} m`;
      if (k.said !== m) { k.said = m; k.far.textContent = m; }
      k.node.style.opacity = Math.min(1, (k.until - now) / 600);
      k.node.style.transform = `translate(-50%,-50%) translate(${((x * 0.5 + 0.5) * W).toFixed(1)}px,${((-y * 0.5 + 0.5) * H).toFixed(1)}px)`;
    }
  }

  // ---------------------------------------------------------------- prompts and labels
  /** main.js hands over plain sentences, with F standing for whatever key is Use; shop offers read "F  … name · … cost" and get a drawn card. */
  prompts(text, progress = 0) {
    const offer = /^F\s/.test(text) && Object.keys(SHOP).find((k) => text.includes(SHOP[k].name)), purse = offer ? state.me?.sc ?? 0 : 0;
    if (text) this.build(this.prompt, 'pr', `${text}|${purse}|${binds.label('use')}`, () => { // with no text the old words stay while the card fades
      if (offer) {
        const cost = Number(text.match(/(\d+)\s*$/)?.[1] ?? SHOP[offer].cost), short = cost - purse;
        return [touch.on ? null : h('kbd', {}, binds.label('use')), icon(offer), h('span', {}, SHOP[offer].name), h(`b.cost${short > 0 ? '.short' : ''}`, {}, icon('scrap'), String(cost)), short > 0 ? h('small', {}, `${short} more needed`) : null];
      }
      const act = text.match(/^F (\S.*)$/); if (act) return [touch.on ? null : h('kbd', {}, binds.label('use')), h('span', {}, act[1])];
      const hold = text.match(/^Hold F (.*)$/);
      return hold ? [h('span', {}, 'Hold'), h('kbd', {}, touch.on ? 'the button' : binds.label('use')), icon('revive'), h('span', {}, hold[1])] : [h('span', {}, text)];
    });
    this.prompt.style.setProperty('--p', `${progress * 100}%`);
    this.prompt.classList.toggle('on', !!text);
  }

  /** Name tags over teammates, and over an enemy you're looking at. */
  labels(list) {
    const seen = new Set();
    for (const l of list) {
      seen.add(l.slot);
      let t = this.tags.get(l.slot);
      if (!t) { t = h('div.tag'); this.tags.set(l.slot, t); this.names.append(t); }
      if (t.said !== l.text) {
        t.said = l.text;
        const down = /^✚/.test(l.text); // main.js marks the fallen with a cross
        t.classList.toggle('down', down);
        t.replaceChildren(...(down ? [icon('revive')] : []), l.text.replace(/^✚\s*/, ''));
      }
      t.style.color = l.color || colorOf(l.slot);
      t.style.transform = `translate(-50%,-100%) translate(${l.x.toFixed(1)}px,${l.y.toFixed(1)}px)`;
    }
    for (const [s, t] of this.tags) if (!seen.has(s)) { t.remove(); this.tags.delete(s); }
  }

  // ---------------------------------------------------------------- events
  restart(node, cls) { node.className = cls.split(' ')[0]; void node.offsetWidth; node.className = cls; }
  hit(head, kill) { this.restart(this.marker, `marker on${head ? ' head' : ''}${kill ? ' kill' : ''}`); }
  /** angle: where the damage came from, clockwise from straight ahead (radians). */
  damage(angle) {
    const node = h('i', { html: ARC, style: { transform: `rotate(${angle}rad)` } }), arc = { node, world: (this.view?.yaw ?? 0) - angle };
    this.dirs.append(node); this.arcs.push(arc);
    while (this.arcs.length > 5) this.arcs.shift().node.remove();
    setTimeout(() => { node.remove(); this.arcs = this.arcs.filter((a) => a !== arc); }, 1300);
  }
  kill(e, weapon) {
    const name = (s) => h('b', { style: { color: colorOf(s) } }, nameOf(s));
    const how = WEAPONS[e.h]?.name || HOW[e.h] || weapon || '';
    if (e.v === state.you) this.killedBy = e.s >= 0 && e.s !== state.you ? `${nameOf(e.s)} got you with ${WEAPONS[e.h] ? `the ${how}` : e.h === 'melee' ? 'their bare hands' : `a ${how}`}` : '';
    const mine = e.s === state.you || e.v === state.you;
    this.note(h(`div${mine ? '.mine' : ''}`, {}, e.s >= 0 ? name(e.s) : null, h('span.how', { role: 'img', 'aria-label': `${how}${e.head ? ', headshot' : ''}` }, icon(e.h) || how, e.head ? icon('head') : null), name(e.v)));
  }
  note(row) {
    this.feed.append(row);
    while (this.feed.children.length > 6) this.feed.firstChild.remove();
    setTimeout(() => row.classList.add('old'), 5800);
    setTimeout(() => row.remove(), 6500);
  }
  /** Big announcement; without a title it is a small line under the crosshair. */
  say(title, sub = '') {
    if (!title) { this.confirm.textContent = sub; this.restart(this.confirm, 'confirm on'); return; }
    this.banner.replaceChildren(h('b', {}, title), h('span', {}, sub));
    this.restart(this.banner, 'banner on');
  }
  scoreboard(on) {
    this.board.classList.toggle('hidden', !on);
    this.el.classList.toggle('boarded', on);
    if (!on || !state.snap) return;
    const players = state.snap.p.map((p) => ({ slot: p[0], name: nameOf(p[0]), team: state.players.get(p[0])?.team, kills: p[10], deaths: p[11], assists: p[12], score: p[13] }))
      .sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
    this.board.replaceChildren(h('h2', {}, MODES[state.options.mode].name, h('small', {}, `Room ${state.room}`)), scoreTable(players, state.options.mode));
  }
}
