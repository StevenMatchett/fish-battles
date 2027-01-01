// Everything the campaign tells you: where to go and what to do there, voices on the field telephone, and papers to read.
import { MAP } from '@shared/map.js';
import { CAST, LINES, NOTES } from '@shared/story.js';
import { DROWNED, STORY } from '@shared/constants.js';
import { h } from './dom.js';
import { binds } from './keys.js';
import { touch } from './touch.js';
import { icon } from './icons.js';
import { audible, cueVoices, hush, sfx, speak } from '../audio.js';
import { state } from '../state.js';

const WORK = { // what the thing is, what F says, and what the crew has to do meanwhile
  winch: ['the winch', 'Lower the bridge', 'Stay by the winch until the bridge is down'],
  exchange: ['the exchange', 'Switch the exchange on', 'Hold the school while the line warms up'],
  rope: ['the bell rope', 'Ring the bell', 'Hold the church while the bell rings'],
  pump: ['the great pump', 'Start the pump', 'Hold the pump house until it runs by itself'],
  wheel: ['the wheel', 'Turn the wheel', 'Hold the crest while the gate comes down'],
};
const READ = 1.9; // metres
const secs = (text) => 1.7 + text.length * 0.052; // how long a line stays up when nobody speaks it
const idsOf = (id) => LINES[id].map((_, i) => `${id}.${i}`);

export class Story {
  constructor(hud) {
    this.hud = hud;
    this.goal = h('div.goal.hidden', { role: 'status' });
    this.voice = h('div.voice', { 'aria-live': 'polite' });
    this.paper = h('div.paper.hidden');
    this.point = h('div.mark.aim-at.hidden', {}, h('span.point'), h('b'), h('small', {}, h('i')));
    hud.el.append(this.goal, this.voice, this.paper);
    hud.marksBox.after(this.point);
    this.queue = []; this.left = 0; this.gap = 0; this.key = '';
  }
  reset() { hush(); this.reading = false; this.cued = -1; this.wait = 25; this.queue.length = 0; this.left = 0; this.gap = 0; this.key = ''; this.voice.className = 'voice'; this.read(null); this.goal.classList.add('hidden'); this.point.classList.add('hidden'); this.seen = new Set(); }

  /** Play a line from shared/story.js. Newer news cuts off what is still waiting, never what is being said. */
  say(id) {
    const lines = LINES[id]; if (!lines) return;
    if (/\.(won|keeper|last)$|^retry$/.test(id)) this.queue.length = 0;
    const said = lines.map((l, i) => ({ ...l, id: `${id}.${i}` }));
    if (id in DROWNED) this.queue.unshift(...said); else this.queue.push(...said); // how to deal with the new one can't wait its turn
  }
  read(i, away = false) {
    if (i == null && this.reading && !away) { hush(); this.reading = false; } // put down: enough. Walked off with it still in mind: hear it out
    this.open = i;
    this.paper.classList.toggle('hidden', i == null);
    if (i == null) return;
    this.seen?.add(i); sfx('paper');
    const n = NOTES[i];
    if (this.left <= 0 && !this.queue.length) this.reading = speak(`note.${i}`) > 0; // never over a voice on the line
    this.paper.replaceChildren(h('h3', {}, n.title), h('p', {}, n.text), h('small', {}, touch.on ? 'Tap the button to put it down' : `${binds.label('use')} to put it down`));
  }

  /** What F would do here: { work } at the device, { note } by a paper. b: my body. */
  use(b) {
    const c = state.snap?.c; if (!c) return null;
    const [at, phase, , , , , wheel] = c, s = MAP.STAGES?.[at], d = s && (s.devices?.[wheel] || s.device), last = wheel === 2 && at === 4;
    if (d && phase === 0 && Math.hypot(d.x - b.x, d.z - b.z) < STORY.useRange && Math.abs(d.y - b.y) < 1.5) return { work: true, text: last ? 'Turn the last wheel' : WORK[d.kind][1] };
    let best = READ, got = null;
    NOTES.forEach(({ at: [x, y, z], title }, i) => { const q = Math.hypot(x - b.x, z - b.z); if (q < best && y - b.y > -0.5 && y - b.y < 2) { best = q; got = { note: i, text: this.open === i ? 'Put it down' : `Read: ${title[0].toLowerCase()}${title.slice(1)}` }; } });
    if (this.open != null && got?.note !== this.open) this.read(null, true); // walked away
    return got;
  }

  /** place: as in Hud.placeMarks. */
  frame(dt, b, place, W, H) {
    // the telephone. The very first words wait for the click that turns the sound on, within reason
    const now = performance.now(), gone = Math.min(1, (now - (this.at ?? now)) / 1000); this.at = now; // by the clock, as the recordings are, however slow the frames
    if (this.wait > 0) this.wait = audible() ? 0 : this.wait - gone;
    else if (this.left > 0) { if ((this.left -= gone) <= 0) { this.voice.classList.remove('on'); this.gap = 0.35; } } else if ((this.gap -= gone) <= 0 && this.queue.length) {
      const l = this.queue.shift(), who = CAST[l.who];
      this.reading = false;
      this.left = Math.max(speak(l.id) || secs(l.text), 1.5);
      this.voice.replaceChildren(who.name ? h('b', {}, who.name) : '', h('span', {}, l.text)); this.voice.className = `voice on ${l.who}`;
      if (l.who !== 'tale') sfx(l.who === 'odile' ? 'line' : 'call');
    }
    const c = state.snap?.c;
    this.goal.classList.toggle('hidden', !c);
    if (!c) return;
    const [at, phase, work, inside, , tries, wheel, keeper] = c, s = MAP.STAGES?.[at]; if (!s) return;
    if (this.cued !== at) { // have this holdout's words ready
      this.cued = at;
      for (const id in LINES) if (id.startsWith(`${s.key}.`) || (at === 0 && !id.includes('.'))) cueVoices(idsOf(id));
      if (at === 4) cueVoices(['end.won', 'end.lost']);
    }
    const d = s.devices?.[wheel] || s.device, [thing, , hold] = WORK[d.kind], far = Math.hypot(d.x - b.x, d.z - b.z);
    const what = phase === 3 ? 'It is done' : phase === 2 ? 'Bring down the Keeper' : phase === 1 ? (inside === 0 ? (at === 4 ? 'Get back to the crest or lose it' : `Get back inside ${s.name.toLowerCase()} or lose it`) : inside === 2 ? 'Too many of them inside: clear them out' : hold)
      : at === 4 && wheel ? `Get to the ${wheel === 1 ? 'second' : 'last'} wheel` : far > 22 ? `Make for ${s.name.toLowerCase()}` : `Find ${thing}`;
    const key = `${at}|${phase}|${what}|${tries}|${wheel}`;
    if (key !== this.key) {
      this.key = key;
      const steps = MAP.STAGES.map((q, i) => h(`i${i < at || phase === 3 ? '.done' : i === at ? '.now' : ''}`));
      this.fill = h('b'); this.pct = h('span.pct');
      this.goal.replaceChildren(h('div.way', { 'aria-hidden': 'true' }, steps), h('div.where', {}, h('b', {}, s.name), s.devices ? h('span', {}, `${wheel + 1} of 3`) : null, h('span.tries', { 'aria-label': `${tries} tries left` }, Array.from({ length: tries }, () => icon('revive')))),
        h('p', {}, what), phase === 1 || phase === 2 ? h(`div.work${phase === 2 ? '.keeper' : ''}`, {}, this.fill) : '');
    }
    this.goal.classList.toggle('warn', phase === 1 && inside !== 1);
    if (phase === 1) this.fill.style.width = `${work * 100}%`; else if (phase === 2 && keeper >= 0) this.fill.style.width = `${keeper * 100}%`;
    // a marker over the place you are wanted
    const show = phase < 2 && !this.hud.el.classList.contains('film') && !(phase === 1 && inside);
    this.point.classList.toggle('hidden', !show);
    if (!show) return;
    let { x, y, behind, d: dist } = place(d.x, d.y + 2, d.z);
    if (behind) { x = -x; y = -Math.abs(y); }
    const l = Math.hypot(x / 0.8, y / 0.6), out = behind || l > 1; if (out) { const f = 1 / (l || 1); x *= f; y *= f; }
    this.point.classList.toggle('out', out); if (out) this.point.style.setProperty('--turn', `${Math.atan2(x * W, y * H)}rad`);
    const m = `${Math.round(dist)} m`; if (this.said !== m + s.name) { this.said = m + s.name; this.point.children[1].textContent = s.name; this.point.querySelector('i').textContent = m; }
    this.point.style.opacity = dist < 3 ? 0 : dist < 8 ? 0.55 : 0.9;
    this.point.style.transform = `translate(-50%,-50%) translate(${((x * 0.5 + 0.5) * W).toFixed(1)}px,${((-y * 0.5 + 0.5) * H).toFixed(1)}px)`;
  }
}
