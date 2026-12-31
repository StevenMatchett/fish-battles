# 🎲 Game Night

Browser party games for remote hangouts — one link, no installs, up to 12 players, bots
fill empty seats. Every game is served by **one Node process** (free hosting allows a
single service):

| Path | What |
|---|---|
| `/` | home page — pick a game ([`site/`](site/)) |
| `/fish-battles/` | [🐟 Fish Battles](fish-battles/README.md) — co-op fish-tank wave defense |
| `/thirty-one/` | [🃏 Thirty-One](thirty-one/README.md) — the card game at a cartoon bar table |
| `/reef-guardians/` | [🐚 Reef Guardians](reef-guardians/README.md) — co-op tower defense, one role per player |
| `/reef-siege/` | [🔫 Reef Siege](reef-siege/README.md) — the same idea in first person: shoot *and* build |
| `/hedgerow/` | [🌿 Hedgerow](hedgerow/README.md) — first-person shooter: Deathmatch, Team Deathmatch, co-op Night Tide, and Upstream, a co-op story |
| `/<game>/ws` | that game's WebSocket server |
| `/health` | health check |

Old Fish Battles invite links (`/?room=CODE`) redirect to `/fish-battles/?room=CODE`.

## Quick start

```bash
npm install
npm run build      # build every client (<game>/dist)
npm start          # http://localhost:3000 (PORT to change)
```

### Development

```bash
npm run dev:fish   # server (node --watch) + vite for Fish Battles on :5173/fish-battles/
npm run dev:31     # server (node --watch) + vite for Thirty-One on :5174/thirty-one/
npm run dev:reef   # server (node --watch) + vite for Reef Guardians on :5175/reef-guardians/
npm run dev:siege  # server (node --watch) + vite for Reef Siege on :5176/reef-siege/
npm run dev:hedgerow # server (node --watch) + vite for Hedgerow on :5177/hedgerow/
npm test           # every game's headless sim (quick)
npm run sim:fish / sim:31 / sim:reef / sim:siege / sim:hedgerow   # full sims
npm run bots:fish / bots:31 / bots:reef / bots:siege / bots:hedgerow -- <ws url> ...   # fake players over WebSockets
npm run models:fish / npm run models:31      # rebuild a game's Blender models (Blender 4.5+)
```

`TIME_SCALE=1..10` speeds up the game clocks (testing only).

## Layout

```
server.js        the one server: static files for / and each game, ws routing by path
site/            home page
fish-battles/    client/ (vite, base /fish-battles/), server/app.js (rooms + ws), shared/, blender/
thirty-one/      client/ (vite, base /thirty-one/),   server/app.js (rooms + ws), shared/, blender/
reef-guardians/  client/ (vite, base /reef-guardians/), server/app.js (rooms + ws), shared/ (procedural art, no blender/ yet)
reef-siege/      client/ (vite, base /reef-siege/),   server/app.js (rooms + ws), shared/ (first person; procedural art)
hedgerow/        client/ (vite, base /hedgerow/),     server/app.js (rooms + ws), shared/, art/ (asset scripts)
```

Each game keeps its own client, server logic, shared code, models and tests; they share only
the root `package.json` and `server.js`. To add a game: give it a `vite.config.js` with
`base: '/<name>/'`, a `server/app.js` exporting `createGameServer()`, and register it in
`GAMES` in `server.js` (plus the build script and a card in `site/index.html`).

## Deploying

### Render (free) — auto-deploys from GitHub

`render.yaml` is a Render Blueprint: one free Node web service built with
`npm ci --include=dev && npm run build` and started with `npm start`. It deploys `main` only
after the GitHub Actions CI checks pass (`.github/workflows/ci.yml`: build, both games' sims,
full games of each over WebSockets against `server.js`). Free services sleep after ~15 min
without visitors (the first visit takes ~30–60 s to wake) and Fish Battles highscores reset
when the service restarts.

### Your own server

One Node process, no database. `docker build -t game-night . && docker run -d -p 3000:3000 -v gamedata:/app/data game-night`,
or plain Node ≥ 20: `npm ci && npm run build && PORT=3000 npm start`. Put it behind HTTPS
(e.g. Caddy: `your.domain { reverse_proxy localhost:3000 }`); the clients use `wss://`
automatically.
