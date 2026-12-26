# Town architecture: status

Branch: `claude/hedgerow-town`. Saint-Merle is an original town: its layout, buildings and shop names are our own.
Everything is modelled in code at load time (no GLBs, no downloads), from `hedgerow/shared/map.js`.

## Changing the layout (hedgerow/shared/map.js)
1. `node hedgerow/server/sim-test.js` checks that everything can be reached and plays whole matches.
2. Move what is tied to places: quay edges, wires and signs (`town_dressing.js`), `WET` (`nature_water.js`), `PATHS` (`nature_ground.js`),
   the menu camera (`main.js`), names and marks (`ui/survey.js`), views (`tools/shot.cjs`).
3. Re-bake the light grid (`art/sky/build.sh`) and the menu map (`art/ui/bake.cjs`).

## Files (hedgerow/client/src/scene/)
- `town.js` maps each solid box to the object that fills it, then adds the rest
- `town_kit.js` geometry kit: bevelled boxes, lathes, tubes, instancing, stand-in materials, level of detail (`lod`, `close`, proto `far`/`near`)
- `town_ao.js` contact shading baked into vertex colours (room-scale darkness comes from the light grid)
- `town_walls.js` walls, ground, quoins, plinths, timber framing, chipped render, beams
- `town_openings.js` windows, shutters, casements, doors
- `town_roofs.js` roofs, gutters, chimneys, bell turret
- `town_props.js` sandbags, dry-stone walls, crates, lorry, cart, fountain, bridges, mill wheel, lamp posts
- `town_dressing.js` quay copings, debris, signs, wires, furniture
- `stalls.js` Night Tide stalls

## Done
- All of the above; triangle LOD; hessian sandbags; clean market hall eave; wires that keep a minimum width; furnished rooms

## Numbers (from check.mjs)
Town, per view: 17-29 draw calls, 100-495k triangles. Whole-town shadow map: 21 calls, 287k triangles (plain versions only).
`town_batch.js` draws each material as one THREE.BatchedMesh whose chunks are culled and switched per camera.

## Notes
- The light grid stops at y = 8 m, below the ridges. `batchable()` in town_batch.js treats anything above it as open sky; other
  materials used that high up would show a black band without the same line (better placed in light_chunks.js).

## Next
1. The night stalls are separate meshes (not batched).
2. Lorry sheet metal is plain up close; stair undersides are bare.

## Tools
- `node hedgerow/art/town/check.mjs` winding, counts by material, cost per view (no browser)
- `node hedgerow/art/town/freecam.cjs <url> <outdir> day|night name:x,y,z,yaw,pitch[,fov] ...` screenshots from a free camera (server and vite must be running)
