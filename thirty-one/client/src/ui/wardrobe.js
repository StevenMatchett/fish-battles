// The wardrobe: every avatar option, grouped in tabs, with live 3D thumbnails.
import { h } from './dom.js';
import { SPECIES, SKIN, EYES, CLOTH, HAIR, OUTFITS, HATS, HAIRS, GLASSES, FACIAL, MOUTHS, NECKS, sanitizeAvatar, randomAvatar } from '@shared/avatar.js';
import { iconFor } from '../scene/icons.js';
import { sfx } from '../audio.js';

const SPECIES_EMOJI = { human: '🧑', cat: '🐱', dog: '🐶', bear: '🐻', fox: '🦊', bunny: '🐰', frog: '🐸', pig: '🐷', panda: '🐼', raccoon: '🦝', owl: '🦉', monkey: '🐵', lion: '🦁', mouse: '🐭' };

const TABS = [
  { key: 'body', label: '🐾 Body', sections: [
    { field: 'species', title: 'Who are you?', opts: SPECIES, icon: 'species' },
    { field: 'skin', title: 'Skin / fur', palette: SKIN },
    { field: 'skin2', title: 'Markings', palette: SKIN, hint: 'muzzle, ears, spots, mane' },
    { field: 'eye', title: 'Eyes', palette: EYES },
  ] },
  { key: 'outfit', label: '👕 Outfit', sections: [
    { field: 'outfit', title: 'Outfit', opts: OUTFITS, icon: 'outfit' },
    { field: 'shirt', title: 'Main color', palette: CLOTH },
    { field: 'trim', title: 'Accent color', palette: CLOTH },
    { field: 'pants', title: 'Pants', palette: CLOTH },
  ] },
  { key: 'hat', label: '🎩 Hats', sections: [
    { field: 'hat', title: `Hat (${HATS.length - 1} to choose from!)`, opts: HATS, icon: 'hat' },
    { field: 'hatColor', title: 'Hat color', palette: CLOTH },
  ] },
  { key: 'hair', label: '💇 Hair', sections: [
    { field: 'hair', title: 'Hairdo', opts: HAIRS, icon: 'hair' },
    { field: 'hairColor', title: 'Hair color', palette: HAIR, hint: 'also brows, beards & mustaches' },
  ] },
  { key: 'face', label: '🕶️ Face', sections: [
    { field: 'glasses', title: 'Eyewear', opts: GLASSES, icon: 'glasses' },
    { field: 'facial', title: 'Facial hair', opts: FACIAL, icon: 'facial' },
    { field: 'mouth', title: 'In your mouth', opts: MOUTHS, icon: 'mouth' },
  ] },
  { key: 'extras', label: '🎀 Neck', sections: [
    { field: 'neck', title: 'Neckwear', opts: NECKS, icon: 'neck' },
    { field: 'neckColor', title: 'Neckwear color', palette: CLOTH },
  ] },
];

/** Colors that change how a thumbnail looks. */
function colorKey(kind, a) {
  switch (kind) {
    case 'species': return '';
    case 'outfit': return `${a.shirt}.${a.trim}.${a.pants}.${a.skin}`;
    case 'hat': return `${a.hatColor}`;
    case 'hair': case 'facial': return `${a.species}.${a.skin}.${a.skin2}.${a.hairColor}`;
    case 'glasses': case 'mouth': return `${a.species}.${a.skin}.${a.skin2}`;
    case 'neck': return `${a.neckColor}`;
    default: return '';
  }
}

export class Wardrobe {
  constructor({ onChange }) {
    this.onChange = onChange;
    this.look = sanitizeAvatar(null);
    this.tab = 'body';
    this.tabBtns = new Map();
    this.panes = new Map();
    this.controls = []; // {field, kind, buttons: Map(value -> btn)}
    const tabs = h('div.wd-tabs');
    for (const t of TABS) {
      const b = h('button.wd-tab', { onclick: () => this.showTab(t.key) }, t.label);
      this.tabBtns.set(t.key, b);
      tabs.appendChild(b);
      const pane = h('div.wd-pane');
      for (const s of t.sections) pane.appendChild(this._section(s));
      this.panes.set(t.key, pane);
    }
    this.el = h('div.wardrobe', {},
      h('div.wd-head', {}, tabs, h('button.btn.ghost.small.wd-dice', { onclick: () => this.randomize(), title: 'Random look' }, '🎲 Surprise me')),
      ...this.panes.values(),
    );
    this.showTab('body');
  }

  _section(s) {
    const wrap = h('div.wd-sec', {}, h('div.lbl', {}, s.title, s.hint ? h('span.lbl-hint', {}, ' — ' + s.hint) : null));
    const buttons = new Map();
    if (s.palette) {
      const row = h('div.swatches');
      s.palette.forEach((c, i) => {
        const b = h('button.swatch', { style: { background: c }, title: c, onclick: () => this.pick(s.field, i) });
        buttons.set(i, b);
        row.appendChild(b);
      });
      wrap.appendChild(row);
    } else {
      const grid = h('div.opt-grid' + (s.field === 'species' ? '.species' : ''));
      for (const o of s.opts) {
        const img = h('img.opt-img', { alt: '', draggable: false });
        const b = h('button.opt', { title: o.name, onclick: () => this.pick(s.field, o.key) },
          o.key === 'none' ? h('div.opt-none', {}, '🚫') : img,
          h('span.opt-name', {}, (s.field === 'species' ? SPECIES_EMOJI[o.key] + ' ' : '') + o.name));
        b._img = o.key === 'none' ? null : img;
        b._key = o.key;
        buttons.set(o.key, b);
        grid.appendChild(b);
      }
      wrap.appendChild(grid);
    }
    this.controls.push({ field: s.field, kind: s.icon || null, buttons });
    return wrap;
  }

  showTab(key) {
    this.tab = key;
    for (const [k, b] of this.tabBtns) b.classList.toggle('sel', k === key);
    for (const [k, p] of this.panes) p.classList.toggle('hidden', k !== key);
    this._refreshIcons();
  }

  pick(field, value) {
    const next = { ...this.look, [field]: value };
    if (field === 'species') {
      const sp = SPECIES.find((s) => s.key === value);
      next.skin = sp.skin;
      next.skin2 = sp.skin2;
    }
    sfx('click');
    this.set(next);
    this.onChange(this.look);
  }

  randomize() {
    sfx('flip');
    this.set(randomAvatar());
    this.onChange(this.look);
  }

  set(look) {
    this.look = sanitizeAvatar(look);
    for (const c of this.controls) for (const [v, b] of c.buttons) b.classList.toggle('sel', v === this.look[c.field]);
    this._refreshIcons();
  }

  _refreshIcons() {
    // Only the visible tab: thumbnails render on demand (cached per color combo).
    clearTimeout(this._iconTimer);
    const pane = this.panes.get(this.tab);
    const ctrls = this.controls.filter((c) => c.kind && pane.contains([...c.buttons.values()][0]));
    const jobs = [];
    for (const c of ctrls) for (const b of c.buttons.values()) if (b._img) jobs.push([c.kind, b]);
    const look = this.look;
    let blanks = 0;
    const step = () => {
      const t0 = performance.now();
      while (jobs.length && performance.now() - t0 < 12) {
        const [kind, b] = jobs.shift();
        const url = iconFor(kind, b._key, look, colorKey(kind, look));
        if (url && b._img.src !== url) b._img.src = url;
        b.classList.toggle('noimg', !url);
        if (!url) blanks++;
      }
      if (jobs.length) this._iconTimer = setTimeout(step, 0);
      else if (blanks) this._iconTimer = setTimeout(() => this._refreshIcons(), 500);
    };
    step();
  }
}
