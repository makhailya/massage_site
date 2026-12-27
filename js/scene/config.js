/** Central configuration for the 3D subsystem (SPA-002..SPA-004). */

export const THREE_VERSION = '0.188.0';

export const TIERS = ['ULTRA', 'HIGH', 'MEDIUM', 'LOW', 'STATIC'];

/** Render profiles, ordered from highest to lowest. See docs/ARCHITECTURE.md §3.4. */
export const PROFILES = deepFreeze({
  ULTRA: { name: 'ULTRA', dprCap: 2.0, maxPixels: 4_200_000, segments: 144, droplets: 28, shadows: { enabled: true, type: 'PCF', mapSize: 2048 } },
  HIGH: { name: 'HIGH', dprCap: 1.75, maxPixels: 3_200_000, segments: 112, droplets: 22, shadows: { enabled: true, type: 'PCF', mapSize: 1024 } },
  MEDIUM: { name: 'MEDIUM', dprCap: 1.5, maxPixels: 2_200_000, segments: 72, droplets: 14, shadows: { enabled: true, type: 'PCF', mapSize: 1024 } },
  LOW: { name: 'LOW', dprCap: 1.25, maxPixels: 1_400_000, segments: 48, droplets: 8, shadows: { enabled: true, type: 'BASIC', mapSize: 512 } },
  STATIC: { name: 'STATIC', dprCap: 0, maxPixels: 0, segments: 0, droplets: 0, shadows: { enabled: false, type: 'NONE', mapSize: 0 } },
});

export const AUTO_TIERS = ['ULTRA', 'HIGH', 'MEDIUM', 'LOW'];

export const LOOP = deepFreeze({
  maxDelta: 0.05, // seconds; clamp long frames so ambient time never jumps
});

export const QUALITY = deepFreeze({
  warmupFrames: 90,
  windowFrames: 60,
  badWindowsToDowngrade: 2,
  slowFrameMs: 30, // p95 above this means the tier cannot hold ~60 fps pacing
  cooldownMs: 12_000,
  resizeDebounceMs: 120,
});

export const HUD = deepFreeze({
  refreshMs: 250, // ~4 DOM updates per second
});

export const CAMERA = deepFreeze({
  fov: 34,
  near: 0.1,
  far: 80,
  transitionSeconds: 1.15,
  ambientCycleSeconds: 24,
  desktopOffset: [-0.06, 0.235, 1],
  mobileOffset: [0.05, 0.24, 1],
  detailOffset: [0.55, 0.28, 1],
  topOffset: [0.001, 1, 0.22],
  sideOffset: [1, 0.2, 0.04],
});

export const CAMERA_MODES = ['CINEMATIC', 'ORBIT', 'DETAIL', 'TOP', 'SIDE', 'MOBILE', 'CANDLE', 'WATER', 'STEAM'];

export const COMPOSITIONS = ['zen-stack', 'natural-spa', 'editorial-hero'];

export const COMPOSITION_LABELS = deepFreeze({
  'zen-stack': 'Zen Ritual',
  'natural-spa': 'Natural SPA',
  'editorial-hero': 'Editorial Hero',
});

export const TONE_MAPPINGS = ['ACES', 'AGX', 'NEUTRAL'];

export const LIGHTING_DEFAULTS = deepFreeze({
  key: 1.0,
  fill: 1.0,
  rim: 1.0,
  environment: 1.0,
  exposure: 1.05,
  toneMapping: 'ACES',
  shadows: true,
});

export const MATERIAL_DEFAULTS = deepFreeze({
  basaltColor: '#393b3e',
  roughness: 0.69,
  wetness: 0.55,
  relief: 0.96,
  mineral: 0.67,
  droplets: true,
  dropletMode: 'fresnel',
});

export const CANDLE_DEFAULTS = deepFreeze({
  enabled: true, flameIntensity: 1, flickerStrength: 1, flickerSpeed: 1,
  lightIntensity: 1, waxGlow: 1,
});

export const WATER_DEFAULTS = deepFreeze({
  enabled: true, waveAmplitude: 1, waveSpeed: 1, reflectionStrength: 1,
  reflectionQuality: 'AUTO', rippleStrength: 1, rippleFrequency: 1,
});

export const STEAM_DEFAULTS = deepFreeze({
  enabled: true, stoneDensity: 1, waterDensity: 1, hazeDensity: 1,
  riseSpeed: 1, turbulence: 1, swirlIntensity: 1, dissipation: 1,
  warmth: 1, interactionStrength: 1, steamQuality: 'AUTO', progress: 1,
});
export const STEAM_PRESETS = deepFreeze({
  SOFT: { ...STEAM_DEFAULTS, stoneDensity: .46, waterDensity: .35, hazeDensity: .45, riseSpeed: .8, turbulence: .7, swirlIntensity: .7 },
  NATURAL: { ...STEAM_DEFAULTS },
  THERMAL: { ...STEAM_DEFAULTS, stoneDensity: 1.28, waterDensity: 1.65, hazeDensity: 1.1, riseSpeed: .9 },
  CINEMATIC: { ...STEAM_DEFAULTS, stoneDensity: 1.65, waterDensity: 1.2, hazeDensity: 1.35, swirlIntensity: 1.3, warmth: 1.2 },
});

export const SCENE_LIMITS = deepFreeze({
  key: [0, 3],
  fill: [0, 3],
  rim: [0, 3],
  environment: [0, 3],
  exposure: [0.4, 2.2],
  roughness: [0.2, 0.85],
  wetness: [0, 1],
  relief: [0, 1.5],
  mineral: [0, 1],
});

export const DEFAULT_TIER = 'HIGH';

export function isValidTier(tier) {
  return typeof tier === 'string' && Object.hasOwn(PROFILES, tier);
}

export function isRenderTier(tier) {
  return isValidTier(tier) && tier !== 'STATIC';
}

export function isComposition(name) {
  return typeof name === 'string' && COMPOSITIONS.includes(name);
}

export function isCameraMode(mode) {
  return typeof mode === 'string' && CAMERA_MODES.includes(mode);
}

function deepFreeze(value) {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}
