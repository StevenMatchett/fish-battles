// Bot players (and auto-play for humans whose turn timer runs out). Bots only use what a
// player at the table could know: their own hand, the face-up discard, and the turn count.
import { evaluate, cardValue } from '../shared/cards.js';
import { rand } from './util.js';

/** A bot's personality: how brave its knocks are. */
export function makePersona() {
  return { nerve: rand(-1.5, 1.5) };
}

/** Best card to throw from a 4-card hand: keep the highest-scoring three. */
function bestDiscard(hand, trips, forbid = null) {
  let best = null;
  for (let i = 0; i < hand.length; i++) {
    if (forbid != null && hand[i] === forbid) continue;
    const rest = hand.filter((_, j) => j !== i);
    const v = evaluate(rest, trips).total;
    const tie = -cardValue(hand[i]); // equal result: throw the lowest card
    if (!best || v > best.v || (v === best.v && tie > best.tie)) best = { hi: i, v, tie };
  }
  return best;
}

/**
 * Next action for the player in `slot` (it must be their turn).
 * @param {import('./game.js').Game} game
 * @param {{nerve:number}|null} persona null = auto-play for a human (never knocks)
 */
export function botMove(game, slot, persona) {
  const s = game.seat(slot);
  const trips = game.trips;
  if (game.step === 'discard') {
    const d = bestDiscard(s.hand, trips, game.tookDiscard);
    return { type: 'discard', hi: d ? d.hi : 0 };
  }
  const cur = evaluate(s.hand, trips).total;
  if (persona && game.knocker < 0) {
    const players = game.inHand.length;
    const turns = game.handTurns / Math.max(1, players); // rounds played this hand
    // Knock bar: a bit higher with more players, sinking as the hand drags on.
    const bar = Math.max(17, 25 + Math.min(2, (players - 2) * 0.3) - turns * 0.9 + persona.nerve);
    if (cur >= bar && turns >= 0.5) return { type: 'knock' };
  }
  const top = game.discardTop;
  if (top != null) {
    const withTop = bestDiscard([...s.hand, top], trips, top);
    // Take the visible card if it clearly helps; otherwise gamble on the deck.
    if (withTop && withTop.v >= cur + 3) return { type: 'draw', from: 'discard' };
    if (withTop && withTop.v > cur && withTop.v >= 26) return { type: 'draw', from: 'discard' };
  }
  return { type: 'draw', from: 'stock' };
}
