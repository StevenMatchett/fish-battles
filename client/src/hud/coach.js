// In-game coach: a compact step-by-step objective card driven by real game state, plus
// one-time contextual tips (cat, shark, first death, ally request, ...). Both can point at
// world positions with a WorldPointer.
import { ZONES, NEUTRAL, FISH_TYPE, TANK, EVERY_FISH_FOR_ITSELF, RESPAWN_TIME, UNITS } from '@shared/constants.js';
import { h } from '../ui/dom.js';
import { state, prefs, allianceOf, liveTimeLeft } from '../state.js';
import { WorldPointer } from './pointer.js';
import { tipsEnabled } from '../ui/howto.js';
import { sfx } from '../audio.js';

const MIN_STEP_TIME = 1.1; // seconds a step stays up before it can complete
const DONE_ANIM = 1.15; // seconds of the ✅ animation

function dist2(a, b) {
  return (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
}

function nearestFood(ctx) {
  const l = ctx.leader;
  const list = ctx.frame?.food;
  if (!l || !list || !list.length) return null;
  let best = null, bd = Infinity;
  for (const f of list) {
    const d = dist2(f, l);
    if (d < bd) {
      bd = d;
      best = f;
    }
  }
  return best;
}

function foodPointer(ctx, label = 'Food!') {
  const f = nearestFood(ctx);
  return f ? { x: f.x, y: f.y, offset: 0.9, label } : null;
}

/** Index of the nearest zone that I don't own (falls back to any zone). */
function nearestOpenZone(ctx) {
  const l = ctx.leader || state.lastLeaderPos || { x: 0, y: TANK.H / 2 };
  const zs = ctx.frame?.zones;
  let best = -1, bd = Infinity;
  ZONES.forEach((z, i) => {
    if (zs && zs[i] && zs[i].owner === state.you) return;
    const d = dist2(z, l);
    if (d < bd) {
      bd = d;
      best = i;
    }
  });
  return best;
}

function zoneNear(p) {
  let best = -1, bd = Infinity;
  ZONES.forEach((z, i) => {
    const d = dist2(z, p);
    if (d < bd) {
      bd = d;
      best = i;
    }
  });
  return best;
}

const GUPPY = UNITS[FISH_TYPE.GUPPY];

/** Tutorial steps. check/pointer/sub get (ctx, step, coach). */
const STEPS = [
  {
    id: 'move', icon: '🖱️',
    title: 'Move your mouse — your goldfish follows it',
    sub: () => 'Or use WASD. Space = quick dash 💨',
    enter: (s) => (s.start = null),
    check: (ctx, s) => {
      if (!ctx.leader) return false;
      if (!s.start) s.start = { x: ctx.leader.x, y: ctx.leader.y };
      return dist2(ctx.leader, s.start) > 36;
    },
  },
  {
    id: 'eat', icon: '🍤',
    title: 'Eat 3 food',
    sub: (ctx) => `The brown pellets sinking from the top · ${Math.min(3, ctx.me?.foodEaten ?? 0)}/3`,
    check: (ctx) => (ctx.me?.foodEaten ?? 0) >= 3,
    pointer: (ctx) => foodPointer(ctx, 'Eat me!'),
  },
  {
    id: 'hatch', icon: '🐣',
    title: `Press 1 to hatch a Guppy (${GUPPY.cost} 🍤)`,
    sub: (ctx) => {
      const food = ctx.me?.food ?? 0;
      return food >= GUPPY.cost ? `You have ${food} 🍤 — press 1 now!` : `Eat ${GUPPY.cost - food} more food first`;
    },
    highlight: 'guppy',
    check: (ctx) => (ctx.me?.army ?? 0) >= 1,
    pointer: (ctx) => ((ctx.me?.food ?? 0) < GUPPY.cost ? foodPointer(ctx) : null),
  },
  {
    id: 'army', icon: '🐟',
    title: 'Grow your army to 3 fish',
    sub: (ctx) => `${Math.min(3, ctx.me?.army ?? 0)}/3 · eat, then press 1 (or 2–4 for fancier fish)`,
    highlight: 'guppy',
    check: (ctx) => (ctx.me?.army ?? 0) >= 3,
    pointer: (ctx) => ((ctx.me?.food ?? 0) < GUPPY.cost ? foodPointer(ctx) : null),
  },
  {
    id: 'attack', icon: '👆',
    title: 'Click a decoration bubble to send your army there',
    sub: () => 'Left-click it — or click it on the minimap',
    enter: (s) => (s.cmd = false),
    check: (ctx, s) => s.cmd,
    pointer: (ctx, s) => {
      const i = nearestOpenZone(ctx);
      s.zone = i;
      return i >= 0 ? { x: ZONES[i].x, y: ZONES[i].y, offset: ZONES[i].radius * 0.6, label: `Click ${ZONES[i].name}!` } : null;
    },
    zoneHighlight: (s) => s.zone,
  },
  {
    id: 'capture', icon: '🏰',
    title: 'Capture it! Stay inside until the ring fills with your color',
    sub: (ctx, s) => {
      const zs = ctx.frame?.zones;
      const i = s.zone;
      if (!zs || i == null || i < 0) return 'Swim in too — you count as 3 fish!';
      const z = zs[i];
      if (!z) return '';
      if (z.contested) return '⚔️ Contested! Beat the enemy fish inside the bubble';
      if (z.owner !== NEUTRAL && z.owner !== state.you) return `Owned by ${state.players.get(z.owner)?.name || 'someone'} — stay inside to drain it`;
      if (z.capturer === state.you && z.progress > 0) return `Capturing… ${Math.round(z.progress)}%  (swim in too to go faster)`;
      return 'Swim in too — you count as 3 fish!';
    },
    check: (ctx) => !!ctx.frame?.zones?.some((z) => z.owner === state.you),
    pointer: (ctx, s, coach) => {
      // follow the zone the army was last sent to
      if (coach.lastAttack) s.zone = zoneNear(coach.lastAttack);
      if (s.zone == null || s.zone < 0) s.zone = nearestOpenZone(ctx);
      const z = ZONES[s.zone];
      return z ? { x: z.x, y: z.y, offset: z.radius * 0.6, label: 'Hold this zone!' } : null;
    },
    zoneHighlight: (s) => s.zone,
  },
  {
    id: 'score', icon: '⭐',
    title: 'Each zone you own earns ⭐ every second',
    sub: (ctx) => (ctx.frame?.zones?.some((z) => z.owner === state.you) ? 'Watch your ⭐ go up in the top-left!' : 'Keep (or retake) a zone to earn ⭐'),
    highlight: 'score',
    enter: (s, ctx) => (s.startScore = ctx.me?.score ?? 0),
    check: (ctx, s) => (ctx.me?.score ?? 0) > s.startScore,
    hold: 1.8,
  },
  {
    id: 'recall', icon: '↩️',
    title: 'Press Q (or right-click) to call your army back',
    sub: () => 'They follow you again — click anywhere to send them off',
    highlight: 'mode',
    enter: (s, ctx) => {
      s.cmd = false;
      s.wasAttack = ctx.me?.mode === 'attack';
    },
    check: (ctx, s) => s.cmd || (!s.wasAttack && ctx.me?.mode === 'follow' && ctx.t - s.t0 > 2.5),
  },
  {
    id: 'ally', icon: '🤝', optional: true,
    title: 'Hold Tab and press 🤝 on someone to propose an alliance',
    sub: () => "Allies can't hurt each other… until someone betrays 🐍",
    enter: (s) => (s.cmd = false),
    check: (ctx, s) => s.cmd || !!allianceOf(state.you),
    skipIf: () => liveTimeLeft() <= EVERY_FISH_FOR_ITSELF + 5,
  },
];

const FINAL = { icon: '👑', title: "You've got it! Take over the tank", sub: 'Own the most decorations when time runs out' };

export class Coach {
  /**
   * @param {HTMLElement} root HUD root
   * @param {{ project:(x,y,z)=>{x,y}, highlight:(key:string|null)=>void, zoneHighlight:(i:number)=>void }} hooks
   */
  constructor(root, hooks) {
    this.hooks = hooks;
    this.iconEl = h('div.coach-ic');
    this.titleEl = h('div.coach-title');
    this.subEl = h('div.coach-sub');
    this.stepEl = h('div.coach-step');
    this.dots = h('div.coach-dots');
    this.skipBtn = h('button.btn.small.ghost.coach-skip.hidden', { onclick: () => this.skipStep(), onmousedown: (e) => e.stopPropagation() }, 'Skip');
    this.closeBtn = h('button.coach-x', { title: 'Skip the tutorial', onclick: () => this.dismiss(), onmousedown: (e) => e.stopPropagation() }, '✕');
    this.check = h('div.coach-check', {}, '✅');
    this.card = h('div.coach-card.bubble.hidden', {},
      h('div.coach-head', {}, h('span.coach-badge', {}, '🐠 Coach'), this.stepEl, this.dots, this.closeBtn),
      h('div.coach-main', {}, this.iconEl, h('div.coach-text', {}, this.titleEl, this.subEl)),
      this.skipBtn,
      this.check,
    );
    this.replayBtn = h('button.coach-replay.hidden', { onclick: () => this.replay(), onmousedown: (e) => e.stopPropagation(), title: 'Run the step-by-step tutorial again' }, '🎓 Replay tutorial');
    this.tipsEl = h('div.coach-tips');
    this.el = h('div.coach', {}, this.card, this.replayBtn, this.tipsEl);
    root.appendChild(this.el);
    this.stepPtr = new WorldPointer(root, hooks.project, { color: '#ffd23f' });
    this.tipPtr = new WorldPointer(root, hooks.project, { color: '#ff4d6d' });
    this.active = false; // coach (tips) running this game
    this.steps = false; // tutorial steps running
    this.idx = -1;
    this.step = null;
    this.phase = 'idle'; // idle | step | done-anim | hold | final
    this.phaseT = 0;
    this.t = 0;
    this.seen = new Set();
    this.tips = [];
    this.lastAttack = null;
    this.subKey = '';
    this.highlightKey = null;
    this.zoneKey = -1;
  }

  /** Called when a round starts (countdown). */
  start({ practice }) {
    this.practice = !!practice;
    this.seen = new Set();
    this.clearTips();
    this.lastAttack = null;
    this.refresh(true);
  }

  /** Re-evaluate on/off (e.g. the Tips toggle changed). */
  refresh(fresh = false) {
    const on = tipsEnabled() && (this.practice || !prefs.get('tutorialDone', false) || (!fresh && this.active));
    if (!on) {
      this.stop();
      return;
    }
    const wasActive = this.active;
    this.active = true;
    const wantSteps = !prefs.get('tutorialDone', false);
    if (wantSteps && (!this.steps || fresh)) this.beginSteps();
    else if (!wantSteps && fresh) this.endSteps();
    this.replayBtn.classList.toggle('hidden', this.steps || !this.practice);
    if (!wasActive) this.el.classList.remove('hidden');
  }

  stop() {
    this.active = false;
    this.endSteps();
    this.clearTips();
    this.replayBtn.classList.add('hidden');
  }

  beginSteps() {
    this.steps = true;
    this.idx = -1;
    this.dots.innerHTML = '';
    for (let i = 0; i < STEPS.length; i++) this.dots.appendChild(h('i'));
    this.card.classList.remove('hidden', 'out', 'final');
    this.replayBtn.classList.add('hidden');
    this.next();
  }

  endSteps() {
    this.steps = false;
    this.step = null;
    this.phase = 'idle';
    this.card.classList.add('hidden');
    this.stepPtr.set(null);
    this.setHighlight(null);
    this.setZoneHighlight(-1);
  }

  replay() {
    prefs.del('tutorialDone');
    sfx('click');
    this.beginSteps();
  }

  dismiss() {
    prefs.set('tutorialDone', true);
    sfx('click');
    this.endSteps();
    if (this.practice) this.replayBtn.classList.remove('hidden');
    this.tip('skipped', '💡', 'Tutorial skipped. Press ❓ any time for How to Play.', { duration: 4500 });
  }

  skipStep() {
    if (this.phase !== 'step' || !this.step) return;
    sfx('click');
    this.complete(true);
  }

  next() {
    this.idx++;
    this.setHighlight(null);
    this.setZoneHighlight(-1);
    this.stepPtr.set(null);
    if (this.idx >= STEPS.length) {
      this.showFinal();
      return;
    }
    const def = STEPS[this.idx];
    this.step = { def, t0: this.t, data: {} };
    this.step.data.t0 = this.t;
    this.phase = 'step';
    this.phaseT = 0;
    this.pendingEnter = true;
    this.iconEl.textContent = def.icon;
    this.titleEl.textContent = def.title;
    this.subEl.textContent = '';
    this.subKey = '';
    this.stepEl.textContent = `Step ${this.idx + 1}/${STEPS.length}`;
    [...this.dots.children].forEach((d, i) => d.className = i < this.idx ? 'done' : i === this.idx ? 'cur' : '');
    this.skipBtn.classList.toggle('hidden', !def.optional);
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
    this.setZoneHighlight(-1);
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
    this.skipBtn.classList.add('hidden');
    this.card.classList.remove('done');
    this.card.classList.add('final');
    sfx('fanfare');
  }

  setHighlight(key) {
    if (key === this.highlightKey) return;
    this.highlightKey = key;
    this.hooks.highlight(key);
  }

  setZoneHighlight(i) {
    if (i === this.zoneKey) return;
    this.zoneKey = i;
    this.hooks.zoneHighlight(i);
  }

  /** Game events from main.js. */
  notify(evt, data) {
    if (evt === 'attack') this.lastAttack = data;
    if (!this.active) return;
    const s = this.step;
    if (s && this.phase === 'step') {
      if (evt === 'attack' && s.def.id === 'attack') s.data.cmd = true;
      if (evt === 'follow' && s.def.id === 'recall') s.data.cmd = true;
      if (evt === 'propose' && s.def.id === 'ally') s.data.cmd = true;
    }
    const L = state.lastLeaderPos;
    switch (evt) {
      case 'event': {
        const m = data;
        if (m.kind === 'cat') {
          this.tip('cat', '🐱', 'The cat! Swim out of the red column — fast!', { duration: (m.warn || 2.5) * 1000 + 1500, kind: 'danger', pointer: { x: m.x, y: L ? L.y : TANK.H * 0.6, offset: 0, label: 'Paw incoming!' } });
        } else if (m.kind === 'shark') {
          this.tip('shark', '🦈', 'A shark! It bites everything in its row — swim up or down to dodge it.', { duration: 7000, kind: 'danger', track: 'shark' });
        } else if (m.kind === 'feeding_time') {
          this.tip('feeding', '🤚', 'Feeding Time! Loads of free food — go gobble it up!', { duration: 7000, kind: 'gold', pointer: typeof m.x === 'number' ? { x: m.x, y: TANK.H - 8, offset: 0, label: 'Food rain!' } : null });
        } else if (m.kind === 'golden_flake') {
          this.tip('golden', '✨', 'A huge golden flake (25 🍤) is sinking — grab it first!', { duration: 7000, kind: 'gold', track: 'mega' });
        } else if (m.kind === 'frenzy') {
          this.tip('frenzy', '🔥', 'Final Frenzy! The last minute gives double ⭐ — grab every zone you can!', { duration: 7000, kind: 'danger' });
        } else if (m.kind === 'fish_for_itself') {
          this.tip('fff', '💔', 'Every fish for itself! All alliances are over — anyone can bite you now.', { duration: 7000, kind: 'danger' });
        }
        break;
      }
      case 'death':
        this.tip('death', '😵', `Gobbled! Your army keeps fighting without you — you respawn in ${RESPAWN_TIME} s.`, { duration: 6000 });
        break;
      case 'allyRequest':
        this.tip('allyReq', '🤝', 'Someone wants to be allies! Press Y to accept, N to decline.', { duration: 8000, kind: 'ally' });
        break;
      case 'lowFood':
        this.tip('lowFood', '🍤', 'Not enough food — eat more! Follow the arrow.', { duration: 5000, track: 'food' });
        break;
      case 'betrayed':
        this.tip('betrayed', '🐍', 'Betrayal! Leaving an alliance is announced to everyone.', { duration: 5000 });
        break;
      default:
        break;
    }
  }

  /**
   * One-time (per game) contextual tip.
   * @param {{duration?:number, kind?:string, pointer?:object|null, track?:'shark'|'food'|'mega'}} o
   */
  tip(key, icon, text, o = {}) {
    if (!this.active || this.seen.has(key)) return;
    this.seen.add(key);
    const body = h('div.ctip-text');
    body.textContent = text;
    const el = h('div.ctip.' + (o.kind || 'info'), {}, h('div.ctip-ic', {}, icon), body);
    this.tipsEl.prepend(el);
    while (this.tipsEl.children.length > 3) this.tipsEl.lastChild.remove();
    const tip = { el, until: this.t + (o.duration || 5000) / 1000, pointer: o.pointer || null, track: o.track || null };
    this.tips.push(tip);
    sfx('click');
  }

  clearTips() {
    this.tips = [];
    this.tipsEl.innerHTML = '';
    this.tipPtr.set(null);
  }

  /**
   * @param {number} dt
   * @param {number} t
   * @param {{ me:any, leader:{x,y}|null, frame:any, playing:boolean }} ctx
   */
  update(dt, t, ctx) {
    this.t += dt;
    ctx.t = this.t;
    if (!this.active) return;
    // ---- tips
    let ptr = null;
    this.tips = this.tips.filter((tp) => {
      if (this.t > tp.until) {
        tp.el.classList.add('out');
        setTimeout(() => tp.el.remove(), 400);
        return false;
      }
      if (!ptr) {
        if (tp.pointer) ptr = tp.pointer;
        else if (tp.track === 'food') ptr = foodPointer(ctx);
        else if (tp.track === 'shark' || tp.track === 'mega') {
          if (tp.track === 'shark') {
            const s = ctx.frame?.fish?.find((f) => f.type === FISH_TYPE.SHARK);
            if (s) ptr = { x: s.x, y: s.y, offset: 3.5, label: 'Shark!' };
          } else {
            const f = ctx.frame?.food?.find((fd) => fd.kind === 3);
            if (f) ptr = { x: f.x, y: f.y, offset: 1.5, label: '25 🍤!', color: '#ffd23f' };
          }
        }
      }
      return true;
    });
    this.tipPtr.set(ptr ? { color: '#ff4d6d', ...ptr } : null);
    this.tipPtr.update(t);

    // ---- steps
    if (!this.steps) return;
    this.phaseT += dt;
    if (this.phase === 'step' && this.step && ctx.playing) {
      const { def, data } = this.step;
      if (this.pendingEnter) {
        this.pendingEnter = false;
        data.t0 = this.t;
        if (def.enter) def.enter(data, ctx);
      }
      data.t = this.t;
      const sub = def.sub ? def.sub(ctx, data) : '';
      if (sub !== this.subKey) {
        this.subKey = sub;
        this.subEl.textContent = sub;
      }
      const target = def.pointer ? def.pointer(ctx, data, this) : null;
      this.stepPtr.set(target);
      this.setHighlight(def.highlight || null);
      this.setZoneHighlight(def.zoneHighlight ? def.zoneHighlight(data) ?? -1 : -1);
      if (def.skipIf && def.skipIf()) this.complete(true);
      else if (this.phaseT > MIN_STEP_TIME && def.check(ctx, data)) this.complete();
    } else if (this.phase === 'done-anim') {
      const hold = this.step?.def.hold || 0;
      if (this.phaseT > DONE_ANIM + hold) this.next();
    } else if (this.phase === 'final') {
      if (this.phaseT > 5 && !this.card.classList.contains('out')) this.card.classList.add('out');
      if (this.phaseT > 5.6) {
        this.endSteps();
        if (this.practice) this.replayBtn.classList.remove('hidden');
      }
    }
    this.stepPtr.update(t);
  }

  hideAll() {
    this.stepPtr.set(null);
    this.tipPtr.set(null);
  }
}
