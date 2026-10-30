// Cards and hand scoring (shared: the server decides, the client shows your score).
// A hand scores its best single-suit total; three of a kind scores 30½ (or 30, house rule).
// A physical card is an integer id; with several decks ids run 0..decks*52-1 and the face is
// id % 52: suit = floor(face / 13) (0 ♠, 1 ♥, 2 ♦, 3 ♣), rank = face % 13 + 2 (2..14, 14 = ace).

export const SUITS = ['♠', '♥', '♦', '♣'];
export const SUIT_NAMES = ['spades', 'hearts', 'diamonds', 'clubs'];
export const isRed = (suit) => suit === 1 || suit === 2;

export const cardFace = (id) => ((id % 52) + 52) % 52;
export const cardSuit = (id) => Math.floor(cardFace(id) / 13);
export const cardRank = (id) => (cardFace(id) % 13) + 2;
/** Ace 11, face cards 10, others pip value. */
export const rankValue = (r) => (r === 14 ? 11 : r >= 11 ? 10 : r);
export const cardValue = (id) => rankValue(cardRank(id));
export const rankLabel = (r) => ({ 11: 'J', 12: 'Q', 13: 'K', 14: 'A' })[r] || String(r);
export const cardLabel = (id) => rankLabel(cardRank(id)) + SUITS[cardSuit(id)];

export const TRIPS = 30.5;
export const fmtScore = (v) => (v % 1 ? `${Math.floor(v)}½` : String(v));

/**
 * Best single-suit total, or `trips` (30½ by default) for three of a kind (3-card hands).
 * @returns {{total:number, suit:number, ranks:number[], trips:boolean}} ranks = counting suit, high to low
 */
export function evaluate(cards, trips = TRIPS) {
  let best = null;
  if (cards.length === 3 && cardRank(cards[0]) === cardRank(cards[1]) && cardRank(cards[1]) === cardRank(cards[2])) {
    const r = cardRank(cards[0]);
    return { total: trips, suit: cardSuit(cards[0]), ranks: [r, r, r], trips: true };
  }
  for (let s = 0; s < 4; s++) {
    const ranks = [];
    let total = 0;
    for (const c of cards) {
      if (cardSuit(c) !== s) continue;
      const r = cardRank(c);
      ranks.push(r);
      total += rankValue(r);
    }
    if (!ranks.length) continue;
    ranks.sort((a, b) => b - a);
    const e = { total, suit: s, ranks, trips: false };
    if (!best || compareEval(e, best) > 0) best = e;
  }
  return best || { total: 0, suit: 0, ranks: [], trips: false };
}

/** >0 if a scores higher (equal totals: higher-ranking cards first; only used to pick a suit). */
export function compareEval(a, b) {
  if (a.total !== b.total) return a.total - b.total;
  const n = Math.max(a.ranks.length, b.ranks.length);
  for (let i = 0; i < n; i++) {
    const d = (a.ranks[i] || 0) - (b.ranks[i] || 0);
    if (d) return d;
  }
  return 0;
}


/** Fresh shuffled shoe of `decks` decks. rng returns [0,1). */
export function makeShoe(decks, rng = Math.random) {
  const ids = [];
  for (let i = 0; i < decks * 52; i++) ids.push(i);
  for (let i = ids.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [ids[i], ids[j]] = [ids[j], ids[i]];
  }
  return ids;
}
