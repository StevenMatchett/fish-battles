// Avatar catalog: every customization option, shared by the client (picker + renderer),
// the server (validation) and blender/check_models.py (every key must have a model).
// Model naming in the GLBs: head_<species>, body_<outfit>, hat_<key>, hair_<key>,
// glasses_<key>, facial_<key>, mouth_<key>, neck_<key>. 'none' never has a model.

export const SPECIES = [
  { key: 'human', name: 'Human', skin: 1, skin2: 0 },
  { key: 'cat', name: 'Cat', skin: 10, skin2: 6 },
  { key: 'dog', name: 'Dog', skin: 11, skin2: 6 },
  { key: 'bear', name: 'Bear', skin: 12, skin2: 11 },
  { key: 'fox', name: 'Fox', skin: 10, skin2: 6 },
  { key: 'bunny', name: 'Bunny', skin: 7, skin2: 15 },
  { key: 'frog', name: 'Frog', skin: 14, skin2: 13 },
  { key: 'pig', name: 'Pig', skin: 15, skin2: 15 },
  { key: 'panda', name: 'Panda', skin: 6, skin2: 9 },
  { key: 'raccoon', name: 'Raccoon', skin: 8, skin2: 9 },
  { key: 'owl', name: 'Owl', skin: 11, skin2: 13 },
  { key: 'monkey', name: 'Monkey', skin: 12, skin2: 2 },
  { key: 'lion', name: 'Lion', skin: 13, skin2: 11 },
  { key: 'mouse', name: 'Mouse', skin: 7, skin2: 15 },
];

// Skin / fur colors (also used for the secondary "markings" color).
export const SKIN = [
  '#fbe0c8', '#f1c19c', '#d9a07a', '#b57650', '#8a5636', '#5a3622',
  '#fbfaf5', '#d9d6cf', '#8e8e94', '#36363d', '#ec8e3c', '#b9773f',
  '#7a4e2d', '#f0c862', '#79c25e', '#f5a9b8', '#7fb3e6', '#b48be0',
];

export const CLOTH = [
  '#e04848', '#f08a35', '#f5cd3c', '#9ad04a', '#2f9e5a', '#1fa3a0', '#45c3ee', '#3a6fd8',
  '#253a6e', '#7a4fc7', '#d94ab5', '#f59ac0', '#f6f4ee', '#b9bcc4', '#4a4d57', '#1f2026',
  '#7b4a2a', '#d6b37e', '#7d2335', '#6b7a35',
];

export const HAIR = [
  '#1c1715', '#3d2618', '#6b4226', '#9a3d22', '#d4622a', '#e8c46a', '#f3ecd2', '#9a9a9a',
  '#ffffff', '#f27bb5', '#4f8df0', '#4fc76a', '#9b5de5',
];

export const EYES = ['#5b3a1e', '#2a1a10', '#3f6fb5', '#4d8c57', '#7c8a94', '#b08a3c', '#7a4fc7', '#c0392b'];

export const OUTFITS = [
  { key: 'tee', name: 'T-shirt' },
  { key: 'hoodie', name: 'Hoodie' },
  { key: 'vest', name: 'Vest' },
  { key: 'suit', name: 'Suit' },
  { key: 'hawaiian', name: 'Hawaiian' },
  { key: 'overalls', name: 'Overalls' },
  { key: 'sweater', name: 'Sweater' },
  { key: 'tank', name: 'Tank top' },
  { key: 'jersey', name: 'Jersey' },
];

export const HATS = [
  ['none', 'No hat'], ['visor', 'Dealer visor'], ['cowboy', 'Cowboy'], ['tophat', 'Top hat'], ['fedora', 'Fedora'],
  ['cap', 'Ball cap'], ['capback', 'Backwards cap'], ['beanie', 'Beanie'], ['bowler', 'Bowler'], ['crown', 'Crown'],
  ['wizard', 'Wizard'], ['tricorn', 'Pirate'], ['viking', 'Viking'], ['chef', 'Chef'], ['party', 'Party'],
  ['propeller', 'Propeller'], ['sombrero', 'Sombrero'], ['beret', 'Beret'], ['flowers', 'Flower crown'],
  ['santa', 'Santa'], ['hardhat', 'Hard hat'], ['gradcap', 'Grad cap'], ['fez', 'Fez'], ['bucket', 'Bucket hat'],
  ['halo', 'Halo'], ['antlers', 'Antlers'], ['headphones', 'Headphones'], ['witch', 'Witch'], ['tiara', 'Tiara'],
  ['straw', 'Straw hat'], ['newsboy', 'Newsboy'], ['deerstalker', 'Detective'], ['mushroom', 'Mushroom'],
  ['headband', 'Sweatband'], ['catears', 'Cat ears'], ['unicorn', 'Unicorn horn'],
].map(([key, name]) => ({ key, name }));

export const HAIRS = [
  ['none', 'Bald'], ['short', 'Short'], ['buzz', 'Buzz'], ['long', 'Long'], ['ponytail', 'Ponytail'], ['bun', 'Bun'],
  ['afro', 'Afro'], ['mohawk', 'Mohawk'], ['curly', 'Curly'], ['spiky', 'Spiky'], ['pigtails', 'Pigtails'],
  ['bob', 'Bob'], ['pompadour', 'Pompadour'],
].map(([key, name]) => ({ key, name }));

export const GLASSES = [
  ['none', 'None'], ['round', 'Round'], ['nerd', 'Thick frames'], ['sunglasses', 'Sunglasses'],
  ['aviators', 'Aviators'], ['heart', 'Hearts'], ['star', 'Stars'], ['monocle', 'Monocle'],
  ['eyepatch', 'Eye patch'], ['3d', '3D glasses'], ['goggles', 'Goggles'],
].map(([key, name]) => ({ key, name }));

export const FACIAL = [
  ['none', 'None'], ['mustache', 'Mustache'], ['handlebar', 'Handlebar'], ['pencil', 'Pencil'],
  ['goatee', 'Goatee'], ['beard', 'Beard'], ['fullbeard', 'Big beard'], ['soulpatch', 'Soul patch'],
].map(([key, name]) => ({ key, name }));

export const MOUTHS = [
  ['none', 'None'], ['toothpick', 'Toothpick'], ['lollipop', 'Lollipop'], ['rose', 'Rose'],
  ['pipe', 'Pipe'], ['bubblegum', 'Bubble gum'],
].map(([key, name]) => ({ key, name }));

export const NECKS = [
  ['none', 'None'], ['bowtie', 'Bow tie'], ['tie', 'Tie'], ['scarf', 'Scarf'], ['chain', 'Gold chain'],
  ['bandana', 'Bandana'], ['medal', 'Medal'], ['lei', 'Lei'], ['collar', 'Collar'], ['pearls', 'Pearls'],
].map(([key, name]) => ({ key, name }));

/**
 * Avatar fields. `opts` = list of {key,name} (value is the key) or a palette (value is an index).
 * `models` = model name prefix for option lists.
 */
export const AVATAR_FIELDS = {
  species: { opts: SPECIES, models: 'head' },
  skin: { palette: SKIN },
  skin2: { palette: SKIN },
  eye: { palette: EYES },
  outfit: { opts: OUTFITS, models: 'body' },
  shirt: { palette: CLOTH },
  trim: { palette: CLOTH },
  pants: { palette: CLOTH },
  hat: { opts: HATS, models: 'hat' },
  hatColor: { palette: CLOTH },
  hair: { opts: HAIRS, models: 'hair' },
  hairColor: { palette: HAIR },
  glasses: { opts: GLASSES, models: 'glasses' },
  facial: { opts: FACIAL, models: 'facial' },
  mouth: { opts: MOUTHS, models: 'mouth' },
  neck: { opts: NECKS, models: 'neck' },
  neckColor: { palette: CLOTH },
};

export const DEFAULT_AVATAR = {
  species: 'human', skin: 1, skin2: 0, eye: 0, outfit: 'vest', shirt: 7, trim: 12, pants: 15,
  hat: 'visor', hatColor: 4, hair: 'short', hairColor: 1, glasses: 'none', facial: 'none',
  mouth: 'none', neck: 'bowtie', neckColor: 0,
};

const randInt = (n, r) => Math.floor(r() * n);

/** Validates/repairs an untrusted avatar object (server + client prefs). */
export function sanitizeAvatar(a) {
  const out = { ...DEFAULT_AVATAR };
  if (!a || typeof a !== 'object') return out;
  for (const [k, f] of Object.entries(AVATAR_FIELDS)) {
    const v = a[k];
    if (f.opts) {
      if (typeof v === 'string' && f.opts.some((o) => o.key === v)) out[k] = v;
    } else if (Number.isInteger(v) && v >= 0 && v < f.palette.length) out[k] = v;
  }
  return out;
}

/** A fun random look (bots, the 🎲 button). r = rng returning [0,1). */
export function randomAvatar(r = Math.random) {
  const one = (list, pNone = 0) => (r() < pNone ? 'none' : list[1 + randInt(list.length - 1, r)].key);
  const sp = SPECIES[randInt(SPECIES.length, r)];
  const furry = sp.key !== 'human';
  return {
    species: sp.key,
    skin: furry && r() < 0.7 ? sp.skin : randInt(SKIN.length, r),
    skin2: furry && r() < 0.7 ? sp.skin2 : randInt(SKIN.length, r),
    eye: randInt(EYES.length, r),
    outfit: OUTFITS[randInt(OUTFITS.length, r)].key,
    shirt: randInt(CLOTH.length, r),
    trim: randInt(CLOTH.length, r),
    pants: randInt(CLOTH.length, r),
    hat: one(HATS, 0.12),
    hatColor: randInt(CLOTH.length, r),
    hair: sp.key === 'human' ? one(HAIRS, 0.1) : one(HAIRS, 0.8),
    hairColor: randInt(HAIR.length, r),
    glasses: one(GLASSES, 0.6),
    facial: one(FACIAL, furry ? 0.85 : 0.6),
    mouth: one(MOUTHS, 0.75),
    neck: one(NECKS, 0.4),
    neckColor: randInt(CLOTH.length, r),
  };
}

/** Every model name the client may request (check_models.py mirrors this list via --list). */
export function allAvatarModels() {
  const names = [];
  for (const f of Object.values(AVATAR_FIELDS)) {
    if (!f.models) continue;
    for (const o of f.opts) if (o.key !== 'none') names.push(`${f.models}_${o.key}`);
  }
  return names;
}
