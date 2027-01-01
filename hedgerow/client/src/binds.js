// Which key, mouse button or wheel turn does what. Codes are KeyboardEvent.code (places on the keyboard, whatever is
// printed there), 'Mouse0'..'Mouse4', 'WheelUp' and 'WheelDown'. The rest of the game only knows the action names.
export const SLOTS = 2;
// id: [label, default codes, held]. `held` means letting go matters, which a wheel cannot do.
export const ACTIONS = {
  forward: ['Forward', ['KeyW', 'ArrowUp'], true], back: ['Back', ['KeyS', 'ArrowDown'], true],
  left: ['Left', ['KeyA', 'ArrowLeft'], true], right: ['Right', ['KeyD', 'ArrowRight'], true],
  sprint: ['Sprint', ['ShiftLeft', 'ShiftRight'], true], jump: ['Jump, or stand up', ['Space']],
  crouch: ['Crouch', ['KeyC']], prone: ['Prone', ['KeyZ', 'KeyX']],
  leanL: ['Lean left', ['KeyQ'], true], leanR: ['Lean right', ['KeyE'], true],
  fire: ['Fire', ['Mouse0'], true], aim: ['Aim down sights', ['Mouse2'], true],
  reload: ['Reload', ['KeyR']], melee: ['Melee', ['KeyV']], nade: ['Grenade', ['KeyG']],
  gun1: ['First weapon', ['Digit1']], gun2: ['Second weapon', ['Digit2']], swap: ['Switch weapon', ['WheelUp', 'WheelDown']],
  use: ['Use, hold to revive', ['KeyF'], true], mark: ['Mark for your team', ['Mouse1', 'KeyT']], board: ['Scoreboard', ['Tab'], true],
};
const IDS = Object.keys(ACTIONS);

/** Why a key can't be used, or '' if it can. */
export function refusal(code, action) {
  if (!code || code === 'Unidentified') return "That key can't be told apart from others";
  if (/^Control/.test(code)) return 'Ctrl is left out on purpose: Ctrl + W would close the page while you walk';
  if (/^(Meta|OS)/.test(code)) return 'That key belongs to your computer';
  if (code === 'CapsLock') return 'Caps Lock does not say when you let go of it';
  if (code === 'Escape') return 'Esc always opens the menu';
  if (/^F\d+$/.test(code)) return 'The F keys belong to the browser';
  if (/^Wheel/.test(code) && ACTIONS[action]?.[2]) return 'The wheel cannot be held down, and this needs holding';
  return '';
}

export class Binds {
  /** saved: what changes() gave last time. Anything in it that makes no sense is ignored. */
  constructor(saved) {
    this.map = {};
    const own = saved && typeof saved === 'object' ? saved : {}, taken = new Set();
    for (const id of IDS) {
      if (!Array.isArray(own[id])) continue;
      this.map[id] = Array.from({ length: SLOTS }, (_, i) => {
        const c = own[id][i];
        if (typeof c !== 'string' || !c || refusal(c, id) || taken.has(c)) return '';
        taken.add(c); return c;
      });
    }
    // the rest keep their defaults, less whatever was given to something else
    for (const id of IDS) this.map[id] ||= Array.from({ length: SLOTS }, (_, i) => { const c = ACTIONS[id][1][i] || ''; return taken.has(c) ? '' : c; });
    this.index();
  }
  index() { this.by = new Map(IDS.flatMap((id) => this.map[id].filter(Boolean).map((c) => [c, id]))); }
  action(code) { return this.by.get(code); }
  /** Put a code in a slot ('' clears it). If another action had it, that one gets the old code of this slot in exchange. Returns its id. */
  set(id, slot, code) {
    const old = this.map[id][slot], other = code ? this.by.get(code) : undefined;
    if (old === code) return undefined;
    if (other) { const at = this.map[other].indexOf(code); this.map[other][at] = other !== id && refusal(old || 'Escape', other) ? '' : old; }
    this.map[id][slot] = code;
    this.index();
    return other === id ? undefined : other;
  }
  /** Only what differs from the defaults, so that later defaults reach everyone who never touched them. */
  changes() {
    const own = {};
    for (const id of IDS) if (this.map[id].some((c, i) => c !== (ACTIONS[id][1][i] || ''))) own[id] = [...this.map[id]];
    return own;
  }
  get changed() { return Object.keys(this.changes()).length > 0; }
  reset() { this.map = new Binds().map; this.index(); }
  /** What to print for an action: its first key. */
  label(id) { return codeLabel(this.map[id].find(Boolean)); }
}

let layout = null; // what is printed on the keys, where the browser will say
globalThis.navigator?.keyboard?.getLayoutMap?.().then((m) => { layout = m; }, () => {});
const NAMES = {
  Mouse0: 'Left click', Mouse1: 'Wheel click', Mouse2: 'Right click', Mouse3: 'Mouse back', Mouse4: 'Mouse forward', WheelUp: 'Wheel up', WheelDown: 'Wheel down',
  ShiftLeft: 'Shift', ShiftRight: 'Right Shift', AltLeft: 'Alt', AltRight: 'Right Alt', ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
  Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'", Backquote: '`', Comma: ',', Period: '.', Slash: '/', IntlBackslash: '<',
  NumpadAdd: 'Num +', NumpadSubtract: 'Num -', NumpadMultiply: 'Num *', NumpadDivide: 'Num /', NumpadDecimal: 'Num .', NumpadEnter: 'Num Enter', PageUp: 'Page Up', PageDown: 'Page Down',
};
export function codeLabel(code) {
  if (!code) return 'Not set';
  const printed = layout?.get(code);
  if (printed?.trim()) return printed.length === 1 ? printed.toUpperCase() : printed;
  return NAMES[code] || code.replace(/^Key|^Digit/, '').replace(/^Numpad/, 'Num ').replace(/^Mouse(\d+)$/, (_, n) => `Mouse ${Number(n) + 1}`);
}
