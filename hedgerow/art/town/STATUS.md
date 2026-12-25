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
Town: 180-595k triangles, 70-370 draw calls; shadow casters 400-480k triangles, about 220 calls.

## Next
- Confirm from above that the black patches on roofs are gone
- Draw calls are over the 250 share in the street view: merge more small materials or use bigger cells
- Check forge, vest and heron stalls up close, day and night
- Dry-stone wall colour was just greyed; check it

## Tools
- `node hedgerow/art/town/check.mjs` winding, counts by material, cost per view (no browser)
- `node hedgerow/art/town/freecam.cjs <url> <outdir> day|night name:x,y,z,yaw,pitch[,fov] ...` screenshots from a free camera (server and vite must be running)
