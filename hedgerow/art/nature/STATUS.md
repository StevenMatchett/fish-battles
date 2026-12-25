# Nature: status
Branch `claude/hedgerow-nature`. Saint-Merle is an original town; all foliage here is original too.

## Done and seen working in the game
- Trees (3 kinds), hedges (dense core plus leaf cards), grass that follows the viewer, weeds, fallen leaves, puddles, ivy.
- Canal with flow, scum, duckweed and a planar mirror (`nature.reflections`, off in the low preset).
- Backdrop: canal running on between poplars, fields, hedgerows, farms, church, wooded skyline.

## In progress: written, syntax checked, NOT yet seen in the game
Answers to the review of the first merged version:
1. Canal darker and calmer: `LOOK` in `nature_water.js`.
2. Continuous sward with worn paths: `buildTurf`, `PATHS`, `wornAt` in `nature_ground.js`, texture `nat_turf`.
3. Ivy with smaller, ragged leaves: `ivy` in `foliage.py`, `buildIvy`.
4. Duller flowers, dimmed at night: `foliage.py`, `Nature.setNight`.
5. Sharper hedge faces: full-size normal maps, denser tile.
6. Fewer triangles: tree LOD at 24 m, hedge/ivy/plant chunks thinned by distance (`thin`), culling to the view (`sees` in `nature.js`), foliage left out of the mirror.

## Next, in order
1. Look at the six points above by day and night (views square, canal, quay, yard2, hedge2, ivy, north, mill, bridge2); fix what fails.
2. Measure per frame: target < 120 calls and < 600k triangles for nature (before this pass about 900k plus the mirror). `shot.cjs` prints two frames added together, so halve its numbers.
3. `npx vite build --config hedgerow/vite.config.js`; check for console errors.

## Rebuild the textures
Python with `bpy` 5.x, numpy, scipy, pillow. The scans come from `npm pack aframe-enviropacks@0.10.0`, unpacked.
    python art/nature/foliage.py <cells dir> [cell,cell...]     # renders, a few minutes
    python art/nature/pack.py <cells dir> <aframe-enviropacks>/package/asset
`pack.py` needs every cell present. Rendered cells are not committed.

## Known problems
- The canal mirror redraws the whole town, which is most of its cost.
- Foliage in deep shade is dark. Leaf cards seen edge-on within about 1 m look flat.
