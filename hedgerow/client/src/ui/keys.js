// The list of controls, which is also where they are changed: press a key's button, then the key you want instead.
import { ACTIONS, Binds, codeLabel, refusal } from '../binds.js';
import { prefs } from '../state.js';
import { sfx } from '../audio.js';
import { h } from './dom.js';

export const binds = new Binds(prefs.get('keys', null));
const save = () => (binds.changed ? prefs.set('keys', binds.changes()) : prefs.del('keys'));

let stop = null; // ends the wait for a key, if one is on
const swallow = (e) => { if (e.cancelable) e.preventDefault(); e.stopImmediatePropagation(); };

export function keysEditor() {
  stop?.();
  const note = h('p.keynote', { role: 'status' }), list = h('div.keys'), reset = h('button.btn.ghost', { type: 'button', onclick: () => { stop?.(); binds.reset(); save(); sfx('click'); draw('All controls are back to normal'); } }, 'Reset all controls');
  const draw = (text, focus) => {
    list.replaceChildren(...Object.entries(ACTIONS).map(([id, [label]]) => h(`div.keyrow${binds.map[id].some(Boolean) ? '' : '.none'}`, {}, h('span', {}, label), binds.map[id].map((code, i) => {
      const b = h(`button.key${code ? '' : '.empty'}`, { type: 'button', 'aria-label': `${label}, ${i ? 'second' : 'first'} key: ${codeLabel(code)}. Change`, onclick: () => listen(b, id, i) }, code ? codeLabel(code) : '–');
      if (focus === `${id}${i}`) queueMicrotask(() => b.focus({ preventScroll: true }));
      return b;
    }))));
    note.textContent = text || 'Pick a key to change it. Esc always opens the menu.';
    reset.hidden = !binds.changed;
  };
  function listen(b, id, slot) {
    stop?.(); sfx('click');
    b.classList.add('on'); b.textContent = 'Press…';
    note.textContent = `${ACTIONS[id][0]}: press a key, a mouse button or turn the wheel. Esc cancels, Backspace clears it.`;
    const end = (text) => { stop(); draw(text, `${id}${slot}`); };
    const take = (code) => {
      const no = refusal(code, id);
      if (no) { note.textContent = `${no}. Try another.`; return; }
      const other = binds.set(id, slot, code);
      save(); sfx('click');
      const left = other && (binds.map[other].some(Boolean) ? `${ACTIONS[other][0]} is now ${binds.map[other].filter(Boolean).map(codeLabel).join(' or ')}.` : `${ACTIONS[other][0]} has no key now.`);
      end(`${ACTIONS[id][0]} is now ${codeLabel(code)}.${left ? ` ${left}` : ''}`);
    };
    const on = {
      keydown(e) {
        swallow(e);
        if (e.repeat) return;
        if (e.code === 'Escape') end(); else if (e.code === 'Backspace') { binds.set(id, slot, ''); save(); end(binds.map[id].some(Boolean) ? '' : `${ACTIONS[id][0]} has no key now.`); } else take(e.code);
      },
      // the left button only counts on the key being changed: anywhere else it means "never mind"
      mousedown(e) { if (e.button === 0 && !b.contains(e.target)) { end(); return; } swallow(e); eatClick(); take(`Mouse${e.button}`); },
      wheel(e) { const d = e.deltaY || e.deltaX; if (!d) return; swallow(e); take(d < 0 ? 'WheelUp' : 'WheelDown'); },
      contextmenu: swallow,
      blur(e) { if (e.target === window) end(); },
    };
    // a match that ends meanwhile takes the menu away, and the keys go back to the game
    const all = Object.entries(on).map(([t, f]) => [t, (e) => { if (b.isConnected) f(e); else stop?.(); }]);
    for (const [t, f] of all) window.addEventListener(t, f, { capture: true, passive: false });
    stop = () => { stop = null; for (const [t, f] of all) window.removeEventListener(t, f, { capture: true }); if (b.isConnected) draw(); };
  }
  draw();
  return h('div.keyedit', {}, note, list, reset);
}
/** What follows the press just taken (click, the right-click menu, going back a page) must not reach anything. */
function eatClick() {
  const types = ['mouseup', 'click', 'auxclick', 'contextmenu'];
  const eat = (e) => { swallow(e); if (e.type === 'mouseup') setTimeout(off, 60); };
  const off = () => { for (const t of [...types, 'mousedown']) window.removeEventListener(t, t === 'mousedown' ? off : eat, true); };
  for (const t of types) window.addEventListener(t, eat, true);
  window.addEventListener('mousedown', off, true); // a new press is a new matter, even if the last one ended outside the window
}
