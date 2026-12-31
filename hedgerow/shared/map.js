// The map in play. Each one is built once, the first time it is wanted (map_town.js, map_weir.js); everything else reads
// it through the live bindings below.
//
// The server runs rooms on different maps side by side: it calls useMap() before it touches a room (room.js), and modules
// that keep something worked out from the map register with onMap(). In the browser a page keeps one map for life, because
// the whole scene is built from it: going to another map loads the page again (client/src/travel.js).
import { town } from './map_town.js';
import { weir } from './map_weir.js';
export { WATER_Y, BED_Y } from './map_kit.js';

const MAKE = { town, weir }, made = {}, listeners = [];
export let MAP, BOUNDS, boxes, decor, lamps, STATIONS, SPAWNS;

export function useMap(id) {
  if (MAP?.id === id) return;
  MAP = made[id] ||= MAKE[id]();
  ({ BOUNDS, boxes, decor, lamps, STATIONS, SPAWNS } = MAP);
  for (const fn of listeners) fn(MAP);
}
/** Call fn now and every time the map changes. */
export function onMap(fn) { listeners.push(fn); fn(MAP); }
/** Which map a mode is played on. */
export const mapOf = (mode) => (mode === 'story' ? 'weir' : 'town');

useMap(globalThis.HEDGEROW_MAP in MAKE ? globalThis.HEDGEROW_MAP : 'town');
