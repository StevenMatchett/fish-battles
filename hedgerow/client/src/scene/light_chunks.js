// One lighting model for every lit material in the game, whoever made it. Import this before any material
// compiles: it edits three's shader chunks and hands the shared uniforms below to every material.
//  - ambient light (scene.environment) is scaled by a baked grid: how much sky each spot sees, and from where
//  - the sun has three shadow maps: 0 moving things near the viewer (every frame), 1 the still world near the
//    viewer (redrawn every few metres walked), 2 the whole town (drawn once)
//  - street lamps come from the same grid (true occlusion, any number of them); shadowed spot lights only
//    subtract the light that moving things block
//  - aerial perspective by day, fog by night
// Texture units: the masonry material needs 7 of the 16 a GPU must offer (packOrm in lite.js saves two); this adds 7 (environment, dfg table,
// three sun maps, one lamp map, the grid).
import * as THREE from 'three';
import { setAoChunk } from './lite.js';
import { boxes } from '@shared/map.js';
import { GRID, SUN_DIR } from './light_const.js';

const blank = new THREE.Data3DTexture(new Uint8Array([255, 0, 128, 128]), 1, 1, 1);
blank.needsUpdate = true;
export const L = {
  hlGrid: { value: blank }, // RGBA8: lower half sky, bounce, dir.xz; upper half lamp dir.xyz, sqrt irradiance
  hlGridOn: { value: 0 },
  hlBounce: { value: new THREE.Color(0, 0, 0) }, // sunlight thrown back by walls and ground
  hlLamp: { value: new THREE.Color(0, 0, 0) }, // irradiance 1 m from a lamp; black by day
  hlViewer: { value: new THREE.Vector3(1, 1, 0) }, // sky, sun and lamp light where the viewer stands (for the hands)
  hlSunDir: { value: new THREE.Vector3(...SUN_DIR) },
  hlFogSky: { value: new THREE.Color(0.5, 0.55, 0.6) },
  hlFogSun: { value: new THREE.Color(1, 0.8, 0.5) },
  hlFogK: { value: new THREE.Vector4(0.002, 0.0026, 0.0036, 0.05) }, // extinction per metre rgb, height falloff
  hlShade: { value: 6 }, // shadow taps
  hlSkyGain: { value: 1 }, // the environment map is brighter than the sky you see (LOOK.fill); mirrors must undo that
  hlWet: { value: 0.35 }, // how rain-wet the town is, 0..1
  hlMean: { value: new THREE.Color(0.3, 0.3, 0.3) }, // average sky irradiance, for rooms where light comes from all round
  // last frame's picture and depth, for reflections in still water (materials that define HL_REFLECT)
  hlPrev: { value: null }, hlPrevZ: { value: null }, hlPrevM: { value: new THREE.Matrix4() }, hlPrevOn: { value: 0 }, hlClip: { value: new THREE.Vector2(0.06, 220) },
};

// Material.onBeforeCompile becomes an accessor, so materials that set their own hook get ours as well.
const own = Symbol('onBeforeCompile');
const wrap = new WeakMap();
const share = (shader) => { for (const k in L) shader.uniforms[k] = L[k]; };
function base(shader) { share(shader); }
Object.defineProperty(THREE.Material.prototype, 'onBeforeCompile', {
  configurable: true,
  get() {
    const fn = this[own];
    if (!fn) return base;
    if (!wrap.has(fn)) {
      const w = function (shader, renderer) { share(shader); return fn.call(this, shader, renderer); };
      w.toString = () => fn.toString(); // the program cache key
      wrap.set(fn, w);
    }
    return wrap.get(fn);
  },
  set(fn) { this[own] = fn; },
});

/** Shared by materials and by the volumetric pass. */
// Rooms by their floors. Walls are thinner than a grid cell, so a sample next to one would mix in the daylight outside.
const ROOMS = boxes.filter((b) => b.y0 === 0 && b.y1 === 0.02).map((b) => `vec4(${[b.x0, b.z0, b.x1, b.z1].map((v) => v.toFixed(2)).join(', ')})`);
export const GRID_GLSL = /* glsl */`
  uniform sampler3D hlGrid; uniform float hlGridOn;
  const vec4 ROOMS[${ROOMS.length}] = vec4[${ROOMS.length}](${ROOMS.join(', ')});
  /** Keep a sample for the surface at p well inside the room that p is in. */
  vec3 roomAt(vec3 p, vec3 q) {
    for (int i = 0; i < ${ROOMS.length}; i++) { vec4 b = ROOMS[i]; if (p.x > b.x - 0.02 && p.z > b.y - 0.02 && p.x < b.z + 0.02 && p.z < b.w + 0.02) { q.xz = clamp(q.xz, b.xy + 0.42, b.zw - 0.42); break; } }
    return q;
  }
  vec4 gridAt(vec3 p, float layer) {
    vec3 q = (p - vec3(${GRID.x.toFixed(2)}, ${GRID.y.toFixed(2)}, ${GRID.z.toFixed(2)})) / vec3(${(GRID.nx * GRID.s).toFixed(2)}, ${(GRID.ny * GRID.s).toFixed(2)}, ${(GRID.nz * GRID.s).toFixed(2)});
    q.y = (clamp(q.y, ${(0.5 / GRID.ny).toFixed(5)}, ${(1 - 0.5 / GRID.ny).toFixed(5)}) + layer) * 0.5;
    // the grid ends below the highest ridges: up there is open sky, and no lamp
    return mix(textureLod(hlGrid, q, 0.0), mix(vec4(1.0, 0.3, 0.5, 0.5), vec4(0.5, 0.5, 0.5, 0.0), layer), smoothstep(${(GRID.y + GRID.ny * GRID.s - 0.7).toFixed(1)}, ${(GRID.y + GRID.ny * GRID.s + 0.1).toFixed(1)}, p.y));
  }
`;
const LIT = '( defined( STANDARD ) || defined( LAMBERT ) || defined( PHONG ) )';
const C = THREE.ShaderChunk;

C.fog_pars_vertex += '\n#ifdef USE_FOG\n varying vec3 vFogW;\n#endif\n';
C.fog_vertex += '\n#ifdef USE_FOG\n vFogW = ( vec4( mvPosition.xyz, 0.0 ) * viewMatrix ).xyz;\n#endif\n';
C.fog_pars_fragment += /* glsl */`
#ifndef HEDGE_LIGHT
#define HEDGE_LIGHT
uniform vec3 hlBounce, hlLamp, hlViewer, hlSunDir, hlFogSky, hlFogSun; uniform vec4 hlFogK;
${GRID_GLSL}
#ifdef USE_FOG
  varying vec3 vFogW;
#endif
uniform vec3 hlMean; uniform float hlWet, hlSkyGain;
vec3 hlLampAmb = vec3( 0.0 );
#if defined( HL_REFLECT ) && defined( USE_FOG )
  uniform sampler2D hlPrev; uniform highp sampler2D hlPrevZ; uniform mat4 hlPrevM; uniform float hlPrevOn; uniform vec2 hlClip;
  float hlEye( float d ) { return hlClip.x * hlClip.y / ( hlClip.y - d * ( hlClip.y - hlClip.x ) ); }
  /** What a mirror ray from world point p along r would have met in the last picture: colour, confidence. */
  vec4 hlReflect( vec3 p, vec3 r ) {
    if ( hlPrevOn < 0.5 ) return vec4( 0.0 );
    float t = 0.10 + 0.03 * fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ), last = 0.0;
    for ( int i = 0; i < 22; i ++ ) {
      vec4 c = hlPrevM * vec4( p + r * t, 1.0 ); vec3 s = c.xyz / c.w * 0.5 + 0.5;
      if ( c.w <= 0.0 || min( s.x, s.y ) < 0.0 || max( s.x, s.y ) > 1.0 ) return vec4( 0.0 );
      float gap = c.w - hlEye( textureLod( hlPrevZ, s.xy, 0.0 ).r );
      if ( gap > 0.0 && gap < 0.35 + ( t - last ) * 1.6 ) {
        float a = last, b = t;
        for ( int k = 0; k < 4; k ++ ) { float m = ( a + b ) * 0.5; vec4 q = hlPrevM * vec4( p + r * m, 1.0 ); vec2 u = q.xy / q.w * 0.5 + 0.5; if ( q.w > hlEye( textureLod( hlPrevZ, u, 0.0 ).r ) ) { b = m; s.xy = u; } else a = m; }
        vec2 e = min( s.xy, 1.0 - s.xy );
        return vec4( min( textureLod( hlPrev, s.xy, 0.0 ).rgb, vec3( 12.0 ) ), smoothstep( 0.0, 0.06, min( e.x, e.y ) ) );
      }
      last = t; t = t * 1.27 + 0.05;
    }
    return vec4( 0.0 );
  }
#endif
#endif
`;
// Aerial perspective: far things lose contrast and take the sky's colour, warmer towards the sun. Fog hugs the ground.
C.fog_fragment = /* glsl */`
#ifdef USE_FOG
  {
    float d = length( vFogW ); vec3 v = vFogW / max( d, 1e-3 );
    float y0 = max( cameraPosition.y, -0.5 ), h = v.y * d * hlFogK.w;
    float len = d * exp( - y0 * hlFogK.w ) * ( abs( h ) > 1e-3 ? ( 1.0 - exp( - h ) ) / h : 1.0 );
    vec3 tr = exp( - len * hlFogK.rgb );
    float s = max( dot( v, hlSunDir ), 0.0 );
    vec3 haze = hlFogSky + hlFogSun * ( pow( s, 6.0 ) * 0.7 + 0.12 * s );
    haze += hlLamp * pow( gridAt( cameraPosition + vFogW, 1.0 ).a, 2.0 ) * 0.03 * hlGridOn;
    gl_FragColor.rgb = gl_FragColor.rgb * tr + haze * ( 1.0 - tr );
  }
#endif
`;

// ---------------------------------------------------------------- sun cascades and lamps
const SHADOW_FN = /* glsl */`
#if defined( USE_SHADOWMAP ) && defined( SHADOWMAP_TYPE_PCF )
  uniform float hlShade;
  float hlShadow( sampler2DShadow map, float texel, float bias, float radius, vec3 c ) {
    float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2, s = 0.0; int n = int( hlShade );
    for ( int i = 0; i < n; i ++ ) s += texture( map, vec3( c.xy + vogelDiskSample( i, n, phi ) * radius * texel, c.z + bias ) );
    return s / float( n );
  }
#endif
`;
C.shadowmap_pars_fragment += SHADOW_FN;
const begin = C.lights_fragment_begin;
const dirAt = begin.indexOf('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )');
const dirEnd = begin.indexOf('#if ( NUM_RECT_AREA_LIGHTS > 0 )');
const spotAt = begin.indexOf('#if ( NUM_SPOT_LIGHTS > 0 ) && defined( RE_Direct )');
const spotEnd = begin.indexOf('#if ( NUM_SUN_LIGHTS > 0 )');
if ([dirAt, dirEnd, spotAt, spotEnd].some((i) => i < 0)) throw new Error('three.js light chunk changed: update light_chunks.js');
const stockDir = begin.slice(dirAt, dirEnd), stockSpot = begin.slice(spotAt, spotEnd);
const sunBlock = /* glsl */`
#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct ) && defined( USE_SHADOWMAP ) && ( NUM_DIR_LIGHT_SHADOWS == 3 ) && defined( SHADOWMAP_TYPE_PCF )
  getDirectionalLightInfo( directionalLights[ 0 ], directLight );
  if ( receiveShadow ) {
    vec3 c0 = vDirectionalShadowCoord[ 0 ].xyz, c1 = vDirectionalShadowCoord[ 1 ].xyz, c2 = vDirectionalShadowCoord[ 2 ].xyz;
    float e0 = max( abs( c0.x - 0.5 ), abs( c0.y - 0.5 ) ) * 2.0, e1 = max( abs( c1.x - 0.5 ), abs( c1.y - 0.5 ) ) * 2.0, e2 = max( abs( c2.x - 0.5 ), abs( c2.y - 0.5 ) ) * 2.0;
    float w = smoothstep( 0.86, 0.97, e1 ), sh = 0.0;
    if ( dot( geometryNormal, directLight.direction ) > 0.0 ) {
      if ( w < 1.0 ) sh += ( 1.0 - w ) * hlShadow( directionalShadowMap[ 1 ], 1.0 / directionalLightShadows[ 1 ].shadowMapSize.x, directionalLightShadows[ 1 ].shadowBias, directionalLightShadows[ 1 ].shadowRadius, c1 );
      if ( w > 0.0 ) sh += w * ( e2 < 1.0 && c2.z < 1.0 ? hlShadow( directionalShadowMap[ 2 ], 1.0 / directionalLightShadows[ 2 ].shadowMapSize.x, directionalLightShadows[ 2 ].shadowBias, directionalLightShadows[ 2 ].shadowRadius, c2 ) : 1.0 );
      if ( sh > 0.0 && e0 < 1.0 ) sh = min( sh, mix( hlShadow( directionalShadowMap[ 0 ], 1.0 / directionalLightShadows[ 0 ].shadowMapSize.x, directionalLightShadows[ 0 ].shadowBias, directionalLightShadows[ 0 ].shadowRadius, c0 ), 1.0, smoothstep( 0.8, 1.0, e0 ) ) );
    }
    directLight.color *= sh;
  }
  RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
#else
${stockDir}
#endif
`;
const lampBlock = /* glsl */`
#if defined( USE_FOG ) && defined( RE_Direct ) && ${LIT}
  if ( hlLamp.r > 0.0 && hlGridOn > 0.5 ) {
    vec3 wp = cameraPosition + vFogW, wn = transformNormalByInverseViewMatrix( hlFlat, viewMatrix );
    vec4 g = gridAt( roomAt( wp, wp + wn * 0.32 ), 1.0 ); float E = g.a * g.a, cut = 0.0;
    #if defined( USE_SHADOWMAP ) && ( NUM_SPOT_LIGHT_SHADOWS > 0 ) && defined( SHADOWMAP_TYPE_PCF )
      if ( receiveShadow ) {
        vec3 up = ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz; vec3 lv, sc; float r2, sw;
        #pragma unroll_loop_start
        for ( int i = 0; i < NUM_SPOT_LIGHT_SHADOWS; i ++ ) {
          lv = spotLights[ i ].position - geometryPosition; r2 = dot( lv, lv ); sc = vSpotLightCoord[ i ].xyz / vSpotLightCoord[ i ].w;
          sw = 1.0 - smoothstep( 0.8, 1.0, max( abs( sc.x - 0.5 ), abs( sc.y - 0.5 ) ) * 2.0 );
          if ( sw > 0.0 && sc.z < 1.0 && vSpotLightCoord[ i ].w > 0.0 && r2 < 196.0 )
            cut += sw * spotLights[ i ].color.r / max( r2, 0.5 ) * ( 0.3 + 0.7 * min( 1.0, 0.9 + 0.9 * dot( lv, up ) / sqrt( r2 ) ) ) * ( 1.0 - hlShadow( spotShadowMap[ i ], 1.0 / spotLightShadows[ i ].shadowMapSize.x, spotLightShadows[ i ].shadowBias, spotLightShadows[ i ].shadowRadius, sc ) );
        }
        #pragma unroll_loop_end
      }
    #endif
    E = max( E - cut, E * 0.12 );
    vec3 dl = g.xyz * 2.0 - 1.0; float k = clamp( length( dl ) * 1.05, 0.0, 1.0 );
    directLight.direction = normalize( ( viewMatrix * vec4( dl + wn * 0.02, 0.0 ) ).xyz ); directLight.visible = true;
    directLight.color = hlLamp * E * k;
    RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
    hlLampAmb = hlLamp * E * ( 1.0 - k * 0.85 ) * 0.6;
  }
#endif
`;
C.lights_fragment_begin = (begin.slice(0, spotAt)
  + `#if ! ( defined( USE_FOG ) && defined( USE_SHADOWMAP ) && ( NUM_SPOT_LIGHT_SHADOWS > 0 ) )\n${stockSpot}\n#endif\n`
  + begin.slice(spotEnd, dirAt) + sunBlock + lampBlock + begin.slice(dirEnd))
  .replace('vec3 geometryNormal = normal;', /* glsl */`
vec3 hlFlat = normal;
#if defined( USE_FOG ) && ! defined( FLAT_SHADED )
  hlFlat = normalize( vNormal );
  #ifdef DOUBLE_SIDED
    hlFlat *= faceDirection;
  #endif
#endif
vec3 geometryNormal = normal;`);

// ---------------------------------------------------------------- ambient by the grid
C.aomap_fragment += /* glsl */`
#if ${LIT}
  #ifdef USE_FOG
    if ( hlGridOn > 0.5 ) {
      vec3 wn = transformNormalByInverseViewMatrix( hlFlat, viewMatrix ), sn = transformNormalByInverseViewMatrix( geometryNormal, viewMatrix );
      vec4 g = gridAt( roomAt( cameraPosition + vFogW, cameraPosition + vFogW + wn * 0.32 ), 0.0 ); vec2 gd = g.ba * 2.0 - 1.0;
      float sky = pow( g.r, 0.72 ); // lifted a little: eyes and film both cheat in dim rooms
      sky *= clamp( 1.0 + 1.15 * dot( sn.xz, gd ), 0.3, 1.8 );
      // in a room light comes off every surface, so ceilings are not left with the dark underside of the sky
      float room = 1.0 - smoothstep( 0.12, 0.6, g.r );
      reflectedLight.indirectDiffuse = mix( reflectedLight.indirectDiffuse, hlMean * RECIPROCAL_PI * material.diffuseColor, room * 0.8 ) * ( sky + 0.12 );
      reflectedLight.indirectSpecular *= clamp( sky * 1.15, 0.015, 1.0 );
      reflectedLight.indirectDiffuse += ( hlBounce * g.g * g.g * clamp( 1.0 + 0.7 * dot( sn.xz, gd ), 0.4, 1.6 ) + hlLampAmb ) * RECIPROCAL_PI * material.diffuseColor;
    }
  #else
    reflectedLight.indirectDiffuse = reflectedLight.indirectDiffuse * hlViewer.x + hlLamp * hlViewer.z * ( 0.13 + 0.11 * normal.y ) * RECIPROCAL_PI * material.diffuseColor; // lamps hang overhead
    reflectedLight.indirectSpecular *= mix( 0.08, 1.0, hlViewer.x );
    reflectedLight.directDiffuse *= hlViewer.y;
    #ifdef STANDARD
      reflectedLight.directSpecular *= hlViewer.y;
    #endif
  #endif
#endif
`;
setAoChunk(C.aomap_fragment);
