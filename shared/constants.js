// Shared tuning constants. Imported by both server and client.

export const TICK_RATE = 20; // simulation ticks per second (server)
export const SNAPSHOT_RATE = 10; // binary snapshots per second
export const SCORES_RATE = 2; // JSON scoreboard updates per second

export const MAX_PLAYERS = 12;
export const ROOM_CODE_LENGTH = 4;

export const TANK = { W: 160, H: 50, DEPTH: 30 };

// Player colors, index = color id. Unique per room.
export const COLORS = [
  '#ff8c1a', // goldfish orange
  '#ff4d6d', // pink-red
  '#ffd23f', // yellow
  '#3ddc97', // mint
  '#2ec4f1', // sky
  '#4361ee', // blue
  '#9b5de5', // purple
  '#f15bb5', // magenta
  '#ffffff', // white
  '#8d6e63', // brown
  '#00bbaa', // teal
  '#b5e61d', // lime
];

export const HATS = ['none', 'crown', 'tophat', 'party', 'pirate', 'propeller'];

export const ROUND_LENGTHS = [180, 300, 480]; // seconds, host picks
export const DEFAULT_ROUND_LENGTH = 300;
export const COUNTDOWN = 3; // seconds of "3..2..1" before play

export const LEADER = {
  baseRadius: 1.2,
  maxRadius: 2.4,
  baseHp: 100,
  maxHp: 220,
  speed: 14,
  accel: 40,
  dashSpeed: 34,
  dashTime: 0.25,
  dashCooldown: 2.5,
  damage: 9,
  attackCooldown: 0.6,
  attackRange: 0.8, // added to the sum of radii
  growthPerFood: 0.012, // radius per lifetime food eaten (clamped to maxRadius)
  hpPerFood: 1.2,
};

export const RESPAWN_TIME = 5;
export const DEATH_FOOD_DROP = 0.5; // fraction of banked food dropped on death
export const SPAWN_PROTECTION = 2; // seconds invulnerable after (re)spawn

// Unit type ids (the leader is type 0). These ids go over the wire.
export const FISH_TYPE = {
  LEADER: 0,
  GUPPY: 1,
  PUFFER: 2,
  SWORDFISH: 3,
  EEL: 4,
  SHARK: 5, // NPC event shark
};

export const UNITS = {
  [FISH_TYPE.GUPPY]: {
    key: 'guppy', name: 'Guppy', hotkey: '1', cost: 3,
    hp: 18, damage: 3, attackCooldown: 0.5, speed: 17, radius: 0.55, range: 0.6,
    blurb: 'Cheap & fast swarm',
  },
  [FISH_TYPE.PUFFER]: {
    key: 'puffer', name: 'Pufferfish', hotkey: '2', cost: 8,
    hp: 90, damage: 5, attackCooldown: 0.8, speed: 9, radius: 1.0, range: 0.6,
    blurb: 'Chonky tank',
  },
  [FISH_TYPE.SWORDFISH]: {
    key: 'swordfish', name: 'Swordfish', hotkey: '3', cost: 12,
    hp: 35, damage: 15, attackCooldown: 0.7, speed: 20, radius: 0.8, range: 1.2,
    blurb: 'Pointy glass cannon',
  },
  [FISH_TYPE.EEL]: {
    key: 'eel', name: 'Electric Eel', hotkey: '4', cost: 15,
    hp: 45, damage: 6, attackCooldown: 1.2, speed: 12, radius: 0.7, range: 4.5,
    aoe: true, // damages every enemy within range on each attack
    blurb: 'Zaps everything nearby',
  },
};

export const SHARK = { hp: 9999, damage: 30, attackCooldown: 0.5, speed: 16, radius: 3.0, range: 0.5 };

export const MAX_ARMY = 20;
export const AGGRO_RANGE = 10; // units engage enemies within this distance
export const LEASH_RANGE = 22; // in follow mode, units won't chase further than this from the leader

// Food
export const FOOD_KIND = { PELLET: 0, SHRIMP: 1, GOLDEN: 2, MEGA: 3 };
export const FOOD = {
  [FOOD_KIND.PELLET]: { value: 1, radius: 0.35, weight: 80 },
  [FOOD_KIND.SHRIMP]: { value: 3, radius: 0.5, weight: 17 },
  [FOOD_KIND.GOLDEN]: { value: 10, radius: 0.6, weight: 3 },
  [FOOD_KIND.MEGA]: { value: 25, radius: 1.2, weight: 0 }, // event only
};
export const FOOD_SINK_SPEED = 2.2;
export const FOOD_LIFETIME = 35; // seconds once spawned
export const FOOD_SPAWN_PER_SEC_BASE = 1.5; // plus per-player bonus below
export const FOOD_SPAWN_PER_SEC_PER_PLAYER = 0.9;
export const MAX_FOOD = 160;

// Zones — decorations on the gravel. x positions in tank coords, y is the zone center.
export const ZONES = [
  { id: 0, key: 'castle', name: 'The Castle', x: 0, y: 7, radius: 9, points: 2 },
  { id: 1, key: 'chest', name: 'Treasure Chest', x: -55, y: 5, radius: 7, points: 1 },
  { id: 2, key: 'pineapple', name: 'Pineapple House', x: -27, y: 6, radius: 7, points: 1 },
  { id: 3, key: 'helmet', name: 'Diver Helmet', x: 27, y: 6, radius: 7, points: 1 },
  { id: 4, key: 'ship', name: 'Sunken Ship', x: 55, y: 6, radius: 8, points: 1 },
];
export const CAPTURE_RATE = 12; // progress per second at count=1 (scaled by sqrt(count))
export const LEADER_CAPTURE_WEIGHT = 3;

export const KILL_POINTS_LEADER = 15;
export const KILL_POINTS_UNIT = 1;
export const FRENZY_TIME = 60;

// Alliances
export const MAX_ALLIANCE = 3;
export const BETRAYAL_COOLDOWN = 30;
export const EVERY_FISH_FOR_ITSELF = 30; // seconds before end, alliances dissolve
export const ALLY_REQUEST_TIMEOUT = 15;

// Events
export const EVENT_INTERVAL = 45; // average seconds between events (+-15 jitter)
export const EVENT_FIRST_DELAY = 30;
export const EVENT = {
  FEEDING_TIME: 'feeding_time',
  CAT: 'cat',
  SHARK: 'shark',
  BUBBLE_RUSH: 'bubble_rush',
  GOLDEN_FLAKE: 'golden_flake',
};
export const CAT = { warnTime: 2.5, width: 14, damage: 60 };
export const BUBBLE_RUSH = { duration: 10, speedMult: 1.5 };

export const EMOTES = ['Blub!', '😂', '😡', '🤝'];
export const EMOTE_COOLDOWN = 1.5;

export const NEUTRAL = 255; // ownerIdx for NPCs / unowned

// AI bot players (server-controlled). Difficulty tuning lives in server/ai.js.
export const BOT_DIFFICULTIES = ['easy', 'normal', 'hard'];
export const BOT_DEFAULT_DIFFICULTY = 'easy';
