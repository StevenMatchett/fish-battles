# 🐟 Fish Battles — Tank Supremacy

A super-casual browser party game for up to 12 players. Start as a little goldfish,
gobble fish food, hatch an army of guppies, pufferfish, swordfish and eels, capture the
tank's decorations, make (and break 🐍) alliances, and be the **Tank Supreme** when the
timer runs out. Built for remote team game days: one link, no installs.

Three.js client · Node + WebSockets server · Blender-generated low-poly models.

## Quick start

```bash
npm install
npm run build      # build the client into dist/
npm start          # serves game + websocket on http://localhost:3000 (PORT env to change)
```

Open the page, enter a name, **Create Room**, and share the invite link (`?room=CODE`).
The host picks a round length and presses Start.

### Development

```bash
npm run dev        # server (node --watch) on :3000 + vite on :5173 with /ws proxied
```

- `http://localhost:5173/?mock=1` — client-only fake server (no backend needed).
  Extras: `&auto=1` skip join, `&len=SEC`, `&bots=N`, `&army=N`, `&rich=1`,
  `&event=cat|shark|feeding_time|bubble_rush|golden_flake`, `&procedural=1` (no GLBs).
- `npm run bots -- ws://localhost:3000/ws 11 - 180` — 11 bots join a room (prints
  the code so you can join them) and play a 180 s round. Great for testing solo.

## How to play

| Input | Action |
|---|---|
| Mouse | Your goldfish swims toward the cursor (WASD / arrows also work) |
| Space | Dash |
| Left click / minimap click | Army attack-moves there and holds (capture zones!) |
| Right click / Q | Army follows you again |
| 1 2 3 4 | Hatch Guppy (3) / Pufferfish (8) / Swordfish (12) / Eel (15) |
| Tab (hold) or 🏆 | Scoreboard — propose alliances with 🤝 |
| Y / N | Accept / decline alliance |
| B | Leave your alliance (everyone will know you betrayed them) |
| Z X C V | Emotes |
| M | Mute |

**Scoring:** own decorations (Castle is worth double) for points every second, plus
points for kills. The last 60 s is the **Final Frenzy** (zone points doubled) and at
30 s left all alliances dissolve — every fish for itself. Watch out for tank events:
Feeding Time, **The Cat**, Shark Visits, Bubble Rush and the Golden Flake.

Full design: [docs/DESIGN.md](docs/DESIGN.md). Wire protocol: [shared/protocol.js](shared/protocol.js).

## Deploying to a small server

It's one Node process with no database. ~80 MB RAM, <1 % CPU and ~20 KB/s per player
with a full lobby of bots — a 512 MB VPS is plenty.

**Docker**

```bash
docker build -t fish-battles .
docker run -d -p 3000:3000 --restart unless-stopped fish-battles
```

**Plain Node** (Node ≥ 20): `npm ci && npm run build && PORT=3000 npm start`
(use systemd/pm2 to keep it alive).

Put it behind HTTPS (Caddy is the easiest: `your.domain { reverse_proxy localhost:3000 }`);
the client automatically uses `wss://` on HTTPS pages. Health check: `GET /health`.

## 3D models (Blender)

Models are generated from code in `blender/` and committed to `client/public/models/`.
To regenerate (Blender 4.5+ on PATH as `blender`):

```bash
npm run models                      # runs blender/build_all.sh headless, writes manifest.json
python3 blender/check_models.py     # validates nodes/materials, prints sizes & tri counts
```

The client falls back to procedural geometry if any model is missing.

## Layout

```
server/   index.js (http + ws), room.js, sim.js, alliances.js, events.js, bots.js
shared/   constants.js (all tuning), protocol.js (messages + binary snapshots)
client/   index.html, src/ (scene/, hud/, ui/, net, input, audio, mock), public/models/
blender/  bpy scripts that generate the .glb models
```
