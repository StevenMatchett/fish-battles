// Feeds the loading screen that index.html draws. Imported by menu.js, so it runs before any scene
// module starts fetching; the first real menu replaces the screen.
import { DefaultLoadingManager as loads } from 'three';

const el = document.querySelector('.loading');
if (el) {
  const note = el.querySelector('.loading-note'), track = el.querySelector('[role=progressbar]');
  let best = 0; // the total grows as models ask for their textures; never slide backwards
  const show = (n, total) => {
    best = Math.max(best, total ? n / total : 0);
    el.style.setProperty('--done', best.toFixed(3));
    track.setAttribute('aria-valuenow', String(Math.round(best * 100)));
    note.textContent = n < total ? `Unpacking ${n} of ${total}` : 'Setting out the town';
  };
  note.textContent = 'Unpacking';
  loads.onProgress = (_, n, total) => show(n, total);
}
