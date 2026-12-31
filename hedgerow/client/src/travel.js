// Which map this page was loaded for, and how to get to the other one.
// A map is baked into nearly everything that is drawn (walls, light, water, shaders), so the browser builds one when the
// page loads and keeps it. index.html passes the choice on to shared/map.js; a match on the other map reloads the page,
// which picks its seat back up like any dropped connection.
import { MAP, mapOf } from '@shared/map.js';

const KEY = 'hedgerow.map', ERRAND = 'hedgerow.errand';
const box = { get(k) { try { return sessionStorage.getItem(k); } catch { return null; } }, set(k, v) { try { sessionStorage.setItem(k, v); return true; } catch { return false; } }, del(k) { try { sessionStorage.removeItem(k); } catch { /* ignore */ } } };

/** Is this mode played somewhere other than what is loaded? */
export const elsewhere = (mode) => mapOf(mode) !== MAP.id;
/** Reload on the map of `mode`; `errand` is handed back by errand() afterwards. False if the browser won't remember it. */
export function travel(mode, errand = null) {
  if (!box.set(KEY, mapOf(mode))) return false;
  if (errand) box.set(ERRAND, JSON.stringify(errand));
  location.reload();
  return true;
}
/** What was being done when the page reloaded, once. */
export function errand() {
  const e = box.get(ERRAND);
  box.del(ERRAND);
  try { return e ? JSON.parse(e) : null; } catch { return null; }
}
