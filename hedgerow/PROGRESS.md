# Hedgerow realism pass: where things stand

Goal: every in-game view should look like a game a studio would ship. Hedgerow is an original game (own town, teams, guns,
monsters); keep it that way. `claude/festive-carson-l5g88t` is the integration branch. It should always build and play.

| Branch | Work | State at last update |
|---|---|---|
| (merged) | effects and sound; HUD and menus | finished |
| `claude/hedgerow-lighting` | sky, light, shadows, post, graphics quality | first version merged; fixes under way |
| `claude/hedgerow-town` | buildings, props, stalls | first version merged; fixes under way |
| `claude/hedgerow-surfaces` | `materials.js`, `tex/surf_*` | first version merged; fixes under way |
| `claude/hedgerow-nature` | trees, hedges, grass, canal | first version merged; fixes under way |
| `claude/hedgerow-guns` | guns, first-person arms | not merged |
| `claude/hedgerow-soldiers` | rigged soldiers, shared rig | not merged |
| `claude/hedgerow-drowned` | the three Drowned (use the soldiers' shared rig) | not merged |

Each branch keeps `hedgerow/art/<area>/STATUS.md` with what is done, what is next and how to rebuild its assets.

## To pick it up
1. Read the STATUS.md on each branch above.
2. Merge finished branches into the integration branch. Soldiers go in before the Drowned.
3. Take day and night screenshots with `node hedgerow/tools/shot.cjs <url> <outDir> day|night <views>`. Git merges can be
   clean while shaders break: look for console errors, and keep shader uniform names unique per area.
4. Send the weakest things back for another round.

## Known problems in the merged game
- 3.3-3.5M triangles and up to 900 draw calls a frame, shadows included. Budget: 1.5M and 900.
- Canal too bright by day; grass and earth nearly black; puddles drawn twice (lighting now owns wetness).
- Ivy looks like flat discs; timber and indoor ceilings too dark; bullet marks on stone look stuck on.
- Smoke, sound and frame rate have not been judged by a person or on a real graphics card.

## Before calling it done
- `node hedgerow/server/sim-test.js`, bot matches in all modes (`hedgerow/server/bots.js`), full build and tests.
- Browser check of stand, crouch, prone, sprint, lean, aim, reload, shops and revive with the new models.
- Download under 60 MB, credits files complete, and `site/hedgerow.jpg` made from a final screenshot.
