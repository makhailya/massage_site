/** Hero scene: seamless studio backdrop, slate stage, basalt stones, lighting and camera (SPA-003/004). */
import * as THREE from '../../vendor/three/three.module.js';
import {
  LIGHTING_DEFAULTS,
  MATERIAL_DEFAULTS,
  SCENE_LIMITS,
  isCameraMode,
  isComposition,
} from '../config.js';
import { safeDispose } from '../core/lifecycle.js';
import { createLighting } from './lighting.js';
import { createCameraRig } from './camera.js';
import { createSlateMaterial, updateSlateMaterial } from './materials.js';
import { createStoneField } from './stones.js';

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
  return {
    basaltColor: color,
    roughness: clampSetting(Number(merged.roughness), SCENE_LIMITS.roughness, base.roughness),
    wetness: clampSetting(Number(merged.wetness), SCENE_LIMITS.wetness, base.wetness),
    relief: clampSetting(Number(merged.relief), SCENE_LIMITS.relief, base.relief),
    mineral: clampSetting(Number(merged.mineral), SCENE_LIMITS.mineral, base.mineral),
    droplets: Boolean(merged.droplets),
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
  // Broad warm glow centred above the stones so the upper frame reads as warm
  // atmosphere instead of dead black, fading to near-black edges without a horizon.
  const air = ctx.createLinearGradient(0, 0, 0, size);
  air.addColorStop(0, 'rgba(76, 54, 34, 0.92)');
  air.addColorStop(0.45, 'rgba(40, 30, 21, 0.6)');
  air.addColorStop(1, 'rgba(16, 14, 12, 0)');
  ctx.fillStyle = air;
  ctx.fillRect(0, 0, size, size);
  const glow = ctx.createRadialGradient(size * 0.52, size * 0.3, size * 0.03, size * 0.52, size * 0.3, size * 0.7);
  glow.addColorStop(0, 'rgba(112, 74, 42, 0.82)');
  glow.addColorStop(0.4, 'rgba(58, 41, 26, 0.58)');
  glow.addColorStop(0.75, 'rgba(24, 20, 16, 0.3)');
  glow.addColorStop(1, 'rgba(16, 14, 12, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, size, size);
  const vignette = ctx.createRadialGradient(size * 0.5, size * 0.5, size * 0.32, size * 0.5, size * 0.5, size * 0.78);
  vignette.addColorStop(0, 'rgba(16, 14, 12, 0)');
  vignette.addColorStop(1, 'rgba(9, 8, 7, 0.92)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.name = 'backdrop-gradient';
  return texture;
}

export function createHeroScene({
  renderer,
  scene,
  camera,
  quality,
  composition = 'zen-stack',
  cameraMode = 'CINEMATIC',
  lighting: initialLighting = {},
  material: initialMaterial = {},
  motionEnabled = true,
}) {
  let disposed = false;
  let wireframe = false;
  let lighting = sanitizeLighting(initialLighting);
  let material = sanitizeMaterial(initialMaterial);
  let currentComposition = isComposition(composition) ? composition : 'zen-stack';
  let progress = 0;

  scene.background = createBackdropTexture();
  scene.fog = new THREE.Fog(BACKGROUND_HEX, 9.5, 24);

  const root = new THREE.Group();
  root.name = 'hero-world';
  scene.add(root);

  // Dark slate stage: large seamless plane (never a visible disc/podium edge).
  const slateMaterial = createSlateMaterial({ wetness: material.wetness });
  slateMaterial.name = 'slate-stage';
  const slateGeometry = new THREE.PlaneGeometry(90, 90, 1, 1);
  const slate = new THREE.Mesh(slateGeometry, slateMaterial);
  slate.name = 'slate-stage';
  slate.rotation.x = -Math.PI / 2;
  slate.position.y = 0;
  slate.receiveShadow = true;
  root.add(slate);

  const lights = createLighting({ renderer, scene, quality });

  const stones = createStoneField({
    group: root,
    quality,
    composition: currentComposition,
    settings: material,
  });

  const cameraRig = createCameraRig({
    camera,
    composition: currentComposition,
    mode: cameraMode,
  });
  cameraRig.setMotionEnabled(motionEnabled);

  function applyToneMapping() {
    renderer.toneMapping = TONE_MAPPING[lighting.toneMapping] ?? THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = lighting.exposure;
  }

  function syncFocus() {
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
    updateSlateMaterial(slateMaterial, material.wetness);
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
    lights.applyQuality(profile);
    syncFocus();
    if (cameraRig.mode !== 'ORBIT') cameraRig.update(0);
  }

  function onResize(width, height) {
    if (disposed) return;
    cameraRig.setAspect(width, height);
  }

  function setWireframe(enabled) {
    wireframe = Boolean(enabled);
    stones.setWireframe(wireframe);
  }

  function update(frame) {
    if (disposed) return;
    cameraRig.update(frame.delta);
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
    updateSlateMaterial(slateMaterial, material.wetness);
    cameraRig.reset({ immediate: true });
  }

  function getStats() {
    const stoneStats = stones.getStats();
    return {
      ...stoneStats,
      composition: currentComposition,
      lighting: { ...lighting },
      camera: cameraRig.getState(),
      toneMapping: lighting.toneMapping,
      exposure: lighting.exposure,
      environment: lights.getStats(),
      progress,
      backdrop: 'procedural-gradient',
      stage: 'slate-plane',
    };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    scene.remove(root);
    root.remove(slate);
    safeDispose(() => slateGeometry.dispose());
    safeDispose(() => slateMaterial.dispose());
    safeDispose(() => stones.dispose());
    safeDispose(() => lights.dispose());
    safeDispose(() => cameraRig.dispose());
    if (scene.background && scene.background.isTexture) safeDispose(() => scene.background.dispose());
    if (scene.background) scene.background = null;
    scene.fog = null;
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
    cameraRig,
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
