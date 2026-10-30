// Sound control (every screen): a 🔊 button that opens music / effects volume sliders,
// mute and "next song".
import { h } from './dom.js';
import { on } from '../state.js';
import { getVolume, setVolume, isMuted, setMuted, sfx } from '../audio.js';
import { nextSong, currentSong } from '../music.js';

export class SoundControl {
  constructor(parent) {
    this.btn = h('button.icon-btn.sound-btn', { title: 'Sound & music (M to mute)', onclick: (e) => { e.stopPropagation(); this.toggle(); } });
    const slider = (kind, label, icon) => {
      const val = h('span.snd-val');
      const input = h('input.snd-range', { type: 'range', min: 0, max: 100, step: 1, value: Math.round(getVolume(kind) * 100) });
      input.addEventListener('input', () => {
        setVolume(kind, Number(input.value) / 100);
        if (isMuted() && Number(input.value) > 0) setMuted(false);
        this.render();
      });
      if (kind === 'sfx') input.addEventListener('change', () => sfx('chip'));
      const row = h('label.snd-row', {}, h('span.snd-ico', {}, icon), h('span.snd-lbl', {}, label), input, val);
      row._input = input;
      row._val = val;
      row._kind = kind;
      return row;
    };
    this.rows = [slider('music', 'Music', '🎵'), slider('sfx', 'Effects', '🔔')];
    this.muteBtn = h('button.btn.ghost.small', { onclick: () => { setMuted(!isMuted()); this.render(); } });
    this.song = h('span.snd-song');
    this.panel = h('div.panel.snd-panel.hidden', { onclick: (e) => e.stopPropagation() },
      h('div.snd-title', {}, '🎶 Sound'),
      ...this.rows,
      h('div.snd-now', {}, h('span', {}, 'Now playing'), this.song, h('button.btn.ghost.small', { title: 'Next song', onclick: () => nextSong() }, '⏭ Next')),
      this.muteBtn);
    this.el = h('div.sound', {}, this.btn, this.panel);
    parent.appendChild(this.el);
    document.addEventListener('click', () => this.panel.classList.add('hidden'));
    on('audio:muted', () => this.render());
    on('music:song', () => this.render());
    this.render();
  }

  toggle() {
    this.panel.classList.toggle('hidden');
    this.render();
  }

  render() {
    const muted = isMuted();
    const silent = muted || (getVolume('music') === 0 && getVolume('sfx') === 0);
    this.btn.textContent = silent ? '🔇' : getVolume('music') + getVolume('sfx') < 0.6 ? '🔉' : '🔊';
    for (const r of this.rows) {
      const v = Math.round(getVolume(r._kind) * 100);
      r._input.value = v;
      r._val.textContent = `${v}%`;
      r.classList.toggle('dim', muted);
    }
    this.muteBtn.textContent = muted ? '🔊 Unmute' : '🔇 Mute everything';
    this.song.textContent = `♪ ${currentSong().name}`;
  }
}
