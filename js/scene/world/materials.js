/** Procedural PBR materials for basalt stones and the slate stage (SPA-004). */
import * as THREE from '../../vendor/three/three.module.js';

const NOISE_GLSL = /* glsl */ `
float procHash(vec3 p) {
  p = fract(p * 0.1031);
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}
float procNoise(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float n000 = procHash(i);
  float n100 = procHash(i + vec3(1.0, 0.0, 0.0));
  float n010 = procHash(i + vec3(0.0, 1.0, 0.0));
  float n110 = procHash(i + vec3(1.0, 1.0, 0.0));
  float n001 = procHash(i + vec3(0.0, 0.0, 1.0));
  float n101 = procHash(i + vec3(1.0, 0.0, 1.0));
  float n011 = procHash(i + vec3(0.0, 1.0, 1.0));
  float n111 = procHash(i + vec3(1.0, 1.0, 1.0));
  return mix(
    mix(mix(n000, n100, f.x), mix(n010, n110, f.x), f.y),
    mix(mix(n001, n101, f.x), mix(n011, n111, f.x), f.y),
    f.z
  );
}
float procFbm(vec3 p) {
  float sum = procNoise(p) * 0.62;
  sum += procNoise(p * 2.13 + 7.1) * 0.38;
  return sum;
}
`;

function patchProceduralMaterial(material, options) {
  const uniforms = {
    uBaseColor: { value: new THREE.Color(options.baseColor || 0x242424) },
    uRoughness: { value: options.roughness ?? 0.5 },
    uWetness: { value: options.wetness ?? 0.55 },
    uRelief: { value: options.relief ?? 0.55 },
    uMineral: { value: options.mineral ?? 0.5 },
    uPatternScale: { value: options.patternScale ?? 1.0 },
    uBumpScale: { value: options.bumpScale ?? 0.014 },
    uRoughRange: { value: new THREE.Vector2(options.roughMin ?? 0.26, options.roughMax ?? 0.86) },
    uWetRough: { value: new THREE.Vector2(options.wetRoughMin ?? 0.12, options.wetRoughMax ?? 0.24) },
    uWetThreshold: { value: new THREE.Vector2(options.wetLow ?? 0.9, options.wetHigh ?? 0.4) },
    uClearcoat: { value: new THREE.Vector2(options.clearcoatBase ?? 0.04, options.clearcoatWet ?? 0.92) },
    uMineralColor: { value: new THREE.Color(options.mineralColor ?? 0x555a5e) },
    uDarkenWet: { value: options.darkenWet ?? 0.45 },
    uSurfaceOffset: { value: new THREE.Vector3(...(options.surfaceOffset || [0, 0, 0])) },
  };
  material.userData.procUniforms = uniforms;

  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        '#include <common>\nattribute vec3 aStoneSeed;\nvarying vec3 vProcPos;\nvarying vec3 vProcNormal;\nvarying vec3 vStoneSeed;'
      )
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvProcPos = position;\nvProcNormal = normal;\nvStoneSeed = aStoneSeed;'
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
uniform mat3 normalMatrix;
uniform vec3 uBaseColor;
uniform float uRoughness;
uniform float uWetness;
uniform float uRelief;
uniform float uMineral;
uniform float uPatternScale;
uniform float uBumpScale;
uniform vec2 uRoughRange;
uniform vec2 uWetRough;
uniform vec2 uWetThreshold;
uniform vec2 uClearcoat;
uniform vec3 uMineralColor;
uniform float uDarkenWet;
uniform vec3 uSurfaceOffset;
varying vec3 vProcPos;
varying vec3 vProcNormal;
varying vec3 vStoneSeed;
${NOISE_GLSL}`
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
float gWet = 0.0;
{
  vec3 bP = (vProcPos + uSurfaceOffset + vStoneSeed) * uPatternScale;
  float bMacro = procFbm(bP * 2.15 + 3.1);
  float bMeso = procFbm(bP * 6.8 + vec3(1.7, 4.3, 2.1));
  float bFine = procNoise(bP * 18.0 + 5.3);
  float bWetField = procFbm(bP * 1.85 + vec3(4.1, 8.3, 2.7));
  float bWetEdge = mix(uWetThreshold.x, uWetThreshold.y, clamp(uWetness, 0.0, 1.0));
  gWet = smoothstep(bWetEdge, bWetEdge + 0.18, bWetField) * smoothstep(0.0, 0.08, uWetness);
  float bMineral = smoothstep(0.7, 0.92, bFine) * uMineral;
  vec3 bBase = uBaseColor * (0.78 + 0.34 * bMacro + 0.1 * (bMeso - 0.5));
  bBase = mix(bBase, uMineralColor * (0.62 + 0.32 * bFine), bMineral * 0.32);
  bBase *= mix(1.0, uDarkenWet, gWet);
  diffuseColor.rgb = bBase;
}
float procWet = gWet;`
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
{
  vec3 bP = (vProcPos + uSurfaceOffset + vStoneSeed) * uPatternScale;
  float bRoughVar = procFbm(bP * 3.4 + 7.7);
  float bRoughFine = procNoise(bP * 20.0 + 2.1);
  float bDry = uRoughness * (0.88 + 0.2 * bRoughVar) + (bRoughFine - 0.5) * 0.07 * (0.4 + uMineral);
  roughnessFactor = clamp(bDry, uRoughRange.x, uRoughRange.y);
  float bWetRough = mix(uWetRough.x, uWetRough.y, bRoughFine);
  roughnessFactor = mix(roughnessFactor, bWetRough, procWet);
}`
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
{
  vec3 bP = (vProcPos + uSurfaceOffset) * uPatternScale * 16.0;
  float eps = 0.06;
  float h0 = procNoise(bP);
  float hx = procNoise(bP + vec3(eps, 0.0, 0.0));
  float hy = procNoise(bP + vec3(0.0, eps, 0.0));
  float hz = procNoise(bP + vec3(0.0, 0.0, eps));
  vec3 grad = vec3(hx - h0, hy - h0, hz - h0) / eps;
  vec3 objN = normalize(vProcNormal);
  grad -= objN * dot(grad, objN);
  vec3 bumped = normalize(objN - grad * uRelief * uBumpScale);
  normal = normalize(normalMatrix * bumped);
}`
      )
      .replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
#ifdef USE_CLEARCOAT
  material.clearcoat = clamp(uClearcoat.x + procWet * uClearcoat.y, 0.0, 0.42);
  material.clearcoatRoughness = mix(0.3, 0.12, procWet);
#endif`
      );
  };
  material.customProgramCacheKey = () => `procedural-${options.kind || 'mineral'}`;
}

/** Dark wet basalt: matte graphite body, mineral flecks, smooth glossy wet patches. */
export function createWaterLensMaterial(mode = 'fresnel') {
  if (mode === 'transmission') {
    const material = new THREE.MeshPhysicalMaterial({
      color: 0xc7d7de,
      roughness: 0.045,
      metalness: 0,
      transmission: 0.94,
      thickness: 0.16,
      ior: 1.333,
      attenuationColor: 0xa9bbc4,
      attenuationDistance: 2.8,
      clearcoat: 0.46,
      clearcoatRoughness: 0.045,
      specularIntensity: 1,
      envMapIntensity: 1.55,
    });
    material.name = 'water-lens-transmission';
    return material;
  }

  const material = new THREE.MeshPhysicalMaterial({
    color: 0x303d44,
    roughness: 0.1,
    metalness: 0,
    ior: 1.333,
    clearcoat: 0.76,
    clearcoatRoughness: 0.035,
    specularIntensity: 1,
    envMapIntensity: 2.1,
  });
  material.name = 'water-lens-fresnel';
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>
float lensFacing = clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0);
float lensFresnel = pow(1.0 - lensFacing, 5.0);
vec3 lensCore = vec3(0.012, 0.018, 0.022);
vec3 lensEdge = vec3(0.2, 0.29, 0.34);
diffuseColor.rgb = mix(lensCore, lensEdge, clamp(lensFresnel * 1.4, 0.0, 1.0));
roughnessFactor = mix(0.14, 0.055, lensFresnel);`,
    );
  };
  material.customProgramCacheKey = () => 'water-lens-fresnel-v1';
  return material;
}

export function createBasaltMaterial(settings = {}) {
  const material = new THREE.MeshPhysicalMaterial({
    color: settings.basaltColor ?? 0x242424,
    roughness: settings.roughness ?? 0.62,
    metalness: 0.0,
    clearcoat: 0.06,
    clearcoatRoughness: 0.22,
    ior: 1.48,
    specularIntensity: 0.42,
    envMapIntensity: 0.82,
  });
  patchProceduralMaterial(material, {
    kind: 'basalt',
    baseColor: settings.basaltColor ?? 0x242424,
    roughness: settings.roughness ?? 0.62,
    wetness: settings.wetness ?? 0.55,
    relief: settings.relief ?? 0.34,
    mineral: settings.mineral ?? 0.38,
    patternScale: 1.0,
    bumpScale: 0.016,
    roughMin: 0.52,
    roughMax: 0.84,
    wetRoughMin: 0.16,
    wetRoughMax: 0.27,
    wetLow: 0.74,
    wetHigh: 0.58,
    clearcoatBase: 0.035,
    clearcoatWet: 0.24,
    mineralColor: 0x686b6d,
    darkenWet: 0.82,
  });
  return material;
}

export function updateBasaltMaterial(material, settings = {}) {
  const u = material?.userData?.procUniforms;
  if (!u) return;
  if (settings.basaltColor !== undefined) u.uBaseColor.value.set(settings.basaltColor);
  if (settings.roughness !== undefined) u.uRoughness.value = settings.roughness;
  if (settings.wetness !== undefined) u.uWetness.value = settings.wetness;
  if (settings.relief !== undefined) u.uRelief.value = settings.relief;
  if (settings.mineral !== undefined) u.uMineral.value = settings.mineral;
}

/** Wet dark slate stage: large-scale mineral variation, soft reflections, fade into fog. */
export function createSlateMaterial(settings = {}) {
  const color = settings.color ?? 0x141617;
  const baseColor = settings.baseColor ?? color;
  const roughness = settings.roughness ?? 0.86;
  const material = new THREE.MeshPhysicalMaterial({
    color,
    roughness,
    metalness: 0.0,
    clearcoat: 0.005,
    clearcoatRoughness: 0.5,
    specularIntensity: 0.12,
    envMapIntensity: 0.06,
  });
  patchProceduralMaterial(material, {
    kind: 'slate',
    baseColor,
    roughness,
    wetness: settings.wetness ?? 0.16,
    relief: 0.22,
    mineral: 0.18,
    patternScale: 0.48,
    bumpScale: 0.009,
    roughMin: 0.72,
    roughMax: 0.94,
    wetRoughMin: 0.3,
    wetRoughMax: 0.42,
    wetLow: 0.82,
    wetHigh: 0.6,
    clearcoatBase: 0.005,
    clearcoatWet: 0.05,
    mineralColor: 0x191c1e,
    darkenWet: 0.9,
  });
  return material;
}

export function updateSlateMaterial(material, wetness = 0.5) {
  const u = material?.userData?.procUniforms;
  if (u) u.uWetness.value = wetness;
}
