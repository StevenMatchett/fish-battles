# Fish Battles — Tank Supremacy

A super-casual, browser-based party game for up to 12 players. You start as a little
goldfish, gobble fish food, spend it to hatch an army, and fight for control of the
fish tank. Whoever has the most **Tank Points** when the timer runs out is crowned
**Tank Supreme**.

## Tech
- **Server**: Node (ESM) + `ws`. One process, one port. Serves the built client from
  `dist/` over HTTP and accepts WebSockets on `/ws`. Authoritative simulation at 20 Hz,
  binary snapshots at 10 Hz, JSON for everything else. No database; all in memory.
- **Client**: Vite + three.js, plain JS (ES modules). Interpolates snapshots.
- **Shared**: `shared/constants.js` (tuning) and `shared/protocol.js` (message types +
  binary snapshot encode/decode). Both server and client import these. **This is the
  contract; do not change it without updating both sides.**
- **Art**: Blender (headless, `blender -b -P`) python scripts in `blender/` generate
  low-poly `.glb` models into `client/public/models/`. The client must fall back to
  procedural three.js geometry if a model is missing.

## World
- The tank is a **side view** aquarium (like looking through the front glass).
  Gameplay is 2D on the X/Y plane. X ∈ [-TANK.W/2, TANK.W/2], Y ∈ [0, TANK.H]
  (Y=0 is the gravel floor, Y=TANK.H is the water surface). Z is visual only
  (decorations/plants have depth; fish swim at z≈0 with slight visual bobbing).
- Camera follows your leader fish, zoomed so ~1/3 of the tank width is visible.
  Minimap shows the whole tank.

## Players
- Join with a name, pick a color (one of 12, unique per room) and a silly hat.
- Rooms identified by a 4-letter code (`?room=ABCD`). First player in is host. Host
  picks round length and presses Start. Players can join mid-round (they spawn fresh).
- Each player controls a **leader goldfish** (mouse: swim toward cursor; or WASD).
  `Space` = dash (cooldown). The leader eats food by touching it.
- Leader grows as it eats (lifetime food): radius and max HP scale up to a cap.
- If your leader dies: respawn after `RESPAWN_TIME` at a random spawn point near the
  surface, you drop half your banked food as pellets, the killer gets kill points.
  Your army survives and keeps fighting where it is, then regroups when you respawn.

## Food (currency)
- Pellets drop in from the surface at random X and slowly sink; they rest on the
  gravel and expire after a while. Kinds: normal pellet (value 1), shrimp (value 3),
  golden flake (value 10, rare).
- Food is banked on pickup. Spend it to hatch army fish (keys 1–4 or buttons).

## Army
| Unit       | Key | Role                                  |
|------------|-----|---------------------------------------|
| Guppy      | 1   | Cheap, fast swarm                     |
| Pufferfish | 2   | Tank: lots of HP, slow                |
| Swordfish  | 3   | Glass cannon, high damage, fast       |
| Eel        | 4   | Area zap: damages all enemies nearby  |

Stats live in `shared/constants.js` (`UNITS`). Max `MAX_ARMY` per player.
- **Follow** (default): army swarms around the leader (boids-ish), auto-engaging
  enemies within `AGGRO_RANGE`.
- **Attack-move**: left click anywhere — army swims to that point, fighting on the way,
  and holds there (great for capturing zones). `Q`/right-click recalls to Follow.
- Units target the nearest enemy (enemy leaders preferred when in range).

## Tank Control (scoring)
Decorations on the gravel are **capture zones** (`ZONES`): Castle (center, worth
double), Treasure Chest, Pineapple House, Diver Helmet, Sunken Ship.
- Each zone has `owner` and `progress` 0–100. Each tick, count living fish (leader
  counts as `LEADER_CAPTURE_WEIGHT`) of each *team* inside the zone radius
  (a team = a player plus their allies).
  - Only one team present → that team pushes progress toward itself at
    `CAPTURE_RATE * sqrt(count)` per second (first decaying the current owner's
    progress to 0, then claiming it for the player in that team with the most fish).
  - Multiple teams present → contested, nothing changes.
- Owner earns `zone.points` Tank Points per second.
- Kills: `KILL_POINTS_LEADER` for a leader kill, `KILL_POINTS_UNIT` per unit.
- **Final Frenzy**: during the last `FRENZY_TIME` seconds, zone points are doubled.

## Alliances (diplomacy, light-weight)
- From the scoreboard (Tab) click 🤝 on someone to propose. They get a toast to
  accept/decline. Max alliance size `MAX_ALLIANCE`.
- Allies can't hurt each other and don't contest zones together. Scores remain
  individual — only one fish can be Tank Supreme.
- Anyone can leave (`B` key or button). That's a **BETRAYAL** — announced to everyone,
  and the betrayer can't ally again for `BETRAYAL_COOLDOWN`.
- At `EVERY_FISH_FOR_ITSELF` seconds before the end, all alliances dissolve.

## Tank Events (every ~`EVENT_INTERVAL` s, random)
- **Feeding Time** — a giant hand sprinkles a ton of food.
- **The Cat!** — a red warning shadow appears over an area for 2.5 s, then a paw
  swipes down damaging everything in that column.
- **Shark Visit** — an NPC shark swims across the tank biting anything in its path.
- **Bubble Rush** — bubbler turns on: everyone gets +50% speed for 10 s.
- **Golden Flake** — one huge flake (value 25) sinks from the center top.

## Fun bits
- Emotes (Z/X/C/V): "Blub!", "😂", "😡", "🤝" bubbles above your fish.
- Kill feed + big center banners for events and betrayals.
- End screen: podium (top 3), and awards: Most Food Eaten, Most Kills,
  Biggest Traitor, Zone Hog.
- Hats: none, crown, top hat, party hat, pirate hat, propeller cap.

## Deploy
`npm ci && npm run build && npm start` (PORT env, default 3000). Dockerfile included.
Memory footprint is tiny; fits a 512 MB VPS.
