// Shared tuning constants for Tank Defenders (co-op). Imported by server and client.
// Server is authoritative; the client uses these for UI text, previews and prediction.

export const TICK_RATE = 20;
export const SNAPSHOT_RATE = 10;
export const STATE_RATE = 2; // JSON 'state' messages per second

export const MAX_PLAYERS = 12;
export const ROOM_CODE_LENGTH = 4;
export const COUNTDOWN = 3;

export const TANK = { W: 140, H: 50, DEPTH: 30 };

export const COLORS = [
  '#ff8c1a', '#ff4d6d', '#ffd23f', '#3ddc97', '#2ec4f1', '#4361ee',
  '#9b5de5', '#f15bb5', '#ffffff', '#8d6e63', '#00bbaa', '#b5e61d',
];
export const HATS = ['none', 'crown', 'tophat', 'party', 'pirate', 'propeller'];

export const NONE = 255; // "no slot" marker in binary data

// ---------------------------------------------------------------------------------
// Player fish classes. id goes over the wire.
export const CLASS = { GOLDFISH: 0, PUFFER: 1, SWORDFISH: 2, EEL: 3, PLECO: 4 };

// attack: auto-attack against the nearest enemy within `range` (+radii).
//   ranged:true => fires a projectile (PROJ.BUBBLE) instead of a melee bite.
//   aoe:true => hits every enemy within range.
// ability: fired toward the cursor. cooldown seconds, o2 oxygen cost.
export const CLASSES = {
  [CLASS.GOLDFISH]: {
    key: 'goldfish', name: 'Goldfish', role: 'All-rounder',
    blurb: 'Shoots bubbles at enemies from a distance.',
    hp: 100, speed: 15, radius: 1.2,
    attack: { damage: 7, cooldown: 0.5, range: 12, ranged: true },
    clean: 12,
    ability: {
      key: 'barrage', name: 'Bubble Barrage', cooldown: 6, o2: 20,
      desc: 'Fire a fan of 5 big bubbles toward the cursor.',
      count: 5, spread: 0.6, damage: 14, range: 26,
    },
  },
  [CLASS.PUFFER]: {
    key: 'puffer', name: 'Pufferfish', role: 'Tank',
    blurb: 'Chonky. Soaks up hits and protects friends.',
    hp: 180, speed: 11, radius: 1.5,
    attack: { damage: 8, cooldown: 0.7, range: 1.0 },
    clean: 10,
    ability: {
      key: 'puff', name: 'Puff Up', cooldown: 9, o2: 25,
      desc: 'Knock back & damage nearby enemies, take half damage and taunt them for 3s.',
      radius: 8, damage: 20, knockback: 18, duration: 3, damageTaken: 0.5,
    },
  },
  [CLASS.SWORDFISH]: {
    key: 'swordfish', name: 'Swordfish', role: 'Damage',
    blurb: 'Fast and pointy. Hits really hard up close.',
    hp: 90, speed: 19, radius: 1.1,
    attack: { damage: 16, cooldown: 0.6, range: 1.6 },
    clean: 10,
    ability: {
      key: 'lance', name: 'Lance Charge', cooldown: 6, o2: 20,
      desc: 'Charge toward the cursor, skewering everything in your path.',
      distance: 22, width: 2.5, damage: 40, duration: 0.35,
    },
  },
  [CLASS.EEL]: {
    key: 'eel', name: 'Electric Eel', role: 'Crowd control',
    blurb: 'Zaps groups of enemies and stuns them.',
    hp: 110, speed: 14, radius: 1.1,
    attack: { damage: 5, cooldown: 0.8, range: 5, aoe: true },
    clean: 10,
    ability: {
      key: 'nova', name: 'Shock Nova', cooldown: 10, o2: 30,
      desc: 'Release a shock wave that damages and stuns all nearby enemies.',
      radius: 11, damage: 25, stun: 2.5,
    },
  },
  [CLASS.PLECO]: {
    key: 'pleco', name: 'Pleco', role: 'Cleaner / Support',
    blurb: 'Cleans grime super fast and heals teammates.',
    hp: 120, speed: 13, radius: 1.2,
    attack: { damage: 6, cooldown: 0.7, range: 1.2 },
    clean: 36,
    ability: {
      key: 'scrub', name: 'Scrub Storm', cooldown: 10, o2: 25,
      desc: 'Instantly scrub grime around you and heal nearby fish.',
      radius: 12, clean: 100, heal: 40,
    },
  },
};

export const DASH = { speed: 34, time: 0.25, cooldown: 2.5, o2: 8 };
export const ACCEL = 45;
export const SPAWN_PROTECTION = 2;

export const OXYGEN = {
  max: 100,
  drain: 1.2, // per second, always
  surfaceBand: 4, // within this distance of TANK.H counts as "at the surface"
  surfaceRegen: 25, // per second at the surface
  emptySpeedMult: 0.5,
  emptyDamageMult: 0.5,
  emptyHpLoss: 3, // HP per second at 0 oxygen
};

export const REVIVE = { radius: 3.5, time: 3, hpFrac: 0.5 }; // time with one helper
export const RESPAWN_TIME = 10;
export const RESPAWN_PER_WAVE = 0.5;
export const DOWNED_SINK_SPEED = 1.5;

// ---------------------------------------------------------------------------------
// Water quality & grime
export const WATER = {
  max: 100,
  start: 100,
  grimeDrain: 0.001, // WQ lost per second per grime amount point (100 amount => 0.1/s)
  regen: 0.4, // WQ per second while there is no grime and no enemies
  intermissionRegen: 20, // flat WQ restored at the start of each intermission
  lowO2Threshold: 50, // below: oxygen drains 2x
  poisonThreshold: 25, // below: fish lose poisonDps HP/s
  poisonDps: 2,
};

export const GRIME = {
  maxPatches: 40,
  radius: 3, // at amount 100 (radius scales with sqrt(amount/100), min 1)
  growth: 0.4, // amount per second
  spawnEvery: 9, // seconds between ambient grime patches during a wave (shrinks with wave)
  startAmount: 35,
  creditsPer100: 3, // credits for scrubbing 100 grime amount
};

// ---------------------------------------------------------------------------------
// Enemies. id goes over the wire.
export const ENEMY = {
  PIRANHA: 0, ALGAE: 1, CRAB: 2, JELLY: 3, ANGLER: 4, GULPER: 5,
  SHARK_BOSS: 6, OCTOPUS_BOSS: 7,
};

// movement: 'swim' (free), 'floor' (walks on gravel), 'drift' (slow wobbly float)
// pollute: WQ drained per second while alive. grimeOnDeath: spawns a grime patch of that amount.
// cost: wave budget cost. armor: fraction of damage ignored.
export const ENEMIES = {
  [ENEMY.PIRANHA]: {
    key: 'piranha', name: 'Piranha', blurb: 'Fast, bitey, comes in packs.',
    hp: 22, damage: 4, cooldown: 0.6, range: 0.8, speed: 15, radius: 0.8,
    movement: 'swim', credits: 1, cost: 1, unlockWave: 1, pollute: 0.01,
  },
  [ENEMY.ALGAE]: {
    key: 'algae', name: 'Algae Blob', blurb: 'Slimes the tank. Leaves grime behind.',
    hp: 35, damage: 4, cooldown: 1.0, range: 0.6, speed: 5, radius: 1.3,
    movement: 'drift', credits: 2, cost: 1.5, unlockWave: 1, pollute: 0.04,
    grimeOnDeath: 50, grimeEvery: 6,
  },
  [ENEMY.CRAB]: {
    key: 'crab', name: 'Snapping Crab', blurb: 'Armored floor walker. Big pinch.',
    hp: 90, damage: 9, cooldown: 1.0, range: 1.0, speed: 7, radius: 1.5,
    movement: 'floor', credits: 3, cost: 3, unlockWave: 2, pollute: 0.02, armor: 0.3,
  },
  [ENEMY.JELLY]: {
    key: 'jelly', name: 'Jellyfish', blurb: 'Drifts in. Stings and stuns on touch.',
    hp: 45, damage: 6, cooldown: 1.2, range: 0.5, speed: 6, radius: 1.4,
    movement: 'drift', credits: 2, cost: 2.5, unlockWave: 3, pollute: 0.02, stun: 0.6,
  },
  [ENEMY.ANGLER]: {
    key: 'angler', name: 'Anglerfish', blurb: 'Lurks back and spits glowing orbs.',
    hp: 60, damage: 7, cooldown: 1.8, range: 16, speed: 8, radius: 1.4,
    movement: 'swim', credits: 3, cost: 4, unlockWave: 4, pollute: 0.03,
    ranged: true, keepAway: 10,
  },
  [ENEMY.GULPER]: {
    key: 'gulper', name: 'Gunk Gulper', blurb: 'Spews grime everywhere. Kill it fast!',
    hp: 110, damage: 6, cooldown: 1.2, range: 0.8, speed: 5, radius: 1.8,
    movement: 'swim', credits: 4, cost: 5, unlockWave: 6, pollute: 0.1,
    grimeOnDeath: 70, grimeEvery: 4,
  },
  [ENEMY.SHARK_BOSS]: {
    key: 'shark', name: 'Big Bad Shark', blurb: 'BOSS. Charges through the tank.',
    hp: 900, damage: 18, cooldown: 1.0, range: 1.0, speed: 12, radius: 4,
    movement: 'swim', credits: 50, cost: 0, unlockWave: 999, pollute: 0.1, boss: true,
    chargeEvery: 6, chargeSpeed: 36, armor: 0.1,
  },
  [ENEMY.OCTOPUS_BOSS]: {
    key: 'octopus', name: 'Giant Octopus', blurb: 'BOSS. Ink clouds and tentacle slams.',
    hp: 1400, damage: 14, cooldown: 1.2, range: 6, speed: 7, radius: 4.5,
    movement: 'swim', credits: 70, cost: 0, unlockWave: 999, pollute: 0.15, boss: true,
    inkEvery: 7, slamEvery: 5, slamRadius: 9, slamDamage: 30, armor: 0.15,
  },
};

export const WAVES = {
  baseBudget: 8,
  budgetPerWave: 4.5,
  playerBudgetFactor: 0.35, // budget *= 1 + factor*(players-1)
  hpScalePerWave: 0.10, // enemy hp *= 1 + scale*(wave-1)
  damageScalePerWave: 0.06,
  spawnDuration: 25, // seconds over which a wave's enemies trickle in (bosses at start)
  bossEvery: 5,
  bossOrder: [ENEMY.SHARK_BOSS, ENEMY.OCTOPUS_BOSS],
  bossHpScalePerAppearance: 0.45,
  clearBonusBase: 15,
  clearBonusPerWave: 4,
  catFrom: 7,
  catChancePerWave: 0.5,
};

export const CAT = { warnTime: 2.5, width: 14, damage: 60 };

export const SPAWNS = [
  { key: 'left', x: -TANK.W / 2 - 2, yMin: 8, yMax: 44 },
  { key: 'right', x: TANK.W / 2 + 2, yMin: 8, yMax: 44 },
  { key: 'surface', xMin: -55, xMax: 55, y: TANK.H + 2 },
  { key: 'filter', x: -60, y: 46 },
  { key: 'ship', x: 58, y: 4 },
];

// ---------------------------------------------------------------------------------
// Projectiles (kind goes over the wire).
export const PROJ = {
  BUBBLE: 0, // goldfish auto-attack
  BIG_BUBBLE: 1, // goldfish barrage
  GHOST: 2, // spooky skull turret
  CANNON: 3, // diver helmet splash bubble
  ORB: 4, // angler glowing orb (hostile)
  INK: 5, // octopus ink blob (hostile; client shows an ink cloud where it pops)
};
export const PROJECTILE_SPEED = { 0: 28, 1: 30, 2: 22, 3: 20, 4: 16, 5: 12 };

// Pickups (kind goes over the wire).
export const PICKUP = { FOOD: 0 };
export const FOOD_PICKUP = { heal: 25, o2: 15, radius: 0.6, lifetime: 20, sinkSpeed: 2.5 };

// ---------------------------------------------------------------------------------
// Home base. Fish (re)spawn here.
export const CASTLE = { x: 0, y: 0, spawnY: 14 };

// Floor slots for purchased items (x positions; items sit on the gravel at y=0).
export const ITEM_SLOTS = [-16, 16, -32, 32, -48, 48, -62, 62, -24, 24, -40, 40];

// Tank items (shop). key goes over the wire.
// Level 1 costs `cost`; buying again (level up) costs cost * (1 + LEVEL_COST_MULT * currentLevel).
export const LEVEL_COST_MULT = 0.75;
export const MAX_ITEM_LEVEL = 3;
export const ITEMS = {
  bubbler: {
    name: 'Bubbler', emoji: '🫧', cost: 40, weight: 10,
    desc: 'Oxygen + health regen for fish near it.',
    levels: [
      { radius: 10, o2Regen: 30, hpRegen: 2 },
      { radius: 13, o2Regen: 40, hpRegen: 4 },
      { radius: 16, o2Regen: 50, hpRegen: 6 },
    ],
  },
  skull: {
    name: 'Spooky Skull', emoji: '💀', cost: 60, weight: 10,
    desc: 'Shoots ghost bubbles at nearby enemies.',
    levels: [
      { range: 20, damage: 10, cooldown: 1.0 },
      { range: 24, damage: 16, cooldown: 0.8 },
      { range: 28, damage: 24, cooldown: 0.6 },
    ],
  },
  seaweed: {
    name: 'Seaweed Forest', emoji: '🌿', cost: 45, weight: 9,
    desc: 'Slows enemies inside it and heals fish hiding in it.',
    levels: [
      { radius: 9, slow: 0.35, hpRegen: 4 },
      { radius: 11, slow: 0.45, hpRegen: 6 },
      { radius: 13, slow: 0.55, hpRegen: 9 },
    ],
  },
  snails: {
    name: 'Snail Crew', emoji: '🐌', cost: 35, weight: 8,
    desc: 'Snails slowly clean grime all over the tank.',
    levels: [{ clean: 6 }, { clean: 11 }, { clean: 17 }], // grime amount/sec, spread over patches
  },
  filter: {
    name: 'Power Filter', emoji: '🌀', cost: 55, weight: 8,
    desc: 'Restores water quality and reduces enemy pollution.',
    levels: [
      { wqRegen: 0.3, pollutionMult: 0.8 },
      { wqRegen: 0.55, pollutionMult: 0.6 },
      { wqRegen: 0.8, pollutionMult: 0.4 },
    ],
  },
  chest: {
    name: 'Treasure Chest', emoji: '💰', cost: 40, weight: 7,
    desc: 'More credits from everything, plus interest each wave.',
    levels: [
      { creditMult: 1.15, interest: 10 },
      { creditMult: 1.3, interest: 20 },
      { creditMult: 1.5, interest: 35 },
    ],
  },
  heater: {
    name: 'Aquarium Heater', emoji: '🌡️', cost: 70, weight: 7,
    desc: 'Warm water: the whole team deals more damage.',
    levels: [{ damageMult: 1.2 }, { damageMult: 1.4 }, { damageMult: 1.65 }],
  },
  coral: {
    name: 'Fire Coral', emoji: '🪸', cost: 50, weight: 8,
    desc: 'Burns enemies that come close.',
    levels: [
      { radius: 8, dps: 8 },
      { radius: 10, dps: 14 },
      { radius: 12, dps: 22 },
    ],
  },
  feeder: {
    name: 'Auto Feeder', emoji: '🍤', cost: 35, weight: 8,
    desc: 'Drops tasty food that heals and refills oxygen.',
    levels: [{ every: 8, count: 2 }, { every: 6, count: 3 }, { every: 4, count: 4 }],
  },
  helmet: {
    name: "Diver's Helmet", emoji: '🤿', cost: 80, weight: 6,
    desc: 'Long-range bubble cannon with splash damage.',
    levels: [
      { range: 35, damage: 30, splash: 4, cooldown: 2.5 },
      { range: 40, damage: 45, splash: 5, cooldown: 2.2 },
      { range: 45, damage: 65, splash: 6, cooldown: 1.9 },
    ],
  },
  pineapple: {
    name: 'Pineapple House', emoji: '🍍', cost: 50, weight: 6,
    desc: 'Team max HP up and faster respawns.',
    levels: [
      { hpMult: 1.15, respawnMult: 0.8 },
      { hpMult: 1.3, respawnMult: 0.65 },
      { hpMult: 1.5, respawnMult: 0.5 },
    ],
  },
};

export const SHOP = {
  offers: 4,
  roundTime: 25, // seconds for the first vote round
  secondRoundTime: 15,
  maxRounds: 2,
  postVoteDelay: 3, // seconds showing the result before the next vote round / wave
  startingCredits: 30,
};

export const EMOTES = ['Blub!', '🆘', '👍', '😂'];
export const EMOTE_COOLDOWN = 1.5;

export const BOT_NAMES = [
  'Gill Bates', 'Sir Swims-a-Lot', 'Fin Diesel', 'Bubbles McGee', 'Cod Stewart',
  'Salmon Rushdie', 'Finnegan', 'Nemo Problem', 'Reel Deal', 'Captain Krill',
  'Fishy McFishface', 'Guppy Gilmore', 'Tuna Turner', 'Kelp Me', 'Squidward Tennis', 'Mahi Mahi',
];

// ---------------------------------------------------------------------------------
// Server-side tuning (appended for the co-op server). Safe to tweak; the client does not
// need these, but may read them for previews.
export const LIMITS = { enemies: 120, projectiles: 300, pickups: 40 };

export const PROJ_RADIUS = { 0: 0.45, 1: 0.8, 2: 0.6, 3: 1.0, 4: 0.6, 5: 1.0 };
export const PROJ_LIFETIME = 3; // seconds (safety net; range normally despawns first)

export const WAVE_TUNING = {
  // Share of the wave budget per type ~ (1 + bias * unlockWave * min(wave, 15)) * typeWeight
  newTypeBias: 0.05,
  typeWeight: { 5: 0.6 }, // by ENEMY id; gulpers are special, keep them rarer
  freshTypeMin: 2, // a type unlocking this wave appears at least this many times
  packSize: [2, 4], // piranhas arrive in small packs
  bossPlayerHpFactor: 0.3, // boss hp *= 1 + factor*(players-1)
  // Big teams snowball (more revives), so each player beyond `largeTeamFrom` adds this much
  // extra budget multiplier on top of WAVES.playerBudgetFactor.
  largeTeamFrom: 4, largeTeamFactor: 0.21,
  soloBudgetMult: 0.85, // a lone fish has nobody to revive it
  // Enemy pollution is scaled by budgetMult(pollutionRefPlayers)/budgetMult(players) for
  // bigger teams (more enemies, but one shared water tank).
  pollutionRefPlayers: 4,
  bossEscortBudget: 0.5, // boss waves spend this fraction of the budget on escorts
  spawnDurationPerWave: 0.6, // seconds added to WAVES.spawnDuration per wave (cap +20)
  grimeSpeedupPerWave: 0.07,
  trailGrime: 20, // grime amount dropped by algae / gulper trails (death drops use grimeOnDeath) // ambient grime interval /= 1 + speedup*(wave-1)
  grimeFloorChance: 0.6, // ambient grime lands on the gravel (else floats in the water)
  intermissionDrainMult: 0.5, // grime still dirties the water during intermission
  interestCap: 150, // chest interest = interest% of min(credits, cap)
  catSecondStrikeWave: 12, // from this wave the cat may strike twice
  enterTimeout: 8, // enemies stuck outside the glass longer than this are pushed in
};

export const AI = {
  retarget: 0.4,
  enemyAccel: 40,
  hopSpeed: 15, gravity: 30, hopMaxRise: 9, hopCooldown: 1.6, floorPreferY: 10,
  gulperWander: 6,
  bossStunMult: 0.3, bossKnockbackMult: 0.2,
  sharkWindup: 0.9, sharkChargeTime: 1.3, sharkChargeDamageMult: 1.5,
  octoWindup: 1.2, octoInkRange: 30, octoInkDamageMult: 0.8, octoSlamRange: 18,
  octoSlamReach: 5, // slam centre = octopus position + this far toward its target
  inkRadius: 6, inkDuration: 4,
};

export const REVIVE_EXTRA = {
  decay: 0.08, // progress (0..1) lost per second while nobody helps
  maxHelpers: 3, // helper count cap for revive speed
  protection: 1, // spawn protection seconds after being revived
};

export const BOT_TUNING = {
  thinkHz: 5,
  voteDelay: [2, 6],
  lowO2: 30, o2Resume: 85,
  lowHpFrac: 0.3, hpResumeFrac: 0.65,
  engageRadius: 45, // ignore enemies further than this from the team centre
  cleanSafeRadius: 14, // no enemy this close => ok to clean (pleco uses 7)
  cleanLeash: 30, // during waves bots only clean patches this close to the team centre
  dirtyWq: 70, dirtyGrime: 450, // below / above: every bot cleans nearby grime between fights
  emoteChance: 0.25,
};

// =================================================================================
// "The hook" update: egg clutch, finish line + difficulty, net rescues.

// ---- Egg clutch: the team protects eggs in a nest at the castle. Lose them all = game over.
// Egg positions are fixed (x along the nest in front of the castle, y = resting height).
export const EGGS = {
  positions: [-6, -3, 0, 3, 6].map((x) => ({ x, y: 1.2 })),
  radius: 1.0,
  hp: 120,
  intermissionHeal: 1, // fraction of max hp restored at intermission for surviving eggs
  peelRange: 7, // an egg-hunting enemy switches to a fish that comes within this range
};

// Per enemy type: chance (0..1) that the enemy hunts eggs instead of fish when it picks a
// target. Types not listed never target eggs.
export const EGG_BIAS = {
  0: 0.65, // piranha
  2: 0.9, // crab
  3: 0.35, // jelly
  6: 0.5, // shark boss
};

// ---- Finish line: survive FINAL_WAVE waves; the final wave is the last boss. Surviving eggs hatch.
export const FINAL_WAVE = 10;

export const DIFFICULTY = {
  easy: { name: 'Easy', budget: 0.6, hp: 0.75, damage: 0.65, blurb: 'Chill. Great for first-timers.' },
  normal: { name: 'Normal', budget: 0.88, hp: 0.9, damage: 0.85, blurb: 'A real challenge for a team.' },
  hard: { name: 'Hard', budget: 1.0, hp: 1.0, damage: 0.95, blurb: 'Only the bravest fish.' },
};
export const DEFAULT_DIFFICULTY = 'normal';

// ---- Net rescues: an aquarium net dips in, scoops a fish and lifts it toward the surface.
// Teammates free the fish by damaging the net; the caught fish can wiggle (any move input)
// to damage it too. If the net reaches the surface the fish is "scooped": out of the game
// until the next intermission.
export const NET = {
  type: 8, // ENEMY id used for nets in snapshots (see ENEMY.NET below)
  fromWave: 3,
  chancePerWave: 0.6, // chance a wave (>= fromWave) has nets
  perWave: [1, 2], // min/max nets in a net wave (scaled +1 per 4 waves after fromWave)
  hp: 100,
  hpPerWave: 8,
  diveSpeed: 14, // swooping down toward its victim
  liftSpeed: 2.0, // carrying the caught fish up (slow: gives time to rescue)
  catchRadius: 2.2,
  wiggleDps: 6, // damage the caught fish deals to the net while giving move input
  credits: 10,
  surfaceY: 50, // reaching this y with a fish = scooped
};
ENEMY.NET = NET.type;
ENEMIES[NET.type] = {
  key: 'net', name: 'Fishing Net', blurb: 'Scoops up fish! Attack it to free your friend.',
  hp: NET.hp, damage: 0, cooldown: 1, range: 0, speed: NET.diveSpeed, radius: 2.0,
  movement: 'net', credits: NET.credits, cost: 0, unlockWave: 999, pollute: 0,
};
