// Little solo puzzles for anyone sitting a hand out. Purely local: the server never hears about
// them, and a game in progress is still there when you reopen the panel.
import { makeShoe, cardValue, cardLabel, cardSuit, isRed } from '@shared/cards.js';
import { sfx } from '../audio.js';
import { prefs } from '../state.js';
import { h } from './dom.js';

const STACK_TARGET = 31;
const STACK_STRIKES = 3;
const LIGHTS = 5;
const MERGE_SIZE = 4;
const MERGE_GOAL = 2048;
const MERGE_SLIDE_MS = 110; // keep in step with .cm-tile's transition
const SWIPE_PX = 20;
const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

const shuffled = (list) => {
  const a = [...list];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};
const cardEl = (id, cls = '') => h(`div.pz-card${isRed(cardSuit(id)) ? '.red' : ''}${cls}`, {}, cardLabel(id));
const stat = (label, value) => h('span', {}, `${label} `, h('b', {}, String(value)));
const fill = (el, ...children) => {
  el.replaceChildren(...children.flat().filter(Boolean));
};

/** Stack 31: drop each card on a stack. Exactly 31 scores and clears it; over 31 is a strike. */
class Stack31 {
  constructor() {
    this.el = h('div.pz-game');
    this.deal();
  }

  deal() {
    this.shoe = makeShoe(1);
    this.stacks = [[], [], []];
    this.score = 0;
    this.strikes = 0;
    this.render();
  }

  get over() {
    return this.strikes >= STACK_STRIKES || !this.shoe.length;
  }

  total(stack) {
    return stack.reduce((sum, c) => sum + c.value, 0);
  }

  place(i) {
    if (this.over) return;
    const stack = this.stacks[i];
    const id = this.shoe.pop();
    const value = cardValue(id);
    // an ace counts 11, or 1 when 11 would bust the stack
    stack.push({ id, value: value === 11 && this.total(stack) + 11 > STACK_TARGET ? 1 : value });
    const sum = this.total(stack);
    if (sum === STACK_TARGET) {
      this.score += 100 + stack.length * 20;
      this.stacks[i] = [];
      sfx('chips', 5);
    } else if (sum > STACK_TARGET) {
      this.strikes++;
      this.stacks[i] = [];
      sfx('denied');
    } else sfx('flip');
    if (this.over && this.score > prefs.get('pzStack', 0)) prefs.set('pzStack', this.score);
    this.render();
  }

  render() {
    const [now, next] = [this.shoe[this.shoe.length - 1], this.shoe[this.shoe.length - 2]];
    fill(this.el,
      h('p.pz-rules', {}, 'Stack cards to hit ', h('b', {}, 'exactly 31'), ' and clear a stack — more cards score more. Over 31 is a strike; three strikes ends it. Aces count 11 or 1.'),
      h('div.pz-stats', {}, stat('Score', this.score), stat('Strikes', '❌'.repeat(this.strikes) || '–'), stat('Best', prefs.get('pzStack', 0))),
      this.over
        ? h('div.pz-done', {}, `Final score: ${this.score}`)
        : h('div.st-deal', {}, cardEl(now), next != null && cardEl(next, '.next')),
      h('div.st-stacks', {}, this.stacks.map((stack, i) => h('button.st-stack', { disabled: this.over, onclick: () => this.place(i), title: 'Put the card here' },
        h('span.st-sum', {}, String(this.total(stack))),
        stack.map((c) => cardEl(c.id))))),
      h('div.pz-actions', {}, h('button.btn.secondary', { onclick: () => this.deal() }, this.over ? 'Play again' : 'New game')));
  }
}

/** Pairs: the classic memory game, in as few turns as you can. */
class Pairs {
  constructor() {
    this.el = h('div.pz-game');
    this.deal();
  }

  deal() {
    clearTimeout(this.hideAt);
    const faces = shuffled([...Array(52).keys()]).slice(0, 8);
    this.cards = shuffled([...faces, ...faces]).map((id) => ({ id, found: false }));
    this.open = [];
    this.turns = 0;
    this.render();
  }

  get won() {
    return this.cards.every((c) => c.found);
  }

  flip(card) {
    if (card.found || this.open.includes(card)) return;
    if (this.open.length === 2) this.settle(); // don't make a quick player wait for the last pair to turn back
    this.open.push(card);
    sfx('flip');
    if (this.open.length === 2) {
      this.turns++;
      const [a, b] = this.open;
      if (a.id === b.id) {
        a.found = b.found = true;
        this.open = [];
        sfx('chip');
        if (this.won) {
          const best = prefs.get('pzPairs', 0);
          if (!best || this.turns < best) prefs.set('pzPairs', this.turns);
        }
      } else this.hideAt = setTimeout(() => this.settle(), 1100);
    }
    this.render();
  }

  settle() {
    clearTimeout(this.hideAt);
    this.open = [];
    this.render();
  }

  render() {
    fill(this.el,
      h('p.pz-rules', {}, 'Flip two cards at a time and match every pair in as few turns as you can.'),
      h('div.pz-stats', {}, stat('Turns', this.turns), stat('Best', prefs.get('pzPairs', 0) || '–')),
      h('div.pr-grid', {}, this.cards.map((c) => {
        const up = c.found || this.open.includes(c);
        return h(`button.pr-card.pz-card${isRed(cardSuit(c.id)) ? '.red' : ''}${c.found ? '.found' : ''}${up ? '' : '.down'}`, { onclick: () => this.flip(c), 'aria-label': up ? cardLabel(c.id) : 'Face-down card' }, up ? cardLabel(c.id) : '');
      })),
      this.won && h('div.pz-done', {}, `All matched in ${this.turns} turns!`),
      h('div.pz-actions', {}, h('button.btn.secondary', { onclick: () => this.deal() }, this.won ? 'Play again' : 'New game')));
  }
}

/** Last Call: closing time. Each switch flips itself and its neighbours; get every light off. */
class LastCall {
  constructor() {
    this.el = h('div.pz-game');
    this.round = prefs.get('pzLights', 1);
    this.setUp();
  }

  setUp() {
    // scrambling from all-off with real presses guarantees the board can be solved
    this.par = Math.min(3 + this.round, 14);
    do {
      this.lights = Array(LIGHTS * LIGHTS).fill(false);
      for (const i of shuffled([...this.lights.keys()]).slice(0, this.par)) this.toggle(i);
    } while (this.lights.every((on) => !on));
    this.start = [...this.lights];
    this.moves = 0;
    this.render();
  }

  toggle(i) {
    const [x, y] = [i % LIGHTS, Math.floor(i / LIGHTS)];
    for (const [dx, dy] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const [nx, ny] = [x + dx, y + dy];
      if (nx >= 0 && nx < LIGHTS && ny >= 0 && ny < LIGHTS) this.lights[ny * LIGHTS + nx] ^= true;
    }
  }

  get won() {
    return this.lights.every((on) => !on);
  }

  press(i) {
    if (this.won) return;
    this.toggle(i);
    this.moves++;
    sfx(this.won ? 'win' : 'flip');
    this.render();
  }

  next() {
    this.round++;
    prefs.set('pzLights', this.round);
    this.setUp();
  }

  retry() {
    this.lights = [...this.start];
    this.moves = 0;
    this.render();
  }

  render() {
    fill(this.el,
      h('p.pz-rules', {}, 'Closing time! Each switch flips itself and the lights next to it. Turn them all off.'),
      h('div.pz-stats', {}, stat('Round', this.round), stat('Moves', this.moves), stat('Par', this.par)),
      h('div.lc-grid', {}, this.lights.map((on, i) => h(`button.lc-cell${on ? '.on' : ''}`, { disabled: this.won, onclick: () => this.press(i), 'aria-label': `Light ${i + 1}, ${on ? 'on' : 'off'}` }))),
      this.won && h('div.pz-done', {}, this.moves <= this.par ? `Lights out in ${this.moves} — nice!` : `Lights out in ${this.moves} moves`),
      h('div.pz-actions', {}, this.won
        ? h('button.btn.secondary', { onclick: () => this.next() }, 'Next round')
        : h('button.btn.secondary', { onclick: () => this.retry() }, 'Start over')));
  }
}

/** Chip Merge: slide every chip at once; two of the same value merge into one worth double. */
class ChipMerge {
  constructor() {
    this.stats = h('div.pz-stats');
    this.chips = h('div.cm-chips');
    this.board = h('div.cm-board', {
      onpointerdown: (e) => {
        this.board.setPointerCapture(e.pointerId);
        this.swipe = { x: e.clientX, y: e.clientY };
      },
      onpointerup: (e) => this.endSwipe(e),
      onpointercancel: () => { this.swipe = null; },
    }, Array.from({ length: MERGE_SIZE * MERGE_SIZE }, () => h('div.cm-slot')), this.chips);
    this.done = h('div.pz-done');
    this.again = h('button.btn.secondary', { onclick: () => this.deal() });
    this.el = h('div.pz-game', {},
      h('p.pz-rules', {}, 'Swipe or use the arrow keys to slide every chip. Two of the same value merge into one worth double. Build a ', h('b', {}, String(MERGE_GOAL)), ' chip!'),
      this.stats, this.board, this.done, h('div.pz-actions', {}, this.again));
    this.deal();
  }

  deal() {
    this.tiles = [];
    this.score = 0;
    this.chips.replaceChildren();
    this.spawn();
    this.spawn();
    this.render();
  }

  at(x, y) {
    return this.tiles.find((t) => t.x === x && t.y === y);
  }

  spawn() {
    const free = [];
    for (let y = 0; y < MERGE_SIZE; y++) for (let x = 0; x < MERGE_SIZE; x++) if (!this.at(x, y)) free.push({ x, y });
    const { x, y } = free[Math.floor(Math.random() * free.length)];
    const tile = { x, y, v: Math.random() < 0.9 ? 2 : 4, el: h('div.cm-tile', {}, h('div.cm-chip')) };
    this.tiles.push(tile);
    this.chips.appendChild(tile.el);
    this.draw(tile, true);
  }

  /** Put a tile's element where the tile is; `pop` replays the grow animation. */
  draw(tile, pop) {
    tile.el.style.setProperty('--x', tile.x);
    tile.el.style.setProperty('--y', tile.y);
    const chip = tile.el.firstChild;
    chip.textContent = tile.v;
    chip.dataset.tier = Math.min(Math.log2(tile.v), 12);
    chip.classList.toggle('long', tile.v >= 1000);
    if (pop) {
      chip.classList.remove('pop');
      void chip.offsetWidth;
      chip.classList.add('pop');
    }
  }

  get over() {
    if (this.tiles.length < MERGE_SIZE * MERGE_SIZE) return false;
    return !this.tiles.some((t) => [this.at(t.x + 1, t.y), this.at(t.x, t.y + 1)].some((q) => q && q.v === t.v));
  }

  move(dx, dy) {
    if (this.over) return;
    // the chips nearest the wall we're sliding toward go first, and each merges only once a move
    const order = [...this.tiles].sort((a, b) => (b.x - a.x) * dx + (b.y - a.y) * dy);
    const merged = new Set();
    let moved = false;
    let gained = 0;
    for (const t of order) {
      let [x, y] = [t.x, t.y];
      let into = null;
      for (;;) {
        const [nx, ny] = [x + dx, y + dy];
        if (nx < 0 || ny < 0 || nx >= MERGE_SIZE || ny >= MERGE_SIZE) break;
        const q = this.at(nx, ny);
        if (q) {
          if (q.v === t.v && !merged.has(q)) into = q;
          break;
        }
        [x, y] = [nx, ny];
      }
      if (into) {
        // t slides onto the chip it joins and vanishes as it lands
        into.v *= 2;
        gained += into.v;
        merged.add(into);
        this.tiles.splice(this.tiles.indexOf(t), 1);
        [t.x, t.y] = [into.x, into.y];
        this.draw(t);
        t.el.classList.add('gone');
        setTimeout(() => t.el.remove(), MERGE_SLIDE_MS);
        moved = true;
      } else if (x !== t.x || y !== t.y) {
        [t.x, t.y] = [x, y];
        this.draw(t);
        moved = true;
      }
    }
    if (!moved) return;
    for (const t of merged) this.draw(t, true);
    this.score += gained;
    if (this.score > prefs.get('pzMerge', 0)) prefs.set('pzMerge', this.score);
    this.spawn();
    sfx(merged.size ? 'chips' : 'chip', merged.size + 1);
    this.render();
  }

  endSwipe(e) {
    const s = this.swipe;
    this.swipe = null;
    if (!s) return;
    const [dx, dy] = [e.clientX - s.x, e.clientY - s.y];
    if (Math.max(Math.abs(dx), Math.abs(dy)) < SWIPE_PX) return;
    if (Math.abs(dx) > Math.abs(dy)) this.move(Math.sign(dx), 0);
    else this.move(0, Math.sign(dy));
  }

  onKey(e) {
    const dir = ARROWS[e.key];
    if (!dir) return;
    e.preventDefault();
    this.move(...dir);
  }

  render() {
    fill(this.stats, stat('Score', this.score), stat('Best', prefs.get('pzMerge', 0)));
    const over = this.over;
    const won = this.tiles.some((t) => t.v >= MERGE_GOAL);
    this.done.textContent = over ? `No moves left — final score ${this.score}` : won ? '🎉 High roller! Keep going…' : '';
    this.done.classList.toggle('hidden', !over && !won);
    this.again.textContent = over ? 'Play again' : 'New game';
  }
}

const GAMES = [
  { key: 'stack', name: '🃏 Stack 31', make: () => new Stack31() },
  { key: 'pairs', name: '🧠 Pairs', make: () => new Pairs() },
  { key: 'lights', name: '💡 Last Call', make: () => new LastCall() },
  { key: 'merge', name: '🪙 Merge', make: () => new ChipMerge() },
];

export class Puzzles {
  constructor() {
    this.games = new Map();
    this.tabs = GAMES.map((g) => h('button.pz-tab', { onclick: () => this.pick(g.key) }, g.name));
    this.body = h('div.pz-body');
    this.el = h('div.panel.puzzles.hidden', {},
      h('div.pz-head', {}, this.tabs, h('button.pz-close', { onclick: () => this.close(), title: 'Close (Esc)' }, '✕')),
      this.body);
    this.key = prefs.get('pzTab', GAMES[0].key);
    window.addEventListener('keydown', (e) => {
      if (this.isOpen) this.games.get(this.key)?.onKey?.(e);
    });
  }

  get isOpen() {
    return !this.el.classList.contains('hidden');
  }

  toggle() {
    if (this.isOpen) return this.close();
    this.el.classList.remove('hidden');
    this.pick(GAMES.some((g) => g.key === this.key) ? this.key : GAMES[0].key);
  }

  close() {
    this.el.classList.add('hidden');
  }

  pick(key) {
    this.key = key;
    prefs.set('pzTab', key);
    if (!this.games.has(key)) this.games.set(key, GAMES.find((g) => g.key === key).make());
    this.body.replaceChildren(this.games.get(key).el);
    GAMES.forEach((g, i) => this.tabs[i].classList.toggle('on', g.key === key));
  }
}
