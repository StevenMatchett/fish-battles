# The Drowned: status
Original designs for Night Tide: villagers the canal kept. **wader** (shirt, one brace slipped, one boot, limp), **eel** (bare, long arms, needle teeth, lope), **barge** (stove-in barrel, hoops, mooring chain, sacking, rolling walk).

## Done
- `mh.py` base mesh/skeleton, `build.py` geometry + cloth sim, `bake.py` normal/AO, `tex.py` paint, `pack.py` GLB (LOD0 12-13.5k tris, LOD1 3k, one material), `run.sh <kind> <workdir> [tex]` runs it all (`tex` = repaint and repack only), `view.py` previews.
- `client/src/scene/drowned.js`: `makeDrownedRig(kind)`; planted-foot gaits, IK, swipe, flinch, wading, collapse, weed sway, eye halos, LOD, `drips`, `wet`. Works in game.

## To wire up (people.js, agent 4)
`import { makeDrownedRig } from './drowned.js'`, then in `update()` build tide rigs with `r = makeDrownedRig(z.kind)` and keep the existing `scale.setScalar` line.

## Next
1. Judge the lifted albedo in game (first look read as oily metal); check at 3, 10, 30 m by lamp and by moon.
2. Check swipe, wade, death poses and the head offset from the hit capsule.
3. Trousers are plain; boot/cuff overlap on the wader; faces want a second pass.
