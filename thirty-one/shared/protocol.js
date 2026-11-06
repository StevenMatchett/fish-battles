// Wire protocol for Thirty-One (documentation only; everything is JSON over one WebSocket at /ws).
//
// Every player in a room has a `slot` (0..11); it is the player id everywhere. Bots are players
// too (bot:true), driven by the server, with no socket.
//
// Client -> Server
//   { t:'join', room?:string, name:string, avatar:Avatar, token?:string }
//        room omitted => create a table. token (from 'welcome', kept in localStorage) reclaims
//        your seat after a disconnect.
//   { t:'set_look', avatar?:Avatar, name?:string }        any time
//   { t:'set_options', lives?, decks?, trips? }           host, lobby (values from OPTIONS)
//   { t:'vote_location', location }                      any human, lobby/gameover: most votes wins
//        (ties keep the current location if tied, else random among the tied; bots don't vote)
//   { t:'start' }                                         host, lobby, >= 2 players
//   { t:'restart' }                                       host, gameover -> lobby
//   { t:'add_bots', count:number } / { t:'remove_bot', slot }   host
//   { t:'draw', from:'stock'|'discard' }                  your turn, before drawing
//   { t:'discard', hi:number }                            your turn, after drawing (0..3)
//   { t:'knock' }                                         your turn, instead of drawing
//   { t:'pause', on:boolean }                             playing, only when you're the one human
//        (the rest bots); the turn clock and bots stop. Another human sitting down resumes it.
//   { t:'emote', id:number } / { t:'leave' } / { t:'ping', ts }
//
// Server -> Client
//   { t:'welcome', you, token, room }
//   { t:'error', message } / { t:'toast', message }
//   { t:'lobby', room, hostSlot, phase:'lobby'|'playing'|'gameover', options, paused, locVotes:{ [slot]: location },
//       players:[{ slot, name, avatar, connected, bot, seated }] }
//       seated: at the table (late joiners are seated at once and dealt in next hand).
//       graceLeft: seconds a disconnected human has left to reconnect (then they're removed;
//       if it's their turn the table waits meanwhile).
//   { t:'table', phase:'deal'|'turn'|'showdown'|'over', hand, lives, trips, decks, dealer,
//       turn, step:'draw'|'discard', turnLeft, turnMax, knocker, owed:[slots],
//       discard:cardId|null (top), discardCount, stock,
//       seats:[{ slot, lives, inHand, cards, out, left, joining }],  joining = dealt in next hand
//       joinLives,                                     lives a joiner would get right now
//       you:{ hand:[cardIds], drawn, took }|null,     only YOUR cards; took = picked up from
//                                                     the discard pile this turn (can't throw it back)
//       peek:[{ slot, hand:[cardIds] }]|null,         every hand still in play; only for players who are out
//       result:{ reason:'knock'|'31', hand, knocker, blitz:[slots],
//                reveal:[{ slot, cards, total, suit, trips }], losers:[slots],
//                lost:{ [slot]: livesLost }, eliminated:[slots] }|null }   (showdown only)
//       personalized; sent on every change and once a second.
//   { t:'ev', k:'deal', hand, dealer, order:[slots], upcard, decks }
//   { t:'ev', k:'draw', slot, from, card|null }        card only when taken from the discard pile
//   { t:'ev', k:'discard', slot, hi, card }
//   { t:'ev', k:'knock', slot } / { t:'ev', k:'timeout', slot } / { t:'ev', k:'reshuffle', count }
//   { t:'ev', k:'joined', slot }                       a late joiner sat down
//   { t:'ev', k:'seated', slot, lives }                ...and is dealt in with this many lives
//   { t:'ev', k:'void' }                               hand called off (one player left), redeal
//   { t:'ev', k:'showdown', ...result }
//   { t:'gameover', hands, winners:[slots], fun:{ [slot]: [emote indexes] },  (WIN_EMOTES for winners,
//       LOSE_EMOTES for everyone else; shown on the podium)
//       standings:[{ slot, name, bot, lives, out, left, outHand, knocks, thirtyOnes, lowHands, bestTotal }] }
//   { t:'emote', slot, id } / { t:'pong', ts }
//
// Cards: integer ids, face = id % 52 (several decks share faces); see shared/cards.js.
export {};
