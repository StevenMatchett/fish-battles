# Lighting, sky and post: where this stands
Branch `claude/hedgerow-lighting`. Hedgerow is an original game set in an invented town; all sky and light data is made by the scripts here.

## How it works
- `client/src/scene/light_chunks.js` patches three's shader chunks once, for every lit material: ambient from `scene.environment`
  scaled by a baked light grid, one sun with three shadow maps, lamps from the grid, haze. Shared uniforms are all named `hl*`.
- `light_grid.js` + `public/tex/sky_volume.bin`: half-metre grid of sky visibility, bounce and lamp light. **Re-run `build.sh` if shared/map.js changes.**
- `sky.js`: atmosphere table + ray-marched clouds (`clouds.c`), and the environment map made from the same sky.
- `world.js`: sun/moon, cached shadow maps (still world redrawn every 3 m walked, moving things every frame), exposure adaptation.
- `post.js`: HDR scene, GTAO, volumetric march, hands pass, bloom, grade, FXAA. `post_quality.js`: Low/Medium/High/Auto.
- Testing: `?debug&gfx=low|medium|high`.

## Done
Day and night lighting, sky, IBL, shadows, AO, mist and shafts, grade, quality menu, soft particles (MSAA tiers only).

## To do, in order
1. Puddles: one source (materials.js), crisp edges, screen-space reflections; drop the overlay quads in nature.
2. Day grass and earth too dark; white flowers glow at night.
3. Indoor ceilings too dark (they face the dark half of the environment map).
4. Triangles per frame: shadows are cached now; the canal mirror pass still redraws ~1.2M on High.
5. Check Low/Medium, window resize, the menu background, and smoke brightness day and night.
