# Soldiers: status

Working in game for both militias (Team Deathmatch played with bots, day). `art/soldiers/all.sh` rebuilds everything.

Done
- Mesh, clothing, kit, hats, six heads, baked textures, three LODs on one skeleton (`art/shared_rig.json`).
- Stances, aim, lean, walk, sprint (upright, rifle across the chest), reload, death collapse.
- Bent elbows, stock to the shoulder, cheek to the stock. Hands follow `userData.fore` of any gun from `makeGun`.
- Production build passes.

Checked only on the pose stage: death, sprint, reload, leaning, hit capsules, the new gun models (warden, wasp).

Left to do
- Play the merged branches together: the one try, on software rendering, crashed the browser tab before play began. Cause not known.
- Foot slide during contact, measured at the toe: walk about 0.44 m/s at 4.4, sprint 0.61 at 6.5, strafe 0.24 at 4, crouch 0.07 at 2.2.
- Standing body sits towards the back of its hit capsule; the pack is outside it. Prone boots and hips dip slightly under the capsule.
- Hairline edge is hard and speckled near the ears; bedroll ends show ripple lines; trouser folds still a little stripy.
- LOD0 is about 20k triangles against the 12-18k brief.
- Not looked at: stairs, throw and melee, knocker/heron/anvil/pip grips with the new models, Deathmatch coats in game, Night beside the Drowned.
- `client/src/scene/drowned.js` here is a stub: keep the version from the drowned branch when merging.
