# Hedgerow realism pass: where things stand

Goal: every in-game view should look like a game a studio would ship. Hedgerow is an original game (own town, teams, guns,
monsters); keep it that way. `claude/festive-carson-l5g88t` is the integration branch. It should always build and play.

All nine pieces of work are finished and merged: lighting, town, surfaces, nature, guns, soldiers, the Drowned,
effects and sound, HUD and menus. The `claude/hedgerow-*` branches hold their history.

Each branch keeps `hedgerow/art/<area>/STATUS.md` with what is done, what is next and how to rebuild its assets.

## To pick it up
1. Read the STATUS.md on each branch above.
2. Merge finished branches into the integration branch. Soldiers go in before the Drowned.
3. Take day and night screenshots with `node hedgerow/tools/shot.cjs <url> <outDir> day|night <views>`. Git merges can be
   clean while shaders break: look for console errors, and keep shader uniform names unique per area.
4. Send the weakest things back for another round.

## Known problems
- No person has played it yet, and frame rate, sound and smoke are unjudged on a real graphics card. The Auto quality
  thresholds need tuning on real hardware.
- The Drowned: every wader has the same face and clothes; feet slip a little; hips sit outside the hit capsule, so some
  side shots at the pelvis miss; at 40 m they are very hard to see at night.
- Soldiers: feet slide a little, hairlines are hard. Melee and grenade throw look alike on other players.
- Guns: anvil is over its triangle target; heron reload and knocker pump not reviewed frame by frame.
- Large rooms are bare, some unlit rooms are very dark at night, hedges are dark within 1 m, ivy bulges at wall feet.

## Checked on the merged game
- Full build and headless tests for all five games.
- Real keys in the browser: stand, crouch, prone, both leans, sprint, aim, fire, reload, melee, grenade.
- Not checked in the browser with the new models: buying at the stalls, and reviving a teammate.
