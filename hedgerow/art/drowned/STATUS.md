# The Drowned: status
Original designs for Night Tide: villagers the canal kept. **wader** (work shirt, slipped brace, one boot, limp), **eel** (bare, long arms, needle teeth, lope), **barge** (stove-in barrel, hoops, mooring chain, sacking, rolling walk).

## Done
- Pipeline: `mh.py` base mesh/skeleton, `build.py` geometry + cloth sim, `bake.py` normal/AO, `tex.py` paint, `pack.py` GLB, `run.sh <kind> <workdir> [tex]` (`tex` = repaint and repack only; needs a full run in that workdir first). `view.py` previews a GLB.
- LOD0 12-14k tris, LOD1 3k beyond 12 m, one material. Maps: albedo 2048x1024, normal and ORM 1024, emissive 512 = about 24 MB decoded per kind.
- `client/src/scene/drowned.js`: gaits, IK, swipe, flinch, wading, collapse, weed sway, eye halos, `drips`, `wet`. people.js already uses it.
- `look.cjs` photographs any kind/pose in the running game; `measure.cjs` reports head offset from the hit capsule and foot slip. Both need the dev server and playwright.

## Known problems, weakest first
1. Collapse and swipe have not been re-judged in the final lighting; the barge's raised arms hide its head in the wind-up.
2. The wader's dragging foot slips about 11% of distance while planted; the barge 23% while wading.
3. Hips trail 25-40 cm behind the head, outside the body capsule: shots at the pelvis from the side can miss.
4. Head height drifts up to 16 cm from the capsule for moments when the wader wades.
5. All waders share one face and outfit (tint, gait and size vary). A second wader body would help most.
6. Weed and hair cards have hard cut-out edges at 1-2 m.

## Watch for
`build.py` asserts that the head has enough texels: the UV solver sometimes crushes the head island.
