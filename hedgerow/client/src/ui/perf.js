// The performance readout (F3, or the box in the pause menu): is it the picture, a freeze, or the connection?
import { h } from './dom.js';
import { settings, saveSettings, state } from '../state.js';

const el = h('div.perf', { hidden: true });
document.body.append(el);
window.addEventListener('keydown', (e) => { if (e.code !== 'F3') return; e.preventDefault(); if (!e.repeat) { settings.perf = !settings.perf; saveSettings(); } });

let times = [], work = 0, shown = 0;
/** ms: since the last frame; busy: how much of it our own code took. */
export function perf(now, ms, busy, quality, post) {
  if (el.hidden === !!settings.perf) el.hidden = !settings.perf;
  if (!settings.perf) { times = []; work = 0; return; }
  if (!document.hidden && ms < 5000) { times.push(ms); work += busy; }
  if (now - shown < 1000 || !times.length) return;
  shown = now;
  const all = times.reduce((a, b) => a + b, 0), n = times.length;
  el.textContent = [
    `${Math.round((n * 1000) / all)} fps on a ${quality.hz} Hz screen`,
    `slowest frame ${Math.round(Math.max(...times))} ms, game code ${(work / n).toFixed(1)} ms`,
    `ping ${state.ping ?? '-'} ms`,
    `${quality.setting} > ${quality.name}, ${post.w} x ${post.h}`,
    quality.gpu.replace(/^ANGLE \((.*)\)$/, '$1').slice(0, 60),
  ].join('\n');
  times = []; work = 0;
}
