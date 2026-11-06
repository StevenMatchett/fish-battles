// In-game HUD: hand / pot bar, whose turn (with timer), your best total, the action buttons,
// a feed of what happened, emotes, and big center banners.
import { EMOTES, RECONNECT_GRACE } from '@shared/constants.js';
import { evaluate, SUITS, SUIT_NAMES, isRed, fmtScore, cardLabel, cardSuit } from '@shared/cards.js';
import { h, esc } from './dom.js';
import { hearts } from '../scene/labels.js';
import { state, playerName, myTurn, graceLeft, canPause, turnElapsed } from '../state.js';
import { Puzzles } from './puzzles.js';

export const EMOTE_KEYS = ['z', 'x', 'c', 'v', 'b', 'n', 'm', ','];

/** A hand's score; holding 4 mid-turn, the score it keeps after throwing the worst card. */
function bestHand(hand, trips) {
  if (hand.length <= 3) return evaluate(hand, trips);
  return hand.map((_, i) => evaluate(hand.filter((_, j) => j !== i), trips)).reduce((a, b) => (b.total > a.total ? b : a));
}

export class Hud {
  constructor(root, a) {
    this.a = a;
    this.info = h('div.hud-info');
    this.status = h('div.hud-status');
    this.timer = h('div.hud-timer', {}, h('div.hud-timer-fill'));
    this.top = h('div.hud-top', {}, this.info, this.status, this.timer);
    this.total = h('div.hud-total');
    this.hint = h('div.hud-hint');
    this.knockBtn = h('button.btn.knock', { onclick: () => a.onKnock(), title: 'Knock instead of drawing (K)' }, '👊 Knock');
    this.deckBtn = h('button.btn.secondary', { onclick: () => a.onDraw('stock'), title: 'Draw from the deck (D)' }, '🂠 Draw from deck');
    this.takeBtn = h('button.btn.secondary', { onclick: () => a.onDraw('discard'), title: 'Take the face-up card (F)' }, '⤴ Take discard');
    this.puzzles = new Puzzles();
    this.puzzleBtn = h('button.btn.secondary', { onclick: () => this.puzzles.toggle(), title: 'Play a puzzle while you wait' }, '🧩 Puzzles');
    this.actions = h('div.hud-actions', {}, this.deckBtn, this.takeBtn, this.knockBtn, this.puzzleBtn);
    this.dock = h('div.hud-dock', {}, this.total, this.hint, this.actions);
    this.feedEl = h('div.hud-feed');
    this.emotes = h('div.hud-emotes', {}, ...EMOTES.map((e, i) => h('button.emote-btn', { title: `Emote (${EMOTE_KEYS[i].toUpperCase()})`, onclick: () => a.onEmote(i) }, e)));
    this.lookHint = h('div.look-hint', {}, '🖱️ drag to look around · scroll to zoom');
    this.pauseBtn = h('button.icon-btn.hidden', { onclick: () => a.onPause(!state.paused), title: 'Pause (P)' }, '⏸️');
    this.corner = h('div.hud-corner', {},
      this.pauseBtn,
      h('button.icon-btn', { onclick: a.onHelp, title: 'How to play (H)' }, '❓'),
      h('button.icon-btn', { onclick: a.onLeave, title: 'Leave the table' }, '🚪'));
    this.livesEl = h('div.hud-lives.hidden', {}, h('div.hl-title', {}, 'Your lives'), h('div.hl-hearts'), h('div.hl-note'));
    this.spect = h('div.hud-spect.hidden', {}, '🍺 You\'re at the bar — you\'ll be dealt in next game.');
    this.peekBody = h('div.peek-body');
    this.peekEl = h('div.hud-peek.hidden', {}, h('div.peek-title', {}, '👀 Everyone\'s cards'), this.peekBody);
    this.bannerEl = h('div.banner.hidden');
    this.pausedEl = h('div.paused-veil.hidden', {}, h('div.panel.paused-card', {},
      h('div.paused-title', {}, '⏸️ Paused'),
      h('div.paused-sub', {}, 'The bots are waiting for you.'),
      h('button.btn.primary', { onclick: () => a.onPause(false) }, '▶ Resume'),
      h('button.btn.secondary', { onclick: () => this.puzzles.toggle() }, '🧩 Puzzles')));
    this.el = h('div.hud', {}, this.livesEl, this.top, this.dock, this.feedEl, this.emotes, this.corner, this.spect, this.peekEl, this.pausedEl, this.puzzles.el, this.bannerEl, this.lookHint);
    root.appendChild(this.el);
    this.feedItems = [];
  }

  /** Pause button (only the lone human at a table of bots gets one) and the paused veil. */
  renderPause() {
    const can = canPause();
    this.pauseBtn.classList.toggle('hidden', !can);
    this.pauseBtn.textContent = state.paused ? '▶️' : '⏸️';
    this.pauseBtn.title = state.paused ? 'Resume (P)' : 'Pause (P)';
    this.pausedEl.classList.toggle('hidden', !state.paused || state.phase !== 'playing');
  }

  show(v) {
    this.el.classList.toggle('hidden', !v);
  }

  setHint(text) {
    this.hint.textContent = text || '';
    this.hint.classList.toggle('hidden', !text);
  }

  render(preview) {
    const t = state.table;
    if (!t) return;
    const seat = t.seats.find((s) => s.slot === state.you);
    this.renderLives(seat, t);
    this.renderPeek(t);
    // anyone sitting this hand out can pass the time; being dealt in closes the puzzles
    const idle = t.phase !== 'over' && (!seat || seat.out || seat.joining);
    this.puzzleBtn.classList.toggle('hidden', !idle);
    if (!idle && !state.paused) this.puzzles.close();
    const waiting = seat?.joining;
    this.spect.textContent = waiting ? `🪑 You've got a seat — you'll be dealt in next hand with ${t.joinLives} ❤️` : '🍺 You\'re at the bar — you\'ll be dealt in next game.';
    this.spect.classList.toggle('hidden', (!!seat && !waiting) || t.phase === 'over');
    const alive = t.seats.filter((s) => !s.out && !s.left).length;
    this.info.innerHTML = `Hand <b>${t.hand}</b><span class="sep">·</span>${alive} still in<span class="sep">·</span>🂠 ${t.stock} in the deck<span class="sep">·</span>${t.decks} deck${t.decks > 1 ? 's' : ''}`;
    let status = '';
    const mine = myTurn();
    if (t.phase === 'deal') status = `🃏 ${esc(playerName(t.dealer))} is dealing…`;
    else if (t.phase === 'turn') {
      const grace = graceLeft(t.turn);
      const who = mine ? '<b class="you">Your turn!</b>'
        : grace != null ? `📡 Waiting for ${esc(playerName(t.turn))} to reconnect… <b class="grace">${grace}s</b>`
        : `${esc(playerName(t.turn))} is ${t.step === 'draw' ? 'thinking' : 'picking a card to throw'}…`;
      const kn = t.knocker >= 0 ? ` <span class="knocked">👊 ${t.knocker === state.you ? 'You' : esc(playerName(t.knocker))} knocked — last draws!</span>` : '';
      status = who + kn;
    } else if (t.phase === 'showdown' && t.result) {
      const r = t.result;
      const names = r.losers.map((s) => (s === state.you ? 'You' : esc(playerName(s)))).join(' & ');
      if (r.reason === '31') status = `🎯 ${r.blitz.map((s) => (s === state.you ? 'You' : esc(playerName(s)))).join(' & ')} hit 31 — everyone else loses a life!`;
      else status = `💔 Lowest hand: ${names} ${r.losers.length === 1 && r.losers[0] !== state.you ? 'loses' : 'lose'} ${r.knocker >= 0 && r.losers.includes(r.knocker) ? (r.losers.length > 1 ? 'lives (the knocker loses 2!)' : '2 lives (knocked and lost!)') : 'a life'}`;
    } else if (t.phase === 'over') status = '🏁 Game over!';
    this.status.innerHTML = status;
    this.timer.classList.toggle('hidden', t.phase !== 'turn');
    this.timer.classList.toggle('mine', mine);
    const hand = t.you?.hand;
    if (hand && hand.length) {
      const three = hand.length > 3 ? null : evaluate(hand, t.trips);
      let html;
      if (three) html = `Your hand: <b>${fmtScore(three.total)}</b> ${three.trips ? '<span class="trips">three of a kind</span>' : `<span class="${isRed(three.suit) ? 'red' : 'blk'}">${SUITS[three.suit]}</span>`}`;
      else if (preview) html = `Throw that one → <b>${fmtScore(preview.total)}</b> ${preview.trips ? '<span class="trips">trips</span>' : `<span class="${isRed(preview.suit) ? 'red' : 'blk'}">${SUITS[preview.suit]}</span>`}`;
      else html = 'Pick a card to throw away';
      this.total.innerHTML = html;
      this.total.title = three && !three.trips ? `Best suit: ${SUIT_NAMES[three.suit]}` : '';
      this.total.classList.remove('hidden');
    } else this.total.classList.add('hidden');
    const drawing = mine && t.step === 'draw';
    this.knockBtn.classList.toggle('hidden', !drawing || t.knocker >= 0);
    this.deckBtn.classList.toggle('hidden', !drawing);
    this.takeBtn.classList.toggle('hidden', !drawing || t.discard == null);
    this.dock.classList.toggle('mine', mine);
  }

  lookedAround() {
    this.lookHint.classList.add('gone');
  }

  /** Your own lives, big and always visible (your name tag is hidden behind your head). */
  renderLives(seat, t) {
    const el = this.livesEl;
    el.classList.toggle('hidden', !seat || seat.left);
    if (!seat) return;
    const [heartsEl, noteEl] = [el.children[1], el.children[2]];
    let key, note = '', cls = '';
    if (seat.out) {
      key = 'out';
      heartsEl.innerHTML = '💀';
      note = 'You\'re out — but now you can see every hand!';
      cls = 'out';
    } else if (seat.joining) {
      key = 'join' + t.joinLives;
      heartsEl.innerHTML = hearts(t.joinLives, t.joinLives);
      note = 'Dealt in next hand';
      cls = 'joining';
    } else {
      key = 'l' + seat.lives;
      heartsEl.innerHTML = seat.lives > 0 ? hearts(seat.lives, t.lives) : hearts(0, t.lives);
      if (seat.lives === 1) {
        note = 'Last heart — lose it and you\'re out!';
        cls = 'last';
      }
    }
    noteEl.textContent = note;
    noteEl.classList.toggle('hidden', !note);
    el.className = 'hud-lives' + (cls ? ' ' + cls : '');
    if (this._livesSeen != null && seat.lives < this._livesSeen && !seat.joining) {
      void el.offsetWidth;
      el.classList.add('hurt'); // shake + flash when you lose a life
      setTimeout(() => el.classList.remove('hurt'), 1200);
    }
    this._livesSeen = seat.joining ? null : seat.lives;
    this._livesKey = key;
  }

  /** Once you're out: every hand still in play, with its score (the lowest is in trouble). */
  renderPeek(t) {
    this.peekEl.classList.toggle('hidden', !t.peek);
    if (!t.peek) return;
    const scored = t.peek.map((p) => ({ ...p, e: bestHand(p.hand, t.trips) }));
    const low = Math.min(...scored.map((p) => p.e.total));
    const html = scored.map((p) => {
      const cards = p.hand.map((id) => `<span class="card-chip ${isRed(cardSuit(id)) ? 'red' : 'blk'}${p.e.trips || cardSuit(id) === p.e.suit ? '' : ' off'}">${cardLabel(id)}</span>`).join('');
      const cls = (p.slot === t.turn ? ' turn' : '') + (p.e.total === low ? ' low' : '');
      return `<div class="peek-row${cls}"><span class="peek-name">${esc(playerName(p.slot))}</span><span class="peek-cards">${cards}</span><b class="peek-total">${fmtScore(p.e.total)}</b></div>`;
    }).join('');
    if (html !== this._peekHtml) this.peekBody.innerHTML = this._peekHtml = html;
  }

  tick() {
    const t = state.table;
    if (!t || t.phase !== 'turn') return;
    const grace = graceLeft(t.turn);
    if (grace != null) {
      // the turn is on hold for a disconnected player: show their reconnect window instead
      if (grace !== this._grace) {
        this._grace = grace;
        this.render();
      }
      this.timer.firstChild.style.transform = `scaleX(${(grace / RECONNECT_GRACE).toFixed(3)})`;
      this.timer.classList.add('low');
      return null;
    }
    if (this._grace != null) {
      this._grace = null;
      this.render();
    }
    const left = Math.max(0, t.turnLeft - turnElapsed());
    const frac = t.turnMax ? left / t.turnMax : 0;
    this.timer.firstChild.style.transform = `scaleX(${frac.toFixed(3)})`;
    this.timer.classList.toggle('low', frac < 0.3);
    return left;
  }

  feed(html) {
    const e = h('div.feed-item', { html });
    this.feedEl.prepend(e);
    this.feedItems.unshift(e);
    while (this.feedItems.length > 6) this.feedItems.pop().remove();
    setTimeout(() => e.classList.add('old'), 9000);
  }

  banner(html, cls = '', dur = 1.8) {
    const b = this.bannerEl;
    b.innerHTML = html;
    b.className = 'banner ' + cls;
    void b.offsetWidth;
    b.classList.add('show');
    clearTimeout(this._bt);
    this._bt = setTimeout(() => b.classList.add('hidden'), dur * 1000);
  }
}
