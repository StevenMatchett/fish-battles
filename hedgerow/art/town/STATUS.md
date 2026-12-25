# Town architecture: status

Branch: `claude/hedgerow-town`. Saint-Merle is an original town: its layout, buildings and shop names are our own.
Everything is modelled in code at load time (no GLBs, no downloads), from `hedgerow/shared/map.js`.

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

## Numbers (frustum-culled, per view, before the shadow pass)
Town: 186-582k triangles, 72-345 draw calls; shadow casters 400-481k triangles, about 220 calls.

## Next, in order
1. Draw calls: open street and canal views draw 270-345 town meshes against a share of 250. Atlas or merge small materials.
2. Black band under the ridge of the east slate row house. Confirmed by switching inputs off one at a time: it goes when the light grid is off and stays when shadows are off, so the mesh is sound. The likely reason is the stepped roof in hedgerow/art/sky/export_boxes.mjs standing above the real slope near the ridge; not yet tested by a re-bake.
3. Lorry sheet metal is plain up close; stair undersides are bare.

## Tools
- `node hedgerow/art/town/check.mjs` winding, counts by material, cost per view (no browser)
- `node hedgerow/art/town/freecam.cjs <url> <outdir> day|night name:x,y,z,yaw,pitch[,fov] ...` screenshots from a free camera (server and vite must be running)
