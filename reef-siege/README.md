# 🔫 Reef Siege — first-person co-op tower defense

The first-person take on [Reef Guardians](../reef-guardians/README.md), in the style of
Sanctum / Orcs Must Die. You're down on the seabed as your role's critter. **Shoot** the sea
critters swimming down the trench toward the **Coral Heart**, and **build towers** where you
aim. Every player has a **different role** with its own weapon, two towers and a special
ability. After each wave everyone picks **one of three power-up cards** and the team **votes**
on a boon. Survive **12 waves** (bosses on 4, 8 and 12) to win; a game takes about 15–20
minutes.

Three.js client · Node + WebSockets server · procedural low-poly art (no model files).
Bots take any roles nobody is playing; they walk to a post beside the path, shoot and build.

## Running it

From the **repo root** (one server hosts every game):

```bash
npm install
npm run build          # build every game
npm start              # http://localhost:3000/reef-siege/ (PORT env to change)
```

**🎮 Play Solo** gives you 3 bot teammates. **Create Room** gives you an invite link
(`/reef-siege/?room=CODE`) to paste in the meeting chat. In the lobby everyone picks a role;
the host picks the map and difficulty, can fill empty roles with bots, and starts. Click the
game to grab the mouse.

### Development

```bash
npm run dev:siege      # server (node --watch) on :3000 + vite on :5176/reef-siege/ with ws proxied
npm run sim:siege      # headless balance sim: bots in every seat (they shoot too), every map
npm run sim:siege -- --bots 6 --difficulty hard --map twin --waves
npm run bots:siege -- ws://localhost:3000/reef-siege/ws 2         # 2 fake humans (walk, shoot, build) + bots
npm run bots:siege -- ws://localhost:3000/reef-siege/ws 8 - 0     # 8 fake humans (2 co-pilots)
```

`TIME_SCALE=1..10` speeds up the server clock (testing only).

## How to play

| Input | Action |
|---|---|
| Click the game | Grab the mouse (Esc or Tab lets go) |
| `W A S D` · `Shift` · `Space` | Move · sprint · a floaty hop |
| Mouse · left click | Look · shoot (hold for full auto) |
| `1` / `2` | Pick one of your role's towers; aim at the seabed within reach and click to build (right-click / Esc stops) |
| `Q` | Your ability: aim where it should land, then click (or `Q` again) |
| Look at a tower | `E` upgrade (up to ★★★) · `G` sell (full refund until the next wave starts) |
| `Tab` | Power-up cards, team vote, menu |
| `R` | Ready for the next wave |
| `F` / middle click | Ping where you're looking |
| `Z X C V B N` · `M` · `H` · `P` | Emotes · mute · help · pause (solo with bots only) |

- **Don't stand in the trench.** Enemies swimming past you bite. Get knocked out and you're
  back at the Heart after 6 seconds. You heal on your own if you stay out of trouble, and
  faster next to the Medic.
- **Shots are hitscan.** Your client decides what you hit (so aiming feels instant), and the
  server checks it against your aim before applying damage.
- **Weapons scale with the waves** the same way enemy health does, so a Grumpy Grouper takes
  about the same number of hits on wave 12 as on wave 1.
- The **minimap** (bottom right) shows the paths, towers, enemies and your teammates.
- Pearls, towers, the shared Heart and the draft work as in Reef Guardians.

### Roles

| Role | Weapon | Towers | Ability (Q) |
|---|---|---|---|
| 🦀 **Builder** | Nail Gun (fast, steady) | Pebble Popper · Urchin Spikes (on the path) | **Rock Wall** on the path · towers 15% cheaper, can upgrade anyone's |
| 🗡️ **Striker** | Harpoon Rifle (slow, big hits through 2 enemies) | Harpoon Spire · Clam Cannon | **Depth Charge** |
| 🪼 **Stinger** | Zap Pistol (jumps to 2 more enemies) | Bubble Net (slows) · Zap Jelly | **Whirlpool** (freezes an area) |
| 🐙 **Banker** | Ink Blaster (inked enemies take +20% from everyone) | Pearl Oyster (pays everyone) · Ink Squirter | **Payday** |
| 🐢 **Medic** | Spore Popper · heals teammates nearby | Healing Kelp · Stinging Anemone | **Tidal Mend** (Heart, towers *and* teammates) |
| 🐡 **Captain** | Puffer Blaster (close-range spread, knockback) | Conch Horn (buffs towers) · Puffer Launcher | **Battle Cry** (all towers 60% faster) |

There's one seat per role. Players past the sixth double up on a role as **co-pilots** (shared
pearls, towers, power-ups and ability), and a human joining a full room takes a bot's place.

### Power-ups

As in Reef Guardians, plus three general weapon cards: **Sharpshooter** (+25% weapon
damage), **Trigger Fin** (+20% fire rate) and **Thick Scales** (+35 max health).

## Balance

Tuning lives in [shared/constants.js](shared/constants.js). `WEAPON_K` sets weapon damage
against towers; with bots, weapons deal roughly 55–65% of the damage. Bots hit 60% of their
shots (`BOT_ACCURACY`), and `sim-test.js` gives roughly **easy 100% / normal 85–95% /
hard ~25%** wins for an all-bot team. Bots build and shoot at once without getting distracted,
so expect human teams to find normal harder than that.

## Layout

```
server/   app.js (rooms + ws), room.js (lobby, roles, co-pilots), game.js (simulation: players,
          towers, enemies, draft), waves.js, botbrain.js (bot seats + bodies), sim-test.js, bots.js
shared/   constants.js (roles + weapons, towers, enemies, cards, maps, tuning), rules.js (map geometry,
          stats, movement/collision, aim rays)
client/   src/main.js (first-person controller, net wiring), scene/ (world, players + viewmodel,
          towers, enemies, fx, labels), ui/
```
