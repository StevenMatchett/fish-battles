# Weapons and first-person arms: status

All six guns are our own fictional designs with invented makers (Brackwater, Tallis & Roe, Hallowdene, Fenwick & Daughters). Keep it that way: no real makers' marks, no other game's models.

## Done
- Warden, Wasp, Anvil, Knocker, Heron, Pip: own model, textures, LOD, grips, firing cycle and reload.
- Arms: skin, sleeves with the cuff over the wrist, `setSleeve`, right forearm low in the hip view.
- Aiming: gun held closer to the eye (`adsZ` in `arms_moves.js`), elbows tucked, firing hand sinks out of frame (`viewmodel.js`; the Pip keeps both hands).
- Textures per gun: albedo 1536, normal 1024, ORM 1024 (about 24 MB uncompressed with mipmaps). Arms: 1536/1024/512 and 1024/1024/512.
- Muzzle flash from `fx_sprites.webp`, grenade from `fx_grenade.glb`.

## Next, in order
1. Night: in one run the Warden (aimed) and Knocker (hip) showed flat, brownish metal. 21 later samples were dark and the lights were steady, so the cause is unknown. Capture it with `view/all.cjs`.
2. Look at the Heron's reload and bolt cycle, and the Knocker's pump after a shot: written, not reviewed frame by frame.
3. Wrap the ring and little finger closer on the rifle grips (8 to 22 mm off the stock on the far side).
4. Reduce the Anvil from 26.7k to under 20k triangles.

## Rebuild
Needs a Python with `bpy`, `numpy`, `scipy`, `pillow` as `PY`, and a scratch folder `GUN_WORK`.
- Gun: `PY=python GUN_WORK=/some/dir sh all.sh wasp` (model, bake, paint, export; several minutes, about 3 GB of memory, one at a time).
- Arms: `python arms.py bake`, then `python arms.py paint`. Hand source: see `../CREDITS.weapons.md`.
- Grips: `python poses.py [gun...]` reads `grasps.py` and the modelled guns in `GUN_WORK`, writes `client/src/scene/arms_poses.json`.
- `view/` has the picture tools (Playwright). Some paths point at the original scratch folder; change them before use.
