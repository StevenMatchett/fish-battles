// "NEW ENEMY" intro cards shown at wave start (non-blocking, auto-hide).
import { ENEMIES, ENEMY } from '@shared/constants.js';
import { h } from '../ui/dom.js';
import { enemyIcon } from '../scene/icons.js';

export const ENEMY_TIPS = {
  [ENEMY.PIRANHA]: 'Fast but fragile — fight them together.',
  [ENEMY.ALGAE]: 'Pop it fast — it leaves grime behind.',
  [ENEMY.CRAB]: 'Walks on the gravel. Tough shell — hit hard!',
  [ENEMY.JELLY]: 'Its sting stuns you. Ranged fish shine here.',
  [ENEMY.ANGLER]: 'Hangs back and spits glowing orbs — dodge!',
  [ENEMY.GULPER]: 'Spews grime everywhere. Kill it first!',
  [ENEMY.SHARK_BOSS]: 'Red arrow = it is about to charge. Swim aside!',
  [ENEMY.OCTOPUS_BOSS]: 'Swim out of the slam ring. Ink clouds block your view.',
  [ENEMY.NET]: 'Nets hunt fish that swim alone. Attack the net to free a friend — the caught fish can wiggle (WASD) too!',
};

const FRONT = new Set([ENEMY.CRAB, ENEMY.JELLY, ENEMY.OCTOPUS_BOSS, ENEMY.NET]);

export function enemyPortrait(type) {
  const def = ENEMIES[type];
  return def ? enemyIcon(def.key, FRONT.has(type)) : '';
}

export class IntroCards {
  constructor(parent) {
    this.el = parent;
  }

  show(types) {
    this.el.innerHTML = '';
    types.forEach((type, i) => {
      const def = ENEMIES[type];
      if (!def) return;
      const src = enemyPortrait(type);
      const card = h('div.intro-card' + (def.boss ? '.boss' : ''), { style: { '--d': i * 0.25 + 's' } },
        src ? h('img.intro-ico', { src, alt: '' }) : h('div.intro-ico', {}, '👾'),
        h('div.intro-text', {},
          h('div.intro-kicker', {}, def.boss ? '💀 BOSS' : type === ENEMY.NET ? '🎣 NEW DANGER' : '⚠️ NEW ENEMY'),
          h('div.intro-name', {}, def.name),
          h('div.intro-blurb', {}, def.blurb.replace(/^BOSS\.\s*/, '')),
          h('div.intro-tip', {}, '💡 ' + (ENEMY_TIPS[type] || '')),
        ),
      );
      this.el.appendChild(card);
      const life = 7000 + i * 600;
      setTimeout(() => card.classList.add('out'), life);
      setTimeout(() => card.remove(), life + 500);
    });
  }

  clear() {
    this.el.innerHTML = '';
  }
}
