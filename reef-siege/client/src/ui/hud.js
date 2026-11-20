// In-game HUD: crosshair + hit markers, your health and weapon, top bar (wave, Heart, timer,
// Ready, next wave), your role bar (pearls, your two towers, ability), the team list, a
// minimap, the panel for the tower you're looking at, the between-wave draft (3 power-up cards
// + team boon vote, opened with Tab), banners and an event feed.
import { ROLES, TOWERS, ENEMIES, CARDS, BOONS, FINAL_WAVE, EMOTES, DIFFICULTY } from '@shared/constants.js';
import { towerStats, buildCost, upgradeCost, emptyMods, emptyTeam } from '@shared/rules.js';
import { h, esc, fmtTime } from './dom.js';
import { state, myRole, mySeat, roleNames, canPause } from '../state.js';
import { isMuted } from '../audio.js';

export const ENEMY_ICON = { grouper: '🐟', sardine: '🐠', crab: '🦀', jelly: '🪼', jellyling: '🪼', shrimp: '🦐', slug: '🐌', eel: '🐍', kraken: '🐙', shark: '🦈', leviathan: '🐋' };
export const EMOTE_KEYS = ['z', 'x', 'c', 'v', 'b', 'n'];
const pearl = (n) => `<span class="pearl"></span>${n}`;

export class Hud {
  constructor(root, a) {
    this.root = root;
    this.a = a;
    // ---- top bar
    this.waveEl = h('div.hud-wave');
    this.heartFill = h('div.heart-fill');
    this.heartText = h('div.heart-text');
    this.shieldEl = h('div.heart-shield.hidden');
    this.phaseEl = h('div.hud-phase');
    this.readyBtn = h('button.btn.primary.small.ready-btn', { onclick: () => a.onReady() }, '✔ Ready');
    this.nextEl = h('div.hud-next');
    this.top = h('div.hud-top', {},
      this.waveEl,
      h('div.heart', {}, h('span.heart-icon', {}, '🐚'), h('div.heart-bar', {}, this.heartFill, this.heartText), this.shieldEl),
      h('div.hud-phase-box', {}, this.phaseEl, this.readyBtn),
      this.nextEl,
    );
    // ---- menu
    this.muteBtn = h('button.icon-btn', { title: 'Mute (M)', onclick: () => { a.onMute(); this.refreshMute(); } });
    this.pauseBtn = h('button.icon-btn.hidden', { title: 'Pause (P) — only when everyone else is a bot', onclick: () => a.onPause(!state.paused) }, '⏸');
    this.menu = h('div.hud-menu', {},
      h('button.icon-btn', { title: 'How to play (H)', onclick: () => a.onHelp() }, '❓'),
      this.muteBtn, this.pauseBtn,
      h('button.icon-btn', { title: 'Leave', onclick: () => a.onLeave() }, '🚪'),
    );
    this.refreshMute();
    // ---- my bar
    this.roleEl = h('div.me-role');
    this.pearlsEl = h('div.me-pearls');
    this.buildBtns = [0, 1].map((i) => {
      const b = h('button.build-btn', { onclick: () => a.onBuildMode(i) });
      return b;
    });
    this.abBtn = h('button.ab-btn', { onclick: () => a.onAbility() });
    this.emoteBar = h('div.emote-bar', {}, ...EMOTES.map((e, i) => h('button.emote-btn', { title: `Emote (${EMOTE_KEYS[i].toUpperCase()})`, onclick: () => a.onEmote(i) }, e)));
    this.me = h('div.hud-me', {}, h('div.me-left', {}, this.roleEl, this.pearlsEl), ...this.buildBtns, this.abBtn);
    this.hint = h('div.hud-hint');
    // ---- team
    this.team = h('div.hud-team');
    // ---- tower panel
    this.tp = h('div.tower-panel.hidden');
    // ---- draft
    this.draft = h('div.draft.hidden');
    this.vote = h('div.vote.hidden');
    // ---- banner + feed
    this.banner = h('div.banner.hidden');
    this.feed = h('div.feed');
    this.pausedEl = h('div.paused.hidden', {}, '⏸ Paused — press P to continue');
    // ---- first person bits
    this.cross = h('div.crosshair', {}, h('i'), h('i'), h('i'), h('i'));
    this.hitEl = h('div.hitmark');
    this.hpFill = h('div.hp-fill');
    this.hpText = h('div.hp-text');
    this.weaponEl = h('div.weapon');
    this.vitals = h('div.vitals', {}, h('div.hp-bar', {}, this.hpFill, this.hpText), this.weaponEl);
    this.downEl = h('div.down.hidden');
    this.hurtEl = h('div.hurt-veil');
    this.prompt = h('div.menu-prompt.hidden');
    this.mapCanvas = h('canvas.minimap', { width: 240, height: 140 });
    this.lockEl = h('div.lock-overlay.hidden', {}, h('div.lock-card', {}, h('div.lock-big', {}, '🖱️ Click to dive in'),
      h('div.lock-keys', { html: '<kbd>W A S D</kbd> move · <kbd>Shift</kbd> sprint · <kbd>Space</kbd> jump · mouse to look · <kbd>Click</kbd> shoot<br><kbd>1</kbd> <kbd>2</kbd> build · <kbd>Q</kbd> ability · <kbd>E</kbd> upgrade · <kbd>G</kbd> sell · <kbd>R</kbd> ready · <kbd>Tab</kbd> power-ups &amp; menu' })));
    this.el = h('div.hud-root', {}, this.hurtEl, this.cross, this.hitEl, this.top, this.menu, this.team, this.feed, this.tp, this.draft, this.vote, this.banner, this.pausedEl, this.downEl, this.prompt, this.vitals, this.mapCanvas,
      h('div.hud-bottom', {}, this.hint, this.me, this.emoteBar), this.lockEl);
    root.appendChild(this.el);
    this.selected = null;
    this.draftKey = '';
    this.voteKey = '';
  }

  show(v) {
    this.root.classList.toggle('hidden', !v);
  }

  refreshMute() {
    this.muteBtn.textContent = isMuted() ? '🔇' : '🔊';
  }

  setHint(text) {
    this.hint.innerHTML = text || '';
    this.hint.classList.toggle('hidden', !text);
  }

  // ---------------------------------------------------------------- banners + feed
  showBanner(big, small = '', cls = '', ms = 2600) {
    this.banner.className = 'banner ' + cls;
    this.banner.innerHTML = `<div class="banner-big">${big}</div>${small ? `<div class="banner-small">${small}</div>` : ''}`;
    clearTimeout(this.bannerT);
    this.bannerT = setTimeout(() => this.banner.classList.add('hidden'), ms);
  }

  log(html) {
    const e = h('div.feed-item', { html });
    this.feed.appendChild(e);
    while (this.feed.children.length > 6) this.feed.firstChild.remove();
    setTimeout(() => e.classList.add('out'), 7000);
    setTimeout(() => e.remove(), 7600);
  }

  // ---------------------------------------------------------------- per state update
  render(mode, menuOpen = false) {
    const g = state.game;
    if (!g) return;
    this.menuOpen = menuOpen;
    this.el.classList.toggle('menu-open', menuOpen);
    const role = myRole();
    const seat = mySeat();
    const r = ROLES[role];
    const mods = state.mods[role] || emptyMods();
    const team = state.team || emptyTeam();
    // top
    this.waveEl.innerHTML = g.wave ? `Wave <b>${g.wave}</b><small>/${FINAL_WAVE}</small>` : 'Get ready!';
    this.waveEl.title = DIFFICULTY[state.options.difficulty]?.name || '';
    const frac = Math.max(0, g.heart / g.heartMax);
    this.heartFill.style.width = `${frac * 100}%`;
    this.heartFill.className = 'heart-fill' + (frac < 0.3 ? ' low' : frac < 0.6 ? ' mid' : '');
    this.heartText.textContent = `${g.heart} / ${g.heartMax}`;
    this.shieldEl.classList.toggle('hidden', !g.shield);
    this.shieldEl.textContent = `🛡️ ${g.shield}`;
    const building = g.phase === 'build';
    if (building) {
      this.phaseEl.innerHTML = `${g.wave ? 'Build &amp; power-ups' : 'Build phase'} · <b>${fmtTime(g.timer)}</b>`;
      this.phaseEl.classList.toggle('urgent', g.timer < 6);
    } else {
      this.phaseEl.innerHTML = `🌊 ${g.left} enem${g.left === 1 ? 'y' : 'ies'} left${g.rally > 0 ? ' · 📯 <b>Battle Cry!</b>' : ''}`;
      this.phaseEl.classList.remove('urgent');
    }
    this.readyBtn.classList.toggle('hidden', !building || !seat);
    this.readyBtn.classList.toggle('on', !!seat?.ready);
    this.readyBtn.textContent = seat?.ready ? '✔ Ready!' : '✔ Ready';
    const readyN = g.seats.filter((s) => s.ready).length;
    this.readyBtn.title = `${readyN}/${g.seats.length} ready — the wave starts when everyone is (or the timer runs out)`;
    if (building && g.next) {
      const nxt = g.next.map((t) => `<span class="nx${ENEMIES[t].boss ? ' boss' : ''}" title="${esc(ENEMIES[t].name)}: ${esc(ENEMIES[t].blurb)}">${ENEMY_ICON[ENEMIES[t].key]}</span>`).join('');
      this.nextEl.innerHTML = `<span class="nx-lbl">Next:</span>${nxt}`;
      this.nextEl.classList.remove('hidden');
    } else this.nextEl.classList.add('hidden');
    this.pauseBtn.classList.toggle('hidden', !canPause());
    this.pauseBtn.textContent = state.paused ? '▶' : '⏸';
    this.pausedEl.classList.toggle('hidden', !state.paused);

    // me
    if (r && seat) {
      const co = roleNames(role).length > 1 ? `<small>co-op with ${esc(roleNames(role).filter((n) => n !== state.players.get(state.you)?.name).join(', '))}</small>` : `<small>${r.critter}</small>`;
      this.roleEl.innerHTML = `<span class="me-icon">${r.icon}</span><div><b>${r.name}</b>${co}</div>`;
      this.roleEl.style.setProperty('--c', r.color);
      this.pearlsEl.innerHTML = pearl(seat.pearls);
      r.towers.forEach((k, i) => {
        const t = TOWERS[k];
        const cost = buildCost(k, role, mods, team);
        const b = this.buildBtns[i];
        b.classList.toggle('sel', mode.kind === 'build' && mode.key === k);
        b.classList.toggle('poor', seat.pearls < cost);
        b.title = `${t.name}: ${t.blurb}`;
        b.innerHTML = `<kbd>${i + 1}</kbd><span class="bb-icon">${t.icon}</span><span class="bb-name">${t.name}</span><span class="bb-cost">${pearl(cost)}</span>`;
      });
      const ab = r.ability;
      const cdFrac = seat.cdMax ? seat.cd / seat.cdMax : 0;
      this.abBtn.classList.toggle('ready', seat.cd <= 0 && g.phase === 'wave');
      this.abBtn.classList.toggle('sel', mode.kind === 'ability');
      this.abBtn.style.setProperty('--cd', `${cdFrac * 360}deg`);
      this.abBtn.title = `${ab.name}: ${ab.desc}`;
      this.abBtn.innerHTML = `<kbd>Q</kbd><span class="ab-icon">${ab.icon}</span><span class="ab-name">${ab.name}</span><span class="ab-cd">${seat.cd > 0 ? Math.ceil(seat.cd) + 's' : g.phase === 'wave' ? 'READY' : 'in waves'}</span>`;
    }

    // team
    this.team.innerHTML = '';
    for (const s of g.seats) {
      const rr = ROLES[s.role];
      const names = roleNames(s.role);
      const status = building ? (s.drafting ? '<span class="tm-st">🃏 picking</span>' : s.ready ? '<span class="tm-st ok">✔ ready</span>' : '<span class="tm-st">🛠️ building</span>')
        : s.cd <= 0 ? '<span class="tm-st ok">✨ ability ready</span>' : `<span class="tm-st">✨ ${Math.ceil(s.cd)}s</span>`;
      this.team.appendChild(h('div.tm' + (s.role === role ? '.me' : ''), { style: { '--c': rr.color }, html:
        `<span class="tm-icon">${rr.icon}</span><div class="tm-info"><b>${esc(names.join(' + ') || '(empty seat)')}</b><small>${rr.name} · ${pearl(s.pearls)}</small>${status}</div>` }));
    }

    this.renderDraft();
    this.renderTower();
  }

  // ---------------------------------------------------------------- first person
  /** Your body: [slot, x, y, yaw, pitch, hp, maxHp, respawnT] or null. */
  renderVitals(body, weaponReady) {
    const r = ROLES[myRole()];
    if (!body || !r) return;
    const [, , , , , hp, maxHp, respawn] = body;
    const f = Math.max(0, hp / maxHp);
    this.hpFill.style.width = `${f * 100}%`;
    this.hpFill.className = 'hp-fill' + (f < 0.3 ? ' low' : f < 0.6 ? ' mid' : '');
    this.hpText.textContent = `❤️ ${Math.ceil(hp)} / ${maxHp}`;
    this.weaponEl.innerHTML = `<span class="w-icon">${r.weapon.icon}</span><div><b>${r.weapon.name}</b><small>${r.weapon.desc}</small></div>`;
    this.weaponEl.classList.toggle('cooling', !weaponReady);
    this.downEl.classList.toggle('hidden', !respawn);
    if (respawn) this.downEl.innerHTML = `<div class="down-big">💫 Knocked out!</div><div>Back at the Heart in <b>${Math.ceil(respawn)}</b>…</div>`;
    this.cross.classList.toggle('hidden', !!respawn);
  }

  hitmark(kill = false) {
    this.hitEl.className = 'hitmark';
    void this.hitEl.offsetWidth;
    this.hitEl.className = 'hitmark on' + (kill ? ' kill' : '');
  }

  hurt() {
    this.hurtEl.classList.remove('on');
    void this.hurtEl.offsetWidth;
    this.hurtEl.classList.add('on');
  }

  showLock(v) {
    this.lockEl.classList.toggle('hidden', !v);
  }

  /** Top-down minimap: paths, Heart, towers, enemies, teammates, and you with a view cone. */
  renderMinimap(map, enemies, players, me) {
    if (!map) return;
    const c = this.mapCanvas, g = c.getContext('2d');
    const sx = c.width / map.w, sy = c.height / map.h;
    g.clearRect(0, 0, c.width, c.height);
    g.fillStyle = 'rgba(215, 190, 140, 0.85)';
    g.fillRect(0, 0, c.width, c.height);
    g.strokeStyle = '#2f6f80';
    g.lineWidth = sx * 0.8;
    g.lineJoin = g.lineCap = 'round';
    for (const p of map.paths) {
      g.beginPath();
      p.pts.forEach((pt, i) => (i ? g.lineTo(pt.x * sx, pt.y * sy) : g.moveTo(pt.x * sx, pt.y * sy)));
      g.stroke();
    }
    g.fillStyle = '#ff5d8f';
    g.beginPath();
    g.arc((map.heart.x + 0.5) * sx, (map.heart.y + 0.5) * sy, sx * 0.7, 0, Math.PI * 2);
    g.fill();
    for (const t of state.towers) {
      g.fillStyle = ROLES[t.role]?.color || '#fff';
      g.fillRect(t.x * sx + 1, t.y * sy + 1, sx - 2, sy - 2);
    }
    for (const e of enemies) {
      g.fillStyle = ENEMIES[e[1]].boss ? '#ff2244' : '#e8365a';
      const r = ENEMIES[e[1]].boss ? 4 : 2.2;
      g.beginPath();
      g.arc(e[2] * sx, e[3] * sy, r, 0, Math.PI * 2);
      g.fill();
    }
    for (const p of players) {
      if (p[0] === state.you || p[7]) continue;
      const info = state.players.get(p[0]);
      g.fillStyle = ROLES[info?.role]?.color || '#fff';
      g.strokeStyle = '#000';
      g.lineWidth = 1;
      g.beginPath();
      g.arc(p[1] * sx, p[2] * sy, 3.2, 0, Math.PI * 2);
      g.fill();
      g.stroke();
    }
    if (me) {
      const px = me.x * sx, py = me.y * sy;
      g.fillStyle = 'rgba(255,255,255,0.25)';
      g.beginPath();
      g.moveTo(px, py);
      g.arc(px, py, 26, Math.PI / 2 - me.yaw - 0.6, Math.PI / 2 - me.yaw + 0.6);
      g.closePath();
      g.fill();
      g.fillStyle = '#fff';
      g.beginPath();
      g.arc(px, py, 4, 0, Math.PI * 2);
      g.fill();
    }
  }

  // ---------------------------------------------------------------- draft + vote
  renderDraft() {
    const g = state.game;
    const d = state.draft;
    const seat = mySeat();
    const pending = g.phase === 'build' && d && d.role === myRole() && seat && !seat.picked && seat.drafting;
    const show = pending && this.menuOpen;
    const votePending = g.phase === 'build' && g.boons && seat && seat.vote < 0;
    this.prompt.classList.toggle('hidden', this.menuOpen || !(pending || votePending));
    this.prompt.innerHTML = pending ? '🃏 Press <kbd>Tab</kbd> to pick your power-up' : '🤝 Press <kbd>Tab</kbd> to vote on a team boon';
    const key = show ? d.wave + ':' + d.cards.join(',') : '';
    if (key !== this.draftKey) {
      this.draftKey = key;
      this.draft.innerHTML = '';
      if (show) {
        this.draft.appendChild(h('div.draft-title', {}, `🎉 Wave ${d.wave} cleared! Pick a power-up`));
        const row = h('div.draft-cards');
        d.cards.forEach((k, i) => {
          const c = CARDS[k];
          const rr = c.role >= 0 ? ROLES[c.role] : null;
          const owned = (state.mods[myRole()]?.cards?.[k]) || 0;
          row.appendChild(h('button.card', { style: { '--c': rr ? rr.color : '#9fd3ff' }, onclick: () => this.a.onPick(i) },
            h('div.card-icon', {}, c.icon),
            h('div.card-name', {}, c.name),
            h('div.card-desc', {}, c.desc),
            h('div.card-foot', {}, rr ? `${rr.icon} ${rr.name}` : '⭐ Anyone', owned ? ` · have ${owned}` : ''),
          ));
        });
        this.draft.appendChild(row);
      }
    }
    this.draft.classList.toggle('hidden', !show);
    // team vote (visible all build phase while there's an offer)
    const showVote = g.phase === 'build' && g.boons && g.boons.length && this.menuOpen;
    const vkey = showVote ? g.boons.join(',') + ':' + (g.votes || []).join(',') + ':' + (seat?.vote ?? -1) : '';
    if (vkey !== this.voteKey) {
      this.voteKey = vkey;
      this.vote.innerHTML = '';
      if (showVote) {
        this.vote.appendChild(h('div.vote-title', {}, '🤝 Team boon — vote!'));
        g.boons.forEach((k, i) => {
          const b = BOONS[k];
          const n = g.votes?.[i] || 0;
          this.vote.appendChild(h('button.boon' + (seat?.vote === i ? '.sel' : ''), { title: b.desc, onclick: () => this.a.onVote(i) },
            h('span.boon-icon', {}, b.icon), h('div.boon-txt', {}, h('b', {}, b.name), h('small', {}, b.desc)), h('span.boon-n', {}, n ? '●'.repeat(n) : '')));
        });
      }
    }
    this.vote.classList.toggle('hidden', !showVote);
  }

  // ---------------------------------------------------------------- tower panel
  select(id) {
    this.selected = id;
    this.renderTower();
  }

  renderTower() {
    const t = this.selected != null ? state.towers.find((x) => x.id === this.selected) : null;
    if (!t) {
      this.tp.classList.add('hidden');
      if (this.selected != null) this.selected = null;
      return;
    }
    const def = TOWERS[t.key];
    const owner = ROLES[t.role];
    const role = myRole();
    const team = state.team || emptyTeam();
    const ownerMods = state.mods[t.role] || emptyMods();
    const s = towerStats(t.key, t.level, ownerMods, team);
    const canUp = t.role === role || role === 0;
    const upCost = canUp ? upgradeCost(t.key, t.level, role, state.mods[role] || emptyMods(), team) : null;
    const next = t.level < 3 ? towerStats(t.key, t.level + 1, ownerMods, team) : null;
    const seat = mySeat();
    const stats = [];
    const fmt = (v, d = 0) => (Math.round(v * 10 ** d) / 10 ** d).toString();
    const row = (label, cur, nxt) => stats.push(`<div class="ts"><span>${label}</span><b>${cur}</b>${nxt != null && nxt !== cur ? `<em>→ ${nxt}</em>` : ''}</div>`);
    if (s.dmg) row('Damage', fmt(s.dmg * (1 + t.buff)), next && fmt(next.dmg * (1 + t.buff)));
    if (s.cd) row('Attacks/s', fmt(1 / s.cd, 1), next && fmt(1 / next.cd, 1));
    if (s.range && !def.onPath) row('Range', fmt(s.range, 1), next && fmt(next.range, 1));
    if (s.slow) row('Slow', `${Math.round(s.slow * 100)}%`, next && `${Math.round(next.slow * 100)}%`);
    if (s.chains) row('Jumps', s.chains, next?.chains);
    if (s.splash) row('Splash', fmt(s.splash, 1), next && fmt(next.splash, 1));
    if (s.mark) row('Ink bonus', `+${Math.round(s.mark * 100)}%`, next && `+${Math.round(next.mark * 100)}%`);
    if (s.income) row('Pays each/wave', s.income, next?.income);
    if (s.heal) row('Repairs/s', fmt(s.heal), next && fmt(next.heal));
    if (s.heartHeal) row('Heart heal/wave', s.heartHeal, next?.heartHeal);
    if (s.buff) row('Damage boost', `+${Math.round(s.buff * 100)}%`, next && `+${Math.round(next.buff * 100)}%`);
    if (s.knock) row('Push back', fmt(s.knock, 1), next && fmt(next.knock, 1));
    if (t.buff) stats.push(`<div class="ts buffed">🐚 Conch boosted +${Math.round(t.buff * 100)}%</div>`);
    const refund = Math.round(t.spent * (t.fresh ? 1 : 0.7));
    this.tp.innerHTML = '';
    this.tp.style.setProperty('--c', owner.color);
    this.tp.append(
      h('div.tp-head', { html: `<span class="tp-icon">${def.icon}</span><div><b>${def.name}</b><small>${owner.icon} ${esc(roleNames(t.role).join(' + ') || owner.name)} · Level ${t.level}${t.broken ? ' · <span class="bad">BROKEN</span>' : t.disabled ? ' · <span class="bad">INKED</span>' : ''}</small></div>` }),
      h('div.tp-blurb', {}, def.blurb),
      h('div.tp-hp', { html: `<div class="tp-hp-fill" style="width:${(t.hp / t.maxHp) * 100}%"></div><span>${t.hp}/${t.maxHp} HP</span>` }),
      h('div.tp-stats', { html: stats.join('') }),
      h('div.tp-actions', {},
        upCost != null ? h('button.btn.secondary.small', { disabled: !seat || seat.pearls < upCost, onclick: () => this.a.onUpgrade(t.id), html: `⬆ Upgrade <kbd>E</kbd> ${pearl(upCost)}` }) : h('span.tp-max', {}, t.level >= 3 ? '★ Max level' : role === 0 ? '' : 'Only the owner or the Builder can upgrade'),
        t.role === role ? h('button.btn.ghost.small', { onclick: () => this.a.onSell(t.id), html: `Sell <kbd>G</kbd> ${pearl(refund)}` }) : null,
      ),
    );
    this.tp.classList.remove('hidden');
  }
}
