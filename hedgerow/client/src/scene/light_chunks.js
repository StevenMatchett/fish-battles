// One lighting model for every lit material in the game, whoever made it. Import this before any material
// compiles: it edits three's shader chunks and hands the shared uniforms below to every material.
//  - ambient light (scene.environment) is scaled by a baked grid: how much sky each spot sees, and from where
//  - the sun has three shadow maps: 0 moving things near the viewer (every frame), 1 the still world near the
//    viewer (redrawn every few metres walked), 2 the whole town (drawn once)
//  - street lamps come from the same grid (true occlusion, any number of them); shadowed spot lights only
//    subtract the light that moving things block
//  - rain-wet ground, aerial perspective by day, fog by night
import * as THREE from 'three';
import { GRID, SUN_DIR } from './light_const.js';

const blank = new THREE.Data3DTexture(new Uint8Array([255, 0, 128, 128]), 1, 1, 1);
blank.needsUpdate = true;
export const L = {
  uGrid: { value: blank }, // RGBA8: lower half sky, bounce, dir.xz; upper half lamp dir.xyz, sqrt irradiance
  uGridOn: { value: 0 },
  uBounce: { value: new THREE.Color(0, 0, 0) }, // sunlight thrown back by walls and ground
  uLamp: { value: new THREE.Color(0, 0, 0) }, // irradiance 1 m from a lamp; black by day
  uViewer: { value: new THREE.Vector3(1, 1, 0) }, // sky, sun and lamp light where the viewer stands (for the hands)
  uSunDir: { value: new THREE.Vector3(...SUN_DIR) },
  uFogSky: { value: new THREE.Color(0.5, 0.55, 0.6) },
  uFogSun: { value: new THREE.Color(1, 0.8, 0.5) },
  uFogK: { value: new THREE.Vector4(0.002, 0.0026, 0.0036, 0.05) }, // extinction per metre rgb, height falloff
  uWet: { value: new THREE.Vector2(0.2, 0.2) }, // damp, puddles
  uShade: { value: 6 }, // shadow taps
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
export const GRID_GLSL = /* glsl */`
  uniform sampler3D uGrid; uniform float uGridOn;
  vec4 gridAt(vec3 p, float layer) {
    vec3 q = (p - vec3(${GRID.x.toFixed(2)}, ${GRID.y.toFixed(2)}, ${GRID.z.toFixed(2)})) / vec3(${(GRID.nx * GRID.s).toFixed(2)}, ${(GRID.ny * GRID.s).toFixed(2)}, ${(GRID.nz * GRID.s).toFixed(2)});
    q.y = (clamp(q.y, ${(0.5 / GRID.ny).toFixed(5)}, ${(1 - 0.5 / GRID.ny).toFixed(5)}) + layer) * 0.5;
    return textureLod(uGrid, q, 0.0);
  }
`;
const LIT = '( defined( STANDARD ) || defined( LAMBERT ) || defined( PHONG ) )';
const C = THREE.ShaderChunk;

C.fog_pars_vertex += '\n#ifdef USE_FOG\n varying vec3 vFogW;\n#endif\n';
C.fog_vertex += '\n#ifdef USE_FOG\n vFogW = ( vec4( mvPosition.xyz, 0.0 ) * viewMatrix ).xyz;\n#endif\n';
C.fog_pars_fragment += /* glsl */`
#ifndef HEDGE_LIGHT
#define HEDGE_LIGHT
uniform vec3 uBounce, uLamp, uViewer, uSunDir, uFogSky, uFogSun; uniform vec4 uFogK; uniform vec2 uWet;
${GRID_GLSL}
#ifdef USE_FOG
  varying vec3 vFogW;
#endif
float hWet = 0.0, hPuddle = 0.0; vec3 hLampAmb = vec3( 0.0 );
float hHash( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
float hNoise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( hHash( i ), hHash( i + vec2( 1, 0 ) ), f.x ), mix( hHash( i + vec2( 0, 1 ) ), hHash( i + vec2( 1, 1 ) ), f.x ), f.y ); }
#endif
`;
// Aerial perspective: far things lose contrast and take the sky's colour, warmer towards the sun. Fog hugs the ground.
C.fog_fragment = /* glsl */`
#ifdef USE_FOG
  {
    float d = length( vFogW ); vec3 v = vFogW / max( d, 1e-3 );
    float y0 = max( cameraPosition.y, -0.5 ), h = v.y * d * uFogK.w;
    float len = d * exp( - y0 * uFogK.w ) * ( abs( h ) > 1e-3 ? ( 1.0 - exp( - h ) ) / h : 1.0 );
    vec3 tr = exp( - len * uFogK.rgb );
    float s = max( dot( v, uSunDir ), 0.0 );
    vec3 haze = uFogSky + uFogSun * ( pow( s, 6.0 ) * 0.7 + 0.12 * s );
    haze += uLamp * pow( gridAt( cameraPosition + vFogW, 1.0 ).a, 2.0 ) * 0.03 * uGridOn;
    gl_FragColor.rgb = gl_FragColor.rgb * tr + haze * ( 1.0 - tr );
  }
#endif
`;

// ---------------------------------------------------------------- wet ground
C.roughnessmap_fragment += /* glsl */`
#if defined( USE_FOG ) && ! defined( FLAT_SHADED )
  {
    vec3 wp = cameraPosition + vFogW; float up = transformNormalByInverseViewMatrix( normalize( vNormal ), viewMatrix ).y;
    float open = mix( 1.0, smoothstep( 0.25, 0.6, gridAt( wp + vec3( 0.0, 0.4, 0.0 ), 0.0 ).r ), uGridOn );
    float n = hNoise( wp.xz * 0.45 ) * 0.62 + hNoise( wp.xz * 1.3 + 7.0 ) * 0.28 + hNoise( wp.xz * 5.1 ) * 0.1;
    hWet = open * uWet.x * smoothstep( 0.2, 0.95, up ) * ( 0.65 + 0.35 * n );
    float level = 1.0 - uWet.y;
    hPuddle = open * smoothstep( 0.97, 0.995, up ) * smoothstep( level, level + 0.09, n ) * step( wp.y, 0.12 ) * step( -0.3, wp.y );
    float w = max( hWet, hPuddle );
    diffuseColor.rgb *= 1.0 - 0.42 * w;
    roughnessFactor = mix( roughnessFactor, mix( roughnessFactor * 0.42, 0.06, hPuddle ), w );
  }
#endif
`;

// ---------------------------------------------------------------- sun cascades and lamps
const SHADOW_FN = /* glsl */`
#if defined( USE_SHADOWMAP ) && defined( SHADOWMAP_TYPE_PCF )
  uniform float uShade;
  float hShadow( sampler2DShadow map, float texel, float bias, float radius, vec3 c ) {
    float phi = interleavedGradientNoise( gl_FragCoord.xy ) * PI2, s = 0.0; int n = int( uShade );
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
      if ( w < 1.0 ) sh += ( 1.0 - w ) * hShadow( directionalShadowMap[ 1 ], 1.0 / directionalLightShadows[ 1 ].shadowMapSize.x, directionalLightShadows[ 1 ].shadowBias, directionalLightShadows[ 1 ].shadowRadius, c1 );
      if ( w > 0.0 ) sh += w * ( e2 < 1.0 && c2.z < 1.0 ? hShadow( directionalShadowMap[ 2 ], 1.0 / directionalLightShadows[ 2 ].shadowMapSize.x, directionalLightShadows[ 2 ].shadowBias, directionalLightShadows[ 2 ].shadowRadius, c2 ) : 1.0 );
      if ( sh > 0.0 && e0 < 1.0 ) sh = min( sh, mix( hShadow( directionalShadowMap[ 0 ], 1.0 / directionalLightShadows[ 0 ].shadowMapSize.x, directionalLightShadows[ 0 ].shadowBias, directionalLightShadows[ 0 ].shadowRadius, c0 ), 1.0, smoothstep( 0.8, 1.0, e0 ) ) );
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
  if ( uLamp.r > 0.0 && uGridOn > 0.5 ) {
    vec3 wp = cameraPosition + vFogW, wn = transformNormalByInverseViewMatrix( hFlat, viewMatrix );
    vec4 g = gridAt( wp + wn * 0.32, 1.0 ); float E = g.a * g.a, cut = 0.0;
    #if defined( USE_SHADOWMAP ) && ( NUM_SPOT_LIGHT_SHADOWS > 0 ) && defined( SHADOWMAP_TYPE_PCF )
      if ( receiveShadow ) {
        vec3 up = ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz; vec3 lv, sc; float r2, sw;
        #pragma unroll_loop_start
        for ( int i = 0; i < NUM_SPOT_LIGHT_SHADOWS; i ++ ) {
          lv = spotLights[ i ].position - geometryPosition; r2 = dot( lv, lv ); sc = vSpotLightCoord[ i ].xyz / vSpotLightCoord[ i ].w;
          sw = 1.0 - smoothstep( 0.8, 1.0, max( abs( sc.x - 0.5 ), abs( sc.y - 0.5 ) ) * 2.0 );
          if ( sw > 0.0 && sc.z < 1.0 && vSpotLightCoord[ i ].w > 0.0 && r2 < 196.0 )
            cut += sw * spotLights[ i ].color.r / max( r2, 0.5 ) * ( 0.3 + 0.7 * min( 1.0, 0.9 + 0.9 * dot( lv, up ) / sqrt( r2 ) ) ) * ( 1.0 - hShadow( spotShadowMap[ i ], 1.0 / spotLightShadows[ i ].shadowMapSize.x, spotLightShadows[ i ].shadowBias, spotLightShadows[ i ].shadowRadius, sc ) );
        }
        #pragma unroll_loop_end
      }
    #endif
    E = max( E - cut, E * 0.12 );
    vec3 dl = g.xyz * 2.0 - 1.0; float k = clamp( length( dl ) * 1.05, 0.0, 1.0 );
    directLight.direction = normalize( ( viewMatrix * vec4( dl + wn * 0.02, 0.0 ) ).xyz ); directLight.visible = true;
    directLight.color = uLamp * E * k;
    RE_Direct( directLight, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight );
    hLampAmb = uLamp * E * ( 1.0 - k * 0.85 ) * 0.6;
  }
#endif
`;
C.lights_fragment_begin = (begin.slice(0, spotAt)
  + `#if ! ( defined( USE_FOG ) && defined( USE_SHADOWMAP ) && ( NUM_SPOT_LIGHT_SHADOWS > 0 ) )\n${stockSpot}\n#endif\n`
  + begin.slice(spotEnd, dirAt) + sunBlock + lampBlock + begin.slice(dirEnd))
  .replace('vec3 geometryNormal = normal;', /* glsl */`
vec3 hFlat = normal;
#if defined( USE_FOG ) && ! defined( FLAT_SHADED )
  hFlat = normalize( vNormal );
  #ifdef DOUBLE_SIDED
    hFlat *= faceDirection;
  #endif
#endif
vec3 geometryNormal = normalize( mix( normal, hFlat, hPuddle * 0.96 ) );`);

// ---------------------------------------------------------------- ambient by the grid
C.aomap_fragment += /* glsl */`
#if ${LIT}
  #ifdef USE_FOG
    if ( uGridOn > 0.5 ) {
      vec3 wn = transformNormalByInverseViewMatrix( hFlat, viewMatrix ), sn = transformNormalByInverseViewMatrix( geometryNormal, viewMatrix );
      vec4 g = gridAt( cameraPosition + vFogW + wn * 0.32, 0.0 ); vec2 gd = g.ba * 2.0 - 1.0;
      float sky = pow( g.r, 0.72 ); // lifted a little: eyes and film both cheat in dim rooms
      sky *= clamp( 1.0 + 1.15 * dot( sn.xz, gd ), 0.3, 1.8 );
      reflectedLight.indirectDiffuse *= sky + 0.07;
      reflectedLight.indirectSpecular *= clamp( sky * 1.15, 0.015, 1.0 );
      reflectedLight.indirectDiffuse += ( uBounce * g.g * g.g * clamp( 1.0 + 0.7 * dot( sn.xz, gd ), 0.4, 1.6 ) + hLampAmb ) * RECIPROCAL_PI * material.diffuseColor;
    }
  #else
    reflectedLight.indirectDiffuse = reflectedLight.indirectDiffuse * uViewer.x + uLamp * uViewer.z * 0.5 * RECIPROCAL_PI * material.diffuseColor;
    reflectedLight.indirectSpecular *= mix( 0.08, 1.0, uViewer.x );
    reflectedLight.directDiffuse *= uViewer.y;
    #ifdef STANDARD
      reflectedLight.directSpecular *= uViewer.y;
    #endif
  #endif
#endif
`;
