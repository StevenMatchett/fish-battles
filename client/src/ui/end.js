// Game over: reason, waves survived, awards, team stats and the highscore table.
import { COLORS, CLASSES, DIFFICULTY, FINAL_WAVE } from '@shared/constants.js';
import { h } from './dom.js';
import { state, isHost } from '../state.js';
import { fishIcon } from '../scene/icons.js';
import { CLASS_KEYS } from '../models.js';
import { Confetti } from './confetti.js';

const REASONS = {
  water: { icon: '☠️💧', text: 'The water got too dirty…', tip: 'Next time: scrub more grime and buy a Power Filter or Snail Crew!' },
  wipe: { icon: '😵🐟', text: 'Everyone got knocked out at once…', tip: 'Next time: stick together and revive each other quickly!' },
  eggs: { icon: '💥🥚', text: 'All the eggs were destroyed…', tip: 'Next time: keep someone near the nest — raiders stop to fight any fish in their way!' },
  victory: { icon: '🐣🎉', text: `You survived all ${FINAL_WAVE} waves!`, tip: 'Try a harder difficulty, or save every single egg!' },
};

const UNITS = [[/lifeguard/i, 'fish freed from nets'], [/chomp|kill/i, 'enemies defeated'], [/clean/i, 'grime scrubbed'], [/angel|reviv/i, 'revives'], [/sponge|damage/i, 'damage taken'], [/bubble|o2|oxygen/i, 'oxygen gulped']];
function awardValue(a) {
  if (typeof a.value !== 'number') return String(a.value ?? '');
  const u = UNITS.find(([re]) => re.test(a.title));
  return u ? `${a.value} ${u[1]}` : String(a.value);
}

export class EndScreen {
  constructor(parent, { onAgain, onLeave }) {
    this.onAgain = onAgain;
    this.title = h('div.end-title', {}, 'The tank has fallen…');
    this.reason = h('div.end-reason');
    this.big = h('div.end-big');
    this.awards = h('div.awards');
    this.stats = h('div.team-stats');
    this.scores = h('div.highscores');
    this.againBtn = h('button.btn.primary.big', { onclick: () => this.onAgain() }, '🔁 Play again');
    this.waitEl = h('div.end-wait', {}, 'Waiting for the host to start a new game…');
    this.el = h(
      'div.screen.end.hidden',
      {},
      h('div.end-card.panel', {},
        h('div.end-top', {}, this.title, this.reason, this.big),
        h('div.end-sec', {}, '🏅 Awards'),
        this.awards,
        h('div.end-cols', {},
          h('div.end-col', {}, h('div.end-sec', {}, '📊 Team stats'), this.stats),
          h('div.end-col', {}, h('div.end-sec', {}, '🏆 Best teams'), this.scores),
        ),
        h('div.end-actions', {}, this.againBtn, this.waitEl, h('button.btn.ghost.small', { onclick: onLeave }, 'Leave room')),
      ),
    );
    parent.appendChild(this.el);
    this.confetti = new Confetti(this.el);
  }

  colorOf(r) {
    const p = state.players.get(r.slot);
    if (p) return COLORS[p.color];
    return typeof r.color === 'number' ? COLORS[r.color] : r.color || '#ccc';
  }

  render(end) {
    const survived = end.wavesCleared ?? Math.max(0, (end.wave || 1) - 1);
    const r = REASONS[end.reason] || REASONS.wipe;
    const won = !!end.won;
    const diff = DIFFICULTY[end.difficulty]?.name;
    this.title.textContent = won ? '🎉 Tank Saved! 🎉' : 'The tank has fallen…';
    this.el.classList.toggle('won', won);
    this.reason.innerHTML = '';
    this.reason.append(h('span.end-ricon', {}, r.icon), h('span', {}, r.text));
    this.big.innerHTML = '';
    const total = end.eggsTotal ?? 5;
    const saved = end.eggsSaved ?? 0;
    const eggRow = h('div.end-eggs');
    for (let i = 0; i < total; i++) eggRow.appendChild(h('span' + (i < saved ? '.ok' : '.lost'), { style: { animationDelay: `${i * 0.25}s` } }, i < saved ? (won ? '🐣' : '🥚') : '💥'));
    this.big.append(
      won
        ? h('div.end-waves', {}, h('small', {}, 'Baby fish hatched'), h('b', {}, `${saved}/${total}`), h('small', {}, diff ? `on ${diff}` : ''))
        : h('div.end-waves', {}, h('small', {}, 'You survived'), h('b', {}, `${survived}/${FINAL_WAVE}`), h('small', {}, 'waves' + (diff ? ` on ${diff}` : ''))),
      eggRow,
      h('div.end-tip', {}, (end.rank ? `🎉 New entry in the highscores: #${end.rank}! ` : '') + r.tip),
    );
    this.awards.innerHTML = '';
    for (const a of end.awards || []) {
      const st = (end.stats || []).find((s) => s.slot === a.slot) || state.players.get(a.slot);
      const name = h('div.award-name', { style: { '--c': st ? this.colorOf(st) : '#fff' } });
      name.textContent = st ? st.name : '—';
      const icon = st ? fishIcon(CLASS_KEYS[st.cls] || 'goldfish', this.colorOf(st), state.players.get(a.slot)?.hat || 'none') : '';
      this.awards.appendChild(h('div.award', {},
        h('div.award-ic', {}, a.emoji || '🏅'),
        h('div.award-title', {}, a.title),
        icon ? h('img.award-ava', { src: icon, alt: '' }) : null,
        name,
        h('div.award-val', {}, awardValue(a)),
      ));
    }
    if (!(end.awards || []).length) this.awards.appendChild(h('div.award-empty', {}, 'No awards this time.'));

    this.stats.innerHTML = '';
    this.stats.appendChild(h('div.ts-row.ts-head', {}, h('span'), h('span', {}, 'Fish'), h('span', { title: 'Enemies defeated' }, '⚔️'), h('span', { title: 'Damage dealt' }, '💥'), h('span', { title: 'Grime cleaned' }, '🧽'), h('span', { title: 'Revives' }, '💖'), h('span', { title: 'Freed from nets' }, '🛟'), h('span', { title: 'Times knocked out' }, '😵')));
    const rows = [...(end.stats || [])].sort((a, b) => b.kills + b.revives * 3 - (a.kills + a.revives * 3));
    for (const s of rows) {
      const color = this.colorOf(s);
      const icon = fishIcon(CLASS_KEYS[s.cls] || 'goldfish', color, state.players.get(s.slot)?.hat || 'none');
      const name = h('span.ts-name', { style: { '--c': color } });
      name.textContent = (s.bot ? '🤖 ' : '') + s.name;
      this.stats.appendChild(h('div.ts-row' + (s.slot === state.you ? '.me' : ''), { title: CLASSES[s.cls]?.name || '' },
        icon ? h('img.ts-ava', { src: icon, alt: '' }) : h('span'),
        name,
        h('span', {}, String(s.kills ?? 0)),
        h('span', {}, String(Math.round(s.damage ?? 0))),
        h('span', {}, String(Math.round(s.cleaned ?? 0))),
        h('span', {}, String(s.revives ?? 0)),
        h('span', {}, String(s.rescues ?? 0)),
        h('span', {}, String(s.downs ?? 0)),
      ));
    }
    this.scores.innerHTML = '';
    const hs = end.highscores || [];
    if (!hs.length) this.scores.appendChild(h('div.award-empty', {}, 'No highscores yet.'));
    hs.slice(0, 10).forEach((e, i) => {
      const mine = end.rank === i + 1;
      const team = h('span.hs-team');
      team.textContent = (e.team || []).join(', ');
      team.title = team.textContent;
      let date = '';
      try {
        date = e.date ? new Date(e.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) : '';
      } catch {
        date = '';
      }
      this.scores.appendChild(h('div.hs-row' + (mine ? '.mine' : ''), {},
        h('span.hs-pos', {}, ['🥇', '🥈', '🥉'][i] || String(i + 1)),
        h('span.hs-wave', { title: DIFFICULTY[e.difficulty]?.name || '' }, e.won ? `🏆 ${'🐣'.repeat(Math.min(5, e.eggs || 0)) || 'Won'}` : `Wave ${e.wave}`),
        h('span.hs-diff.' + (e.difficulty || 'normal'), {}, (DIFFICULTY[e.difficulty]?.name || 'Normal')[0]),
        team,
        h('span.hs-date', {}, mine ? '⭐ You!' : date),
      ));
    });
    this.updateHost();
  }

  updateHost() {
    const host = isHost();
    this.againBtn.classList.toggle('hidden', !host);
    this.waitEl.classList.toggle('hidden', host);
  }

  show(v) {
    this.el.classList.toggle('hidden', !v);
    if (v && (state.gameover?.rank || state.gameover?.won)) this.confetti.burst(state.gameover?.won ? 400 : 200);
    if (!v) this.confetti.stop();
  }
}
