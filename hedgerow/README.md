# 🌿 Hedgerow — first-person shooter

A class-based browser FPS set in **Saint-Merle**, an invented Normandy market town built round a market island in a canal.
The town and its layout are our own: three lanes, four bridges to the island, a way through every building, and a canal bed you can wade.
Everything in it (town, militias, weapons, monsters) is original to this game. Up to 12 players;
bots fill the rest.

| Mode | |
|---|---|
| 🎯 **Deathmatch** | everyone for themselves, first to the kill limit |
| ⚔️ **Team Deathmatch** | Kestrels against Foxes |
| 🌊 **Night Tide** | co-op: the Drowned climb out of the canal every night, in growing waves. Earn scrap, buy guns, ammo, vests and forge upgrades around town, ring the chapel bell to stun them all, revive each other |
| 🔔 **Upstream** | co-op story: walk up through the drowned village of Haut-Merle at night, take five holdouts one after another, hold each until its work is done, and shut the weir. New kinds of Drowned arrive on the way, and three lost holdouts end it |

## Running it

```bash
npm install && npm run build && npm start   # http://localhost:3000/hedgerow/
npm run dev:hedgerow                        # server + vite on :5177/hedgerow/
npm run sim:hedgerow                        # map checks, combat rules, whole bot matches
npm run bots:hedgerow -- ws://localhost:3000/hedgerow/ws tdm 3 5   # fake humans over WebSockets
```

## Controls

These are the defaults. Every key and button can be changed under Controls, on the title screen or in the menu, and the
browser remembers it (`client/src/binds.js`).

| Input | Action |
|---|---|
| `W A S D` · mouse | Move · look |
| Left / right click | Fire · aim down sights |
| `Shift` | Sprint |
| `Q` / `E` | Lean left / right (peek round corners; your body stays put, your head is what can be hit) |
| `C` · `Z` or `X` · `Space` | Crouch · prone · jump or stand up |
| `R` · `1` `2` wheel · `V` · `G` | Reload · switch weapon · melee · grenade |
| `F` | Buy; work a winch, wheel or rope; read a paper; hold to revive |
| Wheel click or `T` | Mark what you're looking at for your team (Team Deathmatch and both co-op modes) |
| `Space` while dead | Skip the kill cam |
| `Tab` · `Esc` | Scoreboard · menu, settings and class |

On a phone or tablet the same actions are on screen: the left thumb moves (push further up to sprint), the right thumb
looks and shoots, and aim and lean are tapped on and off. Play with the phone on its side.

`Ctrl` can't be used because `Ctrl+W` closes the browser tab and pages can't prevent that.
Aim and lean can be switched from hold to toggle in the menu.

## How it works

- **Two maps.** `shared/map_town.js` and `shared/map_weir.js`, built with `shared/map_kit.js`. The server switches between them per room;
  the browser builds one per page load, and reloads into the other when a match needs it (`client/src/travel.js`).
  What makes a good one, and what that became here: [art/LEVEL_DESIGN.md](art/LEVEL_DESIGN.md).
- **Upstream.** Every line is spoken; the recordings are made by `art/voice/make_voice.py`. The rules are in `server/campaign.js`, the words in `shared/story.js`, what moves on the map in `client/src/scene/weir.js`.
- **Shared code.** `shared/map.js` is one list of boxes. Collision, bullets, bot navigation and the
  renderer all read it. `shared/physics.js` moves bodies identically on the client and the server.
- **Movement** is predicted by the client and checked by the server (speed, walls); bad moves are sent back.
- **Shots** are decided by the server, which rewinds everyone to the moment the shooter was looking at
  (up to 450 ms). Spread is a deterministic function of the shot number, so both sides agree on it.
- **Kill cam** is played by the client from the snapshots it already received; the server does nothing for it.
- **Marks** are worked out by the server, so nobody can mark through a wall. Lying down in the canal isn't allowed.
- **Bots** use the same weapons, movement and shop as people.

Tuning is in `shared/constants.js`.
