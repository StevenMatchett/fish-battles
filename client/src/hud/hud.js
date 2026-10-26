// In-game HUD: wave + enemies left, Water Quality, team credits, boss bar, your HP/oxygen,
// ability + dash buttons, teammates panel, minimap, feed, banners, downed overlay.
import { CLASSES, DASH, OXYGEN, WATER, ENEMIES, EGGS, FINAL_WAVE, WAVES } from '@shared/constants.js';
import { h, esc } from '../ui/dom.js';
import { state, playerColorHex, playerName, myStats, classDef, stateAge } from '../state.js';
import { fishIcon } from '../scene/icons.js';
import { CLASS_KEYS } from '../models.js';
import { isMuted } from '../audio.js';
import { Minimap } from './minimap.js';
import { Feed } from './feed.js';
import { Banners } from './banners.js';

export const ABILITY_ICON = { barrage: '🫧', puff: '🐡', lance: '🗡️', nova: '⚡', scrub: '🧽' };
const stop = (e) => e.stopPropagation();

function bar(cls, icon, label) {
  const fill = h('i');
  const txt = h('span.bar-txt');
  const el = h('div.bar.' + cls, {}, h('span.bar-ic', {}, icon), h('div.bar-track', {}, fill, txt), label ? h('span.bar-lbl', {}, label) : null);
  return { el, fill, txt };
}

export class Hud {
  constructor(root, actions) {
    this.root = root;
    this.actions = actions;
    root.innerHTML = '';

    // ---- top center: wave / water quality / credits
    this.waveNum = h('div.wave-num');
    this.waveSub = h('div.wave-sub');
    this.wavePips = h('div.wave-pips');
    for (let w = 1; w <= FINAL_WAVE; w++) {
      this.wavePips.appendChild(h('i' + (w % WAVES.bossEvery === 0 ? '.boss' : ''), { title: w % WAVES.bossEvery === 0 ? `Wave ${w}: boss` : `Wave ${w}` }));
    }
    this.wavePill = h('div.wave-pill.bubble', { title: `Survive ${FINAL_WAVE} waves to win!` }, this.waveNum, this.waveSub, this.wavePips);
    this.eggIcons = EGGS.positions.map(() => h('span.egg-ic', {}, '🥚'));
    this.eggCount = h('b', {}, '');
    this.eggPill = h('div.egg-pill.bubble', { title: 'Protect the eggs! If every egg is destroyed, the game is over. Surviving eggs hatch when you win.' },
      h('div.egg-row', {}, ...this.eggIcons), h('div.egg-lbl', {}, this.eggCount));
    this.wq = bar('wq', '💧', null);
    this.wqLabel = h('div.wq-label', {}, 'Water Quality');
    this.wqBox = h('div.wq-box.bubble', { title: 'Water Quality: if it reaches 0, the tank falls! Clean grime to keep it up.' }, this.wqLabel, this.wq.el);
    this.credEl = h('b', {}, '0');
    this.credPill = h('div.cred-pill.bubble', { title: 'Team credits — spent together between waves' }, h('span.ic', {}, '🪙'), this.credEl, h('small', {}, 'team'));
    this.bossName = h('div.boss-name');
    this.bossFill = h('i');
    this.boss = h('div.boss-bar.hidden', {}, this.bossName, h('div.boss-track', {}, this.bossFill));
    this.top = h('div.hud-top', {}, h('div.hud-top-row', {}, this.wavePill, this.eggPill, this.wqBox, this.credPill), this.boss);

    // ---- bottom center: me
    this.meIcon = h('img.me-ico', { alt: '' });
    this.hp = bar('hp', '❤️', null);
    this.o2 = bar('o2', '🫧', null);
    this.o2Hint = h('div.o2-hint.hidden', {}, '🫧 Low oxygen! Swim to the surface or a Bubbler!');
    this.abIcon = h('span.ab-ic');
    this.abName = h('span.ab-name');
    this.abCost = h('span.ab-cost');
    this.abCd = h('span.ab-cd');
    this.abBtn = h('button.ab-btn', { onmousedown: stop, onclick: () => actions.ability(), title: 'Special ability — Left click or E (aims at your mouse)' },
      h('div.ab-ring', {}, this.abIcon, this.abCd), h('div.ab-meta', {}, this.abName, h('span.ab-keys', {}, h('kbd', {}, '🖱️ Left'), ' / ', h('kbd', {}, 'E')), this.abCost));
    this.dashRing = h('div.dash-ring', {}, h('span', {}, '💨'));
    this.dashEl = h('div.dash', { title: 'Dash — Space (or right click)' }, this.dashRing, h('kbd', {}, 'Space'));
    this.meBar = h('div.me-bar.bubble', {},
      this.meIcon,
      h('div.me-bars', {}, this.hp.el, this.o2.el),
      this.abBtn,
      this.dashEl,
    );
    this.bottom = h('div.hud-bottom', {}, this.o2Hint, this.meBar);

    // ---- left: team
    this.teamList = h('div.team-list');
    this.team = h('div.team.bubble', {}, h('div.team-title', {}, '🐟 Team'), this.teamList);
    this.tl = h('div.hud-tl', {}, this.team);
    this.teamRows = new Map();
    this.teamKey = '';

    // ---- buttons
    this.helpBtn = h('button.round-btn', { title: 'How to play (H)', onclick: () => actions.help(), onmousedown: stop }, '❓');
    this.coachBtn = h('button.round-btn', { title: 'Coach tips on/off', onclick: () => actions.coach(), onmousedown: stop }, '🎓');
    this.muteBtn = h('button.round-btn', { title: 'Mute (M)', onclick: () => actions.mute(), onmousedown: stop }, '🔊');
    this.buttons = h('div.hud-buttons', {}, this.helpBtn, this.coachBtn, this.muteBtn);

    // ---- downed / countdown overlays
    this.downTitle = h('div.down-title', {}, "You're knocked out! 🆘");
    this.downSub = h('div.down-sub');
    this.downRing = h('div.down-ring');
    this.down = h('div.downed.hidden', {}, this.downRing, h('div', {}, this.downTitle, this.downSub));
    this.netRing = h('div.down-ring.net-ring');
    this.netTitle = h('div.down-title', {}, "🎣 You've been netted!");
    this.netSub = h('div.down-sub');
    this.netted = h('div.downed.netted.hidden', {}, this.netRing, h('div', {}, this.netTitle, this.netSub));
    this.countdown = h('div.countdown.hidden');

    this.bl = h('div.hud-bl');
    this.minimap = new Minimap(this.bl, { colorOf: playerColorHex, you: () => state.you });
    this.tr = h('div.hud-tr');
    this.intro = h('div.intro-wrap');
    root.append(this.tl, this.top, this.tr, this.bl, this.bottom, this.buttons, this.down, this.netted, this.countdown, this.intro);
    this.feed = new Feed(this.tr);
    this.banners = new Banners(root);
    this.abilityReadyAt = 0;
    this.dashReadyAt = 0;
    this.iconKey = '';
    this.lastCls = -1;
    this.highlightKey = null;
  }

  /** Coach highlight of a HUD element: 'ability'|'o2'|'wq'|'hp'|null */
  highlight(key) {
    if (key === this.highlightKey) return;
    this.highlightKey = key;
    this.abBtn.classList.toggle('hl', key === 'ability');
    this.o2.el.classList.toggle('hl', key === 'o2');
    this.wqBox.classList.toggle('hl', key === 'wq');
    this.credPill.classList.toggle('hl', key === 'credits');
  }

  /** Called when the local player uses an ability; returns true if it's (probably) ready. */
  tryAbility() {
    const now = performance.now();
    if (now < this.abilityReadyAt - 150) return false;
    const ab = classDef(state.players.get(state.you)?.cls ?? 0).ability;
    const me = myStats();
    if (me && me.o2 < ab.o2 && state.serverPhase !== 'intermission') return 'o2';
    this.abilityReadyAt = now + ab.cooldown * 1000;
    this.localUseAt = now;
    this.abBtn.classList.remove('fire');
    void this.abBtn.offsetWidth;
    this.abBtn.classList.add('fire');
    return true;
  }

  tryDash() {
    const now = performance.now();
    if (now < this.dashReadyAt - 150) return false;
    this.dashReadyAt = now + DASH.cooldown * 1000;
    this.localDashAt = now;
    return true;
  }

  onState() {
    const me = myStats();
    if (!me) return;
    const now = performance.now();
    // trust the server, except right after a local (predicted) use that it hasn't seen yet
    const fresh = now - (this.localUseAt || 0) < 900;
    const ar = now + (me.abilityCd || 0) * 1000;
    if (ar > this.abilityReadyAt + 450 || (ar < this.abilityReadyAt - 450 && !fresh)) this.abilityReadyAt = ar;
    const freshD = now - (this.localDashAt || 0) < 900;
    const dr = now + (me.dashCd || 0) * 1000;
    if (dr > this.dashReadyAt + 450 || (dr < this.dashReadyAt - 450 && !freshD)) this.dashReadyAt = dr;
  }

  refreshIcons() {
    const p = state.players.get(state.you);
    const cls = p?.cls ?? 0;
    const key = playerColorHex(state.you) + '|' + (p?.hat || 'none') + '|' + cls;
    if (key === this.iconKey) return;
    this.iconKey = key;
    this.meIcon.src = fishIcon(CLASS_KEYS[cls], playerColorHex(state.you), p?.hat || 'none') || '';
    const ab = CLASSES[cls].ability;
    this.abIcon.textContent = ABILITY_ICON[ab.key] || '✨';
    this.abName.textContent = ab.name;
    this.abCostText = `costs ${ab.o2} 🫧`;
    this.abCost.textContent = this.abCostText;
    this.abBtn.title = `${ab.name}: ${ab.desc}\nLeft click or E (aims at your mouse)`;
  }

  buildTeam() {
    const players = [...state.players.values()].sort((a, b) => (a.slot === state.you ? -1 : b.slot === state.you ? 1 : a.slot - b.slot));
    const key = players.map((p) => `${p.slot}:${p.cls}:${p.color}:${p.hat}:${p.name}:${p.connected}`).join('|');
    if (key === this.teamKey) return;
    this.teamKey = key;
    this.teamList.innerHTML = '';
    this.teamRows.clear();
    for (const p of players) {
      const color = playerColorHex(p.slot);
      const hpFill = h('i');
      const status = h('span.tm-status');
      const name = h('span.tm-name', { style: { '--c': color } });
      name.textContent = (p.slot === state.you ? 'You' : p.name);
      const row = h('div.tm' + (p.slot === state.you ? '.me' : '') + (p.connected ? '' : '.dc'), { style: { '--c': color }, title: `${p.name} — ${classDef(p.cls).name}`, onmousedown: stop, onclick: () => this.actions.spectate(p.slot) },
        h('img.tm-ico', { src: fishIcon(CLASS_KEYS[p.cls] || 'goldfish', color, p.hat) || '', alt: '' }),
        h('div.tm-main', {}, h('div.tm-top', {}, name, p.bot ? h('span.tm-bot', { title: 'Buddy bot' }, '🤖') : null, status), h('div.tm-hp', {}, hpFill)),
      );
      this.teamList.appendChild(row);
      this.teamRows.set(p.slot, { row, hpFill, status, last: '' });
    }
  }

  /**
   * @param {{myRec:any, fishRecs:Map, frame:any, view:any, cat:any, t:number}} ctx
   */
  update(dt, ctx) {
    this.refreshIcons();
    this.buildTeam();
    const g = state.game;
    const phase = state.serverPhase;
    const now = performance.now();
    this.muteBtn.textContent = isMuted() ? '🔇' : '🔊';
    this.coachBtn.classList.toggle('off', !ctx.coachOn);

    // wave pill
    const wave = g?.wave ?? state.wave ?? 0;
    if (phase === 'intermission') {
      this.waveNum.textContent = `WAVE ${wave}/${FINAL_WAVE} ✓`;
      this.waveSub.textContent = 'Break time · shop';
    } else if (phase === 'countdown') {
      this.waveNum.textContent = 'GET READY';
      this.waveSub.textContent = 'Defend the tank!';
    } else {
      this.waveNum.textContent = wave >= FINAL_WAVE ? '🏁 FINAL WAVE' : `WAVE ${Math.max(1, wave)} / ${FINAL_WAVE}`;
      const left = g?.enemiesLeft ?? 0;
      this.waveSub.textContent = `👾 ${left} enem${left === 1 ? 'y' : 'ies'} left`;
    }

    this.wavePips.childNodes.forEach((pip, i) => {
      const w = i + 1;
      pip.className = (w % WAVES.bossEvery === 0 ? 'boss ' : '') + (w < wave || (w === wave && phase === 'intermission') ? 'done' : w === wave ? 'now' : '');
    });

    // eggs
    const eggs = ctx.eggs || [];
    const total = g?.eggsTotal ?? EGGS.positions.length;
    const alive = g?.eggsAlive ?? total;
    let attacked = false;
    this.eggIcons.forEach((el, i) => {
      const e = eggs[i];
      const dead = e ? !e.alive : i >= alive;
      el.classList.toggle('dead', dead);
      el.classList.toggle('hit', !!(e && e.alive && (e.targeted || e.flash > 0.2)));
      el.textContent = dead ? '💥' : '🥚';
      if (e && e.alive && e.targeted) attacked = true;
    });
    this.eggCount.textContent = attacked ? '⚠️ Eggs under attack!' : `${alive}/${total} eggs safe`;
    this.eggPill.classList.toggle('warn', attacked);
    this.eggPill.classList.toggle('crit', alive <= 1);

    // water quality
    const wq = g?.waterQuality ?? 100;
    const k = Math.max(0, Math.min(100, wq)) / 100;
    this.wq.fill.style.width = (k * 100).toFixed(1) + '%';
    this.wq.fill.style.background = `linear-gradient(180deg, hsl(${k * 125}, 85%, 62%), hsl(${k * 125}, 85%, 44%))`;
    this.wq.txt.textContent = Math.round(wq) + '%';
    this.wqBox.classList.toggle('warn', wq < WATER.poisonThreshold);
    this.wqLabel.textContent = wq < WATER.poisonThreshold ? '☠️ Water is poisonous! Clean grime!' : wq < WATER.lowO2Threshold ? '⚠️ Dirty water — clean grime!' : 'Water Quality';
    this.credEl.textContent = g?.credits ?? 0;

    // boss bar
    const boss = ctx.boss;
    const bossHp = g?.bossHp;
    const showBoss = !!boss || (bossHp != null && bossHp > 0 && phase === 'wave');
    this.boss.classList.toggle('hidden', !showBoss);
    if (showBoss) {
      const def = boss ? boss.def : ENEMIES[state.bossType] || null;
      this.bossName.textContent = '💀 ' + (def ? def.name : 'BOSS');
      const hp = boss ? boss.hpPct / 100 : bossHp;
      this.bossFill.style.width = (Math.max(0, Math.min(1, hp)) * 100).toFixed(1) + '%';
    }

    // me
    const me = myStats();
    const rec = ctx.myRec;
    const hpPct = rec ? rec.hpPct : me ? (me.hp / Math.max(1, me.maxHp)) * 100 : 100;
    const o2Pct = rec ? rec.o2Pct : me ? me.o2 : 100;
    this.hp.fill.style.width = hpPct + '%';
    this.hp.txt.textContent = me ? `${Math.ceil(me.hp)} / ${Math.round(me.maxHp)}` : '';
    this.hp.el.classList.toggle('low', hpPct < 30);
    this.o2.fill.style.width = o2Pct + '%';
    this.o2.txt.textContent = Math.round(o2Pct) + '%';
    const downed = !!(rec ? rec.downed : me?.downed);
    const lowO2 = o2Pct < 25 && !downed && phase !== 'intermission';
    this.o2.el.classList.toggle('low', lowO2);
    this.o2Hint.classList.toggle('hidden', !lowO2);

    const cls = state.players.get(state.you)?.cls ?? 0;
    const ab = CLASSES[cls].ability;
    const rem = Math.max(0, this.abilityReadyAt - now) / 1000;
    const noO2 = o2Pct < ab.o2 && phase !== 'intermission';
    this.abBtn.style.setProperty('--p', (1 - rem / ab.cooldown).toFixed(3));
    this.abCd.textContent = rem > 0.05 ? Math.ceil(rem) : '';
    this.abBtn.classList.toggle('ready', rem <= 0 && !noO2 && !downed);
    this.abBtn.classList.toggle('noo2', noO2 && rem <= 0);
    const costTxt = phase === 'intermission' ? 'free during break!' : this.abCostText;
    if (this.abCost.textContent !== costTxt) this.abCost.textContent = costTxt;
    const drem = Math.max(0, this.dashReadyAt - now) / 1000;
    this.dashRing.style.setProperty('--p', Math.max(0, Math.min(1, 1 - drem / DASH.cooldown)).toFixed(3));
    this.dashEl.classList.toggle('ready', drem <= 0);

    // downed overlay
    this.down.classList.toggle('hidden', !downed || phase === 'gameover');
    if (downed) {
      const rp = rec ? rec.revivePct : 0;
      const respawn = me ? Math.max(0, me.respawnIn - stateAge()) : 0;
      this.downRing.style.setProperty('--p', (rp / 100).toFixed(3));
      this.downRing.textContent = rp > 0 ? Math.round(rp) + '%' : '🆘';
      this.downTitle.textContent = rp > 0 ? 'A teammate is reviving you! 💪' : "You're knocked out! 🆘";
      this.downSub.textContent = (rp > 0 ? 'Hang in there…' : 'A teammate can swim to you to revive you.') + (respawn > 0.2 ? ` Respawn at the castle in ${Math.ceil(respawn)}s.` : '') + ' (Q = watch a teammate)';
    }

    // netted / scooped overlay
    const caught = !!(rec && rec.caught);
    const scooped = !!(me && me.scooped);
    this.netted.classList.toggle('hidden', !(caught || scooped) || phase === 'gameover');
    if (caught) {
      const net = ctx.myNet;
      const left = net ? net.hpPct : 100;
      this.netRing.style.setProperty('--p', (1 - left / 100).toFixed(3));
      this.netRing.textContent = '🎣';
      this.netTitle.textContent = "🎣 You've been netted!";
      this.netSub.textContent = 'Mash W A S D to wiggle free! Teammates can break the net too — before it reaches the surface!';
    } else if (scooped) {
      this.netRing.style.setProperty('--p', '1');
      this.netRing.textContent = '🪣';
      this.netTitle.textContent = '🪣 Scooped out of the tank!';
      this.netSub.textContent = "You'll be dropped back in at the next break. Cheer your team on!";
    }

    // team rows
    for (const [slot, r] of this.teamRows) {
      const s = state.stats.get(slot);
      const fr = ctx.fishRecs.get(slot);
      const hp = fr ? fr.hpPct : s ? (s.hp / Math.max(1, s.maxHp)) * 100 : 100;
      const isDown = fr ? fr.downed : !!s?.downed;
      const isCaught = fr ? !!fr.caught : !!s?.caught;
      const isScooped = !!s?.scooped;
      r.hpFill.style.width = hp + '%';
      r.hpFill.style.background = `hsl(${hp * 1.2}, 80%, 52%)`;
      let st = '';
      if (isScooped) st = '🪣';
      else if (isCaught) st = '🎣 HELP';
      else if (isDown) st = fr && fr.revivePct > 0 ? `💪 ${Math.round(fr.revivePct)}%` : '🆘';
      else if (fr && fr.o2Pct < 20) st = '🫧!';
      if (st !== r.last) {
        r.last = st;
        r.status.textContent = st;
      }
      r.row.classList.toggle('down', isDown || isScooped);
      r.row.classList.toggle('caught', isCaught);
    }
  }

  showCountdown(n) {
    const c = this.countdown;
    c.classList.remove('hidden');
    c.innerHTML = '';
    c.appendChild(h('div.count-num' + (typeof n === 'string' ? '.go' : ''), {}, String(n)));
    if (typeof n === 'string') setTimeout(() => c.classList.add('hidden'), 1100);
  }

  hideCountdown() {
    this.countdown.classList.add('hidden');
  }

  setVisible(v) {
    this.root.classList.toggle('hidden', !v);
  }
}

export function controlsHtml() {
  return `
  <div class="ctl-title">Controls</div>
  <ul class="ctl">
    <li><kbd>W A S D</kbd> or <kbd>Arrow keys</kbd> swim</li>
    <li><b>Attacking is automatic</b> — just swim near enemies</li>
    <li><kbd>Left click</kbd> or <kbd>E</kbd> special ability (aimed at the mouse)</li>
    <li><kbd>Space</kbd> or <kbd>Right click</kbd> quick dash</li>
    <li><kbd>1</kbd>–<kbd>5</kbd> vote in the shop between waves</li>
    <li><kbd>Z</kbd><kbd>X</kbd><kbd>C</kbd><kbd>V</kbd> emotes &nbsp; <kbd>H</kbd> help &nbsp; <kbd>M</kbd> mute</li>
    <li><kbd>Q</kbd> spectate someone else while knocked out</li>
  </ul>`;
}

export { esc, playerName, OXYGEN };
