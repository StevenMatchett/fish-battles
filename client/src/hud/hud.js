// In-game HUD: timer, stats, buy bar, army mode, dash cooldown, respawn + countdown overlays.
import { UNITS, MAX_ARMY, LEADER, FISH_TYPE, FRENZY_TIME } from '@shared/constants.js';
import { h, fmtTime, esc } from '../ui/dom.js';
import { state, myScore, liveTimeLeft, playerColorHex, playerName } from '../state.js';
import { fishIcon } from '../scene/icons.js';
import { TYPE_TO_KEY } from '../models.js';
import { isMuted } from '../audio.js';
import { Minimap } from './minimap.js';
import { KillFeed } from './killfeed.js';
import { Banners } from './banners.js';

export class Hud {
  constructor(root, actions) {
    this.root = root;
    this.actions = actions;
    root.innerHTML = '';
    // top-left stats
    this.avatar = h('img.hud-ava', { alt: '' });
    this.nameEl = h('div.hud-name');
    this.foodEl = h('b', {}, '0');
    this.scoreEl = h('b', {}, '0');
    this.rankEl = h('b', {}, '-');
    this.pingEl = h('div.hud-ping');
    this.stats = h(
      'div.hud-stats.bubble',
      {},
      h('div.hud-who', {}, this.avatar, this.nameEl),
      h('div.hud-stat', { title: 'Food (spend it on your army)' }, h('span.ic', {}, '🍤'), this.foodEl),
      (this.scoreStat = h('div.hud-stat', { title: 'Tank Points' }, h('span.ic', {}, '⭐'), this.scoreEl)),
      h('div.hud-stat', { title: 'Rank' }, h('span.ic', {}, '🏆'), this.rankEl),
      this.pingEl,
    );
    // timer
    this.timerEl = h('div.hud-timer.bubble', {}, '0:00');
    this.frenzyEl = h('div.hud-frenzy.hidden', {}, '🔥 FINAL FRENZY · zones ×2');
    this.goalEl = h('div.hud-goal.hidden', {}, h('span', {}, '🏰'), h('span', {}, ' Own decorations to score ⭐ — most points wins!'));
    this.top = h('div.hud-top', {}, this.timerEl, this.frenzyEl, this.goalEl);
    // buy bar
    this.cards = [];
    const cardsWrap = h('div.buy-cards');
    for (const type of [1, 2, 3, 4]) {
      const u = UNITS[type];
      const img = h('img.card-ico', { alt: '' });
      const card = h(
        'button.card',
        { title: `${u.name} — ${u.blurb}`, onclick: () => actions.buy(type), onmousedown: (e) => e.stopPropagation() },
        h('span.card-key', {}, u.hotkey),
        img,
        h('span.card-name', {}, u.name.replace('Electric ', '')),
        h('span.card-cost', {}, '🍤 ' + u.cost),
      );
      cardsWrap.appendChild(card);
      this.cards.push({ type, card, img, cost: u.cost });
    }
    this.armyEl = h('div.army-count', {}, h('span.ic', {}, '🐟'), h('b', {}, '0'), h('span', {}, '/' + MAX_ARMY));
    this.modeEl = h('button.mode-pill', { onclick: () => actions.follow(), onmousedown: (e) => e.stopPropagation(), title: 'Left click: attack-move · Right click / Q: follow' }, 'Follow');
    this.dashRing = h('div.dash-ring', {}, h('span', {}, '💨'));
    this.dashEl = h('div.dash', { title: 'Dash (Space)' }, this.dashRing, h('span.dash-key', {}, 'SPACE'));
    this.buybar = h('div.buybar.bubble', {}, h('div.army-col', {}, this.armyEl, this.modeEl), cardsWrap, this.dashEl);
    // buttons
    this.muteBtn = h('button.round-btn', { title: 'Mute (M)', onclick: () => actions.mute(), onmousedown: (e) => e.stopPropagation() }, '🔊');
    this.sbBtn = h('button.round-btn', { title: 'Scoreboard & alliances (Tab)', onclick: () => actions.scoreboard(), onmousedown: (e) => e.stopPropagation() }, '🏆');
    this.helpBtn = h('button.round-btn', { title: 'How to play', onclick: () => actions.help(), onmousedown: (e) => e.stopPropagation() }, '❓');
    this.buttons = h('div.hud-buttons', {}, this.helpBtn, this.sbBtn, this.muteBtn);

    this.respawn = h('div.respawn.hidden', {}, h('div.respawn-title', {}, 'Gobbled! 🫧'), h('div.respawn-sub'), h('div.respawn-count'));
    this.countdown = h('div.countdown.hidden');

    this.bl = h('div.hud-bl');
    this.minimap = new Minimap(this.bl, {
      colorOf: playerColorHex,
      you: () => state.you,
      onClick: (p, button) => (button === 2 ? actions.follow() : actions.attack(p)),
    });
    this.tl = h('div.hud-tl', {}, this.stats);
    this.tr = h('div.hud-tr');
    root.append(this.tl, this.top, this.tr, this.bl, this.buybar, this.buttons, this.respawn, this.countdown);
    this.killfeed = new KillFeed(this.tr);
    this.banners = new Banners(root);
    this.dashReadyAt = 0;
    this.respawnAt = 0;
    this.lastKey = '';
    this.iconColor = '';
  }

  /** Coach highlight: 'guppy' | 'score' | 'mode' | null */
  highlight(key) {
    this.cards[0].card.classList.toggle('coach-pulse', key === 'guppy');
    this.scoreStat.classList.toggle('coach-pulse', key === 'score');
    this.modeEl.classList.toggle('coach-pulse', key === 'mode');
  }

  localDash() {
    const now = performance.now();
    if (now >= this.dashReadyAt) {
      this.dashReadyAt = now + LEADER.dashCooldown * 1000;
      return true;
    }
    return false;
  }

  onScores() {
    const me = myScore();
    if (!me) return;
    // reconcile dash cooldown
    const serverReady = performance.now() + (me.dashCooldown || 0) * 1000;
    if (Math.abs(serverReady - this.dashReadyAt) > 400) this.dashReadyAt = serverReady;
    if (!me.alive) this.respawnAt = performance.now() + (me.respawnIn || 0) * 1000;
  }

  refreshIcons() {
    const color = playerColorHex(state.you);
    const p = state.players.get(state.you);
    const key = color + '|' + (p?.hat || 'none');
    if (key === this.iconColor) return;
    this.iconColor = key;
    this.avatar.src = fishIcon('goldfish', color, p?.hat || 'none') || '';
    for (const c of this.cards) c.img.src = fishIcon(TYPE_TO_KEY[c.type], color, 'none') || '';
  }

  update(dt, t) {
    this.refreshIcons();
    const me = myScore();
    const left = liveTimeLeft();
    this.timerEl.textContent = fmtTime(left);
    const frenzy = state.frenzy || (state.phase === 'playing' && state.scores && left <= FRENZY_TIME);
    this.timerEl.classList.toggle('frenzy', !!frenzy);
    this.frenzyEl.classList.toggle('hidden', !frenzy);
    // goal reminder: visible for the first minute of the round
    const elapsed = (state.settings.roundLength || 0) - left;
    const showGoal = !frenzy && elapsed < 60;
    this.goalEl.classList.toggle('out', !showGoal);
    if (showGoal) this.goalEl.classList.remove('hidden');
    else if (!this.goalEl.classList.contains('hidden') && !this.goalHideT) {
      this.goalHideT = setTimeout(() => {
        this.goalHideT = 0;
        if (this.goalEl.classList.contains('out')) this.goalEl.classList.add('hidden');
      }, 900);
    }
    this.nameEl.textContent = playerName(state.you);
    this.nameEl.style.setProperty('--c', playerColorHex(state.you));
    this.muteBtn.textContent = isMuted() ? '🔇' : '🔊';
    this.pingEl.textContent = state.mock ? 'mock' : state.ping ? state.ping + ' ms' : '';
    if (me) {
      this.foodEl.textContent = me.food;
      this.scoreEl.textContent = me.score;
      const sorted = [...state.scoreBySlot.values()].sort((a, b) => b.score - a.score);
      const rank = sorted.findIndex((s) => s.slot === state.you) + 1;
      this.rankEl.textContent = `#${rank}/${sorted.length}`;
      this.armyEl.querySelector('b').textContent = me.army;
      const full = me.army >= MAX_ARMY;
      for (const c of this.cards) {
        const dis = full || me.food < c.cost;
        c.card.classList.toggle('disabled', dis);
        c.card.classList.toggle('full', full);
      }
      const atk = me.mode === 'attack';
      this.modeEl.textContent = atk ? '⚔️ Attack' : '🐟 Follow';
      this.modeEl.classList.toggle('attack', atk);
      // respawn
      const dead = !me.alive && state.phase === 'playing';
      this.respawn.classList.toggle('hidden', !dead);
      if (dead) {
        const sec = Math.max(0, (this.respawnAt - performance.now()) / 1000);
        this.respawn.querySelector('.respawn-count').textContent = sec > 0.05 ? Math.ceil(sec) : '…';
        this.respawn.querySelector('.respawn-sub').textContent = me.army > 0 ? `Your army of ${me.army} fights on without you!` : 'Respawning near the surface';
      }
    }
    // dash ring
    const now = performance.now();
    const rem = Math.max(0, this.dashReadyAt - now) / 1000;
    const frac = 1 - rem / LEADER.dashCooldown;
    this.dashRing.style.setProperty('--p', Math.max(0, Math.min(1, frac)).toFixed(3));
    this.dashEl.classList.toggle('ready', rem <= 0);
  }

  showCountdown(n) {
    const c = this.countdown;
    c.classList.remove('hidden');
    c.innerHTML = '';
    const el = h('div.count-num' + (n === 'GO!' ? '.go' : ''), {}, String(n));
    c.appendChild(el);
    if (n === 'GO!') setTimeout(() => c.classList.add('hidden'), 900);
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
    <li><kbd>🖱️ Mouse</kbd> swim toward cursor <span>or</span> <kbd>WASD</kbd></li>
    <li><kbd>Space</kbd> dash</li>
    <li><kbd>1</kbd>–<kbd>4</kbd> hatch Guppy · Puffer · Swordfish · Eel</li>
    <li><kbd>Left click</kbd> send army there (attack / capture)</li>
    <li><kbd>Right click</kbd> / <kbd>Q</kbd> army follows you again</li>
    <li><kbd>Tab</kbd> scoreboard &amp; alliances 🤝</li>
    <li><kbd>Y</kbd> / <kbd>N</kbd> accept / decline an alliance</li>
    <li><kbd>B</kbd> leave your alliance (betray! 🐍)</li>
    <li><kbd>Z</kbd><kbd>X</kbd><kbd>C</kbd><kbd>V</kbd> emotes</li>
    <li><kbd>M</kbd> mute · <kbd>Esc</kbd> close menus</li>
  </ul>
  <div class="ctl-tip">Eat food 🍤 → hatch an army → hold decorations for ⭐ Tank Points!</div>`;
}

export { esc, FISH_TYPE };
