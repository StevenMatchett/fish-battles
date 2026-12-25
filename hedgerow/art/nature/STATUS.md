# Nature: status
Branch `claude/hedgerow-nature`. Saint-Merle is an original town; all foliage here is original too.

## Done and seen working in the game
- Trees (3 kinds), hedges (dense core plus leaf cards), grass that follows the viewer, weeds, fallen leaves, puddles, ivy.
- Canal with flow, scum, duckweed and a planar mirror (`nature.reflections`, off in the low preset).
- Backdrop: canal running on between poplars, fields, hedgerows, farms, church, wooded skyline.

- Second pass, seen by day and night: dark calm canal, continuous sward with earthen paths (`PATHS`), finer ivy, duller flowers,
  denser hedge tile, tree LOD at 24 m, hedge/ivy/plant chunks thinned by distance, culling to the view.
- The mirror runs only when the canal is in view and near, every second frame, without small props or loose foliage.

## Measured per frame (halved `shot.cjs` output, which adds two frames; low preset, mirror forced on)
- Nature without the mirror: about 85k (canal, north) to 290k triangles (grass, hedge close up), about 40-80 draw calls.
- Mirror: about 290k triangles and 75 calls on average in the `canal` view, almost all of it the town.

## Next, in order
1. Ivy outline still shows round clumps against pale walls: add a few trailing-shoot cards at the rim.
2. Look at everything at the high preset on a real GPU (only software rendering at the low preset has been possible here).
3. Hedge faces in deep shade are dark and soft within 1 m.
4. Straw-coloured seed heads stand out a little too evenly on sunny lawns.

## Rebuild the textures
Python with `bpy` 5.x, numpy, scipy, pillow. The scans come from `npm pack aframe-enviropacks@0.10.0`, unpacked.
    python art/nature/foliage.py <cells dir> [cell,cell...]     # renders, a few minutes
    python art/nature/pack.py <cells dir> <aframe-enviropacks>/package/asset
`pack.py` needs every cell present. Rendered cells are not committed.

## Known problems
- The canal mirror redraws the whole town, which is most of its cost.
- Foliage in deep shade is dark. Leaf cards seen edge-on within about 1 m look flat.
