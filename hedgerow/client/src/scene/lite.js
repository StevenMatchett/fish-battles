// Light materials for phones and other graphics chips that reject the detailed ones (they read 14-16 textures a pixel).
// LITE is decided once, at load: ?lite=1 or ?lite=0, else a phone or tablet, else a machine where a shader failed before.
import { prefs } from '../state.js';

const asked = new URLSearchParams((globalThis.location?.search || "")).get('lite');
const handheld = /android|iphone|ipad|ipod|mobile/i.test(navigator.userAgent) || (/macintosh/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
export const LITE = asked !== null ? asked !== '0' : handheld || prefs.get('lite', false);

/** Occlusion, roughness and metalness are packed in one texture: read it once, not three times. */
export function packOrm(shader) {
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness * texelRoughness.b;')
    .replace('#include <aomap_fragment>', () => AO);
}
let AO = '';
/** The occlusion chunk as the lighting code left it, reading the texel already fetched for roughness. */
export function setAoChunk(chunk) {
  const read = 'texture2D( aoMap, vAoMapUv ).r';
  if (!chunk.includes(read)) throw new Error('shader chunk changed: aomap_fragment');
  AO = chunk.replace(read, 'texelRoughness.r');
}

/** Watch for shaders the graphics chip refuses. First time: remember it and reload with the light materials. */
export function watchShaders(renderer, say) {
  let told = false;
  renderer.debug.onShaderError = (gl, program, vs, fs) => {
    const why = [gl.getProgramInfoLog(program), gl.getShaderInfoLog(vs), gl.getShaderInfoLog(fs)].map((s) => (s || '').trim()).filter(Boolean).join(' | ') || 'no reason given';
    console.error('shader refused:', why);
    if (told || gl.isContextLost()) return;
    told = true;
    if (!LITE && asked === null) { prefs.set('lite', true); location.reload(); return; }
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    say(`Graphics problem on ${gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER)}: ${why.slice(0, 220)}`);
  };
}
