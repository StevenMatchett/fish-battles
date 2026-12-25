# Surface materials: status
Owner files: `client/src/scene/materials.js`, `client/public/tex/surf_*`, `art/materials/`, `art/CREDITS.materials.md`.

Done
- All keys of the contract have PBR sets (albedo, normal, ORM), built by `make.py` (`python make.py [key ...]`, needs `HEDGEROW_SCANS`).
- Shader in `materials.js`: slow colour drift, sill streaks, foot dirt and moss, canal damp, render fallen off at foot/corners/sills,
  world-space texturing for instanced stones and bags. Four programs. Wetness and puddles belong to `light_chunks.js`.
- `rose` and `plaster` share `cream`'s normal and ORM.
- Latest pass: lighter grass, earth, oak, planks and hessian; no bright rim round damage. Street and square views checked by day.

Left
- Check by day: long, bags, close, inside. Check by night: street, square, inside.
- Final production build.

Known limits
- Interiors depend on lighting; brick patches with hard outlines on walls are geometry from `town_walls.js`, not this shader.
