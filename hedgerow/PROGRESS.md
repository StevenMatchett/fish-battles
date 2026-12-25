# Hedgerow realism pass: where things stand

Goal: every in-game view should look like a game a studio would ship. Hedgerow is an original game (own town, teams, guns,
monsters); keep it that way. `claude/festive-carson-l5g88t` is the integration branch. It should always build and play.

| Branch | Work | State at last update |
|---|---|---|
| (merged) | effects and sound; HUD and menus | finished |
| `claude/hedgerow-lighting` | sky, light, shadows, post, graphics quality | merged; last fixes under way |
| `claude/hedgerow-town` | buildings, props, stalls | finished and merged |
| `claude/hedgerow-surfaces` | `materials.js`, `tex/surf_*` | finished and merged |
| `claude/hedgerow-nature` | trees, hedges, grass, canal | finished and merged |
| `claude/hedgerow-guns` | guns, first-person arms | merged; aiming view, pistol model and textures under way |
| `claude/hedgerow-soldiers` | rigged soldiers, shared rig | finished and merged |
| `claude/hedgerow-drowned` | the three Drowned (use the soldiers' shared rig) | merged; three-type check and smaller textures under way |

Each branch keeps `hedgerow/art/<area>/STATUS.md` with what is done, what is next and how to rebuild its assets.

## To pick it up
1. Read the STATUS.md on each branch above.
2. Merge finished branches into the integration branch. Soldiers go in before the Drowned.
3. Take day and night screenshots with `node hedgerow/tools/shot.cjs <url> <outDir> day|night <views>`. Git merges can be
   clean while shaders break: look for console errors, and keep shader uniform names unique per area.
4. Send the weakest things back for another round.

## Known problems in the merged game
- Memory: textures packed in models are halved on low and medium quality, but at high the full set is large. Shrink the sources.
- Thin bright dashes along wall edges indoors (light leaking at the seams).
- Feet slide a little when walking and sprinting; hard hairlines; ivy bulges at the foot of walls; hedges dark within 1 m.
- The pistol is a copy of the rifle model. The arms cover too much of the view when aiming.
- Frame rate, sound and smoke have not been judged by a person or on a real graphics card.
- `shot.cjs` used to count two frames as one; older figures in the STATUS files may be double.

## Before calling it done
- `node hedgerow/server/sim-test.js`, bot matches in all modes (`hedgerow/server/bots.js`), full build and tests.
- Browser check of stand, crouch, prone, sprint, lean, aim, reload, shops and revive with the new models.
- Download under 60 MB, credits files complete, and `site/hedgerow.jpg` made from a final screenshot.
