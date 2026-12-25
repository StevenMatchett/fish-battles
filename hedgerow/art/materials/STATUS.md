# Surface materials: status
Owner files: `client/src/scene/materials.js`, `client/public/tex/surf_*`, `art/materials/`, `art/CREDITS.materials.md`.

Done
- All keys of the contract have PBR sets (albedo, normal, ORM), built by `make.py` (`python make.py [key ...]`, needs `HEDGEROW_SCANS`).
- Shader in `materials.js`: slow colour drift, sill streaks, foot dirt and moss, canal damp, render fallen off at foot/corners/sills,
  world-space texturing for instanced stones and bags. Four programs. Wetness and puddles belong to `light_chunks.js`.
- `rose` and `plaster` share `cream`'s normal and ORM.
- Judged in the merged game: day street, square, long, inside, ground, bags; night street, ground. Production build passes.

Next, in order
1. Town: remove `chips()` in `town_walls.js`. It draws a second set of damage patches with a pale lip (tint 1.1) over the shader's own.
2. Ask the town for the `sandbag` key on bag geometry instead of tinted `canvas` (coarser jute).
3. Quay walls below the waterline and the barn interior deserve another look once lighting settles.

Rebuild
- `pip install numpy scipy pillow`; unpack npm `aframe-enviropacks` and `fitout-assets` as `<dir>/<name>/package`; `HEDGEROW_SCANS=<dir> python hedgerow/art/materials/make.py [key ...]`.

Known limits
- About 500 MB of texture memory uncompressed; KTX2/Basis would cut that to a quarter but no encoder was available.
- `slate`, `flag`, `glass`, `concrete`, `rope` were judged mostly as lit swatches, not close up in the game.
