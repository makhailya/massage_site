import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PROFILES, THREE_VERSION, TIERS, isValidTier } from '../../js/scene/config.js';
import {
  QualityManager,
  computeRenderPixelRatio,
  lowerTier,
  percentile,
  selectInitialTier,
} from '../../js/scene/core/quality.js';
import { DisposableRegistry, safeDispose } from '../../js/scene/core/lifecycle.js';
import { FrameLoop } from '../../js/scene/core/loop.js';

test('config pins Three.js 0.188.0 and documents all quality profiles', () => {
  assert.equal(THREE_VERSION, '0.188.0');
  assert.deepEqual(TIERS, ['ULTRA', 'HIGH', 'MEDIUM', 'LOW', 'STATIC']);
  assert.deepEqual(
    Object.fromEntries(Object.values(PROFILES).map((p) => [p.name, [p.dprCap, p.maxPixels]])),
    {
      ULTRA: [2, 4_200_000],
      HIGH: [1.75, 3_200_000],
      MEDIUM: [1.5, 2_200_000],
      LOW: [1.25, 1_400_000],
      STATIC: [0, 0],
    }
  );
  assert.equal(isValidTier('HIGH'), true);
  assert.equal(isValidTier('AUTO'), false);
  assert.equal(isValidTier('toString'), false);
});

test('pixel ratio respects DPR cap and drawing buffer pixel budget', () => {
  const near = (actual, expected, epsilon = 0.0006) => {
    assert.ok(Math.abs(actual - expected) < epsilon, `${actual} !~ ${expected}`);
  };
  near(computeRenderPixelRatio(PROFILES.ULTRA, 1440, 900, 2), 1.8);
  near(computeRenderPixelRatio(PROFILES.HIGH, 1440, 900, 2), Math.sqrt(3_200_000 / (1440 * 900)));
  assert.ok(1440 * 900 * 1.75 * 1.75 > 3_200_000, 'HIGH DPR cap alone would exceed the pixel budget');
  near(computeRenderPixelRatio(PROFILES.ULTRA, 1920, 1080, 2), Math.sqrt(4_200_000 / (1920 * 1080)));
  near(computeRenderPixelRatio(PROFILES.HIGH, 1920, 1080, 2), Math.sqrt(3_200_000 / (1920 * 1080)));
  near(computeRenderPixelRatio(PROFILES.ULTRA, 390, 844, 2), 2);
  near(computeRenderPixelRatio(PROFILES.MEDIUM, 390, 844, 2), 1.5);
  near(computeRenderPixelRatio(PROFILES.LOW, 390, 844, 3), 1.25);
  assert.equal(computeRenderPixelRatio(PROFILES.STATIC, 390, 844, 2), 0);
  // Pixel budget always wins over DPR cap on large viewports.
  const ratio = computeRenderPixelRatio(PROFILES.ULTRA, 3840, 2160, 2);
  assert.ok(3840 * 2160 * ratio * ratio <= 4_200_000 + 1);
});

test('initial tier uses device evidence instead of User-Agent', () => {
  const base = { viewport: { width: 1440, height: 900 }, dpr: 1, hardwareConcurrency: 8, deviceMemory: 8 };
  assert.equal(selectInitialTier({ ...base, reducedMotion: true }), 'STATIC');
  assert.equal(selectInitialTier({ ...base, saveData: true }), 'STATIC');
  assert.equal(selectInitialTier({ ...base, webgl2: false }), 'STATIC');
  assert.equal(selectInitialTier({ ...base, hardwareConcurrency: 2 }), 'LOW');
  assert.equal(selectInitialTier({ ...base, deviceMemory: 2 }), 'LOW');
  assert.equal(selectInitialTier({ ...base, hardwareConcurrency: 4, deviceMemory: 4, viewport: { width: 390, height: 844 } }), 'MEDIUM');
  assert.equal(selectInitialTier({ ...base, hardwareConcurrency: 4, deviceMemory: 4, viewport: { width: 1920, height: 1080 }, dpr: 2 }), 'LOW');
  assert.equal(selectInitialTier({ ...base, hardwareConcurrency: 6, deviceMemory: 8 }), 'HIGH');
  assert.equal(selectInitialTier({ ...base, hardwareConcurrency: 10, deviceMemory: 8 }), 'ULTRA');
  // Unknown deviceMemory (Safari/Firefox) must not force the lowest tier.
  assert.equal(selectInitialTier({ viewport: { width: 1920, height: 1080 }, dpr: 2, hardwareConcurrency: 8 }), 'HIGH');
  assert.equal(selectInitialTier({ viewport: { width: 1280, height: 800 }, dpr: 2, hardwareConcurrency: 8 }), 'ULTRA');
  assert.equal(selectInitialTier({ viewport: { width: 390, height: 844 }, dpr: 2, hardwareConcurrency: 4 }), 'MEDIUM');
});

test('QualityManager separates warm-up stats from adaptation and only lowers tiers', () => {
  let now = 0;
  const tuning = { warmupFrames: 3, windowFrames: 3, badWindowsToDowngrade: 2, slowFrameMs: 30, cooldownMs: 1000 };
  const qm = new QualityManager({ tier: 'HIGH', env: { hardwareConcurrency: 8, deviceMemory: 8, viewport: { width: 800, height: 600 }, dpr: 1 }, tuning, now: () => now });
  assert.equal(qm.tier, 'HIGH');
  assert.equal(qm.manual, false);

  // Stats are available immediately, before warm-up finishes.
  qm.recordFrame(16);
  assert.equal(qm.stats.samples, 1);
  assert.ok(qm.stats.avgMs > 0);

  // Warm-up frames are ignored even if slow.
  assert.equal(qm.recordFrame(40), null);
  qm.recordFrame(40);
  assert.equal(qm.tier, 'HIGH');

  // Fast frames keep the tier.
  for (let i = 0; i < 12; i += 1) assert.equal(qm.recordFrame(16.7), null);
  assert.equal(qm.tier, 'HIGH');

  // One bad window is not enough.
  for (let i = 0; i < 3; i += 1) qm.recordFrame(42);
  assert.equal(qm.tier, 'HIGH');
  // A good window resets the counter.
  for (let i = 0; i < 3; i += 1) qm.recordFrame(16);
  for (let i = 0; i < 3; i += 1) qm.recordFrame(42);
  assert.equal(qm.tier, 'HIGH');
  // Second consecutive bad window triggers HIGH -> MEDIUM.
  let changed = null;
  for (let i = 0; i < 3; i += 1) changed = qm.recordFrame(42) || changed;
  assert.deepEqual(changed, { from: 'HIGH', to: 'MEDIUM', reason: 'frame-time' });
  assert.equal(qm.tier, 'MEDIUM');

  // Cooldown prevents rapid repeated switches.
  for (let i = 0; i < 6; i += 1) assert.equal(qm.recordFrame(45), null);
  assert.equal(qm.tier, 'MEDIUM');
  now = 1001;
  for (let i = 0; i < 6; i += 1) qm.recordFrame(45);
  assert.equal(qm.tier, 'LOW');
  now = 3000;
  for (let i = 0; i < 12; i += 1) assert.equal(qm.recordFrame(45), null);
  assert.equal(qm.tier, 'LOW', 'auto mode never invents a tier below LOW');

  assert.equal(lowerTier('ULTRA'), 'HIGH');
  assert.equal(lowerTier('LOW'), null);
  assert.equal(lowerTier('STATIC'), null);
});

test('manual quality disables auto adaptation and Auto resumes selection', () => {
  let now = 0;
  const tuning = { warmupFrames: 1, windowFrames: 2, badWindowsToDowngrade: 1, slowFrameMs: 30, cooldownMs: 10 };
  const env = { hardwareConcurrency: 8, deviceMemory: 8, viewport: { width: 1280, height: 800 }, dpr: 1 };
  const qm = new QualityManager({ tier: selectInitialTier(env), env, tuning, now: () => now });
  assert.equal(qm.tier, 'ULTRA');
  assert.equal(qm.setManualTier('LOW'), true);
  assert.equal(qm.tier, 'LOW');
  assert.equal(qm.manual, true);
  for (let i = 0; i < 10; i += 1) assert.equal(qm.recordFrame(80), null);
  assert.equal(qm.tier, 'LOW');
  assert.equal(qm.manualTier, 'LOW');

  assert.equal(qm.setManualTier('HIGH'), true);
  assert.equal(qm.tier, 'HIGH');
  assert.equal(qm.setManualTier('STATIC'), false, 'STATIC is a boot gate, not a render tier');
  assert.equal(qm.setManualTier('bogus'), false);
  assert.equal(qm.tier, 'HIGH');

  qm.setManualTier(null);
  assert.equal(qm.manual, false);
  assert.equal(qm.tier, selectInitialTier(env));
  now += 100;
  for (let i = 0; i < 10; i += 1) qm.recordFrame(45);
  assert.ok(['HIGH', 'MEDIUM', 'LOW'].includes(qm.tier) && qm.tier !== 'ULTRA');
  assert.equal(qm.setManualTier(null), false, 'already auto is a no-op');
});

test('percentile uses nearest-rank on sorted samples', () => {
  assert.equal(percentile([], 95), 0);
  assert.equal(percentile([10, 20, 30, 40], 95), 40);
  assert.equal(percentile([40, 10, 30, 20], 50), 20);
  assert.equal(percentile([16], 95), 16);
});

test('DisposableRegistry releases in LIFO order, is idempotent and isolates failures', () => {
  const calls = [];
  const registry = new DisposableRegistry();
  registry.add(() => calls.push('a'));
  registry.add(() => { calls.push('b'); throw new Error('boom'); });
  registry.add(() => calls.push('c'));
  const remove = registry.add(() => calls.push('removed'));
  remove();
  assert.deepEqual(calls, ['removed']);
  registry.dispose();
  assert.deepEqual(calls, ['removed', 'c', 'b', 'a']);
  registry.dispose();
  assert.deepEqual(calls, ['removed', 'c', 'b', 'a']);
  assert.equal(registry.size, 0);
  registry.add(() => calls.push('after'));
  assert.deepEqual(calls, ['removed', 'c', 'b', 'a', 'after']);
  safeDispose(() => { throw new Error('ignored'); });
});

test('FrameLoop: single rAF, clamped delta, raw delta, renderOnce, visibility and dispose', () => {
  const callbackQueue = new Map();
  let nextId = 1;
  let now = 0;
  const fakeDoc = new EventTarget();
  fakeDoc.hidden = false;
  fakeDoc.visibilityState = 'visible';
  const loop = new FrameLoop({
    maxDelta: 0.05,
    document: fakeDoc,
    window: {},
    requestAnimationFrame: (cb) => {
      const id = nextId++;
      callbackQueue.set(id, cb);
      return id;
    },
    cancelAnimationFrame: (id) => callbackQueue.delete(id),
    now: () => now,
  });
  const frames = [];
  let unsubscribed = 0;
  loop.onFrame((frame) => frames.push(frame));
  loop.onFrame(() => { unsubscribed += 1; });

  assert.equal(callbackQueue.size, 0);
  assert.equal(loop.start(), true);
  assert.equal(loop.start(), true, 'start is idempotent');
  assert.equal(callbackQueue.size, 1, 'one rAF scheduled');

  const step = (ts) => {
    assert.equal(callbackQueue.size, 1);
    const [[id, cb]] = [...callbackQueue.entries()];
    callbackQueue.delete(id);
    cb(ts);
  };
  step(1000);
  step(1016);
  assert.equal(frames.length, 2);
  assert.deepEqual(Object.keys(frames[0]).sort(), ['delta', 'elapsed', 'frame', 'rawDelta', 'timestamp']);
  assert.equal(frames[0].delta, 0);
  assert.equal(frames[0].rawDelta, 0);
  assert.equal(frames[0].frame, 1);
  assert.ok(Math.abs(frames[1].delta - 0.016) < 1e-9);
  assert.ok(Math.abs(frames[1].elapsed - 0.016) < 1e-9);
  // Long frame: delta clamped, rawDelta preserved for quality timing.
  step(1200);
  assert.equal(frames[2].delta, 0.05);
  assert.ok(Math.abs(frames[2].rawDelta - 0.184) < 1e-9);
  assert.ok(Math.abs(frames[2].elapsed - 0.066) < 1e-9);

  // renderOnce draws immediately, delta 0, no rAF scheduled, ambient time unchanged.
  assert.equal(loop.renderOnce(), true);
  assert.equal(frames[3].delta, 0);
  assert.equal(frames[3].static, true);
  assert.ok(Math.abs(frames[3].elapsed - frames[2].elapsed) < 1e-12);
  assert.equal(callbackQueue.size, 1);

  // Hidden tab cancels rAF and resets timer; visible reschedules.
  fakeDoc.hidden = true;
  fakeDoc.visibilityState = 'hidden';
  fakeDoc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(callbackQueue.size, 0);
  assert.equal(loop.getState().active, true);
  assert.equal(loop.getState().running, false);
  fakeDoc.hidden = false;
  fakeDoc.visibilityState = 'visible';
  fakeDoc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(callbackQueue.size, 1, 'one rAF after returning to visible tab');
  step(5000);
  assert.equal(frames[4].delta, 0, 'delta resets after hidden period');
  assert.ok(Math.abs(frames[4].elapsed - frames[2].elapsed) < 1e-12);

  loop.stop();
  assert.equal(callbackQueue.size, 0);
  assert.equal(loop.getState().active, false);

  loop.dispose();
  loop.dispose();
  assert.equal(loop.getState().disposed, true);
  assert.equal(loop.start(), false);
  assert.equal(loop.renderOnce(), false);
  fakeDoc.dispatchEvent(new Event('visibilitychange'));
  assert.equal(callbackQueue.size, 0);
  assert.equal(unsubscribed, 5);
});
