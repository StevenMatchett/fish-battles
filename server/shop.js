// Intermission shop: random offers + team voting rounds.
import { ITEMS, SHOP, LEVEL_COST_MULT, MAX_ITEM_LEVEL } from '../shared/constants.js';
import { pick, weighted, round1 } from './util.js';

const ITEM_KEYS = Object.keys(ITEMS);

/** Cost to buy `key` when the tank currently has it at `curLevel` (0 = not owned). */
export const itemCost = (key, curLevel) => Math.round(ITEMS[key].cost * (1 + LEVEL_COST_MULT * curLevel));

export class Shop {
  constructor(game) {
    this.game = game;
    this.serial = 0; // unique id per vote round (bots use it to notice new rounds)
    this.reset();
  }

  reset() {
    this.stage = 'idle'; // 'idle' | 'voting' | 'result' | 'done'
    this.round = 0;
    this.keys = [];
    this.options = [];
    this.votes = new Map(); // slot -> option index
    this.timeLeft = 0;
    this.resultT = 0;
    this.next = 'done';
    this.secondAcc = 0;
    this.purchases = 0;
  }

  get room() { return this.game.room; }

  /** Start of intermission: roll offers and open round 1. */
  open() {
    this.reset();
    this.keys = this._rollOffers();
    this._startRound(SHOP.roundTime);
  }

  _level(key) { return this.game.itemLevel(key); }

  _rollOffers() {
    const credits = Math.floor(this.game.credits);
    const pool = ITEM_KEYS.filter((k) => this._level(k) < MAX_ITEM_LEVEL);
    const out = [];
    while (out.length < SHOP.offers && pool.length) {
      const k = weighted(pool.map((key) => [key, ITEMS[key].weight]));
      out.push(k);
      pool.splice(pool.indexOf(k), 1);
    }
    // Make sure there is something to buy if the team can afford anything at all.
    if (out.length && !out.some((k) => itemCost(k, this._level(k)) <= credits)) {
      const cheap = pool.filter((k) => itemCost(k, this._level(k)) <= credits);
      if (cheap.length) out[out.length - 1] = pick(cheap);
    }
    return out;
  }

  _buildOptions() {
    const credits = Math.floor(this.game.credits);
    const opts = this.keys.map((key) => {
      const cur = this._level(key);
      const cost = itemCost(key, cur);
      return { kind: 'item', key, level: cur + 1, cost, affordable: cost <= credits };
    });
    opts.push({ kind: 'save' });
    return opts;
  }

  _startRound(time) {
    this.round++;
    this.serial++;
    this.options = this._buildOptions();
    this.votes.clear();
    this.timeLeft = time;
    this.secondAcc = 0;
    this.stage = 'voting';
    this.room.broadcast(this.shopMsg());
    this.room.broadcast(this.votesMsg());
  }

  shopMsg() {
    return {
      t: 'shop', round: this.round, timeLeft: round1(Math.max(0, this.timeLeft)),
      credits: Math.floor(this.game.credits), options: this.options,
    };
  }

  votesMsg() {
    const votes = {};
    for (const [slot, opt] of this.votes) if (this._isVoter(slot)) votes[String(slot)] = opt;
    return { t: 'votes', timeLeft: round1(Math.max(0, this.timeLeft)), votes };
  }

  _isVoter(slot) {
    const p = this.room.players[slot];
    return !!p && (p.bot || p.connected);
  }

  voterCount() {
    let n = 0;
    for (const p of this.room.players) if (p && (p.bot || p.connected)) n++;
    return n;
  }

  /** @returns {string|null} error text for the player, or null */
  vote(p, option) {
    if (this.stage !== 'voting') return null;
    if (!Number.isInteger(option) || option < 0 || option >= this.options.length) return null;
    const o = this.options[option];
    if (o.kind === 'item' && !o.affordable) return 'The team can\'t afford that.';
    if (this.votes.get(p.slot) === option) return null;
    this.votes.set(p.slot, option);
    this.room.broadcast(this.votesMsg());
    return null;
  }

  removeVoter(slot) {
    if (this.votes.delete(slot) && this.stage === 'voting') this.room.broadcast(this.votesMsg());
  }

  _allVoted() {
    const n = this.voterCount();
    if (n === 0) return false;
    let v = 0;
    for (const slot of this.votes.keys()) if (this._isVoter(slot)) v++;
    return v >= n;
  }

  tick(dt) {
    if (this.stage === 'voting') {
      this.timeLeft -= dt;
      this.secondAcc += dt;
      if (this.timeLeft <= 0 || this._allVoted()) { this._resolve(); return; }
      if (this.secondAcc >= 1) { this.secondAcc -= 1; this.room.broadcast(this.votesMsg()); }
    } else if (this.stage === 'result') {
      this.resultT -= dt;
      if (this.resultT > 0) return;
      if (this.next === 'round') this._startRound(SHOP.secondRoundTime);
      else { this.stage = 'done'; this.game.endIntermission(); }
    }
  }

  _resolve() {
    const tally = this.options.map(() => 0);
    for (const [slot, opt] of this.votes) if (this._isVoter(slot) && opt < tally.length) tally[opt]++;
    const saveIdx = this.options.length - 1;
    const max = Math.max(...tally);
    let winner = saveIdx;
    if (max > 0) winner = pick(tally.map((n, i) => (n === max ? i : -1)).filter((i) => i >= 0));
    const o = this.options[winner];
    const msg = { t: 'shop_result', option: winner, credits: 0, tally };
    let bought = false;
    if (o.kind === 'item' && Math.floor(this.game.credits) >= o.cost && this._level(o.key) < MAX_ITEM_LEVEL) {
      this.game.credits -= o.cost;
      this.game.buyItem(o.key);
      msg.key = o.key;
      msg.level = this._level(o.key);
      msg.cost = o.cost;
      bought = true;
      this.purchases++;
    }
    msg.credits = Math.floor(this.game.credits);
    this.room.broadcast(msg);
    this.game.onShopResult(msg);

    this.next = 'done';
    if (bought && this.round < SHOP.maxRounds) {
      this.keys = this.keys.filter((k) => k !== o.key && this._level(k) < MAX_ITEM_LEVEL);
      const credits = Math.floor(this.game.credits);
      if (this.keys.some((k) => itemCost(k, this._level(k)) <= credits)) this.next = 'round';
    }
    this.stage = 'result';
    this.resultT = SHOP.postVoteDelay;
  }
}
