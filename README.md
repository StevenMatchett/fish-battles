# 🐟 Fish Battles — Tank Defenders

A super-casual **co-op** browser party game for 1–12 players. Everyone is a fish in the
same tank. Invaders pour in wave after wave and grime poisons the water — fight together,
scrub the tank, revive your teammates, and **vote** on how to spend the team's credits on
tank items (Bubbler, Spooky Skull, Seaweed Forest, Snail Crew…). Waves get harder
forever. How far can your team get?

Built for remote team game days: one link, no installs, buddy bots fill empty seats.

Three.js client · Node + WebSockets server · Blender-generated low-poly models.
(The original PvP version lives on the `pvp-version` branch.)

## Quick start

```bash
npm install
npm run build      # build the client into dist/
npm start          # game + websocket on http://localhost:3000 (PORT env to change)
```

Open the page and hit **🎮 Play Solo** to play with 3 bot buddies (a coach teaches you as
you go), or **Create Room** and share the invite link (`?room=CODE`) with coworkers. The
host can add/remove bot buddies in the lobby.

### Development

```bash
npm run dev        # server (node --watch) on :3000 + vite on :5173 with /ws proxied
npm run sim        # headless balance sim: 4 bots, several seeds, prints waves reached
npm run bots -- ws://localhost:3000/ws 2 - 2   # 2 fake humans + 2 bots play a full game
```

- `TIME_SCALE=1..10` speeds up the server simulation (for testing).
- `http://localhost:5173/?mock=1` — client-only fake server; console helpers
  `__mock.shop()`, `__mock.boss()`, `__mock.cat()`, `__mock.down()`, `__mock.gameover()`.

## How to play

**Goal:** survive as many waves as possible. You lose if **Water Quality** hits 0 or
**every fish is knocked out at once**.

| Input | Action |
|---|---|
| Mouse (or WASD / arrows) | Swim — you **attack automatically** |
| Left click / E | Your fish's special ability (aimed at the cursor, costs oxygen) |
| Space / right click | Dash |
| 1–5 | Vote in the shop between waves (B hides/shows it) |
| Z X C V | Emotes |
| Q | Spectate a teammate while knocked out |
| H / ❓ | How to play · 🎓 toggles the coach · M mutes |

- **Clean:** green gunk dirties the water — swim over it to scrub (earns credits).
- **Breathe:** oxygen drains; refill at the surface or near a Bubbler.
- **Revive:** knocked-out teammates float belly-up with 🆘 — swim to them and stay close.
- **Vote:** between waves the team votes on items; buying one again levels it up (max ★★★).

| Fish | Role | Ability |
|---|---|---|
| Goldfish | All-rounder (ranged) | Bubble Barrage |
| Pufferfish | Tank | Puff Up (knockback + taunt) |
| Swordfish | Damage | Lance Charge |
| Electric Eel | Crowd control | Shock Nova (stun) |
| Pleco | Cleaner / support | Scrub Storm (clean + heal) |

Enemies: piranhas, algae blobs, snapping crabs, jellyfish, anglerfish, gunk gulpers —
plus a boss every 5 waves (Big Bad Shark, Giant Octopus) and, later on, the Cat.

Full design: [docs/DESIGN.md](docs/DESIGN.md). Wire protocol: [shared/protocol.js](shared/protocol.js).
All tuning lives in [shared/constants.js](shared/constants.js).

## Deploying to a small server

One Node process, no database (highscores go to `data/highscores.json`, override with
`DATA_DIR`). A 12-player room uses well under 1 % CPU and ~6 KB/s per player.

```bash
docker build -t fish-battles .
docker run -d -p 3000:3000 -v fishdata:/app/data --restart unless-stopped fish-battles
```

Or plain Node ≥ 20: `npm ci && npm run build && PORT=3000 npm start`.
Put it behind HTTPS (e.g. Caddy: `your.domain { reverse_proxy localhost:3000 }`); the
client uses `wss://` automatically. For a quick share from your own machine,
`tailscale funnel 3000` works too. Health check: `GET /health`.

## 3D models (Blender)

Generated from code in `blender/`, committed to `client/public/models/`. With Blender 4.5+
on PATH: `npm run models` then `python3 blender/check_models.py`. The client falls back to
procedural geometry for any missing model.

## Layout

```
server/   index.js (http+ws), room.js, game.js (sim), waves.js, shop.js, botbrain.js,
          highscores.js, sim-test.js, bots.js
shared/   constants.js (all tuning), protocol.js (messages + binary snapshots)
client/   index.html, src/ (scene/, hud/, ui/, net, input, audio, mock), public/models/
blender/  bpy scripts that generate the .glb models
```
