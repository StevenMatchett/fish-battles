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
Day and moonlit night lighting, sky, IBL, cached shadows, AO, mist and shafts, grade, quality menu (Low/Medium/High/Auto), soft particles
(MSAA tiers only), half-size textures on Low/Medium, one puddle source with screen-space reflections shared with the canal,
rooms lit evenly and without light bleeding through walls, open sky above the grid.

## Known problems and next steps
1. Reflections come from the last frame, so they cut out where the reflected thing is off screen or hidden; Low has none.
2. Never measured on a real GPU, only in a software renderer: check frame times and the Auto thresholds in `post_quality.js`.
3. Frames that refresh the near shadow map (every 3 m walked) cost more than the rest.
4. Drowned at 40 m by moonlight are small and low in contrast; judge in play.
5. `roomAt()` in light_chunks.js takes rooms from the ground-floor boxes in shared/map.js (y 0 to 0.02).
