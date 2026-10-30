// In-game coach: compact step-by-step objectives (✅ on detection) with world-pointer
// arrows, plus one-time contextual tips (low oxygen, knocked out, boss, cat, dirty water…).
import { TANK, OXYGEN, CLASSES, WATER } from '@shared/constants.js';
import { h } from '../ui/dom.js';
import { state, prefs, playerName } from '../state.js';
import { WorldPointer } from './pointer.js';
import { sfx } from '../audio.js';

const MIN_STEP_TIME = 1.0;
const DONE_ANIM = 1.1;

const d2 = (a, b) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;

function nearest(list, p) {
  if (!p || !list || !list.length) return null;
  let best = null, bd = Infinity;
  for (const e of list) {
    const d = d2(e, p);
    if (d < bd) {
      bd = d;
      best = e;
    }
  }
  return best;
}

// Pointer targets stay locked until they disappear or something else is much closer, so the
// arrow doesn't flick between targets every frame.
const locks = new Map();
function stickyNearest(key, list, p, filter) {
  if (!p || !list || !list.length) {
    locks.delete(key);
    return null;
  }
  const pool = filter ? list.filter(filter) : list;
  const best = nearest(pool, p);
  if (!best) return null;
  const prevId = locks.get(key);
  const prev = prevId != null ? pool.find((e) => e.id === prevId) : null;
  if (prev && Math.sqrt(d2(prev, p)) < Math.sqrt(d2(best, p)) * 1.6 + 6) return prev;
  locks.set(key, best.id);
  return best;
}
const inTank = (e) => Math.abs(e.x) < TANK.W / 2 && e.y > 0 && e.y < TANK.H;

const myAbility = () => (CLASSES[state.players.get(state.you)?.cls ?? 0] || CLASSES[0]).ability;

const STEPS = [
  {
    id: 'move', icon: '⌨️',
    title: () => 'Swim with W A S D (or the arrow keys)',
    sub: () => 'Space = quick dash 💨',
    check: (ctx) => ctx.moved > 1.5,
  },
  {
    id: 'fight', icon: '⚔️', maxTime: 60,
    title: () => 'Enemies invade the tank! Swim near one',
    sub: (ctx) => (ctx.enemies.length ? 'You attack automatically — no clicking needed!' : 'Enemies are on their way… they come from the sides and the top.'),
    enter: (s, ctx) => {
      s.dmg = ctx.me?.damage ?? 0;
      s.kills = ctx.me?.kills ?? 0;
    },
    check: (ctx, s) => (ctx.me?.damage ?? 0) > s.dmg + 10 || (ctx.me?.kills ?? 0) > s.kills,
    pointer: (ctx) => {
      const e = stickyNearest('fight', ctx.enemies, ctx.pos, inTank);
      return e ? { x: e.x, y: e.y, offset: e.def.radius + 1, label: 'Get it!' } : null;
    },
  },
  {
    id: 'ability', icon: '✨', maxTime: 50,
    title: () => `Press Left click or E: ${myAbility().name}!`,
    sub: () => myAbility().desc + ` (aims at your mouse, costs ${myAbility().o2} 🫧)`,
    highlight: 'ability',
    enter: (s, ctx) => (s.used = ctx.lastAbility > 0 && ctx.now - ctx.lastAbility < 6),
    check: (ctx, s) => s.used,
  },
  {
    id: 'clean', icon: '🧽', maxTime: 50,
    title: () => 'Green gunk makes the water dirty! Swim over it to scrub',
    sub: (ctx) => (ctx.grime.length ? 'Cleaning keeps Water Quality 💧 up and earns 🪙 credits' : 'No grime right now — it appears during waves. Keep an eye out!'),
    highlight: 'wq',
    enter: (s, ctx) => {
      s.cleaned = ctx.me?.cleaned ?? 0;
      s.cleanT = 0;
      s.noGrime = 0;
    },
    check: (ctx, s) => {
      if (ctx.cleaning) s.cleanT += ctx.dt;
      if (!ctx.grime.length) s.noGrime += ctx.dt;
      else s.noGrime = 0;
      return s.cleanT > 1.2 || (ctx.me?.cleaned ?? 0) > s.cleaned + 15;
    },
    skipIf: (ctx, s) => s.noGrime > 30,
    pointer: (ctx) => {
      const g = stickyNearest('grime', ctx.grime, ctx.pos);
      return g ? { x: g.x, y: g.y, offset: 2.5, label: 'Scrub me!' } : null;
    },
  },
  {
    id: 'oxygen', icon: '🫧', maxTime: 50,
    title: () => 'Watch your oxygen 🫧 — swim up to the surface to breathe',
    sub: () => 'Oxygen drains over time and when you use abilities. Bubblers refill it too!',
    highlight: 'o2',
    enter: (s) => (s.surf = 0),
    check: (ctx, s) => {
      if (ctx.pos && ctx.pos.y > TANK.H - OXYGEN.surfaceBand - 0.5) s.surf += ctx.dt;
      return s.surf > 0.6;
    },
    pointer: (ctx) => (ctx.pos ? { x: ctx.pos.x, y: TANK.H - 1.5, offset: 0, label: 'Breathe here!' } : null),
  },
  {
    id: 'wave', icon: '🛡️',
    title: () => 'Defeat the whole wave — together!',
    sub: () => `${state.game?.enemiesLeft ?? 0} enemies left · don't let Water Quality hit 0 💧`,
    check: () => state.serverPhase === 'intermission',
    skipIf: () => state.serverPhase === 'intermission',
  },
  {
    id: 'vote', icon: '🛒',
    title: () => 'Between waves: vote for a tank item!',
    sub: () => (state.serverPhase === 'intermission' ? 'Click a card in the shop (or press 1–5). Most votes wins!' : 'The shop opens after the next wave.'),
    check: () => state.votes && state.votes[String(state.you)] != null,
  },
];

const FINAL = { icon: '🏆', title: "You're a Tank Defender!", sub: 'Fight, clean, breathe and revive — together. How many waves can you survive?' };

export class Coach {
  /**
   * @param {HTMLElement} root HUD root
   * @param {{ project:(x,y,z)=>{x,y}, highlight:(key:string|null)=>void }} hooks
   */
  constructor(root, hooks) {
    this.hooks = hooks;
    this.iconEl = h('div.coach-ic');
    this.titleEl = h('div.coach-title');
    this.subEl = h('div.coach-sub');
    this.stepEl = h('div.coach-step');
    this.dots = h('div.coach-dots');
    this.closeBtn = h('button.coach-x', { title: 'Skip the tutorial', onclick: () => this.dismiss(), onmousedown: (e) => e.stopPropagation() }, 'Skip ✕');
    this.check = h('div.coach-check', {}, '✅');
    this.card = h('div.coach-card.bubble.hidden', {},
      h('div.coach-head', {}, h('span.coach-badge', {}, '🐠 Coach'), this.stepEl, this.dots, this.closeBtn),
      h('div.coach-main', {}, this.iconEl, h('div.coach-text', {}, this.titleEl, this.subEl)),
      this.check,
    );
    this.tipsEl = h('div.coach-tips');
    this.el = h('div.coach', {}, this.tipsEl, this.card);
    root.appendChild(this.el);
    this.stepPtr = new WorldPointer(root, hooks.project, { color: '#ffd23f' });
    this.tipPtr = new WorldPointer(root, hooks.project, { color: '#ff4d6d' });
    this.active = false;
    this.steps = false;
    this.idx = -1;
    this.step = null;
    this.phase = 'idle';
    this.phaseT = 0;
    this.t = 0;
    this.seen = new Set();
    this.tips = [];
    this.subKey = '';
    this.titleKey = '';
    this.highlightKey = null;
  }

  isOn() {
    return this.active;
  }

  /** New game. practice = Play Solo. */
  start({ practice }) {
    this.seen = new Set();
    this.clearTips();
    const on = prefs.get('coach', null);
    const first = !prefs.get('tutorialDone', false);
    this.active = on === false ? !!practice && first : on === true || practice || first;
    if (this.active && (practice || first)) this.beginSteps();
    else this.endSteps();
  }

  /** Toggle from the 🎓 button. */
  toggle() {
    this.active = !this.active;
    prefs.set('coach', this.active);
    if (this.active) {
      prefs.del('tutorialDone');
      this.beginSteps();
      sfx('click');
    } else {
      this.endSteps();
      this.clearTips();
    }
    return this.active;
  }

  stop() {
    this.active = false;
    this.endSteps();
    this.clearTips();
  }

  beginSteps() {
    this.steps = true;
    this.idx = -1;
    this.dots.innerHTML = '';
    for (let i = 0; i < STEPS.length; i++) this.dots.appendChild(h('i'));
    this.card.classList.remove('hidden', 'out', 'final');
    this.next();
  }

  endSteps() {
    this.steps = false;
    this.step = null;
    this.phase = 'idle';
    this.card.classList.add('hidden');
    this.stepPtr.set(null);
    this.setHighlight(null);
  }

  dismiss() {
    prefs.set('tutorialDone', true);
    sfx('click');
    this.endSteps();
    this.tip('skipped', '💡', 'Tutorial skipped. Press ❓ any time for How to Play, 🎓 to turn the coach back on.', { duration: 5000 });
  }

  next() {
    this.idx++;
    this.setHighlight(null);
    this.stepPtr.set(null);
    if (this.idx >= STEPS.length) {
      this.showFinal();
      return;
    }
    const def = STEPS[this.idx];
    this.step = { def, data: {} };
    this.phase = 'step';
    this.phaseT = 0;
    this.pendingEnter = true;
    this.iconEl.textContent = def.icon;
    this.titleKey = '';
    this.subKey = '';
    this.stepEl.textContent = `Step ${this.idx + 1}/${STEPS.length}`;
    [...this.dots.children].forEach((d, i) => (d.className = i < this.idx ? 'done' : i === this.idx ? 'cur' : ''));
    this.card.classList.remove('done');
    this.card.classList.remove('enter');
    void this.card.offsetWidth;
    this.card.classList.add('enter');
  }

  complete(skipped = false) {
    this.phase = 'done-anim';
    this.phaseT = 0;
    this.stepPtr.set(null);
    this.setHighlight(null);
    if (!skipped) {
      this.card.classList.add('done');
      sfx('chime');
    }
    const d = this.dots.children[this.idx];
    if (d) d.className = 'done';
  }

  showFinal() {
    this.phase = 'final';
    this.phaseT = 0;
    this.step = null;
    prefs.set('tutorialDone', true);
    this.iconEl.textContent = FINAL.icon;
    this.titleEl.textContent = FINAL.title;
    this.subEl.textContent = FINAL.sub;
    this.stepEl.textContent = 'Tutorial complete!';
    this.card.classList.remove('done');
    this.card.classList.add('final');
    sfx('fanfare');
  }

  setHighlight(key) {
    if (key === this.highlightKey) return;
    this.highlightKey = key;
    this.hooks.highlight(key);
  }

  /** Game events from main.js. */
  notify(evt, data) {
    if (evt === 'ability') this.lastAbility = this.t;
    const s = this.step;
    if (s && this.phase === 'step' && evt === 'ability' && s.def.id === 'ability') s.data.used = true;
    if (!this.active) return;
    switch (evt) {
      case 'teammateDown':
        this.tip('down-' + data.slot + '-' + Math.floor(this.t / 30), '🆘', `${playerName(data.slot)} is knocked out! Swim to them to revive — stay close for a few seconds.`, { duration: 15000, kind: 'danger', track: { slot: data.slot }, key: 'revive' });
        break;
      case 'meDown':
        this.tip('medown', '😵', "You're knocked out! Teammates can revive you — otherwise you respawn at the castle.", { duration: 7000 });
        break;
      case 'lowO2':
        this.tip('lowo2', '🫧', 'Low oxygen! Swim up to the surface (or to a Bubbler) to breathe.', { duration: 7000, kind: 'danger', track: 'surface' });
        break;
      case 'boss':
        this.tip('boss', '💀', 'A BOSS! Stick together, dodge its big attacks, and use your abilities.', { duration: 7000, kind: 'danger' });
        break;
      case 'cat':
        this.tip('cat', '🐱', 'THE CAT! Get out of the red column before the paw comes down!', { duration: (data.warn || 2.5) * 1000 + 1500, kind: 'danger', pointer: { x: data.x, y: TANK.H * 0.5, offset: 0, label: 'Paw incoming!' } });
        break;
      case 'wqLow':
        this.tip('wqlow', '💧', 'The water is getting dirty! Swim over green grime to scrub it.', { duration: 8000, kind: 'danger', track: 'grime' });
        break;
      case 'wqCrit':
        this.tip('wqcrit', '☠️', `Water Quality below ${WATER.poisonThreshold}%: everyone is being poisoned! Clean grime NOW!`, { duration: 8000, kind: 'danger', track: 'grime' });
        break;
      case 'shop':
        if (!this.steps || this.step?.def.id !== 'vote') this.tip('shop', '🛒', 'Shop time! Vote for an item — the most votes wins. Your fish can still swim behind the shop.', { duration: 7000, kind: 'gold' });
        break;
      case 'eggAlarm':
        this.tip('eggs', '🥚', 'Raiders are going for the EGGS! Swim to the nest and block them — enemies fight any fish that gets in their way.', { duration: 9000, kind: 'danger' });
        break;
      case 'eggLost':
        this.tip('egglost', '💥', "An egg was destroyed! Lose them all and it's game over — keep raiders away from the nest.", { duration: 7000, kind: 'danger' });
        break;
      case 'meCaught':
        this.tip('mecaught', '🎣', "You're in a net! Mash W A S D to wiggle — it hurts the net. Teammates can break it to free you.", { duration: 8000, kind: 'danger' });
        break;
      case 'teammateCaught':
        this.tip('caught-' + data.slot + '-' + Math.floor(this.t / 30), '🛟', `${playerName(data.slot)} got netted! Swim to the net and attack it before it reaches the surface!`, { duration: 9000, kind: 'danger', track: { slot: data.slot } });
        break;
      case 'netWave':
        this.tip('netwave', '🎣', 'Fishing nets this wave! Stay near teammates — nets go after fish that are alone.', { duration: 7000, kind: 'info' });
        break;
      case 'finalWave':
        this.tip('finalwave', '🏁', 'FINAL WAVE! Beat the boss and every surviving egg hatches. You can do it!', { duration: 7000, kind: 'gold' });
        break;
      case 'newItem':
        this.tip('item-' + data.key, '✨', data.text, { duration: 6000, kind: 'gold', pointer: { x: data.x, y: 0, offset: data.h + 1.5, label: data.label } });
        break;
      default:
        break;
    }
  }

  tip(key, icon, text, o = {}) {
    if (!this.active || this.seen.has(key)) return;
    this.seen.add(key);
    const body = h('div.ctip-text');
    body.textContent = text;
    const el = h('div.ctip.' + (o.kind || 'info'), {}, h('div.ctip-ic', {}, icon), body);
    this.tipsEl.appendChild(el);
    while (this.tipsEl.children.length > 2) this.tipsEl.firstChild.remove();
    this.tips.push({ el, until: this.t + (o.duration || 5000) / 1000, pointer: o.pointer || null, track: o.track || null });
    sfx('click');
  }

  clearTips() {
    this.tips = [];
    this.tipsEl.innerHTML = '';
    this.tipPtr.set(null);
  }

  /**
   * @param {{me, pos, enemies, grime, fishRecs, moved, cleaning, boss}} ctx
   */
  update(dt, t, ctx) {
    this.t += dt;
    ctx.dt = dt;
    ctx.now = this.t;
    ctx.lastAbility = this.lastAbility || 0;
    if (!this.active) {
      this.tipPtr.set(null);
      return;
    }
    let ptr = null;
    this.tips = this.tips.filter((tp) => {
      let done = this.t > tp.until;
      if (tp.track && typeof tp.track === 'object') {
        const r = ctx.fishRecs.get(tp.track.slot);
        if (!r || !r.downed) done = true;
      }
      if (done) {
        tp.el.classList.add('out');
        setTimeout(() => tp.el.remove(), 400);
        return false;
      }
      if (!ptr) {
        if (tp.pointer) ptr = tp.pointer;
        else if (tp.track === 'surface' && ctx.pos) ptr = { x: ctx.pos.x, y: TANK.H - 1.5, offset: 0, label: 'Air!' };
        else if (tp.track === 'grime') {
          const g = stickyNearest('grime', ctx.grime, ctx.pos);
          if (g) ptr = { x: g.x, y: g.y, offset: 2.5, label: 'Scrub!' };
        } else if (tp.track === 'boss' && ctx.boss) ptr = { x: ctx.boss.x, y: ctx.boss.y, offset: ctx.boss.def.radius + 1.5, label: 'BOSS' };
        else if (tp.track && typeof tp.track === 'object') {
          const r = ctx.fishRecs.get(tp.track.slot);
          if (r) ptr = { x: r.x, y: r.y, offset: 2.4, label: 'Revive!', color: '#ff4d6d' };
        }
      }
      return true;
    });
    this.tipPtr.set(ptr ? { color: '#ff4d6d', ...ptr } : null);
    this.tipPtr.update(t);

    if (!this.steps) return;
    this.phaseT += dt;
    const playing = state.serverPhase === 'wave' || state.serverPhase === 'intermission' || state.serverPhase === 'countdown';
    if (this.phase === 'step' && this.step && playing) {
      const { def, data } = this.step;
      if (this.pendingEnter) {
        this.pendingEnter = false;
        if (def.enter) def.enter(data, ctx);
      }
      const title = def.title(ctx, data);
      if (title !== this.titleKey) {
        this.titleKey = title;
        this.titleEl.textContent = title;
      }
      const sub = def.sub ? def.sub(ctx, data) : '';
      if (sub !== this.subKey) {
        this.subKey = sub;
        this.subEl.textContent = sub;
      }
      this.stepPtr.set(ptr ? null : def.pointer ? def.pointer(ctx, data) : null);
      this.setHighlight(def.highlight || null);
      if ((def.skipIf && def.skipIf(ctx, data)) || (def.maxTime && this.phaseT > def.maxTime)) this.complete(true);
      else if (this.phaseT > MIN_STEP_TIME && def.check(ctx, data)) this.complete();
    } else if (this.phase === 'done-anim') {
      if (this.phaseT > DONE_ANIM) this.next();
    } else if (this.phase === 'final') {
      if (this.phaseT > 6 && !this.card.classList.contains('out')) this.card.classList.add('out');
      if (this.phaseT > 6.6) this.endSteps();
    }
    this.stepPtr.update(t);
  }

  hideAll() {
    this.stepPtr.set(null);
    this.tipPtr.set(null);
  }
}
