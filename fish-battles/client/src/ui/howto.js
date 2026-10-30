// "How to Play" modal: short illustrated cards, an enemy guide and the controls.
// Pure overlay — the game keeps running underneath.
import { CLASSES, COLORS, ENEMIES, ITEMS, ENEMY, FINAL_WAVE } from '@shared/constants.js';
import { h } from './dom.js';
import { prefs } from '../state.js';
import { fishIcon, itemIcon } from '../scene/icons.js';
import { CLASS_KEYS } from '../models.js';
import { controlsHtml, ABILITY_ICON } from '../hud/hud.js';
import { enemyPortrait, ENEMY_TIPS } from '../hud/intro.js';
import { sfx } from '../audio.js';

let current = null;

function card(n, title, art, ...lines) {
  return h('div.ht-card', { style: { '--d': n * 0.05 + 's' } },
    h('div.ht-num', {}, String(n)),
    h('div.ht-art', {}, art),
    h('div.ht-title', {}, title),
    ...lines.map((l) => (typeof l === 'string' ? h('div.ht-line', {}, l) : l)),
  );
}

/** parts = ['plain', ['bold'], 'plain'] */
function rich(...parts) {
  return h('div.ht-line', {}, ...parts.map((p) => (Array.isArray(p) ? h('b', {}, p[0]) : p)));
}

const img = (src, cls = 'ht-img') => (src ? h('img.' + cls, { src, alt: '' }) : h('span', {}, '🐟'));

/**
 * @param {HTMLElement} parent
 * @param {{ tab?:'basics'|'enemies'|'controls', onClose?:()=>void }} [o]
 */
export function openHowTo(parent, o = {}) {
  if (current) {
    current.setTab(o.tab || 'basics');
    return current.close;
  }
  prefs.set('seenHowTo', true);
  const color = COLORS[prefs.get('color', 0)] || COLORS[0];
  const hat = prefs.get('hat', 'none');
  const cls = prefs.get('cls', 0);
  const me = fishIcon(CLASS_KEYS[cls] || 'goldfish', color, hat);
  const ab = (CLASSES[cls] || CLASSES[0]).ability;

  const basics = h('div.ht-grid', {},
    card(1, 'Protect the eggs!', h('div.ht-art-row', {}, h('span', {}, '🥚🥚🥚'), h('span.ht-arrow', {}, '🛡️'), img(enemyPortrait(0)), img(enemyPortrait(2))),
      rich('Survive ', [`${FINAL_WAVE} waves`], ' together and every surviving egg ', ['hatches'], ' 🐣'),
      rich('Raiders go for the eggs in the nest at the castle — ', ['block them'], ', they fight any fish in their way.'),
      rich('Game over if ', ['all eggs break'], ', ', ['💧 Water Quality hits 0'], ', or ', ['everyone is knocked out'], '.'),
    ),
    card(2, 'Swim & fight', h('div.ht-art-row', {}, h('span.ht-click', {}, '⌨️'), h('span.ht-arrow', {}, '➜'), img(me)),
      rich('Swim with ', ['W A S D'], ' (or the arrow keys).'),
      rich('You ', ['attack automatically'], ' — just get close to enemies!'),
    ),
    card(3, 'Special ability', h('div.ht-art-row', {}, h('kbd.ht-kbd', {}, 'Left click'), h('span.ht-or', {}, 'or'), h('kbd.ht-kbd', {}, 'E'), h('span', {}, ABILITY_ICON[ab.key] || '✨')),
      rich('Fires your class move toward the mouse. Yours: ', [ab.name], '.'),
      'It recharges, and costs a little oxygen 🫧.',
    ),
    card(4, 'Scrub the grime', h('div.ht-art-row', {}, h('span.ht-grime'), h('span.ht-arrow', {}, '➜'), h('span', {}, '🧽'), h('span', {}, '✨')),
      rich('Green gunk ', ['makes the water dirty'], '. Swim over it to scrub it away.'),
      'Dirty water makes everyone suffocate and get sick.',
    ),
    card(5, 'Breathe!', h('div.ht-art-row', {}, h('span', {}, '🫧'), h('span.ht-arrow', {}, '⬆️'), h('span', {}, '🌊')),
      rich('Oxygen slowly runs out. ', ['Swim to the surface'], ' (top of the tank) or a ', ['Bubbler'], ' to refill.'),
    ),
    card(6, 'Revive your friends', h('div.ht-art-row', {}, h('span.ht-sos', {}, '🆘'), h('span.ht-arrow', {}, '⬅'), img(me)),
      rich('Knocked-out fish float ', ['belly-up'], '. Swim to them and ', ['stay close'], ' for a few seconds to revive.'),
    ),
    card(7, 'Watch out for nets!', h('div.ht-art-row', {}, img(enemyPortrait(ENEMY.NET)), h('span.ht-arrow', {}, '💥'), h('span', {}, '🛟')),
      rich('From wave 3, ', ['fishing nets'], ' scoop up fish that swim alone and lift them out.'),
      rich('Free your friend by ', ['attacking the net'], '. Caught? ', ['Mash W A S D'], ' to wiggle!'),
    ),
    card(8, 'Vote on upgrades', h('div.ht-art-row', {}, img(itemIcon('bubbler')), img(itemIcon('skull')), img(itemIcon('seaweed'))),
      rich('Between waves the team ', ['votes'], ' on how to spend shared 🪙 credits.'),
      'Turrets, bubblers, seaweed… buy again to level up ★★★',
    ),
    card(9, 'Pick a fish', h('div.ht-classes', {}, ...Object.keys(CLASSES).map((k) => h('div.ht-cls', { title: CLASSES[k].blurb }, img(fishIcon(CLASS_KEYS[k], color, 'none')), h('small', {}, CLASSES[k].role)))),
      'Every fish can fight, clean and revive. Mix it up!',
    ),
  );
  const enemies = h('div.ht-enemies', {},
    ...Object.keys(ENEMIES).map((k) => {
      const e = ENEMIES[k];
      return h('div.ht-enemy' + (e.boss ? '.boss' : ''), {},
        img(enemyPortrait(Number(k)), 'ht-eimg'),
        h('div', {}, h('b', {}, e.name + (e.boss ? ' 💀' : '')), h('div.ht-line', {}, e.blurb.replace(/^BOSS\.\s*/, '')), h('div.ht-tip', {}, '💡 ' + (ENEMY_TIPS[k] || ''))),
      );
    }),
  );
  const items = h('div.ht-items', {},
    ...Object.entries(ITEMS).map(([key, it]) => h('div.ht-item', {}, img(itemIcon(key), 'ht-iimg'), h('div', {}, h('b', {}, `${it.emoji} ${it.name}`), h('div.ht-line', {}, it.desc)))),
  );
  const controls = h('div.ht-controls', { html: controlsHtml() });

  const tabs = {
    basics: [h('button.ht-tab', { onclick: () => setTab('basics') }, '🐟 How to play'), basics],
    enemies: [h('button.ht-tab', { onclick: () => setTab('enemies') }, '👾 Enemies'), enemies],
    items: [h('button.ht-tab', { onclick: () => setTab('items') }, '🛒 Items'), items],
    controls: [h('button.ht-tab', { onclick: () => setTab('controls') }, '⌨️ Controls'), controls],
  };
  const body = h('div.ht-body', {}, ...Object.values(tabs).map((t) => t[1]));
  const close = () => {
    if (!current) return;
    current = null;
    window.removeEventListener('keydown', onKey, true);
    wrap.classList.add('out');
    setTimeout(() => wrap.remove(), 180);
    sfx('click');
    if (o.onClose) o.onClose();
  };
  const wrap = h('div.modal-wrap.ht-wrap', {
    onmousedown: (e) => {
      e.stopPropagation();
      if (e.target === wrap) close();
    },
  },
    h('div.ht-modal', {},
      h('div.ht-head', {},
        h('div.ht-heading', {}, h('span.ht-logo', {}, '🐠'), h('span', {}, 'How to Play')),
        h('div.ht-tabs', {}, ...Object.values(tabs).map((t) => t[0])),
        h('button.btn.small.ghost.ht-x', { onclick: close, title: 'Close (Esc)' }, '✕'),
      ),
      body,
      h('div.ht-foot', {},
        h('div.ht-foot-hint', {}, 'Open this any time with ❓ (or H)'),
        h('button.btn.primary', { onclick: close }, "Got it — let's swim! 🐟"),
      ),
    ),
  );
  function setTab(t) {
    for (const [k, [btn, panel]] of Object.entries(tabs)) {
      panel.classList.toggle('hidden', k !== t);
      btn.classList.toggle('sel', k === t);
    }
  }
  const onKey = (e) => {
    if (e.code === 'Escape' || e.code === 'Enter') {
      e.stopPropagation();
      e.preventDefault();
      close();
    }
  };
  window.addEventListener('keydown', onKey, true);
  setTab(o.tab || 'basics');
  parent.appendChild(wrap);
  current = { close, setTab };
  return close;
}

export function isHowToOpen() {
  return !!current;
}

export function closeHowTo() {
  if (current) current.close();
}
