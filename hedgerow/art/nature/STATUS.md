# Nature: status
Branch `claude/hedgerow-nature`. Saint-Merle is an original town; all foliage here is original too.

## Done and seen working in the game
- Trees (3 kinds), hedges (dense core plus leaf cards), grass that follows the viewer, weeds, fallen leaves, ivy. Puddles belong to the lighting now.
- Canal with flow, scum, duckweed and a planar mirror (`nature.reflections`, off in the low preset).
- Backdrop: canal running on between poplars, fields, hedgerows, farms, church, wooded skyline.

- Second pass, seen by day and night: dark calm canal, continuous sward with earthen paths (`PATHS`), finer ivy, duller flowers,
  denser hedge tile, tree LOD at 24 m.
- Third pass: hedges with ivy are one mesh and weeds another (`Patches`): the index list is rebuilt from the patches in view, thinned by distance.
  Ivy is redrawn as separate climbing shoots with tone varying from patch to patch.
- The mirror runs only when the canal is in view and near, every second frame, without small props or loose foliage.

## Measured per single frame (`?gfx=high`, day, software rendering at 320x180, first-person arms not drawn)
| view | whole frame | nature, main pass | canal mirror |
|---|---|---|---|
| street | 486-502 calls, 0.91-1.03M triangles | 34 calls | none |
| canal | 416-424 calls, or 648 and 1.38M triangles when the mirror runs (every second frame) | 30 calls | about 230 calls |
| yard | 174-181 calls, 0.63M triangles | 34 calls | none |

`tools/shot.cjs` and `art/nature/shot.cjs` add up two frames, so halve what they print.

## Next, in order
1. Ivy bulges like a shrub at the foot of the wall when seen close up; make it lie flatter.
2. Look at everything on a real GPU and measure the frame rate (only software rendering has been possible here).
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
