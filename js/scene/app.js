/** SceneApp: orchestrates quality, host, demo world, loop, visibility and lifecycle. */
import * as THREE from '../vendor/three/three.module.js';
import { CAMERA, PROFILES, isRenderTier } from './config.js';
import { DisposableRegistry, safeDispose } from './core/lifecycle.js';
import { FrameLoop } from './core/loop.js';
import { QualityManager } from './core/quality.js';
import { SceneHost } from './core/host.js';
import { createDemoScene } from './world/demo-scene.js';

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

export function createSceneApp({ container, manualTier = null, onStateChange = null, tuning = null } = {}) {
  if (!container) throw new Error('SceneApp requires a container');

  const lifecycle = new DisposableRegistry();
  const env = readEnvironment(container);
  if (env.reducedMotion || env.saveData) throw new Error('Scene gate closed');

  const quality = new QualityManager({
    env,
    manualTier: isRenderTier(manualTier) ? manualTier : null,
    tuning: tuning || undefined,
  });

  let disposed = false;
  let suspended = false;
  let manuallyPaused = false;
  let sceneVisible = true;
  let contextLost = false;
  let wireframe = false;
  let renderingFrame = false;
  let contextRestoreFailed = false;
  const frameTasks = new Set();

  const listeners = new Set();
  const state = { status: 'initializing', reason: null, error: null };

  const camera = new THREE.PerspectiveCamera(CAMERA.fov, 1, CAMERA.near, CAMERA.far);
  camera.position.set(...CAMERA.position);
  camera.lookAt(...CAMERA.target);

  const scene = new THREE.Scene();

  function snapshot() {
    const hostStats = host ? host.getRenderStats() : null;
    const info = host ? host.getInfo() : null;
    const loopState = loop ? loop.getState() : null;
    const qualityStats = quality.stats;
    const rawFps = qualityStats.avgMs > 0 ? 1000 / qualityStats.avgMs : 0;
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
      demo: demo ? demo.getStats() : null,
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
    else loop.stop();
  }

  function updateCameraAspect(size = null) {
    const resolved = size || (host ? host.getSize() : { width: 1, height: 1 });
    const aspect = resolved.width / Math.max(1, resolved.height);
    if (camera.aspect !== aspect) {
      camera.aspect = aspect;
      camera.updateProjectionMatrix();
    }
  }

  function onFrame(frame) {
    if (disposed || contextLost || contextRestoreFailed) return;
    renderingFrame = true;
    try {
      for (const task of [...frameTasks]) {
        try {
          task(frame);
        } catch (error) {
          console.warn('[scene] frame task failed', error);
        }
      }
      demo.update(frame);
      host.render(scene, camera);
      if (frame.rawDelta > 0) {
        const event = quality.recordFrame(frame.rawDelta * 1000);
        if (event) applyTierChange(event);
      }
    } finally {
      renderingFrame = false;
    }
  }

  function applyTierChange(event) {
    const profile = PROFILES[event.to];
    demo.applyQuality(profile);
    host.applyQuality(profile);
    updateCameraAspect();
    notify();
  }

  function requestRender() {
    if (disposed || contextLost || contextRestoreFailed || !loop || state.status !== 'ready') return false;
    if (loop.running) return true; // the active loop will draw the next frame anyway
    const frame = loop.renderOnce();
    void frame;
    return true;
  }

  function onHostResize(size) {
    if (disposed) return;
    updateCameraAspect(size);
    if (!renderingFrame && state.status === 'ready' && loop && !loop.running) requestRender();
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
    try {
      const profile = quality.profile;
      host.applyQuality(profile);
      demo.applyQuality(profile);
      updateCameraAspect();
      loop.renderOnce();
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
  let demo;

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

    demo = createDemoScene({ renderer: host.renderer, scene, camera, quality });
    // Apply the starting profile (DPR/pixel budget/shadows/shadow-map size) before the first frame.
    const initialProfile = quality.profile;
    demo.applyQuality(initialProfile);
    host.applyQuality(initialProfile);
    updateCameraAspect();

    loop.onFrame(onFrame);

    // Visibility of the scene element inside the viewport.
    if (typeof IntersectionObserver !== 'undefined') {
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

    // First synchronous frame before showing the canvas.
    loop.renderOnce();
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
    safeDispose(() => demo?.dispose());
    safeDispose(() => host?.dispose());
    safeDispose(() => loop?.dispose());
    demo = null;
    host = null;
    loop = null;
    bootstrapped = false;
    notify();
  }

  try {
    init();
  } catch (error) {
    safeDispose(() => demo?.dispose());
    safeDispose(() => host?.dispose());
    safeDispose(() => loop?.dispose());
    lifecycle.dispose();
    demo = null;
    host = null;
    loop = null;
    disposed = true;
    state.status = 'error';
    state.reason = 'init-failed';
    state.error = error;
    throw error;
  }

  return {
    quality,
    camera,
    scene,
    get host() {
      return host;
    },
    get loop() {
      return loop;
    },
    get domElement() {
      return host ? host.canvas : null;
    },
    get disposed() {
      return disposed;
    },
    subscribe,
    getSnapshot: snapshot,
    setPaused(value) {
      if (disposed) return;
      manuallyPaused = Boolean(value);
      syncLoop();
      notify();
    },
    setSuspended(value) {
      if (disposed) return;
      suspended = Boolean(value);
      syncLoop();
      notify();
    },
    setVisible(value) {
      if (disposed) return;
      sceneVisible = Boolean(value);
      syncLoop();
      notify();
    },
    setManualTier(tier) {
      if (disposed) return false;
      const changed = quality.setManualTier(tier);
      if (changed) {
        const profile = quality.profile;
        demo.applyQuality(profile);
        host.applyQuality(profile);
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
      demo.setWireframe(wireframe);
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
      camera.position.set(...CAMERA.position);
      camera.lookAt(...CAMERA.target);
      camera.updateMatrixWorld();
      notify();
      requestRender();
    },
    dispose,
  };
}
