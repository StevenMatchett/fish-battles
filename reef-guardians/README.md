# 🐚 Reef Guardians — co-op tower defense

A **co-op** browser tower defense for 1–12 players. Sea critters swim down a trench toward
the **Coral Heart**, and the whole team shares its health. Every player gets a **different
role** with its own two towers and a special ability. After each wave everyone picks **one of
three power-up cards**, and the team **votes** on a boon for everyone. Survive **12 waves**
(bosses on 4, 8 and 12) to win. A game takes about 20 minutes.

Built for remote team game days, like the other games here: one link, no installs, and bots
take any roles nobody is playing.

Three.js client · Node + WebSockets server · procedural low-poly art (no model files).

## Running it

From the **repo root** (one server hosts every game):

```bash
npm install
npm run build          # build every game
npm start              # http://localhost:3000/reef-guardians/ (PORT env to change)
```

Hit **🎮 Play Solo** to play with 3 bot teammates, or **Create Room** and share the invite
link (`/reef-guardians/?room=CODE`) in the meeting chat. In the lobby everyone picks a role;
the host picks the map and difficulty, can fill the empty roles with bots, and starts.

### Development

```bash
npm run dev:reef       # server (node --watch) on :3000 + vite on :5175/reef-guardians/ with ws proxied
npm run sim:reef       # headless balance sim: bots in every seat, several seeds, every map
npm run sim:reef -- --bots 6 --difficulty hard --map twin --waves
npm run bots:reef -- ws://localhost:3000/reef-guardians/ws 2         # 2 fake humans + bots play a full game
npm run bots:reef -- ws://localhost:3000/reef-guardians/ws 8 - 0     # 8 fake humans (2 co-pilots)
```

`TIME_SCALE=1..10` speeds up the server clock (testing only).

## How to play

| Input | Action |
|---|---|
| `1` / `2` | Pick one of your role's towers, then click the seabed to build (right-click / Esc stops) |
| `Q` | Your role's ability (click a spot if it needs aiming) |
| Click a tower | Select it: `U` upgrade (up to ★★★), `S` sell (full refund until the next wave starts) |
| `R` | Ready for the next wave (it starts early once everyone's ready) |
| `F` / Alt+click / middle click | Ping the map for your team |
| `Z X C V B N` | Emotes · `M` mute · `H` help · `P` pause (solo with bots only) |

- **Pearls** are per role. Every kill pays every teammate, and so does clearing a wave.
- Everyone sees each other's **cursors** (with names), so you can point at things.
- **Towers can break.** Pistol Shrimp snap at them and the Kraken inks them. Everything is
  repaired between waves, and the Medic repairs during waves.
- **Abilities** recharge only during waves.

### Roles

| Role | Towers | Ability (Q) | Passive |
|---|---|---|---|
| 🦀 **Builder** (Hermit Crab) | Pebble Popper (cheap single target) · Urchin Spikes (goes *on* the path) | **Rock Wall**: a boulder on the path that enemies have to chew through | Towers cost 15% less; can upgrade *anyone's* tower |
| 🗡️ **Striker** (Swordfish) | Harpoon Spire (long-range sniper, hits the biggest enemy) · Clam Cannon (splash) | **Depth Charge**: huge explosion after a 1 s fuse | Harpoons ignore armor |
| 🪼 **Stinger** (Jellyfish) | Bubble Net (slows everything nearby) · Zap Jelly (chain lightning) | **Whirlpool**: freezes every enemy in a big circle for 3 s | Slowed enemies take +10% from their towers |
| 🐙 **Banker** (Octopus) | Pearl Oyster (pays *every* teammate after each wave) · Ink Squirter (inked enemies take +25–40% damage and drop bonus pearls) | **Payday**: pearls for every teammate right now | — |
| 🐢 **Medic** (Sea Turtle) | Healing Kelp (repairs towers, heals the Heart after each wave) · Stinging Anemone (tough, hits everything close) | **Tidal Mend**: heals the Heart and fully repairs every tower | — |
| 🐡 **Captain** (Pufferfish) | Conch Horn (towers nearby, anyone's, deal +20–45% damage) · Puffer Launcher (knocks the leader back) | **Battle Cry**: every tower attacks 60% faster for 8 s | — |

There is one seat per role. When there are more than six players, newcomers join an existing
role as a **co-pilot**: they share its pearls, towers, power-ups and ability cooldown, and go
to the role with the fewest players. A human joining a full room takes over a bot's seat.

### Power-ups

After every wave each role is dealt **3 cards**: two for its own role (e.g. *Double Pop*,
*Skewer*, *Overcharge*, *Compound Interest*, *Paralyzing Sting*, *Louder Horn*) and one
general card (*Power Snack* +12% damage, *Fast Fins* −15% cooldown, *Pearl Diver* +60
pearls…). Pick one; if the timer runs out, one is picked for you. Cards stack up to a
per-card limit.

At the same time the team **votes** on one of 3 **team boons** (*Coral Fortress* +25 max
Heart, *Warm Current* +10% damage for every tower, *Bubble Shield* that blocks the first 8 leak
damage each wave, *Riptide* that slows all enemies, *Group Hug* for faster abilities…). Most
votes wins, and ties are broken at random.

### Enemies

Grumpy Grouper (basic), Sardine swarms (fast, weak), Shell Crab (armored), Blob Jelly (splits),
Pistol Shrimp (breaks towers), Nudibranch Nurse (heals enemies), Moray Dasher (can't be slowed).
Bosses: **The Kraken** (wave 4, inks towers), **Ghost Shark** (wave 8, armored, summons
sardines), **The Leviathan** (wave 12, a 60-damage bite if it gets through).

### Maps

**Kelp Shallows** (one long winding trench; start here), **Twin Trenches** (two tunnels that
merge) and **Spiral Grotto** (a long spiral to the center).

## Balance

All tuning lives in [shared/constants.js](shared/constants.js), and derived stats are in
[shared/rules.js](shared/rules.js). Enemy HP scales with the wave, the number of roles in play
(a fitted table, because more roles add up to more than linear power), the difficulty and the
map. With bots in every seat, `sim-test.js` gives roughly **easy ~100% / normal ~70–80% /
hard ~15–25%** wins. Humans who are still learning should find normal a fair fight.

## Layout

```
server/   app.js (rooms + ws, mounted by the root server.js), room.js (lobby, roles, co-pilots),
          game.js (the simulation), waves.js, botbrain.js, sim-test.js, bots.js
shared/   constants.js (roles, towers, enemies, cards, boons, maps, tuning), rules.js (map geometry, stats)
client/   index.html, src/ (main, net, state, audio, scene/ (world, towers, enemies, fx, labels), ui/)
```
