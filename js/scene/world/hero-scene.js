/** Hero scene: seamless studio backdrop, slate stage, basalt stones, lighting and camera (SPA-003/004). */
import * as THREE from '../../vendor/three/three.module.js';
import {
  CANDLE_DEFAULTS, WATER_DEFAULTS, STEAM_DEFAULTS,
  LIGHTING_DEFAULTS,
  MATERIAL_DEFAULTS,
  SCENE_LIMITS,
  isCameraMode,
  isComposition,
} from '../config.js';
import { DisposableRegistry, safeDispose } from '../core/lifecycle.js';
import { createLighting } from './lighting.js';
import { createCameraRig } from './camera.js';
import { createSlateMaterial, setContactPads, updateSlateMaterial } from './materials.js';
import { createStoneField } from './stones.js';
import { createCandle } from './candle.js';
import { createWater } from './water.js';
import { createSteam } from './steam.js';

const BACKGROUND_HEX = 0x100e0c;
const BACKGROUND_CSS = '#100e0c';

const TONE_MAPPING = Object.freeze({
  ACES: THREE.ACESFilmicToneMapping,
  AGX: THREE.AgXToneMapping,
  NEUTRAL: THREE.NeutralToneMapping,
});

function clampSetting(value, range, fallback) {
  if (!Number.isFinite(value)) return fallback;
  return THREE.MathUtils.clamp(value, range[0], range[1]);
}

export function sanitizeLighting(input = {}, base = LIGHTING_DEFAULTS) {
  const merged = { ...base, ...input };
  return {
    key: clampSetting(Number(merged.key), SCENE_LIMITS.key, base.key),
    fill: clampSetting(Number(merged.fill), SCENE_LIMITS.fill, base.fill),
    rim: clampSetting(Number(merged.rim), SCENE_LIMITS.rim, base.rim),
    environment: clampSetting(Number(merged.environment), SCENE_LIMITS.environment, base.environment),
    exposure: clampSetting(Number(merged.exposure), SCENE_LIMITS.exposure, base.exposure),
    toneMapping: Object.hasOwn(TONE_MAPPING, merged.toneMapping) ? merged.toneMapping : base.toneMapping,
    shadows: Boolean(merged.shadows),
  };
}

export function sanitizeMaterial(input = {}, base = MATERIAL_DEFAULTS) {
  const merged = { ...base, ...input };
  const color = typeof merged.basaltColor === 'string' && /^#[0-9a-fA-F]{6}$/.test(merged.basaltColor) ? merged.basaltColor : base.basaltColor;
  const dropletMode = merged.dropletMode === 'transmission' || merged.dropletMode === 'fresnel'
    ? merged.dropletMode
    : base.dropletMode;
  return {
    basaltColor: color,
    roughness: clampSetting(Number(merged.roughness), SCENE_LIMITS.roughness, base.roughness),
    wetness: clampSetting(Number(merged.wetness), SCENE_LIMITS.wetness, base.wetness),
    relief: clampSetting(Number(merged.relief), SCENE_LIMITS.relief, base.relief),
    mineral: clampSetting(Number(merged.mineral), SCENE_LIMITS.mineral, base.mineral),
    droplets: Boolean(merged.droplets),
    dropletMode,
  };
}

/** Procedural seamless gradient backdrop (independent from the PMREM environment). */
function createBackdropTexture() {
  if (typeof document === 'undefined') return new THREE.Color(BACKGROUND_HEX);
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return new THREE.Color(BACKGROUND_HEX);
  ctx.fillStyle = BACKGROUND_CSS;
  ctx.fillRect(0, 0, size, size);

  const air = ctx.createLinearGradient(0, 0, 0, size);
  air.addColorStop(0, 'rgba(32, 23, 16, 0.62)');
  air.addColorStop(0.48, 'rgba(19, 15, 11, 0.42)');
  air.addColorStop(1, 'rgba(12, 10, 9, 0)');
  ctx.fillStyle = air;
  ctx.fillRect(0, 0, size, size);

  const glow = ctx.createRadialGradient(size * 0.84, size * 0.51, size * 0.02, size * 0.84, size * 0.51, size * 0.48);
  glow.addColorStop(0, 'rgba(112, 64, 29, 0.68)');
  glow.addColorStop(0.38, 'rgba(64, 39, 20, 0.46)');
  glow.addColorStop(0.76, 'rgba(23, 19, 15, 0.22)');
  glow.addColorStop(1, 'rgba(16, 14, 12, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);

  const vignette = ctx.createRadialGradient(size * 0.53, size * 0.48, size * 0.25, size * 0.53, size * 0.48, size * 0.86);
  vignette.addColorStop(0, 'rgba(16, 14, 12, 0)');
  vignette.addColorStop(1, 'rgba(7, 6, 5, 0.9)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, size, size);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.name = 'backdrop-gradient';
  return texture;
}

function slateRadius(angle) {
  return 1
    + Math.sin(angle * 3 + 0.42) * 0.082
    + Math.sin(angle * 5 - 1.16) * 0.048
    + Math.cos(angle * 9 + 0.74) * 0.022
    + Math.sin(angle*29+1.6)*.008 + Math.cos(angle*71)*.004;
}

function slateEdgeHeight(angle) {
  return -.032 + .019*Math.sin(13*angle) + .008*Math.cos(31*angle+.7)
    + .005*Math.sin(79*angle);

}

function createSlateTopGeometry() {
  const segments = 192;
  const halfWidth = 2.77;
  const halfDepth = 1.66;
  const ringScales = [0.2, 0.43, 0.7, 0.88, 0.982, 1.0];
  const positions = [0, 0, 0];
  const indices = [];
  let minRadius = Infinity;
  let maxRadius = -Infinity;

  for (const scale of ringScales) {
    for (let i = 0; i < segments; i += 1) {
      const angle = (i / segments) * Math.PI * 2;
      const radius = slateRadius(angle);
      const x = Math.cos(angle) * radius * halfWidth * scale;
      const z = Math.sin(angle) * radius * halfDepth * scale;
      positions.push(x, (slateEdgeHeight(angle)+0.029) * THREE.MathUtils.smoothstep(scale,0.70,1.0) - .029*THREE.MathUtils.smoothstep(scale,.982,1.), z);
      if (scale === 1) {
        const normalizedRadius = Math.hypot(x / halfWidth, z / halfDepth);
        minRadius = Math.min(minRadius, normalizedRadius);
        maxRadius = Math.max(maxRadius, normalizedRadius);
      }
    }
  }

  const firstRing = 1;
  for (let i = 0; i < segments; i += 1) {
    const current = firstRing + i;
    const next = firstRing + ((i + 1) % segments);
    indices.push(0, next, current);
  }
  for (let ring = 1; ring < ringScales.length; ring += 1) {
    const inner = 1 + (ring - 1) * segments;
    const outer = 1 + ring * segments;
    for (let i = 0; i < segments; i += 1) {
      const next = (i + 1) % segments;
      const a = inner + i;
      const b = inner + next;
      const c = outer + next;
      const d = outer + i;
      indices.push(a, c, d, a, b, c);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  geometry.userData.outlineVariance = maxRadius - minRadius;
  return geometry;
}

function createSlateBandGeometry({ yTop, yBottom, scaleTop, scaleBottom }) {
  const segments = 192;
  const halfWidth = 2.77;
  const halfDepth = 1.66;
  const positions = [];
  const indices = [];
  for (const [y, scale] of [[yTop, scaleTop], [yBottom, scaleBottom]]) {
    for (let i = 0; i < segments; i += 1) {
      const angle = (i / segments) * Math.PI * 2;
      const cut = Math.sin(angle*37+0.9) * 0.008 + Math.cos(angle*17) * 0.011;
      const radius = slateRadius(angle) + (-y * 7.5) * cut;
      positions.push(
        Math.cos(angle) * radius * halfWidth * scale,
        y + slateEdgeHeight(angle) * (1.0 + 2.0*y),
        Math.sin(angle) * radius * halfDepth * scale,
      );
    }
  }
  for (let i = 0; i < segments; i += 1) {
    const next = (i + 1) % segments;
    const top = i;
    const topNext = next;
    const bottom = segments + i;
    const bottomNext = segments + next;
    indices.push(top, topNext, bottomNext, top, bottomNext, bottom);
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

function* buildHeroScene({
  renderer,
  scene,
  camera,
  quality,
  composition = 'zen-stack',
  cameraMode = 'CINEMATIC',
  lighting: initialLighting = {},
  material: initialMaterial = {},
  candle: initialCandle = {}, water: initialWater = {}, steam: initialSteam = {},
  motionEnabled = true,
}, resources) {
  let disposed = false;
  let wireframe = false;
  let lighting = sanitizeLighting(initialLighting);
  let material = sanitizeMaterial(initialMaterial);
  let currentComposition = isComposition(composition) ? composition : 'zen-stack';
  let progress = 0;
  function dispose() {
    if (disposed) return;
    disposed = true;
    resources.dispose();
  }

  scene.background = createBackdropTexture();
  scene.fog = new THREE.FogExp2(BACKGROUND_HEX, 0.026);
  resources.add(() => {
    scene.background?.dispose?.();
    scene.background = null;
    scene.fog = null;
  });

  const root = new THREE.Group();
  root.name = 'hero-world';
  scene.add(root);
  resources.add(() => scene.remove(root));

  const groundGeometry = new THREE.PlaneGeometry(120, 120, 1, 1);
  // Dry dark studio floor, not a water surface. Its grazing highlights give
  // the slab weight; alpha falls to zero before the distant horizon.
  const groundMaterial = new THREE.MeshStandardMaterial({
    color: 0x23201c, roughness: 0.63, metalness: 0, transparent: true, depthWrite: false,
  });
  groundMaterial.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>',
      '#include <common>\nvarying vec3 vStageFloor;').replace('#include <begin_vertex>',
      '#include <begin_vertex>\nvStageFloor = (modelMatrix*vec4(position,1.)).xyz;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>',
      '#include <common>\nvarying vec3 vStageFloor;').replace('#include <color_fragment>', `#include <color_fragment>
      vec2 p = (vStageFloor.xz-vec2(.3,0.)) / vec2(5.4,5.1);
      float dist = dot(p,p);
      diffuseColor.a = .36*exp(-dist*1.90);
      diffuseColor.rgb *= mix(.24,1.,smoothstep(.59,1.42,length(p*2.8)));`);
  };
  const ground = new THREE.Mesh(groundGeometry, groundMaterial);
  ground.name = 'surrounding-ground';
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.19;
  ground.receiveShadow = true;
  root.add(ground);
  resources.add(() => { groundGeometry.dispose(); groundMaterial.dispose(); });

  const slateTopGeometry = createSlateTopGeometry();
  const slateGeometries = [
    slateTopGeometry,
    createSlateBandGeometry({ yTop: 0, yBottom: -0.075, scaleTop: 1, scaleBottom: 1.003 }),
    createSlateBandGeometry({ yTop: -0.075, yBottom: -0.16, scaleTop: 1.003, scaleBottom: 0.976 }),
  ];
  const slateMaterials = [
    createSlateMaterial({ wetness: material.wetness * 0.93, baseColor: 0x27282a, roughness: 0.74 }),
    createSlateMaterial({ wetness: material.wetness * 0.93, baseColor: 0x323134, roughness: 0.78 }),
    createSlateMaterial({ wetness: material.wetness * 0.93, baseColor: 0x2d3031, roughness: 0.77 }),
  ];
  const slate = new THREE.Group();
  slate.name = 'layered-slate-stage';
  slate.position.set(0.32, 0, 0.1);
  for (let i = 0; i < slateGeometries.length; i += 1) {
    const layer = new THREE.Mesh(slateGeometries[i], slateMaterials[i]);
    layer.name = ['slate-top', 'slate-upper-band', 'slate-lower-band'][i];
    layer.receiveShadow = true;
    layer.castShadow = true;
    slate.add(layer);
  }
  root.add(slate);
  resources.add(() => {
    slateGeometries.forEach(geometry => safeDispose(() => geometry.dispose()));
    slateMaterials.forEach(material => safeDispose(() => material.dispose()));
  });
  yield 'stage';

  const lights = createLighting({ renderer, scene, quality });
  resources.add(() => lights.dispose());
  yield 'lighting';

  const stones = createStoneField({
    group: root,
    quality,
    composition: currentComposition,
    settings: material,
  });
  resources.add(() => stones.dispose());
  yield 'stones';

  const candle = createCandle(root,quality.profile,initialCandle,currentComposition);
  resources.add(() => candle.dispose());
  const water = createWater({root,renderer,camera,profile:quality.profile,input:initialWater,ground,slate,stones:stones.stones,candle});
  resources.add(() => water.dispose());
  yield 'ritual';
  const steam = createSteam({root,renderer,camera,profile:quality.profile,input:initialSteam,stones:stones.stones,slate,candle,water});
  resources.add(() => steam.dispose());

  function applyCandle(next) {
    const result=candle.apply(next);cameraRig.setRitualFraming(result.enabled);water.refreshObjects();water.update(0);return result;
  }

  const cameraRig = createCameraRig({
    camera,
    composition: currentComposition,
    mode: cameraMode,
  });
  resources.add(() => cameraRig.dispose());
  cameraRig.setRitualFraming(candle.settings().enabled);
  cameraRig.setMotionEnabled(motionEnabled);

  function applyToneMapping() {
    renderer.toneMapping = TONE_MAPPING[lighting.toneMapping] ?? THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = lighting.exposure;
  }

  function syncFocus() {
    for (const mat of slateMaterials) setContactPads(mat,stones.stones);
    const frame = stones.frame;
    lights.setFocus({
      center: new THREE.Vector3(frame.center.x, Math.max(0.25, frame.center.y), frame.center.z),
      radius: frame.radius * 1.1,
    });
  }

  function applyStoneFrame({ immediate = false } = {}) {
    const frame = stones.frame;
    cameraRig.setFrame({
      center: frame.center,
      radius: frame.radius,
      detailPoint: frame.detailPoint,
      immediate,
    });
    if (immediate) cameraRig.update(0);
    syncFocus();
  }

  function setComposition(name, { immediate = false } = {}) {
    if (disposed || !isComposition(name)) return false;
    currentComposition = name;
    stones.setComposition(name);
    candle.setComposition(name);water.refreshObjects();steam.refreshObjects();
    cameraRig.setComposition(name, { immediate });
    // Recompute frame then move the camera smoothly (or immediately for tests).
    applyStoneFrame({ immediate });
    return true;
  }

  function setCameraMode(mode, { immediate = false, orbitTarget = null } = {}) {
    if (disposed || !isCameraMode(mode)) return false;
    if (orbitTarget) cameraRig.setOrbitTarget(orbitTarget);
    return cameraRig.setMode(mode, { immediate });
  }

  function setCameraProgress(value) {
    progress = cameraRig.setProgress(value);
    return progress;
  }

  function applyLighting(next = {}) {
    if (disposed) return getLighting();
    lighting = sanitizeLighting(next, lighting);
    lights.applySettings(lighting);
    applyToneMapping();
    return getLighting();
  }

  function applyMaterial(next = {}) {
    if (disposed) return getMaterial();
    material = sanitizeMaterial(next, material);
    stones.applyMaterial(material);
    for (const slateMaterial of slateMaterials) updateSlateMaterial(slateMaterial, material.wetness * 0.93);
    return getMaterial();
  }

  function getLighting() {
    return { ...lighting };
  }

  function getMaterial() {
    return { ...material };
  }

  function applyQuality(profile) {
    if (disposed) return;
    stones.applyQuality(profile);
    candle.applyQuality(profile);water.applyQuality(profile);steam.applyQuality(profile);steam.refreshObjects();
    lights.applyQuality(profile);
    syncFocus();
    if (cameraRig.mode !== 'ORBIT') cameraRig.update(0);
  }

  function onResize(width, height) {
    if (disposed) return;
    cameraRig.setAspect(width, height);water.refreshObjects();steam.refreshObjects();
  }

  function setWireframe(enabled) {
    wireframe = Boolean(enabled);
    stones.setWireframe(wireframe);
  }

  function update(frame) {
    if (disposed) return;
    cameraRig.update(frame.delta);
    candle.update(frame.delta); water.update(frame.delta); steam.update(frame.delta);
  }

  function resetCamera() {
    if (disposed) return;
    cameraRig.reset({ immediate: true });
  }

  function resetAll() {
    if (disposed) return;
    lighting = sanitizeLighting({}, LIGHTING_DEFAULTS);
    material = sanitizeMaterial({}, MATERIAL_DEFAULTS);
    lights.applySettings(lighting);
    applyToneMapping();
    stones.applyMaterial(material);
    stones.reset();
    applyCandle(CANDLE_DEFAULTS);water.apply(WATER_DEFAULTS);steam.apply(STEAM_DEFAULTS);steam.refreshObjects();
    for (const slateMaterial of slateMaterials) updateSlateMaterial(slateMaterial, material.wetness * 0.93);
    cameraRig.reset({ immediate: true });
  }

  function getStats() {
    const stoneStats = stones.getStats();
    return {
      ...stoneStats,
      candle: candle.settings(), water:water.settings(),
      flameState:{...candle.state,position:candle.state.position.toArray()},
      candleDiagnostics:candle.getStats(),waterDiagnostics:water.getStats(),
      steam: steam.settings(), steamDiagnostics: steam.getStats(),
      composition: currentComposition,
      lighting: { ...lighting },
      camera: cameraRig.getState(),
      toneMapping: lighting.toneMapping,
      exposure: lighting.exposure,
      environment: lights.getStats(),
      progress,
      backdrop: 'procedural-gradient',
      stage: 'layered-slate',
      stageLayers: slate.children.length,
      stageOutlineVariance: slateTopGeometry.userData.outlineVariance,
    };
  }

  // Initial setup.
  applyToneMapping();
  lights.applySettings(lighting);
  applyStoneFrame({ immediate: true });
  cameraRig.setComposition(currentComposition, { immediate: true });
  cameraRig.setMode(cameraRig.mode, { immediate: true });

  return {
    root,
    slate,
    stones,
    lights,
    cameraRig, candle, water, steam,
    applyCandle,applyWater:water.apply,getCandle:candle.settings,getWater:water.settings,
    testRipple:water.testRipple,waterPointer:water.pointer,beforeRender:water.beforeRender,
    applySteam:steam.apply,getSteam:steam.settings,steamPointer:steam.pointer,testSteamInteraction:steam.testInteraction,setSteamProgress:steam.setProgress,
    onContextRestored() { water.onContextRestored(); steam.onContextRestored?.(); },
    setComposition,
    setCameraMode,
    setCameraProgress,
    setMotionEnabled(value) {
      cameraRig.setMotionEnabled(value);
    },
    applyLighting,
    applyMaterial,
    getLighting,
    getMaterial,
    applyQuality,
    onResize,
    setWireframe,
    update,
    resetCamera,
    resetAll,
    getStats,
    dispose,
  };

}

// Scene Lab keeps the synchronous contract; website yields between identical stages.
export function createHeroScene(options) {
  const resources = new DisposableRegistry();
  const stages = buildHeroScene(options, resources);
  try {
    let result = stages.next();
    while (!result.done) result = stages.next();
    return result.value;
  } catch (error) {
    resources.dispose();
    throw error;
  }
}

export async function createHeroSceneProgressive(options, yieldTask, ensureInitializing) {
  const resources = new DisposableRegistry();
  const stages = buildHeroScene(options, resources);
  try {
    let result = stages.next();
    while (!result.done) {
      await yieldTask();
      ensureInitializing();
      result = stages.next();
    }
    return result.value;
  } catch (error) {
    resources.dispose();
    throw error;
  } finally {
    stages.return();
  }
}
