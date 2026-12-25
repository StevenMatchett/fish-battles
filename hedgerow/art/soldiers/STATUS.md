# Soldiers: status
Original designs: two invented militias (Kestrels: slate blue, beret; Foxes: rust brown, brimmed hat). Sources in `../CREDITS.soldiers.md`.

## Pipeline
`SOL_OUT=<scratch dir> PY=<python with bpy, numpy, scipy, pillow> ./all.sh` (about 3 min; delete `$SOL_OUT/tunic.npz` to redo the cloth sim, 5 min more).
- `mh.py` reads the MakeHuman data; `rig.py` writes `../shared_rig.json`; `cloth.py` drapes tunic and trousers
- `gear.py` models boots, belt, pack, collar, scarf, hats; `skin.py` makes six heads, eyes, hair, grip hands
- `build.py` unwraps, bakes, writes `models/soldier.glb` (3 LODs); `paint.py` paints `tex/sol_*.webp`

## Runtime
- `scene/rig.js`: base `Rig` (planted feet, IK, eyes pinned to the server's eye, ragdoll). Shared with the Drowned.
- `scene/people_soldier.js`: materials, LOD, gun holding. `scene/people.js`: the `People` class.
- `scene/drowned.js` is a PLACEHOLDER: agent 5's version replaces it on merge.
- `client/stage_soldiers.html`: dev-only pose stage; call `run({...})` in the console.

## Done
Assets build and load; standing aim with both hands on the gun looks right.
## Next
1. Check faces after the last skin bake fix (dark patches, bald temples).
2. See it in the real game, both teams. 3. Check crouch, prone, lean, sprint, reload, death; overlay hit capsules (`hit: true`).
4. Close-up polish, draw calls, `vite build`.
