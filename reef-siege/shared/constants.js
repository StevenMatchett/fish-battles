// Shared tuning for Reef Siege (first-person co-op tower defense). Imported by server and client.
// The server is authoritative; the client uses these for UI text, previews and range rings.
// Units: 1 = one map tile (about 2 m: a player's eyes are 0.8 tiles up). Times in seconds.

export const TICK_RATE = 20;
export const STATE_EVERY = 2; // ticks between 'state' messages (10/s)
export const MAX_PLAYERS = 12;
export const ROOM_CODE_LENGTH = 4;
export const NAME_MAX = 16;
export const RECONNECT_GRACE = 60;
export const FINAL_WAVE = 12;
export const BOSS_WAVES = [4, 8, 12];

export const FIRST_BUILD_TIME = 40; // build phase before wave 1
export const BUILD_TIME = 35; // between waves (draft + build); ends early once everyone is ready
export const START_PEARLS = 130; // per seat
export const SELL_REFUND = 0.7;
export const POS_HZ = 15; // player position updates sent per second

export const DIFFICULTY = {
  easy: { name: 'Easy', hp: 1.3, heart: 150, blurb: 'A relaxed swim. Good for a first game.' },
  normal: { name: 'Normal', hp: 1.9, heart: 100, blurb: 'The reef needs every guardian.' },
  hard: { name: 'Hard', hp: 2.2, heart: 70, blurb: 'Bring your best team. And snacks.' },
};
export const DEFAULT_OPTIONS = { difficulty: 'normal', map: 'shallows' };

export const EMOTES = ['👍', '😂', '😱', '🎉', '🙏', '🔥'];
export const EMOTE_COOLDOWN = 1.5;
export const BOT_NAMES = ['Barnacle Bot', 'Robo Ray', 'Cyborg Cod', 'Mecha Minnow', 'Circuit Clam', 'Bolt the Blenny', 'Turbo Trout', 'Unit Urchin', 'Data Dory', 'Chip Shrimp', 'Gizmo Grouper'];

// ---------------------------------------------------------------------------------
// Roles. Index goes over the wire. One seat per role; joiners past the 6th double up as a
// co-pilot on an existing seat (shared pearls, towers, power-ups and ability cooldown).
export const ROLE = { BUILDER: 0, STRIKER: 1, STINGER: 2, BANKER: 3, MEDIC: 4, CAPTAIN: 5 };
export const ROLES = [
  {
    key: 'builder', name: 'Builder', critter: 'Hermit Crab', icon: '🦀', color: '#ff8c1a',
    blurb: 'Cheap towers, path traps, and a wall to stall the horde.',
    passive: 'Your towers cost 15% less, and you can upgrade any teammate\'s tower.',
    towers: ['popper', 'urchin'],
    weapon: { key: 'nail', name: 'Nail Gun', icon: '🔩', dmg: 3, cd: 0.15, range: 14, spread: 0.012, desc: 'Fast and steady.' },
    ability: { key: 'wall', name: 'Rock Wall', icon: '🪨', cd: 25, target: 'path', desc: 'Drop a boulder on the path where you aim. Enemies stop and chew through it.' },
  },
  {
    key: 'striker', name: 'Striker', critter: 'Swordfish', icon: '🗡️', color: '#ff4d6d',
    blurb: 'Big damage: snipers for bosses, cannons for crowds.',
    passive: 'Harpoons ignore armor.',
    towers: ['harpoon', 'cannon'],
    weapon: { key: 'harpoon', name: 'Harpoon Rifle', icon: '🎯', dmg: 18, cd: 0.9, range: 30, pierce: 2, desc: 'Slow, huge hits that go through two enemies.' },
    ability: { key: 'charge', name: 'Depth Charge', icon: '💣', cd: 18, target: 'point', radius: 1.7, desc: 'A huge explosion where you aim (after a 1 second fuse).' },
  },
  {
    key: 'stinger', name: 'Stinger', critter: 'Jellyfish', icon: '🪼', color: '#b07cff',
    blurb: 'Slows and zaps. Makes everyone else\'s towers better.',
    passive: 'Slowed enemies take 10% more damage from your towers.',
    towers: ['bubble', 'zap'],
    weapon: { key: 'zapper', name: 'Zap Pistol', icon: '⚡', dmg: 6, cd: 0.33, range: 10, chain: 2, desc: 'Lightning that jumps to two more enemies.' },
    ability: { key: 'whirl', name: 'Whirlpool', icon: '🌀', cd: 22, target: 'point', radius: 2.3, desc: 'Freeze every enemy in a big circle where you aim for 3 seconds.' },
  },
  {
    key: 'banker', name: 'Banker', critter: 'Octopus', icon: '🐙', color: '#ffd23f',
    blurb: 'Grows the team\'s pearls and marks enemies for bonus damage.',
    passive: 'Oysters pay every teammate at the end of each wave.',
    towers: ['oyster', 'ink'],
    weapon: { key: 'inker', name: 'Ink Blaster', icon: '🖋️', dmg: 4, cd: 0.25, range: 14, mark: 0.2, desc: 'Inked enemies take 20% more damage from everyone.' },
    ability: { key: 'payday', name: 'Payday', icon: '💰', cd: 75, target: 'none', desc: 'Every teammate gets bonus pearls right now (more in later waves).' },
  },
  {
    key: 'medic', name: 'Medic', critter: 'Sea Turtle', icon: '🐢', color: '#3ddc97',
    blurb: 'Keeps the Coral Heart and the towers alive.',
    passive: 'Teammates near you heal over time. Healing Kelp heals the Heart after every wave.',
    towers: ['kelp', 'anemone'],
    weapon: { key: 'spore', name: 'Spore Popper', icon: '🌱', dmg: 5, cd: 0.3, range: 12, desc: 'Steady shots. You heal teammates near you.' },
    ability: { key: 'mend', name: 'Tidal Mend', icon: '💚', cd: 40, target: 'none', desc: 'Heal the Coral Heart and every teammate, and fully repair every tower.' },
  },
  {
    key: 'captain', name: 'Captain', critter: 'Pufferfish', icon: '🐡', color: '#2ec4f1',
    blurb: 'Buffs nearby towers and shoves enemies back down the path.',
    passive: 'Conch Horns boost every tower nearby — anyone\'s.',
    towers: ['conch', 'puffer'],
    weapon: { key: 'shotgun', name: 'Puffer Blaster', icon: '💥', dmg: 3.2, cd: 0.8, range: 8, pellets: 6, spread: 0.07, knock: 0.25, desc: 'Close-range spread that shoves enemies back.' },
    ability: { key: 'rally', name: 'Battle Cry', icon: '📯', cd: 30, target: 'none', desc: 'Every tower on the map attacks 60% faster for 8 seconds.' },
  },
];
export const NUM_ROLES = ROLES.length;

// ---------------------------------------------------------------------------------
// Players (first person). Weapon damage is in "base enemy HP" units and grows with the wave
// exactly like enemy HP does (weaponScale), so a Grumpy Grouper takes about the same number of
// hits on wave 12 as on wave 1. Enemies that pass right by a player bite them (ENEMIES[].bite).
export const PLAYER = {
  hp: 100, speed: 3.4, sprint: 1.45, eye: 0.8, radius: 0.3, respawn: 6, reach: 6, // reach: build distance
  regen: 3, regenDelay: 4, // hp/s once you've gone regenDelay s without being bitten
  medicAura: { range: 3, hps: 6 },
};
export const BOT_ACCURACY = 0.6;
export const BUILDER_DISCOUNT = 0.15;
export const STINGER_SLOW_BONUS = 0.1;

// ---------------------------------------------------------------------------------
// Towers. kind:
//   shot   - hits one enemy (target: first | strong)
//   splash - hits one enemy + everything within `splash`
//   chain  - jumps between `chains` enemies
//   aura   - hits every enemy in range (bubble also slows)
//   knock  - hits one enemy and pushes it back along the path
//   income - pays every seat `income` pearls when a wave is cleared
//   support- repairs towers in range, heals the Heart `heartHeal` after each wave
//   buff   - towers in range deal +`buff` damage
// Per level arrays are [L1, L2, L3]. Upgrades cost `up` (L1->L2, L2->L3).
export const LEVELS = 3;
export const LEVEL_DMG = [1, 1.6, 2.4];
export const LEVEL_RANGE = [0, 0.35, 0.7];
export const LEVEL_RATE = [1, 1.1, 1.25]; // attack speed
export const TOWER_HP = [100, 140, 190];

export const TOWERS = {
  popper: { role: 0, name: 'Pebble Popper', icon: '🪨', kind: 'shot', cost: 40, up: [35, 60], range: 2.6, dmg: 9, cd: 0.55, target: 'first', blurb: 'Cheap and cheerful. Pops pebbles at the leader.' },
  urchin: { role: 0, name: 'Urchin Spikes', icon: '🦔', kind: 'aura', cost: 30, up: [30, 50], range: 0.75, dmg: 9, cd: 0.5, onPath: true, untargetable: true, blurb: 'Goes ON the path. Spikes everything that walks over it.' },
  harpoon: { role: 1, name: 'Harpoon Spire', icon: '🎯', kind: 'shot', cost: 70, up: [60, 100], range: 4.6, dmg: 44, cd: 1.6, target: 'strong', pierceArmor: true, blurb: 'Long range sniper. Picks on the biggest enemy.' },
  cannon: { role: 1, name: 'Clam Cannon', icon: '💥', kind: 'splash', cost: 80, up: [65, 110], range: 2.8, dmg: 20, cd: 1.3, splash: [1.0, 1.15, 1.3], target: 'first', blurb: 'Lobs shells that splash a whole group.' },
  bubble: { role: 2, name: 'Bubble Net', icon: '🫧', kind: 'aura', cost: 50, up: [40, 70], range: 2.0, dmg: 2, cd: 0.5, slow: [0.35, 0.45, 0.55], blurb: 'Slows every enemy nearby.' },
  zap: { role: 2, name: 'Zap Jelly', icon: '⚡', kind: 'chain', cost: 75, up: [60, 100], range: 2.6, dmg: 15, cd: 1.0, chains: [3, 4, 5], target: 'first', blurb: 'Lightning that jumps between enemies.' },
  oyster: { role: 3, name: 'Pearl Oyster', icon: '🦪', kind: 'income', cost: 60, up: [55, 90], range: 0, income: [6, 11, 17], blurb: 'No attack. Pays EVERY teammate pearls after each wave.' },
  ink: { role: 3, name: 'Ink Squirter', icon: '🖋️', kind: 'shot', cost: 35, up: [30, 55], range: 2.6, dmg: 5, cd: 0.8, mark: [0.25, 0.32, 0.4], target: 'first', blurb: 'Inked enemies take extra damage from everyone and drop bonus pearls.' },
  kelp: { role: 4, name: 'Healing Kelp', icon: '🌿', kind: 'support', cost: 55, up: [45, 75], range: 2.5, heal: [10, 16, 24], heartHeal: [2, 3, 5], blurb: 'Repairs nearby towers. Heals the Heart after each wave.' },
  anemone: { role: 4, name: 'Stinging Anemone', icon: '🌺', kind: 'aura', cost: 45, up: [40, 65], range: 1.5, dmg: 7, cd: 0.5, hpMult: 3, blurb: 'Tough as old boots. Stings everything close by.' },
  conch: { role: 5, name: 'Conch Horn', icon: '🐚', kind: 'buff', cost: 65, up: [55, 90], range: 2.2, buff: [0.2, 0.3, 0.45], blurb: 'Nearby towers (anyone\'s) deal more damage.' },
  puffer: { role: 5, name: 'Puffer Launcher', icon: '🎈', kind: 'knock', cost: 55, up: [45, 80], range: 2.5, dmg: 12, cd: 1.5, knock: [0.6, 0.8, 1.0], target: 'first', blurb: 'Bonks the leader back down the path.' },
};
export const TOWER_KEYS = Object.keys(TOWERS);

// ---------------------------------------------------------------------------------
// Enemies. index goes over the wire. speed in tiles/s. leak = Heart damage if it gets through.
// armor: flat damage reduction per hit (min 25% gets through). cost: threat points for waves.
export const ENEMIES = [
  { key: 'grouper', name: 'Grumpy Grouper', hp: 40, speed: 1.3, bounty: 3, bite: 8, leak: 2, cost: 3, size: 0.42, color: '#7c8f4e', blurb: 'Plain old grump.' },
  { key: 'sardine', name: 'Sardine', hp: 13, speed: 2.5, bounty: 1, bite: 4, leak: 1, cost: 1, size: 0.24, color: '#b8c7d6', blurb: 'Fast, weak, always in a swarm.' },
  { key: 'crab', name: 'Shell Crab', hp: 70, speed: 0.95, bounty: 5, bite: 12, leak: 3, cost: 6, armor: 4, size: 0.45, color: '#d9472b', blurb: 'Armored. Harpoons go straight through.' },
  { key: 'jelly', name: 'Blob Jelly', hp: 55, speed: 1.1, bounty: 4, bite: 7, leak: 2, cost: 6, splits: 2, size: 0.42, color: '#ff8fd0', blurb: 'Splits into two jellylings.' },
  { key: 'jellyling', name: 'Jellyling', hp: 18, speed: 1.6, bounty: 1, bite: 3, leak: 1, cost: 1, size: 0.26, color: '#ffb3e0', blurb: '' },
  { key: 'shrimp', name: 'Pistol Shrimp', hp: 45, speed: 1.4, bounty: 5, bite: 6, leak: 2, cost: 6, shoots: { dmg: 22, cd: 2.5, range: 2.4 }, size: 0.34, color: '#ff9a3c', blurb: 'Snaps at towers and breaks them. Medic, help!' },
  { key: 'slug', name: 'Nudibranch Nurse', hp: 55, speed: 1.05, bounty: 6, bite: 4, leak: 2, cost: 7, heals: { pct: 0.05, range: 1.8 }, size: 0.38, color: '#7d5bff', blurb: 'Heals enemies around it. Kill it first!' },
  { key: 'eel', name: 'Moray Dasher', hp: 48, speed: 2.1, bounty: 5, bite: 10, leak: 3, cost: 6, noSlow: true, size: 0.36, color: '#4f9a52', blurb: 'Fast, and slippery: can\'t be slowed or frozen.' },
  { key: 'kraken', name: 'The Kraken', hp: 900, speed: 0.55, bounty: 60, bite: 25, leak: 20, cost: 0, armor: 2, boss: true, ink: { cd: 7, range: 3.2, radius: 1.8, dur: 3.5 }, size: 1.0, color: '#8b2fc9', blurb: 'BOSS: inks towers so they stop working.' },
  { key: 'shark', name: 'Ghost Shark', hp: 1500, speed: 0.9, bounty: 120, bite: 30, leak: 30, cost: 0, armor: 6, boss: true, summon: { type: 1, count: 4, cd: 5 }, size: 1.05, color: '#c7d3dd', blurb: 'BOSS: armored and calls in sardine swarms.' },
  { key: 'leviathan', name: 'The Leviathan', hp: 3200, speed: 0.42, bounty: 0, bite: 40, leak: 60, cost: 0, armor: 8, boss: true, summon: { type: 2, count: 2, cd: 6 }, ink: { cd: 9, range: 3.5, radius: 2.2, dur: 3 }, size: 1.45, color: '#2b5f8a', blurb: 'FINAL BOSS: takes a huge bite out of the Heart if it gets through.' },
];
export const ENEMY = Object.fromEntries(ENEMIES.map((e, i) => [e.key, i]));
export const BOSS_OF_WAVE = { 4: ENEMY.kraken, 8: ENEMY.shark, 12: ENEMY.leviathan };
/** Enemy types first appearing on each wave (for the "new enemy" banner). */
export const ENEMY_UNLOCK = { grouper: 1, sardine: 2, crab: 3, jelly: 5, shrimp: 5, slug: 6, eel: 7 };

// Enemy toughness by team size (seats in play), fitted with the bot sim (sim-test.js): more
// roles means more than linearly more power (Banker income, Conch buffs, slows stacking).
const TEAM_HP = [0.17, 0.17, 0.4, 0.85, 2.4, 3.1, 5.4];
/** Enemy HP multiplier for a wave and team size (seats in play, 1..6). */
export function hpScale(wave, seats, diff = 1) {
  const w = wave - 1;
  const warmup = Math.min(1, 0.55 + 0.15 * wave); // waves 1-2 go easy while people learn to build
  return 6.2 * warmup * (1 + 0.15 * w + 0.05 * w * w) * TEAM_HP[Math.max(1, Math.min(6, seats))] * diff;
}
/** Player weapon damage multiplier: tracks enemy HP (minus difficulty), so shots-to-kill stays constant. */
export const WEAPON_K = 0.5; // weapon damage vs towers: tuned with sim-test.js
// big teams bring lots of guns: each one hits a bit softer
const WEAPON_SEATS = [1, 1, 1, 1, 1, 0.85, 0.72];
export const weaponScale = (wave, seats) => WEAPON_K * WEAPON_SEATS[Math.max(1, Math.min(6, seats))] * hpScale(Math.max(1, wave), seats, 1);

export const WALL = { hp: 140, hpPerWave: 30, dur: 12, chew: 18 }; // chew = dps per enemy biting it
export const CHARGE = { fuse: 1.0, dmg: 140, dmgPerWave: 35 };
export const WHIRL = { dur: 3 };
export const PAYDAY = { base: 15, perWave: 3 };
export const MEND = { heart: 10 };
export const RALLY = { rate: 0.6, dur: 8 };
export const WAVE_BONUS = { base: 20, perWave: 4 };
// Every seat gets this fraction of each kill's bounty (so a bigger team is richer as a team,
// but enemies get tougher to match: see hpScale).
export const BOUNTY_SHARE = 0.2;

// ---------------------------------------------------------------------------------
// Power-ups. After every wave each seat is offered 3 cards (2 from its role, 1 general)
// and picks one; the whole team also votes on one of 3 team boons.
// fx keys (all optional, summed when a card is taken more than once):
//   dmg / rate / range: { towerKey | 'all': fraction }    cost: fraction (negative = cheaper)
//   cd: fraction (ability cooldown)   pow: fraction (ability power)   bounty: fraction more kill pearls
//   pearls: instant one-off           sp: { flagKey: amount } tower specials (see game.js)
//   wdmg / wrate: your weapon's damage / fire rate (fraction)   hp: max health (flat)
export const CARDS = {
  // builder
  double_pop: { role: 0, name: 'Double Pop', icon: '🪨', desc: 'Pebble Poppers fire two pebbles.', max: 1, fx: { sp: { doubleShot: 1 } } },
  sharp_spikes: { role: 0, name: 'Sharper Spikes', icon: '🦔', desc: 'Urchin Spikes +50% damage.', max: 3, fx: { dmg: { urchin: 0.5 } } },
  prefab: { role: 0, name: 'Prefab Parts', icon: '📦', desc: 'Your towers and upgrades cost 12% less.', max: 2, fx: { cost: -0.12 } },
  big_boulder: { role: 0, name: 'Big Boulder', icon: '🧱', desc: 'Rock Wall is 60% tougher and lasts longer.', max: 3, fx: { pow: 0.6 } },
  steady: { role: 0, name: 'Steady Claws', icon: '🎯', desc: 'Pebble Poppers +20% attack speed and +15% range.', max: 3, fx: { rate: { popper: 0.2 }, range: { popper: 0.15 } } },
  // striker
  barbed: { role: 1, name: 'Barbed Harpoons', icon: '🎯', desc: 'Harpoon Spires +35% damage.', max: 3, fx: { dmg: { harpoon: 0.35 } } },
  pierce: { role: 1, name: 'Skewer', icon: '🍢', desc: 'Harpoons also hit the enemy behind the target.', max: 1, fx: { sp: { pierce: 1 } } },
  big_boom: { role: 1, name: 'Bigger Boom', icon: '💥', desc: 'Clam Cannon splash is 35% wider.', max: 2, fx: { sp: { splash: 0.35 } } },
  trigger: { role: 1, name: 'Hair Trigger', icon: '⏱️', desc: 'Harpoons and Cannons +20% attack speed.', max: 3, fx: { rate: { harpoon: 0.2, cannon: 0.2 } } },
  mega_charge: { role: 1, name: 'Mega Charge', icon: '💣', desc: 'Depth Charge +50% damage.', max: 3, fx: { pow: 0.5 } },
  // stinger
  sticky: { role: 2, name: 'Sticky Bubbles', icon: '🫧', desc: 'Bubble Nets slow 10% more.', max: 2, fx: { sp: { slow: 0.1 } } },
  overcharge: { role: 2, name: 'Overcharge', icon: '⚡', desc: 'Zap Jelly lightning jumps 2 more times.', max: 2, fx: { sp: { chains: 2 } } },
  static: { role: 2, name: 'Static Field', icon: '🔌', desc: 'Bubble Nets deal 4x damage.', max: 1, fx: { dmg: { bubble: 3 } } },
  long_whirl: { role: 2, name: 'Long Whirl', icon: '🌀', desc: 'Whirlpool freezes 50% longer.', max: 3, fx: { pow: 0.5 } },
  jolt: { role: 2, name: 'Jolt', icon: '🌩️', desc: 'Zap Jelly +30% damage.', max: 3, fx: { dmg: { zap: 0.3 } } },
  // banker
  interest: { role: 3, name: 'Compound Interest', icon: '📈', desc: 'Pearl Oysters pay 35% more.', max: 2, fx: { sp: { income: 0.35 } } },
  black_ink: { role: 3, name: 'Black Ink', icon: '🖋️', desc: 'Inked enemies take 15% more damage.', max: 2, fx: { sp: { mark: 0.15 } } },
  tip_jar: { role: 3, name: 'Tip Jar', icon: '🫙', desc: 'You get 40% more pearls from kills.', max: 3, fx: { bounty: 0.4 } },
  big_payday: { role: 3, name: 'Big Payday', icon: '💰', desc: 'Payday pays 30% more.', max: 3, fx: { pow: 0.3 } },
  quick_ink: { role: 3, name: 'Quick Draw', icon: '🐙', desc: 'Ink Squirters +30% attack speed and +20% range.', max: 3, fx: { rate: { ink: 0.3 }, range: { ink: 0.2 } } },
  // medic
  roots: { role: 4, name: 'Deep Roots', icon: '🌱', desc: 'Healing Kelp heals the Heart +2 more after each wave.', max: 3, fx: { sp: { heartHeal: 2 } } },
  sturdy: { role: 4, name: 'Angry Anemone', icon: '🌺', desc: 'Stinging Anemones +40% damage.', max: 3, fx: { dmg: { anemone: 0.4 } } },
  bloom: { role: 4, name: 'Bloom', icon: '🌸', desc: 'Healing Kelp +25% range and heals 50% faster.', max: 2, fx: { range: { kelp: 0.25 }, sp: { heal: 0.5 } } },
  big_mend: { role: 4, name: 'Big Mend', icon: '💚', desc: 'Tidal Mend heals the Heart 60% more.', max: 3, fx: { pow: 0.6 } },
  paralyze: { role: 4, name: 'Paralyzing Sting', icon: '😵', desc: 'Anemone stings stun enemies for a moment.', max: 1, fx: { sp: { stun: 0.35 } } },
  // captain
  loud_horn: { role: 5, name: 'Louder Horn', icon: '🐚', desc: 'Conch Horns give +15% more damage.', max: 2, fx: { sp: { buff: 0.15 } } },
  echo: { role: 5, name: 'Wide Echo', icon: '📢', desc: 'Conch Horns +30% range.', max: 2, fx: { range: { conch: 0.3 } } },
  bonk: { role: 5, name: 'Heavy Bonk', icon: '🎈', desc: 'Puffer Launchers +35% damage and push 30% further.', max: 3, fx: { dmg: { puffer: 0.35 }, sp: { knock: 0.3 } } },
  long_rally: { role: 5, name: 'Long Rally', icon: '📯', desc: 'Battle Cry lasts 50% longer.', max: 3, fx: { pow: 0.5 } },
  spiky_reach: { role: 5, name: 'Spiky Reach', icon: '🔭', desc: 'Puffer Launchers +25% range.', max: 2, fx: { range: { puffer: 0.25 } } },
  // anyone
  pearl_diver: { role: -1, name: 'Pearl Diver', icon: '🦪', desc: 'Grab 60 pearls right now.', max: 99, fx: { pearls: 60 } },
  fast_fins: { role: -1, name: 'Fast Fins', icon: '💨', desc: 'Your ability recharges 15% faster.', max: 3, fx: { cd: -0.15 } },
  sharp_eyes: { role: -1, name: 'Sharp Eyes', icon: '👀', desc: 'All your towers +10% range.', max: 3, fx: { range: { all: 0.1 } } },
  power_snack: { role: -1, name: 'Power Snack', icon: '🍤', desc: 'All your towers +12% damage.', max: 5, fx: { dmg: { all: 0.12 } } },
  bargain: { role: -1, name: 'Bargain Hunter', icon: '🏷️', desc: 'Your towers and upgrades cost 10% less.', max: 2, fx: { cost: -0.1 } },
  sharpshooter: { role: -1, name: 'Sharpshooter', icon: '🎯', desc: 'Your weapon deals 25% more damage.', max: 4, fx: { wdmg: 0.25 } },
  trigger_fin: { role: -1, name: 'Trigger Fin', icon: '🔫', desc: 'Your weapon fires 20% faster.', max: 3, fx: { wrate: 0.2 } },
  thick_scales: { role: -1, name: 'Thick Scales', icon: '🛡️', desc: '+35 max health.', max: 3, fx: { hp: 35 } },
  lucky_clam: { role: -1, name: 'Lucky Clam', icon: '🍀', desc: 'You get 25% more pearls from kills.', max: 3, fx: { bounty: 0.25 } },
};

// Team boons (voted). fx applied team-wide.
export const BOONS = {
  fortress: { name: 'Coral Fortress', icon: '🏰', desc: 'The Heart gets +25 max HP and heals 25.', fx: { heartMax: 25, heal: 25 } },
  warm: { name: 'Warm Current', icon: '🌡️', desc: 'Every tower deals +10% damage.', fx: { dmg: 0.1 } },
  treasure: { name: 'Treasure Map', icon: '🗺️', desc: 'Everyone gets 70 pearls.', fx: { pearls: 70 } },
  riptide: { name: 'Riptide', icon: '🌊', desc: 'All enemies swim 7% slower.', fx: { slow: 0.07 } },
  shield: { name: 'Bubble Shield', icon: '🛡️', desc: 'The Heart blocks the first 8 leak damage every wave.', fx: { shield: 8 } },
  hug: { name: 'Group Hug', icon: '🤗', desc: 'Every ability recharges 12% faster.', fx: { cd: -0.12 } },
  bulk: { name: 'Bulk Order', icon: '🛒', desc: 'All towers and upgrades cost 8% less.', fx: { cost: -0.08 } },
  wind: { name: 'Second Wind', icon: '🍃', desc: 'The Heart heals 3 after every wave.', fx: { regen: 3 } },
  reach: { name: 'Clear Water', icon: '🔍', desc: 'Every tower +8% range.', fx: { range: 0.08 } },
};

// ---------------------------------------------------------------------------------
// Maps: a W x H tile grid. Each path is a list of waypoints (tile coords), walked in straight
// horizontal/vertical lines; the last waypoint of every path is the Coral Heart. Everything
// else is buildable seabed except a few decor tiles (rocks, coral, kelp) scattered by seed.
// hp: enemy HP multiplier so every map lands near the same win rate (tuned with sim-test.js).
export const MAP_W = 24;
export const MAP_H = 14;
export const MAPS = {
  shallows: {
    name: 'Kelp Shallows', blurb: 'One long winding trench. Great first map.',
    paths: [[[0, 2], [5, 2], [5, 10], [11, 10], [11, 3], [17, 3], [17, 11], [21, 11], [21, 6]]],
    decor: 26, seed: 7, hp: 0.92,
  },
  twin: {
    name: 'Twin Trenches', blurb: 'Two tunnels that meet in the middle. Watch both!',
    paths: [
      [[0, 2], [8, 2], [8, 6], [14, 6], [14, 10], [19, 10], [19, 4], [22, 4]],
      [[0, 11], [5, 11], [5, 8], [11, 8], [11, 6], [14, 6], [14, 10], [19, 10], [19, 4], [22, 4]],
    ],
    decor: 24, seed: 21, hp: 1,
  },
  grotto: {
    name: 'Spiral Grotto', blurb: 'A long spiral into the heart of the reef.',
    paths: [[[0, 1], [22, 1], [22, 12], [1, 12], [1, 4], [19, 4], [19, 9], [4, 9], [4, 6], [15, 6]]],
    decor: 18, seed: 5, hp: 1,
  },
};
export const MAP_KEYS = Object.keys(MAPS);
