// Shared shader patches: animated caustics + plant sway. Patching built-in materials
// keeps lighting and fog intact.
export const globalUniforms = {
  uTime: { value: 0 },
};

const CAUSTIC_GLSL = /* glsl */ `
uniform float uTime;
uniform float uCaustic;
varying vec3 vCWorld;
float causticAt(vec2 p, float t) {
  vec2 i = p;
  float c = 1.0;
  float inten = 0.005;
  for (int n = 0; n < 3; n++) {
    float tt = t * (1.0 - (3.5 / float(n + 1)));
    i = p + vec2(cos(tt - i.x) + sin(tt + i.y), sin(tt - i.y) + cos(tt + i.x));
    c += 1.0 / length(vec2(p.x / (sin(i.x + tt) / inten), p.y / (cos(i.y + tt) / inten)));
  }
  c /= 3.0;
  c = 1.17 - pow(c, 1.4);
  return clamp(pow(abs(c), 8.0), 0.0, 1.6);
}
`;

const WORLD_VARYING_VERT = /* glsl */ `
#include <project_vertex>
{
  vec4 cwp = vec4(transformed, 1.0);
  #ifdef USE_INSTANCING
    cwp = instanceMatrix * cwp;
  #endif
  vCWorld = (modelMatrix * cwp).xyz;
}
`;

/**
 * Adds caustic light patterns (projected from above) to a material.
 * @param {THREE.Material} material
 * @param {number} strength
 * @param {'top'|'front'} mode top = project on xz (floor), front = on xy (back wall)
 */
export function addCaustics(material, strength = 0.6, mode = 'top') {
  const prev = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    if (prev) prev(shader, renderer);
    shader.uniforms.uTime = globalUniforms.uTime;
    shader.uniforms.uCaustic = { value: strength };
    shader.vertexShader = 'varying vec3 vCWorld;\n' + shader.vertexShader.replace('#include <project_vertex>', WORLD_VARYING_VERT);
    const proj = mode === 'top' ? 'vCWorld.xz * 0.22 + vec2(0.0, vCWorld.y * 0.05)' : 'vec2(vCWorld.x * 0.16, vCWorld.y * 0.1 + vCWorld.z * 0.1)';
    const fade = mode === 'top' ? 'clamp(1.0 - vCWorld.y / 22.0, 0.25, 1.0)' : 'smoothstep(-2.0, 30.0, vCWorld.y) * 0.8 + 0.2';
    shader.fragmentShader = CAUSTIC_GLSL + shader.fragmentShader.replace(
      '#include <opaque_fragment>',
      `#include <opaque_fragment>
      {
        vec2 cp = ${proj};
        float cst = causticAt(cp + vec2(3.0, 7.0), uTime * 0.45 + 23.0);
        float cst2 = causticAt(cp * 1.7 + vec2(11.0, 2.0), uTime * 0.35 + 7.0);
        float cv = (cst * 0.7 + cst2 * 0.3) * ${fade};
        gl_FragColor.rgb += vec3(0.55, 0.85, 1.0) * cv * uCaustic * (0.35 + diffuseColor.rgb * 0.8);
      }`,
    );
  };
  material.customProgramCacheKey = () => 'caustic-' + mode + strength;
  material.needsUpdate = true;
  return material;
}

/**
 * Plant sway in the vertex shader. Phase comes from the object's world position.
 * @param {THREE.Material} material
 * @param {number} height approx plant height (local units) for falloff
 */
export function addSway(material, height = 6, amount = 0.6) {
  const prev = material.onBeforeCompile;
  material.onBeforeCompile = (shader, renderer) => {
    if (prev) prev(shader, renderer);
    shader.uniforms.uTime = globalUniforms.uTime;
    shader.vertexShader = 'uniform float uTime;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      {
        vec3 op = vec3(modelMatrix[3][0], modelMatrix[3][1], modelMatrix[3][2]);
        float h = clamp(position.y / ${height.toFixed(2)}, 0.0, 1.5);
        float w = h * h;
        float ph = op.x * 0.35 + op.z * 0.5 + position.x * 0.18 + position.z * 0.3;
        transformed.x += (sin(uTime * 1.1 + ph) * 0.7 + sin(uTime * 2.3 + ph * 1.7) * 0.3) * w * ${amount.toFixed(2)};
        transformed.z += cos(uTime * 0.9 + ph) * w * ${(amount * 0.5).toFixed(2)};
      }`,
    );
  };
  material.customProgramCacheKey = () => 'sway' + height + '-' + amount;
  material.needsUpdate = true;
  return material;
}
