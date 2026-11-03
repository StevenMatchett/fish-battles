// Rules overlay: Thirty-One with lives.
import { h } from './dom.js';

let el = null;

export function openHowTo(parent) {
  if (el) return;
  el = h('div.modal', { onclick: (e) => e.target === el && closeHowTo() },
    h('div.panel.howto', {},
      h('h2', {}, '🃏 How to play Thirty-One'),
      h('p.howto-goal', {}, 'Get your hand as close to ', h('b', {}, '31'), ' as you can — and don\'t be the lowest!'),
      h('div.howto-grid', {},
        h('div', {}, h('h3', {}, 'Card values'), h('ul', {},
          h('li', {}, h('b', {}, 'Ace'), ' = 11 · ', h('b', {}, 'K Q J'), ' = 10 · others = their number'),
          h('li', {}, 'Only cards of ', h('b', {}, 'the same suit'), ' add up: A♠ K♠ 9♥ = 21.'),
          h('li', {}, h('b', {}, 'Three of a kind'), ' = 30½ (the host can make it 30).'))),
        h('div', {}, h('h3', {}, 'Your turn'), h('ul', {},
          h('li', {}, 'Everyone gets 3 cards. One card lies face up next to the deck.'),
          h('li', {}, h('b', {}, 'Draw'), ' from the deck or take the face-up card…'),
          h('li', {}, '…then ', h('b', {}, 'throw one away'), ' (not the card you just took).'),
          h('li', {}, 'Or ', h('b', {}, 'KNOCK'), ' instead of drawing when you like your hand: everyone else gets ', h('b', {}, 'one last draw'), '.'))),
        h('div', {}, h('h3', {}, 'Losing lives'), h('ul', {},
          h('li', {}, 'After a knock, the ', h('b', {}, 'lowest hand'), ' loses a life (ties all lose one).'),
          h('li', {}, 'Knocked and came out lowest? You lose ', h('b', {}, '2'), '.'),
          h('li', {}, 'Hit ', h('b', {}, 'exactly 31'), ' and the hand ends at once — ', h('b', {}, 'everyone else'), ' loses a life!'))),
        h('div', {}, h('h3', {}, 'Winning'), h('ul', {},
          h('li', {}, 'You start with 3 lives (❤️❤️❤️). Lose them all and you\'re out — but you get to see everyone\'s cards and play puzzles until the next game.'),
          h('li', {}, h('b', {}, 'Last player standing wins.')),
          h('li', {}, 'Keys: ', h('kbd', {}, 'D'), ' draw deck, ', h('kbd', {}, 'F'), ' take face-up card, ', h('kbd', {}, '1'), '–', h('kbd', {}, '4'), ' throw a card, ', h('kbd', {}, 'K'), ' knock, ', h('kbd', {}, 'Z'), '–', h('kbd', {}, ','), ' emotes.')))),

      h('button.btn.primary', { onclick: closeHowTo }, 'Got it!')));
  parent.appendChild(el);
}

export function closeHowTo() {
  el?.remove();
  el = null;
}

export const isHowToOpen = () => !!el;
