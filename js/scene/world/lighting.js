/** Cinematic studio lighting, procedural PMREM environment and shadow setup (SPA-003). */
import * as THREE from '../../vendor/three/three.module.js';
import { LIGHTING_DEFAULTS } from '../config.js';
import { disposeObject3D, safeDispose } from '../core/lifecycle.js';

const BASE_INTENSITY = Object.freeze({
  key: 1.94,
  fill: 2.6,
  rim: 3.3,
  hemi: 0.28,
  environment: 0.92,
});

function panel(scene, { width, height, position, rgb, intensity, lookAt = [0, 0.5, 0] }) {
  const material = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  material.color.setRGB(rgb[0] * intensity, rgb[1] * intensity, rgb[2] * intensity, THREE.LinearSRGBColorSpace);
  const geometry = new THREE.PlaneGeometry(width, height);
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(...position);
  mesh.lookAt(...lookAt);
  scene.add(mesh);
}

/** Studio "product photography" environment baked once into a PMREM cube. */
export function buildStudioEnvironment(renderer) {
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color().setRGB(0.012, 0.011, 0.01, THREE.LinearSRGBColorSpace);

  // Broad neutral key softbox, upper-left-front.
  panel(envScene, { width: 6.2, height: 4.1, position: [-4.6, 5.0, 4.2], rgb: [0.97, 0.97, 1.00], intensity: 1.85 });
  // Restrained cool-neutral fill panel, right side.
  panel(envScene, { width: 9.0, height: 7.0, position: [6.2, 2.2, 1.8], rgb: [0.52, 0.63, 0.8], intensity: 0.82 });
  // Narrow golden rim strip behind the stack.
  panel(envScene, { width: 2.4, height: 6.0, position: [4.5, 2.9, -3.2], rgb: [1.0, 0.45, 0.12], intensity: 10.4 });
  // A soft second kicker keeps the broken silhouettes readable.
  panel(envScene, { width: 2.1, height: 3.5, position: [-5.5, 1.5, -2.8], rgb: [1.0, 0.54, 0.19], intensity: 8.4 });
  // Faint overhead bounce and a dark floor that keeps reflections grounded.
  panel(envScene, { width: 6.0, height: 4.0, position: [0.5, 8.0, 0.2], rgb: [0.88, 0.92, 1.0], intensity: 1.4, lookAt: [0, 0, 0] });
  panel(envScene, { width: 22, height: 22, position: [0, -4.2, 0], rgb: [0.16, 0.14, 0.125], intensity: 0.35, lookAt: [0, 0, 0] });
  // Dark vertical flags shape the negative spaces in reflections.
  panel(envScene, { width: 2.4, height: 7.0, position: [-1.2, 2.8, 7.5], rgb: [0.02, 0.018, 0.016], intensity: 1.0 });
  panel(envScene, { width: 2.2, height: 7.0, position: [3.0, 2.6, 7.2], rgb: [0.015, 0.014, 0.014], intensity: 1.0 });

  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileCubemapShader();
  const target = pmrem.fromScene(envScene, 0.035, 0.1, 100);
  const texture = target.texture;
  disposeObject3D(envScene);
  safeDispose(() => pmrem.dispose());
  return { texture, target };
}

export function createLighting({ renderer, scene, quality }) {
  let disposed = false;
  let settings = { ...LIGHTING_DEFAULTS };
  let shadowExtent = 3.4;

  const env = buildStudioEnvironment(renderer);
  const envTexture = env.texture;
  scene.environment = envTexture;
  scene.environmentIntensity = BASE_INTENSITY.environment;

  const key = new THREE.DirectionalLight(0xf6f5f2, BASE_INTENSITY.key);
  key.name = 'key-light';
  key.position.set(-0.4, 6.5, 2.35);
  key.target.position.set(0.1, 0.45, 0);
  key.castShadow = true;
  key.shadow.camera.near = 0.5;
  key.shadow.camera.far = 18;
  key.shadow.bias = -0.0005;
  key.shadow.normalBias = 0.008;
  key.shadow.radius = 4;

  const fill = new THREE.DirectionalLight(0xffad5c, BASE_INTENSITY.fill);
  fill.name = 'fill-light';
  fill.position.set(-5.3, 1.75, -2.7);
  fill.target.position.set(0, 0.4, 0);

  const rim = new THREE.DirectionalLight(0xffb66c, BASE_INTENSITY.rim);
  rim.name = 'rim-light';
  rim.position.set(4.7, 1.6, -3.4);
  rim.target.position.set(0, 0.75, 0);

  const hemi = new THREE.HemisphereLight(0x9fa8b6, 0x16110d, BASE_INTENSITY.hemi);
  hemi.name = 'hemi-fill';

  // A small grazing studio head picks out cleaved slate on the left edge.
  const slateKicker = new THREE.PointLight(0xffbb78, 1.15, 2.8, 2);
  slateKicker.name = 'slate-grazing-light';
  slateKicker.position.set(-2.28, 0.29, 0.84);

  scene.add(key, key.target, fill, fill.target, rim, rim.target, hemi, slateKicker);

  function updateShadowBounds() {
    const extent = Math.max(1.5, shadowExtent);
    key.shadow.camera.left = -extent;
    key.shadow.camera.right = extent;
    key.shadow.camera.top = extent;
    key.shadow.camera.bottom = -extent;
    key.shadow.camera.updateProjectionMatrix();
  }

  function applyShadowQuality(profile) {
    const wanted = Boolean(settings.shadows && profile?.shadows?.enabled);
    key.castShadow = wanted;
    const mapSize = profile?.shadows?.mapSize || 1024;
    if (key.shadow.mapSize.x !== mapSize || key.shadow.mapSize.y !== mapSize) {
      key.shadow.mapSize.set(mapSize, mapSize);
      if (key.shadow.map) {
        safeDispose(() => key.shadow.map.dispose());
        key.shadow.map = null;
        key.shadow.needsUpdate = true;
      }
    }
  }

  function applySettings(next = {}) {
    if (disposed) return;
    settings = { ...settings, ...next };
    key.intensity = BASE_INTENSITY.key * settings.key;
    fill.intensity = BASE_INTENSITY.fill * settings.fill;
    rim.intensity = BASE_INTENSITY.rim * settings.rim;
    hemi.intensity = BASE_INTENSITY.hemi * (0.55 + 0.45 * settings.fill);
    slateKicker.intensity = 1.15 * settings.key;
    scene.environmentIntensity = BASE_INTENSITY.environment * settings.environment;
    applyShadowQuality(quality.profile);
  }

  function setFocus({ center, radius }) {
    if (disposed) return;
    const cx = center?.x ?? 0;
    const cy = center?.y ?? 0.4;
    const cz = center?.z ?? 0;
    const r = Math.max(1.4, radius ?? 2.4);
    shadowExtent = r * 1.25 + 0.8;
    key.target.position.set(cx, cy, cz);
    fill.target.position.set(cx, cy, cz);
    rim.target.position.set(cx, cy + 0.15, cz);
    key.target.updateMatrixWorld();
    fill.target.updateMatrixWorld();
    rim.target.updateMatrixWorld();
    updateShadowBounds();
  }

  function applyQuality(profile) {
    if (disposed) return;
    applyShadowQuality(profile);
  }

  function getStats() {
    return {
      lights: 5,
      keyIntensity: key.intensity,
      fillIntensity: fill.intensity,
      rimIntensity: rim.intensity,
      environmentIntensity: scene.environmentIntensity,
      shadowsEnabled: Boolean(settings.shadows),
      castShadow: key.castShadow,
      shadowMapSize: key.shadow.mapSize.x,
      environment: 'procedural-pmrem',
    };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    scene.remove(key, key.target, fill, fill.target, rim, rim.target, hemi, slateKicker);
    if (key.shadow.map) {
      safeDispose(() => key.shadow.map.dispose());
      key.shadow.map = null;
    }
    safeDispose(() => key.dispose());
    safeDispose(() => fill.dispose());
    safeDispose(() => rim.dispose());
    safeDispose(() => hemi.dispose());
    safeDispose(() => slateKicker.dispose());
    if (scene.environment === envTexture) scene.environment = null;
    safeDispose(() => env.target.dispose());
    safeDispose(() => envTexture.dispose());
  }

  applyShadowQuality(quality.profile);
  applySettings(settings);

  return {
    key,
    fill,
    rim,
    hemi,
    slateKicker,
    envTexture,
    applySettings,
    applyQuality,
    setFocus,
    getSettings: () => ({ ...settings }),
    getStats,
    dispose,
  };
}
