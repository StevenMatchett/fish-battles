// Numbers shared by the lighting code and the offline bakes in hedgerow/art/sky (plain JS, no three.js).
const norm = ([x, y, z]) => { const l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; };
/** Towards the light. A low late-afternoon sun, high enough to clear the eaves across the main street. */
export const SUN_DIR = norm([0.64, 0.46, 0.62]);
export const MOON_DIR = norm([-0.45, 0.62, 0.35]);
/** The baked light grid (tex/sky_volume.bin): a cell every `s` metres from (x,y,z). Two blocks stacked in y: daylight, then lamps. */
export const GRID = { x: -46, y: -1.5, z: -34, nx: 184, ny: 19, nz: 136, s: 0.5 };
export const LAMP_LIFT = 0.2; // bulb height above the lamp's map position
