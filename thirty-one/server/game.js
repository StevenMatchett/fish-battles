// Thirty-One with lives, for one table: hands, turns, knocks, showdowns, lives.
// Pure game logic: the Room feeds it actions and ticks, and relays what it emits.
//
// A hand: everyone still alive gets 3 cards; one card goes face up on the discard pile, the
// rest is the stock. From the dealer's left, on your turn either
//   - draw the top of the stock or the face-up discard, then discard one card (not the one you
//     just picked up from the discard pile), or
//   - knock (instead of drawing): everyone else gets exactly one more turn, then the showdown.
// Showdown: the lowest hand (best one-suit total, three of a kind = 30½ or 30) loses a life;
// ties for lowest all lose one, and a knocker caught lowest loses 2. Holding exactly 31 (after a
// discard, or straight off the deal) ends the hand at once and everyone else loses a life.
// Lose your last life and you're out.
// Late joiners take a seat right away and are dealt in at the next hand with the lowest life
// count at the table (at least 1). A disconnected player's turn waits for them; the Room
// removes them if they don't come back in time.
import { HAND_SIZE, KNOCKER_PENALTY, TURN_TIME, DEAL_TIME, SHOWDOWN_TIME, BOT_THINK, BOT_DISCARD, autoDecks } from '../shared/constants.js';
import { evaluate, makeShoe } from '../shared/cards.js';
import { random, rand } from './util.js';

const AFTER_DRAW_MIN = 10; // seconds you get to discard after drawing, at least

/**
 * @typedef {{
 *   emit(ev: object): void, changed(): void, isBot(slot: number): boolean,
 *   isAway(slot: number): boolean, // disconnected human: their turn waits (the Room's grace timer decides)
 *   move(game: Game, slot: number, auto: boolean): object,
 *   over(result: object): void,
 * }} Hooks
 */

export class Game {
  /**
   * @param {Hooks} hooks
   * @param {number[]} slots players in seat order (clockwise)
   * @param {{lives:number, decks:number}} options
   */
  constructor(hooks, slots, options) {
    this.hooks = hooks;
    this.options = { ...options };
    this.trips = options.trips ?? 30.5;
    this.seats = slots.map((slot) => this._newSeat(slot, options.lives));
    this.handNo = 0;
    this.dealer = Math.floor(random() * this.seats.length);
    this.phase = 'deal'; // deal | turn | showdown | over
    this.turn = -1;
    this.step = 'draw'; // draw | discard (within a turn)
    this.tookDiscard = null; // card id picked up from the discard pile this turn
    this.drawnCard = null; // card id drawn this turn (either pile)
    this.knocker = -1;
    this.finalPending = new Set();
    this.stock = [];
    this.discard = [];
    this.decks = 1;
    this.timer = 0;
    this.turnMax = TURN_TIME;
    this.botTimer = 0;
    this.result = null;
    this.handTurns = 0;
    this.time = 0;
    this.log = [];
  }

  _newSeat(slot, lives) {
    return {
      slot, lives, hand: [], inHand: false, out: false, left: false, joining: false, outHand: 0, joinedHand: 0,
      knocks: 0, thirtyOnes: 0, lowHands: 0, bestTotal: 0,
    };
  }

  /**
   * A late joiner takes the next seat now and is dealt in at the next hand (lives decided then).
   * @returns {boolean} false if they're already seated or the game is over
   */
  addPlayer(slot) {
    if (this.phase === 'over' || this.seatOf(slot) >= 0) return false;
    const s = this._newSeat(slot, 0);
    s.joining = true;
    this.seats.push(s);
    this.hooks.emit({ k: 'joined', slot });
    this.hooks.changed();
    return true;
  }

  /** Lives for someone joining now: the lowest count at the table, but at least 1. */
  joinLives() {
    const sitting = this.seats.filter((s) => !s.out && !s.left && !s.joining);
    if (!sitting.length) return this.options.lives;
    return Math.max(1, Math.min(...sitting.map((s) => s.lives)));
  }

  // ---------------------------------------------------------------- queries
  seatOf(slot) {
    return this.seats.findIndex((s) => s.slot === slot);
  }
  seat(slot) {
    return this.seats[this.seatOf(slot)] || null;
  }
  get inHand() {
    return this.seats.filter((s) => s.inHand);
  }
  get alive() {
    return this.seats.filter((s) => !s.out && !s.left);
  }
  get turnSlot() {
    return this.phase === 'turn' && this.turn >= 0 ? this.seats[this.turn].slot : -1;
  }
  get discardTop() {
    return this.discard.length ? this.discard[this.discard.length - 1] : null;
  }
  _next(idx, ok) {
    const n = this.seats.length;
    for (let k = 1; k <= n; k++) {
      const j = (idx + k) % n;
      if (ok(this.seats[j], j)) return j;
    }
    return -1;
  }

  // ---------------------------------------------------------------- hands
  start() {
    this.startHand();
  }

  startHand() {
    for (const s of this.seats) {
      s.hand = [];
      s.inHand = false;
    }
    const joinAt = this.joinLives();
    for (const s of this.seats) {
      if (!s.joining || s.left) continue;
      s.joining = false;
      s.lives = joinAt;
      s.joinedHand = this.handNo + 1;
      this.hooks.emit({ k: 'seated', slot: s.slot, lives: joinAt });
    }
    const alive = this.alive;
    if (alive.length < 2) return this.finish();
    this.handNo++;
    if (this.handNo > 1 || this.seats[this.dealer].out || this.seats[this.dealer].left) {
      this.dealer = this._next(this.dealer, (s) => !s.out && !s.left);
    }
    for (const s of alive) s.inHand = true;
    this.decks = this.options.decks || autoDecks(alive.length);
    this.stock = makeShoe(this.decks, random);
    const order = [];
    for (let j = this._next(this.dealer, (s) => s.inHand), k = 0; k < alive.length; k++, j = this._next(j, (s) => s.inHand)) order.push(j);
    for (let r = 0; r < HAND_SIZE; r++) for (const j of order) this.seats[j].hand.push(this.stock.pop());
    this.discard = [this.stock.pop()];
    this.knocker = -1;
    this.finalPending.clear();
    this.handTurns = 0;
    this.result = null;
    this.turn = -1;
    this.phase = 'deal';
    this.timer = DEAL_TIME;
    this.hooks.emit({ k: 'deal', hand: this.handNo, dealer: this.seats[this.dealer].slot, order: order.map((j) => this.seats[j].slot), upcard: this.discardTop, decks: this.decks });
    this.hooks.changed();
  }

  _beginTurns() {
    const blitz = this.inHand.filter((s) => evaluate(s.hand, this.trips).total === 31);
    if (blitz.length) return this._showdown('31', blitz.map((s) => this.seatOf(s.slot)));
    this.phase = 'turn';
    this._setTurn(this._next(this.dealer, (s) => s.inHand));
  }

  _setTurn(idx) {
    this.turn = idx;
    this.step = 'draw';
    this.tookDiscard = null;
    this.drawnCard = null;
    this.timer = this.turnMax = TURN_TIME;
    this.botTimer = rand(BOT_THINK[0], BOT_THINK[1]);
    this.hooks.changed();
  }

  _endTurn() {
    this.handTurns++;
    if (this.knocker >= 0) {
      this.finalPending.delete(this.turn);
      if (this.finalPending.size === 0) return this._showdown('knock');
      return this._setTurn(this._next(this.turn, (s, j) => s.inHand && this.finalPending.has(j)));
    }
    this._setTurn(this._next(this.turn, (s) => s.inHand));
  }

  _refillStock() {
    if (this.stock.length || this.discard.length < 2) return;
    const top = this.discard.pop();
    this.stock = this.discard;
    for (let i = this.stock.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [this.stock[i], this.stock[j]] = [this.stock[j], this.stock[i]];
    }
    this.discard = [top];
    this.hooks.emit({ k: 'reshuffle', count: this.stock.length });
  }

  /**
   * @param {number} slot
   * @param {{type:'draw', from:'stock'|'discard'}|{type:'discard', hi:number}|{type:'knock'}} a
   * @returns {string|null} error for the player, or null
   */
  act(slot, a) {
    if (this.phase !== 'turn' || this.turn < 0) return 'Hold on — it isn\'t time to play.';
    const s = this.seats[this.turn];
    if (s.slot !== slot) return 'It\'s not your turn.';
    switch (a && a.type) {
      case 'draw': {
        if (this.step !== 'draw') return 'You already drew — now throw a card away.';
        let from = a.from === 'discard' ? 'discard' : 'stock';
        if (from === 'stock') this._refillStock();
        if (from === 'stock' && !this.stock.length) from = 'discard';
        if (from === 'discard' && !this.discard.length) return 'The discard pile is empty.';
        const card = from === 'stock' ? this.stock.pop() : this.discard.pop();
        s.hand.push(card);
        this.drawnCard = card;
        this.tookDiscard = from === 'discard' ? card : null;
        this.step = 'discard';
        this.timer = Math.max(this.timer, AFTER_DRAW_MIN);
        this.botTimer = rand(BOT_DISCARD[0], BOT_DISCARD[1]);
        this.hooks.emit({ k: 'draw', slot, from, card: from === 'discard' ? card : null });
        this.hooks.changed();
        return null;
      }
      case 'discard': {
        if (this.step !== 'discard') return 'Draw a card first (deck or discard pile) — or knock.';
        const { hi } = a;
        if (!Number.isInteger(hi) || hi < 0 || hi >= s.hand.length) return 'Pick one of your cards to throw away.';
        if (this.tookDiscard != null && s.hand[hi] === this.tookDiscard) return 'You can\'t throw back the card you just picked up.';
        const [card] = s.hand.splice(hi, 1);
        this.discard.push(card);
        this.hooks.emit({ k: 'discard', slot, hi, card });
        if (evaluate(s.hand, this.trips).total === 31) {
          this._showdown('31', [this.turn]);
          return null;
        }
        this._endTurn();
        return null;
      }
      case 'knock': {
        if (this.knocker >= 0) return 'Someone already knocked.';
        if (this.step !== 'draw') return 'Knock instead of drawing — not after.';
        s.knocks++;
        this.knocker = this.turn;
        this.finalPending = new Set(this.seats.map((q, j) => (q.inHand && j !== this.turn ? j : -1)).filter((j) => j >= 0));
        this.hooks.emit({ k: 'knock', slot });
        this._endTurn();
        return null;
      }
      default:
        return 'Unknown move.';
    }
  }

  _showdown(reason, blitzIdx = null) {
    const contenders = this.inHand;
    const evals = new Map(contenders.map((s) => [s.slot, evaluate(s.hand, this.trips)]));
    let losers;
    const blitz = blitzIdx ? blitzIdx.map((j) => this.seats[j].slot) : [];
    if (reason === '31') {
      losers = contenders.filter((s) => !blitz.includes(s.slot));
      for (const j of blitzIdx) this.seats[j].thirtyOnes++;
    } else {
      const low = Math.min(...contenders.map((s) => evals.get(s.slot).total));
      losers = contenders.filter((s) => evals.get(s.slot).total === low);
    }
    const eliminated = [];
    const lost = {};
    const knockerSlot = this.knocker >= 0 ? this.seats[this.knocker].slot : -1;
    for (const s of losers) {
      const dmg = reason === 'knock' && s.slot === knockerSlot ? KNOCKER_PENALTY : 1;
      lost[s.slot] = dmg;
      s.lives -= dmg;
      s.lowHands++;
      if (s.lives <= 0) {
        s.lives = 0;
        s.out = true;
        s.outHand = this.handNo;
        eliminated.push(s.slot);
      }
    }
    for (const s of contenders) s.bestTotal = Math.max(s.bestTotal, evals.get(s.slot).total);
    this.result = {
      reason, hand: this.handNo,
      knocker: this.knocker >= 0 ? this.seats[this.knocker].slot : -1,
      blitz,
      reveal: contenders.map((s) => {
        const e = evals.get(s.slot);
        return { slot: s.slot, cards: [...s.hand], total: e.total, suit: e.suit, trips: e.trips };
      }),
      losers: losers.map((s) => s.slot),
      lost,
      eliminated,
    };
    this.log.push({ hand: this.handNo, reason, losers: this.result.losers, eliminated });
    this.hooks.emit({ k: 'showdown', ...this.result });
    this.phase = 'showdown';
    this.turn = -1;
    this.timer = SHOWDOWN_TIME;
    this.hooks.changed();
  }

  finish() {
    this.phase = 'over';
    this.turn = -1;
    const standings = this.seats
      .filter((s) => !s.joining)
      .map((s) => ({ slot: s.slot, lives: s.lives, out: s.out, left: s.left, outHand: s.outHand, knocks: s.knocks, thirtyOnes: s.thirtyOnes, lowHands: s.lowHands, bestTotal: s.bestTotal }))
      .sort((a, b) => (a.left - b.left) || (b.lives - a.lives) || ((b.outHand || 1e9) - (a.outHand || 1e9)));
    let winners = standings.filter((s) => !s.out && !s.left).map((s) => s.slot);
    if (!winners.length) {
      // everyone still in lost their last life on the same hand: they share the win
      const last = Math.max(0, ...standings.filter((s) => !s.left).map((s) => s.outHand));
      winners = standings.filter((s) => !s.left && s.outHand === last).map((s) => s.slot);
    }
    this.hooks.changed();
    this.hooks.over({ hands: this.handNo, standings, winners, log: this.log });
  }

  // ---------------------------------------------------------------- time
  tick(dt) {
    this.time += dt;
    if (this.phase === 'deal') {
      this.timer -= dt;
      if (this.timer <= 0) this._beginTurns();
    } else if (this.phase === 'turn') {
      this.timer -= dt;
      this.botTimer -= dt;
      const s = this.seats[this.turn];
      if (this.hooks.isBot(s.slot)) {
        if (this.botTimer <= 0) this._auto(false);
      } else if (this.hooks.isAway(s.slot)) {
        // disconnected: hold their turn (and its clock) until they're back or removed
        this.timer += dt;
      } else if (this.timer <= 0) {
        this.hooks.emit({ k: 'timeout', slot: s.slot });
        this._auto(true);
        if (this.phase === 'turn' && this.seats[this.turn]?.slot === s.slot) this._auto(true); // finish the turn
      }
    } else if (this.phase === 'showdown') {
      this.timer -= dt;
      if (this.timer <= 0) this.startHand();
    }
  }

  _auto(isHuman) {
    const s = this.seats[this.turn];
    const a = this.hooks.move(this, s.slot, isHuman);
    let err = this.act(s.slot, a);
    if (err) {
      // Never stall the table: fall back to the simplest legal move.
      if (this.step === 'draw') err = this.act(s.slot, { type: 'draw', from: 'stock' });
      else err = this.act(s.slot, { type: 'discard', hi: s.hand.findIndex((c) => c !== this.tookDiscard) });
      if (err) console.error('[game] auto-play failed', err);
    }
  }

  // ---------------------------------------------------------------- people leaving
  removePlayer(slot) {
    const j = this.seatOf(slot);
    if (j < 0) return;
    const s = this.seats[j];
    s.left = true;
    const wasIn = s.inHand;
    s.inHand = false;
    this.finalPending.delete(j);
    if (this.phase === 'over') return this.hooks.changed();
    if (this.alive.length < 2) return this.finish();
    if (!wasIn) return this.hooks.changed();
    this.discard.unshift(...s.hand); // their cards go under the discard pile
    s.hand = [];
    if ((this.phase === 'deal' || this.phase === 'turn') && this.inHand.length < 2) {
      // only one player left in this hand (others are waiting to be dealt in): call it off
      this.hooks.emit({ k: 'void' });
      return this.startHand();
    }
    if (this.phase === 'turn') {
      if (this.knocker >= 0 && this.finalPending.size === 0) return this._showdown('knock');
      if (this.turn === j) {
        if (this.knocker >= 0) return this._setTurn(this._next(j, (q, k) => q.inHand && this.finalPending.has(k)));
        return this._setTurn(this._next(j, (q) => q.inHand));
      }
    }
    this.hooks.changed();
  }

  // ---------------------------------------------------------------- wire
  /** Table state as seen by `slot` (your own hand; everyone's once you're out of the game). */
  stateFor(slot) {
    const me = this.seat(slot);
    const mine = this.turnSlot === slot && slot >= 0;
    return {
      t: 'table',
      phase: this.phase,
      hand: this.handNo,
      lives: this.options.lives,
      trips: this.trips,
      decks: this.decks,
      dealer: this.seats[this.dealer]?.slot ?? -1,
      turn: this.turnSlot,
      step: this.step,
      turnLeft: this.phase === 'turn' ? Math.max(0, Math.round(this.timer * 10) / 10) : 0,
      turnMax: this.turnMax,
      knocker: this.knocker >= 0 ? this.seats[this.knocker].slot : -1,
      owed: [...this.finalPending].map((j) => this.seats[j].slot),
      discard: this.discardTop,
      discardCount: this.discard.length,
      stock: this.stock.length,
      seats: this.seats.map((s) => ({ slot: s.slot, lives: s.lives, inHand: s.inHand, cards: s.hand.length, out: s.out, left: s.left, joining: s.joining })),
      joinLives: this.joinLives(),
      you: me && me.inHand ? { hand: [...me.hand], drawn: mine && this.step === 'discard' ? this.drawnCard : null, took: mine ? this.tookDiscard : null } : null,
      peek: me?.out && this.phase !== 'over' ? this.seats.filter((s) => s.inHand).map((s) => ({ slot: s.slot, hand: [...s.hand] })) : null,
      result: this.phase === 'showdown' ? this.result : null,
    };
  }
}
