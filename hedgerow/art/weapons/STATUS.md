# Weapons and first-person arms: status

All six guns are our own fictional designs with invented makers (Brackwater, Tallis & Roe, Hallowdene, Fenwick & Daughters). Keep it that way: no real makers' marks, no other game's models.

## Done
- Warden rifle: model, textures, LOD, grips, firing, reload. Arms: skin, sleeves, `setSleeve`.
- Wasp: model, textures, LOD, grips, magazine change, sprint and melee checked in the viewer.
- Anvil: model, textures, LOD, grips. Reload to check.
- Muzzle flash from `fx_sprites.webp` (cells 0-4) and grenade from `fx_grenade.glb` in `viewmodel.js`.

## In progress
- Warden checked in the real game (day, night, hip, sights) and in the viewer (reload, throw, melee): good.
- `knocker.py`, `heron.py`, `pip.py` model without errors, and their grips and moves are written, but they are NOT baked. **Their `gun_*.glb` files are copies of the Warden for now.**

## Next, in order
1. Check the Anvil reload.
2. `all.sh knocker heron pip`. Look at each: hip, sights, reload, day and night.
3. Tune grips (`grasps.py`) and moves (`client/src/scene/arms_moves.js`) from the pictures.
4. `npx vite build --config hedgerow/vite.config.js`; keep gun_* + arms.glb under 14 MB.

## Rebuild
Needs a Python with `bpy`, `numpy`, `scipy`, `pillow` as `PY`, and a scratch folder `GUN_WORK`.
- Gun: `PY=python GUN_WORK=/some/dir sh all.sh wasp` (model, bake, paint, export; several minutes, about 3 GB of memory, one at a time).
- Arms: `python arms.py bake`, then `python arms.py paint`. Hand source: see `../CREDITS.weapons.md`.
- Grips: `python poses.py [gun...]` reads `grasps.py` and the modelled guns in `GUN_WORK`, writes `client/src/scene/arms_poses.json`.
- `view/` has the picture tools (Playwright). Their paths point at the original scratch folder; change them before use.

## Known problems
- `poses.py` reports the Wasp and Anvil middle finger 15-18 mm deep where it passes the trigger guard; not visible from the player's view of the Wasp.
- The Anvil has 26.7k triangles, over the 20k target.
- `main.js` could pass `yaw` and `pitch` to `vm.update`, and call `vm.setEnvironment` and `vm.setSun`, so reflections follow the scene.
