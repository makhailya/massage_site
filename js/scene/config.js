/** Central configuration for the 3D subsystem (SPA-002). */

export const THREE_VERSION = '0.188.0';

export const TIERS = ['ULTRA', 'HIGH', 'MEDIUM', 'LOW', 'STATIC'];

/** Render profiles, ordered from highest to lowest. See docs/ARCHITECTURE.md §3.4. */
export const PROFILES = deepFreeze({
  ULTRA: { name: 'ULTRA', dprCap: 2.0, maxPixels: 4_200_000, segments: 64, shadows: { enabled: true, type: 'PCF', mapSize: 2048 } },
  HIGH: { name: 'HIGH', dprCap: 1.75, maxPixels: 3_200_000, segments: 48, shadows: { enabled: true, type: 'PCF', mapSize: 1024 } },
  MEDIUM: { name: 'MEDIUM', dprCap: 1.5, maxPixels: 2_200_000, segments: 36, shadows: { enabled: true, type: 'PCF', mapSize: 1024 } },
  LOW: { name: 'LOW', dprCap: 1.25, maxPixels: 1_400_000, segments: 24, shadows: { enabled: true, type: 'BASIC', mapSize: 512 } },
  STATIC: { name: 'STATIC', dprCap: 0, maxPixels: 0, segments: 0, shadows: { enabled: false, type: 'NONE', mapSize: 0 } },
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
  fov: 35,
  near: 0.1,
  far: 60,
  position: [0.35, 2.85, 9.1],
  target: [0, 0.2, 0],
});

export const DEFAULT_TIER = 'HIGH';

export function isValidTier(tier) {
  return typeof tier === 'string' && Object.hasOwn(PROFILES, tier);
}

export function isRenderTier(tier) {
  return isValidTier(tier) && tier !== 'STATIC';
}

function deepFreeze(value) {
  if (value && typeof value === 'object') {
    for (const child of Object.values(value)) deepFreeze(child);
    Object.freeze(value);
  }
  return value;
}
