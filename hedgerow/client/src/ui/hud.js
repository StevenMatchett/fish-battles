// In-match overlay: crosshair, ammo, health, scores, kill feed, minimap, prompts, death screen.
import { WEAPONS, CLASSES, TEAMS, MODES } from '@shared/constants.js';
import { boxes, BOUNDS } from '@shared/map.js';
import { h, fmtTime } from './dom.js';
import { state, myInfo, nameOf, isMate } from '../state.js';
import { scoreTable } from './menu.js';

const HOW = { grenade: 'grenade', melee: 'melee', tide: 'the Drowned' };
const colorOf = (slot) => {
  if (slot === state.you) return '#ffe9a8';
  if (state.options.mode === 'tdm') return TEAMS[state.players.get(slot)?.team ?? 0].color;
  return isMate(slot) ? '#9fd6a0' : '#f3a08a';
};

export class Hud {
  constructor(el) {
    this.el = el;
    const cross = h('div.cross', {}, h('i.t'), h('i.b'), h('i.l'), h('i.r'));
    Object.assign(this, {
      cross, marker: h('div.marker'), scope: h('div.scope.hidden', {}, h('i'), h('b')), hurt: h('div.hurt'), dirs: h('div.dirs'),
      top: h('div.top'), feed: h('div.feed'), banner: h('div.banner'), prompt: h('div.prompt'), names: h('div.names'),
      gunName: h('div.gun-name'), ammo: h('div.ammo'), kit: h('div.kit'), hpFill: h('b'), arFill: h('b'), hpText: h('span'), stance: h('div.stance'), scrap: h('div.scrap'),
      board: h('div.board.hidden'), dead: h('div.dead.hidden'), map: h('canvas.map', { width: 190, height: 190 }), net: h('div.net'),
    });
    el.append(this.scope, this.hurt, this.dirs, this.names, cross, this.marker, this.top, this.feed, this.banner, this.prompt,
      h('div.bl', {}, this.map, h('div.vitals', {}, this.stance, h('div', {}, h('div.bar.hp', {}, this.hpFill), h('div.bar.ar', {}, this.arFill), this.hpText))),
      h('div.br', {}, this.scrap, this.gunName, this.ammo, this.kit), this.board, this.dead, this.net);
    this.tags = new Map();
    this.pings = new Map(); // slot -> time an enemy last fired
    this.cache = {};
    this.plan = this.drawPlan();
  }
  set(node, key, text) { if (this.cache[key] !== text) { this.cache[key] = text; node.textContent = text; } }
  reset() { this.feed.replaceChildren(); this.dirs.replaceChildren(); this.banner.className = 'banner'; this.pings.clear(); this.board.classList.add('hidden'); }

  /** Top-down plan of the town, 5 px per metre. */
  drawPlan() {
    const c = document.createElement('canvas'), k = 5;
    c.width = BOUNDS.x * 2 * k; c.height = BOUNDS.z * 2 * k;
    const g = c.getContext('2d');
    g.fillStyle = '#4d6f78'; g.fillRect(0, 0, c.width, c.height);
    const col = { grass: '#59683f', hedge: '#2f4224', planks: '#8a6a45', mud: null, none: null, iron: null, cobble: '#8b8472', plaster: null, bark: '#2f4224' };
    for (const pass of [0, 1]) for (const b of boxes) {
      const low = b.y1 <= 0.05;
      if (low !== (pass === 0) || b.y0 > 2 || b.y1 < -0.05) continue;
      const q = b.m in col ? col[b.m] : '#d9cfb4';
      if (!q) continue;
      g.fillStyle = q;
      g.fillRect((b.x0 + BOUNDS.x) * k, (b.z0 + BOUNDS.z) * k, Math.max(1, (b.x1 - b.x0) * k), Math.max(1, (b.z1 - b.z0) * k));
    }
    return c;
  }

  minimap(view, players, tide) {
    const c = this.map, g = c.getContext('2d'), S = c.width, k = 3.1;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = '#1b2219'; g.fillRect(0, 0, S, S);
    g.translate(S / 2, S / 2); g.rotate(view.yaw); g.scale(k, k); g.translate(-view.x, -view.z);
    g.drawImage(this.plan, -BOUNDS.x, -BOUNDS.z, BOUNDS.x * 2, BOUNDS.z * 2);
    const now = performance.now();
    const dot = (x, z, color, r = 1.1) => { g.fillStyle = color; g.beginPath(); g.arc(x, z, r, 0, 7); g.fill(); };
    for (const p of players) {
      if (p.slot === state.you || !p.alive) continue;
      if (isMate(p.slot)) dot(p.x, p.z, p.down ? '#ff5d4a' : '#8fe08f');
      else if (now - (this.pings.get(p.slot) || -1e9) < 1800) dot(p.x, p.z, '#ff5d4a');
    }
    for (const z of tide) if (Math.hypot(z.x - view.x, z.z - view.z) < 26) dot(z.x, z.z, '#b8f28a', z.kind === 2 ? 1.6 : 0.9);
    g.setTransform(1, 0, 0, 1, S / 2, S / 2);
    g.fillStyle = '#ffe9a8'; g.beginPath(); g.moveTo(0, -8); g.lineTo(5.5, 6); g.lineTo(0, 3); g.lineTo(-5.5, 6); g.fill();
  }

  frame(v) {
    const { me, snap } = state;
    if (!me || !snap) return;
    const night = state.options.mode === 'night';
    const w = WEAPONS[v.key];
    this.cross.style.setProperty('--gap', `${Math.round(v.spreadPx)}px`);
    this.cross.style.opacity = v.alive && !v.sprint ? Math.max(0, 1 - v.ads * 1.6) : 0;
    this.scope.classList.toggle('hidden', !(w?.scope && v.ads > 0.85 && v.alive));
    const hp = me.al ? me.hp / me.mx : 0;
    this.hurt.style.opacity = v.alive ? Math.max(0, 1 - hp * 1.25) : me.dn ? 0.9 : 0;
    this.hpFill.style.width = `${hp * 100}%`;
    this.arFill.style.width = `${(me.ar / 75) * 100}%`;
    this.set(this.hpText, 'hp', me.al ? `${me.hp}${me.ar ? ` +${me.ar}` : ''}` : '');
    this.set(this.stance, 'st', ['🧍 Standing', '🧎 Crouched', '🛌 Prone'][v.stance]);
    this.set(this.gunName, 'gn', w ? `${w.name}${night && me.fg ? ` +${me.fg}` : ''}` : '');
    this.set(this.ammo, 'am', v.reloading ? 'Reloading' : `${v.ammo} / ${v.reserve}`);
    this.ammo.classList.toggle('low', !v.reloading && w && v.ammo <= w.mag * 0.25);
    this.set(this.kit, 'kit', me.nd ? '💣'.repeat(me.nd) : '');
    this.set(this.scrap, 'sc', night ? `⚙ ${me.sc}` : '');
    this.set(this.net, 'net', state.connected ? `${state.ping} ms` : 'Reconnecting…');

    if (night) {
      const [wave, prep, left, stun] = snap.n;
      this.set(this.top, 'top', prep > 0 ? `Night ${wave + 1} begins in ${prep}s` : `Night ${wave}  ·  ${left} left${stun > 0 ? '  ·  🔔 stunned' : ''}`);
    } else if (state.options.mode === 'tdm') {
      const mine = myInfo()?.team ?? 0;
      this.set(this.top, 'top', `${TEAMS[mine].name} ${snap.sc[mine]}   ${fmtTime(snap.left)}   ${snap.sc[1 - mine]} ${TEAMS[1 - mine].name}`);
    } else {
      const best = Math.max(...snap.p.filter((p) => p[0] !== state.you).map((p) => p[10]), 0), my = snap.p.find((p) => p[0] === state.you)?.[10] ?? 0;
      this.set(this.top, 'top', `You ${my}   ${fmtTime(snap.left)}   ${best} Best rival   ·   first to ${state.options.score}`);
    }

    const out = !me.al || me.dn;
    this.dead.classList.toggle('hidden', !out || !!state.gameover);
    if (out) {
      const bleed = snap.p.find((p) => p[0] === state.you)?.[14];
      const t = me.dn ? `You're down. A teammate can revive you (${bleed}s)` : me.rs < 0 ? 'You return when this night is over' : `Back in ${Math.ceil(me.rs)}`;
      const key = `${t}|${me.nc}|${this.killedBy}`;
      if (this.cache.dead !== key) {
        this.cache.dead = key;
        this.dead.replaceChildren(h('h2', {}, t), me.dn || !this.killedBy ? '' : h('p', {}, this.killedBy),
          me.dn ? '' : h('div.deadclasses', {}, CLASSES.map((c, i) => h(`span${i === me.nc ? '.sel' : ''}`, {}, h('kbd', {}, String(i + 1)), ` ${c.icon} ${c.name}`))));
      }
    }
  }

  prompts(text, progress = 0) {
    this.set(this.prompt, 'pr', text);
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
      if (t.textContent !== l.text) t.textContent = l.text;
      t.style.color = l.color || colorOf(l.slot);
      t.style.transform = `translate(-50%,-100%) translate(${l.x.toFixed(1)}px,${l.y.toFixed(1)}px)`;
    }
    for (const [s, t] of this.tags) if (!seen.has(s)) { t.remove(); this.tags.delete(s); }
  }

  hit(head, kill) {
    this.marker.className = 'marker';
    void this.marker.offsetWidth; // restart the animation
    this.marker.className = `marker on${head ? ' head' : ''}${kill ? ' kill' : ''}`;
  }
  /** angle: where the damage came from, clockwise from straight ahead (radians). */
  damage(angle) {
    const d = h('i', { style: { transform: `rotate(${angle}rad)` } });
    this.dirs.append(d);
    setTimeout(() => d.remove(), 1100);
  }
  kill(e, weapon) {
    const name = (s) => h('b', { style: { color: colorOf(s) } }, nameOf(s));
    const how = WEAPONS[e.h]?.name || HOW[e.h] || weapon || '';
    if (e.v === state.you) this.killedBy = e.s >= 0 ? `${nameOf(e.s)} got you with ${WEAPONS[e.h] ? `the ${how}` : `a ${how}`.replace('a melee', 'their bare hands')}` : '';
    const row = h('div', {}, e.s >= 0 ? name(e.s) : null, h('span', {}, ` ${how}${e.head ? ' ◎' : ''} `), name(e.v));
    this.note(row);
  }
  note(row) {
    this.feed.append(row);
    while (this.feed.children.length > 6) this.feed.firstChild.remove();
    setTimeout(() => row.remove(), 6500);
  }
  say(title, sub = '') {
    this.banner.replaceChildren(h('b', {}, title), h('span', {}, sub));
    this.banner.className = 'banner';
    void this.banner.offsetWidth;
    this.banner.className = 'banner on';
  }
  scoreboard(on) {
    this.board.classList.toggle('hidden', !on);
    if (!on || !state.snap) return;
    const players = state.snap.p.map((p) => ({ slot: p[0], name: nameOf(p[0]), team: state.players.get(p[0])?.team, kills: p[10], deaths: p[11], assists: p[12], score: p[13], revives: '' }))
      .sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
    this.board.replaceChildren(h('h2', {}, `${MODES[state.options.mode].name}  ·  Room ${state.room}`), scoreTable(players, state.options.mode));
  }
}
