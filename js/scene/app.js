/** SceneApp: orchestrates quality, host, hero world, loop, visibility and lifecycle. */
import * as THREE from '../vendor/three/three.module.js';
import { CAMERA, CANDLE_DEFAULTS, WATER_DEFAULTS, STEAM_DEFAULTS, PROFILES, isCameraMode, isComposition, isRenderTier } from './config.js';
import { DisposableRegistry, safeDispose } from './core/lifecycle.js';
import { FrameLoop } from './core/loop.js';
import { QualityManager, selectInitialTier } from './core/quality.js';
import { SceneHost } from './core/host.js';
import { createHeroScene, createHeroSceneProgressive, sanitizeLighting, sanitizeMaterial } from './world/hero-scene.js';

function readEnvironment(container) {
  const width = Math.max(1, Math.round(container.clientWidth || container.getBoundingClientRect().width || 1));
  const height = Math.max(1, Math.round(container.clientHeight || container.getBoundingClientRect().height || 1));
  const connection = typeof navigator !== 'undefined' ? navigator.connection || navigator.mozConnection || navigator.webkitConnection : null;
  return {
    webgl2: true,
    reducedMotion: Boolean(typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches),
    saveData: Boolean(connection && connection.saveData),
    viewport: { width, height },
    dpr: typeof window !== 'undefined' && Number.isFinite(window.devicePixelRatio) ? window.devicePixelRatio : 1,
    hardwareConcurrency: typeof navigator !== 'undefined' ? navigator.hardwareConcurrency : undefined,
    deviceMemory: typeof navigator !== 'undefined' ? navigator.deviceMemory : undefined,
  };
}

export function createSceneApp({
  container,
  manualTier = null,
  onStateChange = null,
  tuning = null,
  composition = 'zen-stack',
  cameraMode = 'CINEMATIC',
  lighting = null,
  material = null,
  candle = null,
  water = null,
  steam = null,
} = {}) {
  if (!container) throw new Error('SceneApp requires a container');

  const lifecycle = new DisposableRegistry();
  const env = readEnvironment(container);
  if (env.reducedMotion || env.saveData) throw new Error('Scene gate closed');

  // A real small/coarse-touch screen has a tighter thermal/overdraw budget.
  // Scene Lab retains its previous profiles; desktop is not reduced.
  const mobileBudget = Boolean(tuning?.website && (env.viewport.width <= 768 ||
    (window.matchMedia?.('(pointer: coarse)').matches && env.viewport.width <= 1024)));
  const initial = selectInitialTier(env);
  const initialTier = mobileBudget && ['ULTRA','HIGH'].includes(initial) ? 'MEDIUM' : initial;
  const quality = new QualityManager({
    env,
    tier: initialTier,
    manualTier: isRenderTier(manualTier) ? manualTier : null,
    tuning: mobileBudget ? {...tuning,slowFrameMs:50} : tuning || undefined,
  });

  let disposed = false;
  let suspended = false;
  let manuallyPaused = false;
  let sceneVisible = true;
  let contextLost = false;
  let wireframe = false;
  let renderingFrame = false;
  let mobileDelta = 0, mobileRawDelta = 0;
  let contextRestoreFailed = false;
  const frameTasks = new Set();

  const listeners = new Set();
  const state = { status: 'initializing', reason: null, error: null };

  const camera = new THREE.PerspectiveCamera(CAMERA.fov, 1, CAMERA.near, CAMERA.far);
  const scene = new THREE.Scene();

  function snapshot() {
    const hostStats = host ? host.getRenderStats() : null;
    const info = host ? host.getInfo() : null;
    const loopState = loop ? loop.getState() : null;
    const qualityStats = quality.stats;
    const rawFps = qualityStats.avgMs > 0 ? 1000 / qualityStats.avgMs : 0;
    const world = hero ? hero.getStats() : null;
    return {
      status: state.status === 'error' ? 'error' : disposed ? 'disposed' : state.status,
      reason: state.reason,
      error: state.error ? String(state.error.message || state.error) : null,
      tier: quality.tier,
      profile: quality.profile.name,
      auto: !quality.manual,
      manualTier: quality.manualTier,
      paused: manuallyPaused,
      suspended,
      visible: sceneVisible,
      tabHidden: Boolean(document.hidden || document.visibilityState === 'hidden'),
      contextLost,
      suspendedForContext: contextLost,
      wireframe,
      loop: loopState,
      metrics: {
        fps: Math.round(rawFps * 10) / 10,
        avgFrameMs: qualityStats.avgMs,
        p95FrameMs: qualityStats.p95Ms,
        samples: qualityStats.samples,
        note: 'CPU/rAF pacing timing, not a GPU timer',
      },
      host: hostStats,
      info,
      world,
      demo: world,
      composition: world ? world.composition : composition,
      cameraMode: world ? world.camera.mode : cameraMode,
      lighting: world ? world.lighting : null,
      material: world ? world.material : null,
      candle: hero ? hero.getCandle() : null,
      water: hero ? hero.getWater() : null,
      steam: hero ? hero.getSteam() : null,
      toneMapping: world ? world.toneMapping : null,
      pixelBudget: isRenderTier(quality.tier) ? PROFILES[quality.tier].maxPixels : 0,
    };
  }

  function notify() {
    let snap = null;
    const getSnap = () => (snap ||= snapshot());
    for (const fn of [...listeners]) {
      try {
        fn(getSnap());
      } catch (error) {
        console.warn('[scene] state listener failed', error);
      }
    }
    if (onStateChange) {
      try {
        onStateChange(getSnap());
      } catch (error) {
        console.warn('[scene] onStateChange failed', error);
      }
    }
  }

  function subscribe(fn) {
    if (typeof fn !== 'function') return () => {};
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function canRun() {
    return !disposed && state.status === 'ready' && !manuallyPaused && !suspended && sceneVisible && !contextLost && !contextRestoreFailed && !document.hidden;
  }

  function syncLoop() {
    if (!loop) return;
    if (canRun()) loop.start();
    else { loop.stop(); mobileDelta = mobileRawDelta = 0; }
  }

  function updateCameraAspect(size = null) {
    const resolved = size || (host ? host.getSize() : { width: 1, height: 1 });
    const aspect = resolved.width / Math.max(1, resolved.height);
    if (Math.abs(camera.aspect - aspect) > 1e-6) {
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
    }
    if (hero) hero.onResize(resolved.width, resolved.height);
  }

  function onFrame(frame) {
    if (disposed || contextLost || contextRestoreFailed) return;
    if (mobileBudget && frame.rawDelta > 0) {
      mobileDelta += frame.delta;
      mobileRawDelta += frame.rawDelta;
      // Render at an energy-conscious 30fps on mobile; never run another rAF.
      if (mobileRawDelta < 1/30 - .002) return;
      frame = {...frame,delta:Math.min(.05,mobileDelta),rawDelta:mobileRawDelta};
      mobileDelta = mobileRawDelta = 0;
    }
    renderingFrame = true;
    try {
      for (const task of [...frameTasks]) {
        try {
          task(frame);
        } catch (error) {
          console.warn('[scene] frame task failed', error);
        }
      }
      hero.update(frame);
      hero.beforeRender?.();
      host.render(scene, camera);
      if (frame.rawDelta > 0) {
        const event = quality.recordFrame(frame.rawDelta * 1000);
        if (event) applyTierChange(event);
      }
    } catch (error) {
      const wasReady = state.status === 'ready';
      state.status = 'error';
      state.reason = 'render-failed';
      state.error = error;
      loop.stop();
      if (wasReady) queueMicrotask(dispose);
    } finally {
      renderingFrame = false;
    }
  }

  function applyTierChange(event) {
    const profile = PROFILES[event.to];
    hero.applyQuality(profile);
    host.applyQuality(profile);
    hero.applyLighting(hero.getLighting());
    updateCameraAspect();
    notify();
  }

  function requestRender() {
    if (disposed || contextLost || contextRestoreFailed || !loop || state.status !== 'ready') return false;
    if (renderingFrame || loop.running) return true; // never render recursively inside a frame task
    loop.renderOnce();
    return true;
  }

  function onHostResize(size) {
    if (disposed) return;
    updateCameraAspect(size);
    if (!renderingFrame && state.status === 'ready' && loop && !loop.running && (!tuning?.website || sceneVisible)) requestRender();
  }

  function onContextLost() {
    if (disposed) return;
    contextLost = true;
    state.status = 'context-lost';
    loop.stop();
    notify();
  }

  function onContextRestored() {
    if (disposed) return;
    contextLost = false;
    if (!host?.revealed) return;
    try {
      const profile = quality.profile;
      host.applyQuality(profile);
      hero.applyQuality(profile);
      hero.applyLighting(hero.getLighting());
      updateCameraAspect();
      hero.onContextRestored?.();
      loop.renderOnce();
      if (state.status === 'error') throw state.error;
      state.status = 'ready';
      notify();
      syncLoop();
    } catch (error) {
      contextRestoreFailed = true;
      state.status = 'error';
      state.reason = 'context-restore-failed';
      state.error = error;
      dispose();
    }
  }

  let bootstrapped = false;
  let host;
  let loop;
  let hero;

  const yieldTask = () => globalThis.scheduler?.yield?.() ?? new Promise(resolve => setTimeout(resolve, 0));
  function ensureInitializing() {
    if (disposed || contextLost || tuning?.cancelled?.()) throw new Error('Scene initialization cancelled');
  }

  function init() {
    if (bootstrapped) return;
    bootstrapped = true;

    loop = new FrameLoop();

    host = new SceneHost({
      container,
      quality,
      onResize: onHostResize,
      onContextLost,
      onContextRestored,
    });

    if (env.reducedMotion) throw new Error('Reduced motion enabled');
    return tuning?.website ? yieldTask().then(initializeWorld) : initializeWorld();
  }

  function initializeWorld() {
    ensureInitializing();
    const worldOptions = {
      renderer: host.renderer,
      scene,
      camera,
      quality,
      composition: isComposition(composition) ? composition : 'zen-stack',
      cameraMode: isCameraMode(cameraMode) ? cameraMode : 'CINEMATIC',
      lighting: lighting || {},
      material: material || {},
      candle: candle || {},
      water: water || {},
      steam: steam || {},
    };
    if (tuning?.website) {
      return createHeroSceneProgressive(worldOptions, yieldTask, ensureInitializing).then(world => {
        hero = world;
        return connectWorld();
      });
    }
    hero = createHeroScene(worldOptions);
    return connectWorld();
  }

  function connectWorld() {
    ensureInitializing();
    // Apply the starting profile (DPR/pixel budget/shadows/shadow-map size) before the first frame.
    const initialProfile = quality.profile;
    hero.applyQuality(initialProfile);
    host.applyQuality(initialProfile);
    hero.applyLighting(hero.getLighting());
    updateCameraAspect();

    loop.onFrame(onFrame);

    // Touch taps are accepted only on release; scrolling/pinch cancel the gesture.
    let tap = null;
    const canvas = host.canvas;
    const ripple = (event, kind) => {
      if (!canRun() || hero.cameraRig.mode === 'ORBIT') return;
      if (hero.steamPointer(event.clientX, event.clientY, kind) || hero.waterPointer(event.clientX, event.clientY, kind)) requestRender();
    };
    canvas.style.touchAction = cameraMode === 'ORBIT' ? 'none' : 'pan-y pinch-zoom';
    lifecycle.addListener(canvas, 'pointerdown', (event) => {
      if (event.pointerType === 'touch') {
        tap = event.isPrimary && !tap ? { id: event.pointerId, x: event.clientX, y: event.clientY } : null;
      } else if (event.button === 0) ripple(event, 'down');
    }, { passive: true });
    lifecycle.addListener(canvas, 'pointermove', (event) => {
      if (event.pointerType === 'touch') {
        if (tap && Math.hypot(event.clientX - tap.x, event.clientY - tap.y) > 8) tap = null;
      } else if (event.pointerType === 'mouse' && event.buttons === 0) ripple(event, 'move');
    }, { passive: true });
    lifecycle.addListener(canvas, 'pointerup', (event) => {
      if (tap?.id === event.pointerId && Math.hypot(event.clientX - tap.x, event.clientY - tap.y) <= 8) ripple(event, 'down');
      tap = null;
    }, { passive: true });
    lifecycle.addListener(canvas, 'pointercancel', () => { tap = null; });
    lifecycle.addListener(canvas, 'pointerleave', () => { tap = null; });


    // Visibility of the scene element inside the viewport.
    if (!tuning?.website && typeof IntersectionObserver !== 'undefined') {
      const io = new IntersectionObserver(
        (entries) => {
          const entry = entries[entries.length - 1];
          sceneVisible = Boolean(entry && entry.isIntersecting);
          syncLoop();
        },
        { threshold: 0 }
      );
      io.observe(container);
      lifecycle.addObserver(io);
    }

    lifecycle.addListener(document, 'visibilitychange', () => {
      if (disposed) return;
      if (document.hidden) loop.stop();
      else syncLoop();
      notify();
    });
    lifecycle.addListener(window, 'pagehide', (event) => {
      if (disposed) return;
      if (event.persisted) {
        suspended = true;
        loop.stop();
        notify();
      } else {
        dispose();
      }
    });
    lifecycle.addListener(window, 'pageshow', (event) => {
      if (disposed) return;
      if (event.persisted) {
        suspended = false;
        syncLoop();
        notify();
      }
    });

    // Give the document a turn between scene construction and shader compilation.
    if (tuning?.website) {
      return yieldTask().then(() => {
        ensureInitializing();
        let timer;
        const deadline = new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('WebGL shader compilation timed out')), 10000);
        });
        return Promise.race([host.renderer.compileAsync(scene, camera), deadline])
          .finally(() => clearTimeout(timer));
      }).then(yieldTask).then(finishInit);
    }
    return finishInit();
  }

  function finishInit() {
    ensureInitializing();
    // First successfully rendered frame before showing the canvas.
    loop.renderOnce();
    if (state.status === 'error') throw state.error;
    if (!host.revealed) host.reveal();

    state.status = 'ready';
    state.reason = null;
    bootstrapped = true;
    notify();
    syncLoop();
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    if (state.status !== 'error') state.status = 'disposed';
    lifecycle.dispose();
    if (loop) loop.stop();
    listeners.clear();
    frameTasks.clear();
    safeDispose(() => hero?.dispose());
    safeDispose(() => host?.dispose());
    safeDispose(() => loop?.dispose());
    hero = null;
    host = null;
    loop = null;
    bootstrapped = false;
    notify();
  }

  function failInit(error) {
    safeDispose(() => hero?.dispose());
    safeDispose(() => host?.dispose());
    safeDispose(() => loop?.dispose());
    lifecycle.dispose();
    hero = null;
    host = null;
    loop = null;
    disposed = true;
    state.status = 'error';
    state.reason = 'init-failed';
    state.error = error;
    throw error;
  }

  function getPreset() {
    const world = hero ? hero.getStats() : null;
    return {
      version: 1,
      tier: quality.manual ? quality.manualTier : 'AUTO',
      composition: world ? world.composition : composition,
      cameraMode: world ? world.camera.mode : cameraMode,
      lighting: world ? world.lighting : sanitizeLighting({}),
      material: world ? world.material : sanitizeMaterial({}),
      candle: hero ? hero.getCandle() : { ...CANDLE_DEFAULTS },
      water: hero ? hero.getWater() : { ...WATER_DEFAULTS },
      steam: hero ? hero.getSteam() : { ...STEAM_DEFAULTS },
      wireframe,
    };
  }

  const api = {
    quality,
    camera,
    scene,
    get host() {
      return host;
    },
    get loop() {
      return loop;
    },
    get world() {
      return hero;
    },
    get domElement() {
      return host ? host.canvas : null;
    },
    get disposed() {
      return disposed;
    },
    subscribe,
    getSnapshot: snapshot,
    getPreset,
    setPaused(value) {
      if (disposed) return;
      manuallyPaused = Boolean(value);
      syncLoop();
      notify();
    },
    setSuspended(value) {
      if (disposed) return;
      if (suspended === Boolean(value)) return;
      suspended = Boolean(value);
      syncLoop();
      notify();
    },
    setVisible(value) {
      if (disposed) return;
      if (sceneVisible === Boolean(value)) return;
      sceneVisible = Boolean(value);
      syncLoop();
      notify();
    },
    moveStage(target) {
      if (disposed || !tuning?.website) return false;
      return host.moveTo(target);
    },
    setManualTier(tier) {
      if (disposed) return false;
      const changed = quality.setManualTier(tier);
      if (changed) {
        const profile = quality.profile;
        hero.applyQuality(profile);
        host.applyQuality(profile);
        hero.applyLighting(hero.getLighting());
        updateCameraAspect();
        notify();
        requestRender();
      }
      return changed;
    },
    setQuality(tier) {
      return this.setManualTier(tier);
    },
    setWireframe(enabled) {
      if (disposed) return;
      wireframe = Boolean(enabled);
      hero.setWireframe(wireframe);
      notify();
      requestRender();
    },
    setComposition(name, options = {}) {
      if (disposed || !isComposition(name)) return false;
      hero.setComposition(name, options);
      notify();
      requestRender();
      return true;
    },
    setCameraMode(mode, options = {}) {
      if (disposed || !isCameraMode(mode)) return false;
      hero.setCameraMode(mode, options);
      host.canvas.style.touchAction = mode === 'ORBIT' ? 'none' : 'pan-y pinch-zoom';
      notify();
      requestRender();
      return true;
    },
    setCameraProgress(value) {
      if (disposed) return 0;
      const result = hero.setCameraProgress(value);
      notify();
      requestRender();
      return result;
    },
    applyLighting(next = {}) {
      if (disposed) return null;
      const result = hero.applyLighting(next);
      notify();
      requestRender();
      return result;
    },
    applyMaterial(next = {}) {
      if (disposed) return null;
      const result = hero.applyMaterial(next);
      notify();
      requestRender();
      return result;
    },
    applyCandle(next = {}) {
      if (disposed) return null;
      const result = hero.applyCandle(next);
      notify();
      requestRender();
      return result;
    },
    applyWater(next = {}) {
      if (disposed) return null;
      const result = hero.applyWater(next);
      notify();
      requestRender();
      return result;
    },
    applySteam(next = {}) {
      if (disposed) return null;
      const result = hero.applySteam(next);
      notify();
      requestRender();
      return result;
    },
    setSteamProgress(value) {
      if (disposed) return null;
      const result = hero.setSteamProgress(value);
      notify();
      requestRender();
      return result;
    },
    testSteamInteraction() {
      if (!canRun()) return false;
      const result = hero.testSteamInteraction();
      if (result) requestRender();
      return result;
    },
    testRipple() {
      if (!canRun()) return false;
      const result = hero.testRipple();
      if (result) requestRender();
      return result;
    },
    applyPreset(preset = {}) {
      if (disposed || !preset || typeof preset !== 'object') return false;
      if (preset.tier !== undefined) {
        this.setManualTier(preset.tier === 'AUTO' || !preset.tier ? null : preset.tier);
      }
      if (isComposition(preset.composition)) hero.setComposition(preset.composition, { immediate: true });
      if (preset.lighting) hero.applyLighting(preset.lighting);
      if (preset.material) hero.applyMaterial(preset.material);
      if (preset.candle && typeof preset.candle === 'object') hero.applyCandle(preset.candle);
      if (preset.water && typeof preset.water === 'object') hero.applyWater(preset.water);
      if (preset.steam && typeof preset.steam === 'object') hero.applySteam(preset.steam);
      if (isCameraMode(preset.cameraMode)) {
        hero.setCameraMode(preset.cameraMode, { immediate: true });
        host.canvas.style.touchAction = preset.cameraMode === 'ORBIT' ? 'none' : 'pan-y pinch-zoom';
      }
      if (preset.wireframe !== undefined) {
        wireframe = Boolean(preset.wireframe);
        hero.setWireframe(wireframe);
      }
      notify();
      requestRender();
      return true;
    },
    resetAll() {
      if (disposed) return;
      hero.resetAll();
      host.canvas.style.touchAction = 'pan-y pinch-zoom';
      wireframe = false;
      hero.setWireframe(false);
      notify();
      requestRender();
    },
    requestRender,
    addFrameTask(fn) {
      if (typeof fn !== 'function' || disposed) return () => {};
      frameTasks.add(fn);
      return () => frameTasks.delete(fn);
    },
    resetCamera() {
      if (disposed) return;
      hero.resetCamera();
      notify();
      requestRender();
    },
    dispose,
  };
  try {
    const initializing = init();
    return initializing?.then ? initializing.then(() => api).catch(failInit) : api;
  } catch (error) {
    return failInit(error);
  }
}
