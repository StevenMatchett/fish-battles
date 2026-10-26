# Fish Battles — Tank Defenders (co-op)

A super-casual **co-op** wave-defense party game for 1–12 players (built for a remote
team-building game day). Everyone is a fish in the same tank. Invaders pour in, wave
after wave; grime builds up and poisons the water. Work together to **fight, clean,
and revive each other**. Between waves the team **votes** on how to spend its shared
credits on tank items (Bubbler, Spooky Skull, Seaweed Forest…) that help in the fight.
Waves get harder forever. When the tank falls, the game is over — how far can your team
get?

> The previous PvP version lives on the `pvp-version` branch.

## Tech (unchanged)
- **Server**: Node (ESM) + `ws`, one process/port, serves `dist/` and `/ws`.
  Authoritative sim at `TICK_RATE`, binary snapshots at `SNAPSHOT_RATE`, JSON otherwise.
  Highscores persisted to `data/highscores.json` (dir configurable via `DATA_DIR`).
- **Client**: Vite + three.js, plain JS. Interpolates snapshots.
- **Shared**: `shared/constants.js` (all tuning) + `shared/protocol.js` (the contract).
- **Art**: Blender scripts in `blender/` → `client/public/models/*.glb` (+ manifest);
  client falls back to procedural geometry for any missing model.

## World
Side-view aquarium, gameplay on the X/Y plane (X ∈ ±TANK.W/2, Y ∈ [0, TANK.H], Y=0 is
gravel, Y=TANK.H is the water surface). Camera follows your fish; minimap shows all.
- **The Castle** sits at the center of the floor: home base. Fish (re)spawn there.
- Fixed **item slots** (`ITEM_SLOTS`) along the floor hold purchased tank items.
- Enemy **spawn points** (`SPAWNS`): left & right glass edges, the surface (things get
  dropped in), the filter intake (top-left), and the Sunken Ship (right side).

## Phases
`lobby` → `countdown` → (`wave` → `intermission`)× … → `gameover`.
- **Lobby**: pick name, color, hat and **fish class**. Host can add/remove **buddy bots**
  (AI teammates) and starts the game.
- **Wave N**: enemies spawn over time per the wave plan. The wave is cleared when every
  enemy has spawned and died. Clear bonus credits are awarded.
- **Intermission** (shop): oxygen refills, downed fish revive, Water Quality regenerates a
  bit. The team votes on what to buy (see Shop). Then the next wave starts.
- **Game over** when **Water Quality hits 0** or **every fish is downed at once**.
  Shows waves survived, team stats, awards, and the highscore table.

## Fish classes (players)
Everyone **auto-attacks** the nearest enemy in range — no aiming needed. You steer
with WASD / arrow keys, **Space** dashes, **Left click / E** fires
your class **ability** toward the cursor (cooldown + oxygen cost).

| Class | Role | Ability |
|---|---|---|
| Goldfish | All-rounder, ranged bubble shots | **Bubble Barrage**: fan of 5 bubbles toward cursor |
| Pufferfish | Tank, short melee | **Puff Up**: AoE knockback + damage, 50% damage reduction for 3 s, taunts enemies |
| Swordfish | Melee damage | **Lance Charge**: dash toward cursor damaging everything along the line |
| Electric Eel | Crowd control | **Shock Nova**: AoE damage + stun around you |
| Pleco | Cleaner / support | **Scrub Storm**: instantly cleans grime in a radius and heals nearby fish |

Stats in `CLASSES`. Duplicates allowed. Class can be changed in lobby and intermission.

## Health, oxygen, downed & revive
- **HP**: at 0 you're **downed**: belly-up, can't act, slowly sinks. A teammate touching you
  (within `REVIVE.radius`) for `REVIVE.time` seconds revives you at `REVIVE.hpFrac`
  (multiple helpers revive faster). If nobody does, you respawn at the Castle after
  `RESPAWN_TIME` (+`RESPAWN_PER_WAVE`·wave) seconds. Spawn protection after (re)spawn.
- **Oxygen** (per fish, 0–100): drains slowly; dash and abilities cost oxygen. Refills fast
  near the surface (top `OXYGEN.surfaceBand` units) and near a **Bubbler**; fully refilled
  each intermission. At 0 oxygen: half speed, half damage, lose HP over time.
- **Team wipe**: all non-disconnected player fish downed at the same moment → game over.

## Cleaning & Water Quality
- **Grime** patches (algae/gunk) appear on the floor and in the water: periodically during
  waves, from **Algae Blobs** and **Gunk Gulpers**, and where some enemies die.
  Each patch has an `amount` (0–100) that grows slowly (`GRIME.growth`) up to 100.
- Fish inside a patch with **no enemy in their attack range** automatically scrub it
  (`clean` rate per class; Pleco ×3). Clearing grime earns credits.
- **Water Quality** (team, 0–100) drains by total grime and by living enemies' pollution;
  regenerates slowly when the tank is clean and during intermission. Low water quality
  hurts: below 50 oxygen drains faster, below 25 fish take poison damage. **0 = game over.**

## Enemies
Enemies target the nearest fish (taunt overrides), crabs walk on the floor, jellyfish
drift, anglers shoot from range, polluters head for the middle and spew grime.
Types and stats in `ENEMIES`. Each wave has a spending budget that grows with the wave
number and the player count, buying enemies from the types unlocked so far
(`unlockWave`). HP/damage scale per wave (`WAVES`). Every `WAVES.bossEvery` waves a
**boss** arrives (Shark, then Giant Octopus, alternating, ever beefier) with escorts.
From `WAVES.catFrom` the **Cat** sometimes swipes into the tank (warning column, then a
paw strike that hits fish AND enemies). Each new enemy type gets a "NEW ENEMY" intro
card on the client.

## Credits & the Shop (voting)
- One **shared team pool** of credits: enemy kills (`credits` per type), grime cleaned,
  wave-clear bonus.
- At intermission the server offers `SHOP.offers` random **items** (weighted, excluding
  maxed ones) plus a **Save credits** option. Every connected human and bot gets one vote
  (changeable). The round ends when everyone has voted or the timer runs out. Plurality
  wins; ties break randomly; zero votes = Save. Unaffordable offers can't be voted for.
- If the team still can afford something after a purchase, a quicker second vote round
  runs with the remaining offers (max `SHOP.maxRounds` purchases per intermission).
- Buying an item the tank already has **levels it up** (max level 3). New items are placed
  into the next free `ITEM_SLOTS` slot; global items still appear as a decoration.

### Tank items (`ITEMS`)
| Item | Effect |
|---|---|
| Bubbler | Oxygen + HP regen aura; bigger/stronger per level |
| Spooky Skull | Turret: shoots ghost bubbles at nearby enemies |
| Seaweed Forest | Slows enemies inside; heals fish inside |
| Snail Crew | Snails auto-clean grime tank-wide |
| Power Filter | Water Quality regen; reduces enemy pollution |
| Treasure Chest | Bonus credits each wave (+% earned) |
| Aquarium Heater | Team damage up |
| Fire Coral | Damages enemies near it |
| Auto Feeder | Drops healing/oxygen food pellets periodically |
| Diver's Helmet | Big splash bubble cannon, long range |
| Pineapple House | Team max HP up; faster respawn |

## Social / fun
- Emotes (Z/X/C/V), revive callouts ("Bob revived Alice!"), downed fish call for help
  (a 🆘 marker on the minimap and screen edge).
- End screen awards: **Top Chomper** (kills), **Mr. Clean** (grime cleaned),
  **Guardian Angel** (revives), **Damage Sponge** (damage taken), **Bubble Lover**
  (time near bubblers / oxygen gulped). Highscore table: best waves with team names.

## Onboarding (no one reads docs!)
- **How to Play** modal (auto-shown on first visit; also from join, lobby, in-game ❓).
- **Practice / Solo** button: creates a room, adds 3 buddy bots, starts.
- In-game **Coach** for first-time players: step-by-step objectives with arrows
  (move → fight → clean grime → use ability → refill oxygen → revive → vote).

## The Hook update: Eggs, a Finish Line, and Rescues
Goal: give the team something precious to guard, a way to WIN, and moments where
teammates save each other. Constants: `EGGS`, `EGG_BIAS`, `FINAL_WAVE`, `DIFFICULTY`, `NET`.

### 🥚 The Egg Clutch
- 5 eggs sit in a nest in front of the Castle (`EGGS.positions`). Each has HP.
- Some enemy types hunt eggs (`EGG_BIAS` = chance per target pick): piranhas, crabs,
  jellies, the shark boss. An egg-hunter **peels off** onto any fish that comes within
  `EGGS.peelRange` — so fish can body-block. Taunt (puffer) always wins.
- Damaged eggs fully heal at intermission; destroyed eggs are gone for good.
- **All eggs destroyed = game over** (reason `eggs`). Water quality and team wipe
  remain loss conditions too.
- Client: eggs glow/wobble, crack as they lose HP, a baby fish silhouette inside; an
  alarm + off-screen arrow when an egg is under attack; "🥚 4/5" in the HUD.

### 🏁 Finish Line + Difficulty
- The game is `FINAL_WAVE` (10) waves. Wave 5 = Big Bad Shark, wave 10 = Giant Octopus
  as the **final boss** ("FINAL WAVE" banner, special music sting).
- Clearing the final wave = **VICTORY**: every surviving egg **hatches** into a baby fish
  (celebration scene), score = eggs saved. No intermission after the final wave.
- Host picks difficulty in the lobby (`DIFFICULTY`: easy/normal/hard scales wave budget,
  enemy HP and damage). Highscores rank wins first, then eggs saved, then wave reached.
- HUD shows "Wave 3 / 10" with a progress track and boss markers at 5 and 10.

### 🛟 Net Rescues
- From wave `NET.fromWave`, some waves include **fishing nets** (`NET`): a net enters from
  the surface, swoops at a fish (prefers isolated fish), and **catches** it. The fish is
  carried slowly upward (`NET.liftSpeed`).
- Teammates free the fish by **attacking the net** (auto-attacks and turrets prioritize a
  net holding a fish; abilities hit it too). The caught fish can **wiggle** (any movement
  input) to damage the net (`NET.wiggleDps`). When the net breaks the fish is freed
  (feed `rescued`, +1 `rescues` for the final blow) and the net's credits are awarded.
- If the net reaches the surface, the fish is **scooped**: removed until the next
  intermission (counts as not-active for the team-wipe check). Feed `scooped`.
- Empty nets that fail to catch anyone after a while retreat upward and leave.
- New award: **🛟 Lifeguard** (most rescues).
