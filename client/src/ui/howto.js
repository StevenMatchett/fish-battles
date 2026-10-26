// "How to Play" modal: six illustrated cards + a controls page + the tips toggle.
// Pure overlay — the game keeps running underneath.
import { UNITS, COLORS, EVERY_FISH_FOR_ITSELF } from '@shared/constants.js';
import { h, fmtTime } from './dom.js';
import { prefs } from '../state.js';
import { fishIcon } from '../scene/icons.js';
import { TYPE_TO_KEY } from '../models.js';
import { controlsHtml } from '../hud/hud.js';
import { sfx } from '../audio.js';

let current = null;

export function tipsEnabled() {
  return prefs.get('tips', true) !== false;
}

function card(n, title, art, ...lines) {
  return h('div.ht-card', { style: { '--d': n * 0.05 + 's' } },
    h('div.ht-num', {}, String(n)),
    h('div.ht-art', {}, art),
    h('div.ht-title', {}, title),
    ...lines.map((l) => (typeof l === 'string' ? h('div.ht-line', {}, l) : l)),
  );
}

/** A line with a few bold fragments: parts = ['plain', ['bold'], 'plain'] */
function rich(...parts) {
  return h('div.ht-line', {}, ...parts.map((p) => (Array.isArray(p) ? h('b', {}, p[0]) : p)));
}

function pellet(cls, label) {
  return h('span.ht-food', {}, h('i.ht-pellet.' + cls), h('small', {}, label));
}

function unitRow(color) {
  const wrap = h('div.ht-units');
  for (const type of [1, 2, 3, 4]) {
    const u = UNITS[type];
    const src = fishIcon(TYPE_TO_KEY[type], color, 'none');
    wrap.appendChild(
      h('div.ht-unit', { title: u.blurb },
        h('kbd', {}, u.hotkey),
        src ? h('img', { src, alt: '' }) : h('span.ht-unit-ph', {}, '🐟'),
        h('b', {}, u.name.replace('Electric ', '')),
        h('span.ht-cost', {}, '🍤 ' + u.cost),
        h('span.ht-role', {}, u.blurb),
      ),
    );
  }
  return wrap;
}

/**
 * @param {HTMLElement} parent
 * @param {{ tab?:'basics'|'controls', onClose?:()=>void, onTipsChange?:(on:boolean)=>void }} [o]
 * @returns {()=>void} close
 */
export function openHowTo(parent, o = {}) {
  if (current) {
    current.setTab(o.tab || 'basics');
    return current.close;
  }
  prefs.set('seenHowTo', true);
  const color = COLORS[prefs.get('color', 0)] || COLORS[0];
  const hat = prefs.get('hat', 'none');
  const me = fishIcon('goldfish', color, hat);

  const basics = h('div.ht-grid', {},
    card(1, 'The goal', h('div.ht-art-row', {}, h('span', {}, '🏰'), h('span.ht-arrow', {}, '➜'), h('span.ht-pop', {}, '⭐')),
      rich('Own ', ['decorations'], ' → earn ⭐ every second.'),
      rich('Most ⭐ when time runs out is ', ['Tank Supreme 👑']),
    ),
    card(2, 'Eat food', h('div.ht-art-row', {}, me ? h('img.ht-me', { src: me, alt: '' }) : h('span', {}, '🐟'), pellet('p', '1'), pellet('s', '3'), pellet('g', '10')),
      rich('Your goldfish ', ['follows the mouse'], '.'),
      rich('Gobble the ', ['food sinking from the top'], ' — it\'s your money. Golden = jackpot!'),
    ),
    card(3, 'Hatch an army', unitRow(color),
      rich('Press ', ['1 – 4'], ' to spend 🍤 on fish that fight for you.'),
    ),
    card(4, 'Capture zones', h('div.ht-art-row', {}, h('span.ht-click', {}, '🖱️'), h('span.ht-arrow', {}, '➜'), h('span.ht-ring', {}, '🏰')),
      rich(['Click a decoration'], ' to send your army there.'),
      rich('Stay in the bubble until the ', ['ring fills with your color'], '. Castle = ×2!'),
    ),
    card(5, 'Alliances', h('div.ht-art-row', {}, h('kbd.ht-kbd', {}, 'Tab'), h('span.ht-arrow', {}, '➜'), h('span', {}, '🤝')),
      rich('Hold ', ['Tab'], ' and press 🤝 on a fish. Allies can\'t hurt each other.'),
      rich('Leaving = ', ['🐍 BETRAYAL'], `. All alliances end at ${fmtTime(EVERY_FISH_FOR_ITSELF)}!`),
    ),
    card(6, 'Watch out!', h('div.ht-art-row.ht-dangers', {}, h('span', {}, '🐱'), h('span', {}, '🦈'), h('span', {}, '🤚'), h('span', {}, '🔥')),
      rich('🐱 ', ['Cat paw'], ': get out of the red column!'),
      rich('🦈 ', ['Shark'], ': bites everything in its path.'),
      rich('🤚 ', ['Feeding Time'], ': free food rain.'),
      rich('🔥 ', ['Final Frenzy'], ': last minute = double ⭐'),
    ),
  );
  const controls = h('div.ht-controls', { html: controlsHtml() });

  const tabBasics = h('button.ht-tab', { onclick: () => setTab('basics') }, '🐟 The basics');
  const tabControls = h('button.ht-tab', { onclick: () => setTab('controls') }, '⌨️ Controls');
  const tipsBtn = h('button.ht-tips', { onclick: () => toggleTips(), title: 'Show the step-by-step coach and helpful tips during games' });
  const renderTips = () => {
    const on = tipsEnabled();
    tipsBtn.textContent = '';
    tipsBtn.append(h('span', {}, '💡 Tips & tutorial'), h('b.' + (on ? 'on' : 'off'), {}, on ? 'ON' : 'OFF'));
  };
  const toggleTips = () => {
    const on = !tipsEnabled();
    prefs.set('tips', on);
    if (on) prefs.del('tutorialDone');
    renderTips();
    sfx('click');
    if (o.onTipsChange) o.onTipsChange(on);
  };
  renderTips();

  const body = h('div.ht-body', {}, basics, controls);
  const close = () => {
    if (!current) return;
    current = null;
    window.removeEventListener('keydown', onKey, true);
    wrap.classList.add('out');
    setTimeout(() => wrap.remove(), 180);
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
        h('div.ht-tabs', {}, tabBasics, tabControls),
        h('button.btn.small.ghost.ht-x', { onclick: close, title: 'Close (Esc)' }, '✕'),
      ),
      body,
      h('div.ht-foot', {},
        tipsBtn,
        h('div.ht-foot-hint', {}, 'Open this any time with ❓'),
        h('button.btn.primary', { onclick: close }, "Got it — let's swim! 🐟"),
      ),
    ),
  );
  function setTab(t) {
    basics.classList.toggle('hidden', t !== 'basics');
    controls.classList.toggle('hidden', t !== 'controls');
    tabBasics.classList.toggle('sel', t === 'basics');
    tabControls.classList.toggle('sel', t === 'controls');
  }
  const onKey = (e) => {
    if (e.code === 'Escape') {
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
