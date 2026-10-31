// Game tuning shared by server and client. Thirty-One with lives: everyone has 3 cards, one
// card lies face up on the discard pile next to the deck. On your turn draw (deck or discard)
// and throw one away, or knock instead; after a knock everyone else gets one more draw. The
// lowest hand loses a life (a knocker who's lowest loses 2); holding 31 costs everyone else a
// life on the spot. Three of a kind counts 30½ (or 30, house rule). Lose your last life and
// you're out. Last one standing wins.

export const MAX_PLAYERS = 12;
export const ROOM_CODE_LENGTH = 4;
export const NAME_MAX = 16;

export const HAND_SIZE = 3;
export const KNOCKER_PENALTY = 2; // lives lost by a knocker caught with the lowest hand

export const TURN_TIME = 30; // seconds a connected human gets before their turn is auto-played
export const RECONNECT_GRACE = 30; // seconds a disconnected player has to come back before losing their seat
                                  // (their turn waits for them meanwhile)
export const BOT_THINK = [0.4, 0.9]; // bot "thinking" delay range before drawing / knocking
export const BOT_DISCARD = [0.3, 0.6]; // bot pause between drawing and throwing a card away
export const DEAL_TIME = 2.6; // dealing animation before the first turn
export const SHOWDOWN_TIME = 8.5; // hands stay revealed this long before the next deal
export const COUNTDOWN = 3;

/** Host options. decks 0 = auto. */
export const OPTIONS = {
  lives: [3, 1, 2, 5],
  decks: [0, 1, 2, 3],
  trips: [30.5, 30],
  // where the table is (client: client/src/locations.js). 'lounge' is the waiting room before
  // the vote; dealing from the lounge sends everyone somewhere random.
  location: ['lounge', 'bar', 'kitchen', 'bbq', 'pirate', 'space', 'cabin', 'casino'],
};
export const LOBBY_LOCATION = 'lounge';
export const DEFAULT_OPTIONS = { lives: 3, decks: 0, trips: 30.5, location: LOBBY_LOCATION };
/** Decks used when the host leaves it on Auto: one deck seats six comfortably. */
export const autoDecks = (players) => (players <= 6 ? 1 : 2);

export const EMOTES = ['👋', '😂', '😎', '😱', '🤔', '👏', '😤', '🍀'];
export const EMOTE_COOLDOWN = 1.2;

/**
 * End-of-game celebrations: [bubble text, avatar gesture]. The server picks a few per player
 * (so everyone sees the same ones); the winner gets bragging rights, everyone else gets salty.
 */
export const WIN_EMOTES = [
  ['🏆 Too easy!', 'cheer'], ['💅 Was there ever any doubt?', 'shrug'], ['🕺 Victory dance!', 'dance'],
  ['🍾 Drinks are on me!', 'cheer'], ['😎 Read you like a book', 'wave'], ['👑 Bow down', 'dance'],
  ['🎯 Pure skill. No luck.', 'shrug'], ['💪 Flawless', 'cheer'],
];
export const LOSE_EMOTES = [
  ['🤡 I meant to do that', 'shrug'], ['😭 My cards hate me', 'cry'], ['🧂 Rigged!', 'facepalm'],
  ['🙃 I let you win', 'wave'], ['🫠 Never again', 'cry'], ['🗳️ I demand a recount', 'facepalm'],
  ['🤷 Cards were cold', 'shrug'], ['🐟 Total fish', 'dance'], ['😤 Rematch. Now.', 'facepalm'],
  ['🥲 It\'s fine. I\'m fine.', 'cry'], ['🎻 World\'s smallest violin', 'cry'],
];
export const PODIUM_EMOTE_COUNT = 3; // emotes per player during the podium

export const BOT_NAMES = [
  'Lucky Lou', 'Card Shark', 'Ace Ventura', 'Queenie', 'Jack Pot', 'Stack Attack', 'Big Blind',
  'Minnie Bluff', 'Doc Holiday', 'Kitty Kards', 'Royal Flush', 'Shuffles', 'Dealer Dan', 'Penny Ante',
];
