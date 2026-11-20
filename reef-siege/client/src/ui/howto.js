// "How to play" modal: the basics in four cards, every role, the enemies, the controls.
// Pure overlay — the game keeps running underneath.
import { ROLES, TOWERS, ENEMIES, FINAL_WAVE, BOSS_WAVES } from '@shared/constants.js';
import { h } from './dom.js';
import { prefs } from '../state.js';
import { ENEMY_ICON } from './hud.js';
import { sfx } from '../audio.js';

let current = null;

function card(n, art, title, text) {
  return h('div.ht-card', {}, h('div.ht-num', {}, String(n)), h('div.ht-art', {}, art), h('div.ht-title', {}, title), h('div.ht-line', { html: text }));
}

export function openHowTo(parent, o = {}) {
  if (current) return current.close;
  prefs.set('seenHowTo', true);
  const tabs = {
    basics: () => h('div.ht-grid', {},
      card(1, '🐚', 'Save the Coral Heart', `Sea critters swim down the trench toward the <b>Coral Heart</b>. Each one that gets there takes a bite. Everyone shares the Heart — survive <b>${FINAL_WAVE} waves</b> to win.`),
      card(2, '🦀🗡️🪼', 'One role each', 'Every player is a different <b>role</b> with its own two towers and a special <b>ability</b>. Nobody can do it alone: talk, and cover each other\'s gaps.'),
      card(3, '🔫', 'Shoot & build', 'You\'re down on the seabed in first person. <b>Shoot</b> with your role\'s weapon, and press <kbd>1</kbd> <kbd>2</kbd> to <b>build towers</b> where you aim. Look at a tower and press <kbd>E</kbd> to upgrade it. Enemies that swim past you <b>bite</b> — get knocked out and you\'re back at the Heart in a few seconds.'),
      card(4, '🃏', 'Power-ups', 'After each wave press <kbd>Tab</kbd>: pick <b>1 of 3 power-up cards</b>, and <b>vote</b> on a boon for the whole team. Hit <kbd>R</kbd> (Ready) when you\'re done building.'),
    ),
    roles: () => h('div.ht-roles', {}, ...ROLES.map((r) => h('div.ht-role', { style: { '--c': r.color } },
      h('div.ht-role-head', {}, h('span', {}, r.icon), h('b', {}, `${r.name}`), h('small', {}, r.critter)),
      h('div', {}, r.blurb),
      h('div.ht-tower', { html: `${r.weapon.icon} <b>${r.weapon.name}</b> (weapon) — ${r.weapon.desc}` }),
      ...r.towers.map((k) => h('div.ht-tower', { html: `${TOWERS[k].icon} <b>${TOWERS[k].name}</b> — ${TOWERS[k].blurb}` })),
      h('div.ht-tower', { html: `${r.ability.icon} <b>${r.ability.name}</b> (Q) — ${r.ability.desc}` }),
      h('div.ht-passive', {}, '★ ' + r.passive),
    ))),
    enemies: () => h('div.ht-enemies', {}, ...ENEMIES.filter((e) => e.key !== 'jellyling').map((e) => h('div.ht-enemy' + (e.boss ? '.boss' : ''), {},
      h('span.ht-e-icon', {}, ENEMY_ICON[e.key]), h('div', {}, h('b', {}, e.name), h('small', {}, e.blurb))))),
    controls: () => h('div.ht-controls', { html: `
      <div>Click the game to grab the mouse · <kbd>W</kbd> <kbd>A</kbd> <kbd>S</kbd> <kbd>D</kbd> move · <kbd>Shift</kbd> sprint · <kbd>Space</kbd> hop · mouse to look</div>
      <div><b>Left click</b> shoot (hold for full auto) · <kbd>Tab</kbd> power-ups, team vote and menu (frees the mouse)</div>
      <div><kbd>1</kbd> <kbd>2</kbd> pick a tower, aim at the seabed and click to build (right-click / <kbd>Esc</kbd> to stop)</div>
      <div><kbd>Q</kbd> your ability (aim where it should land, then click or <kbd>Q</kbd> again)</div>
      <div>Look at a tower: <kbd>E</kbd> upgrade · <kbd>G</kbd> sell (full refund until the next wave starts)</div>
      <div><kbd>R</kbd> ready for the next wave · <kbd>F</kbd> / middle click: ping where you're looking</div>
      <div><kbd>Z</kbd> <kbd>X</kbd> <kbd>C</kbd> <kbd>V</kbd> <kbd>B</kbd> <kbd>N</kbd> emotes · <kbd>M</kbd> mute · <kbd>H</kbd> this help</div>
      <div style="margin-top:10px;opacity:.8">Bosses arrive on waves ${BOSS_WAVES.join(', ')}. Spikes go <b>on</b> the path; everything else goes on the sand.</div>` }),
  };
  const body = h('div.ht-body');
  const tabBtns = h('div.ht-tabs');
  const setTab = (k) => {
    body.innerHTML = '';
    body.appendChild(tabs[k]());
    for (const b of tabBtns.children) b.classList.toggle('sel', b.dataset.tab === k);
  };
  for (const [k, label] of [['basics', '🐚 Basics'], ['roles', '🦀 Roles'], ['enemies', '🐙 Enemies'], ['controls', '⌨️ Controls']]) {
    tabBtns.appendChild(h('button.ht-tab', { 'data-tab': k, onclick: () => { sfx('click'); setTab(k); } }, label));
  }
  const close = () => {
    el.remove();
    window.removeEventListener('keydown', onKey, true);
    current = null;
    o.onClose?.();
  };
  const onKey = (e) => {
    if (e.key === 'Escape' || e.key === 'h' || e.key === 'H') { e.preventDefault(); e.stopPropagation(); close(); }
  };
  const el = h('div.howto', { onclick: (e) => e.target === el && close() },
    h('div.panel.ht-panel', {}, h('div.ht-head', {}, h('h2', {}, 'How to play'), tabBtns, h('button.btn.ghost.small', { onclick: close }, '✕')), body,
      h('div.ht-foot', {}, h('button.btn.primary', { onclick: close }, 'Got it — let\'s defend!'))));
  setTab(o.tab || 'basics');
  parent.appendChild(el);
  window.addEventListener('keydown', onKey, true);
  current = { close };
  return close;
}

export const isHowToOpen = () => !!current;
