/** Feature gate, lazy import of the 3D app, fallback and environment reactions. */
import { DisposableRegistry, safeDispose } from './core/lifecycle.js';
import { isValidTier } from './config.js';

function motionQuery() {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)')
    : null;
}

function connectionInfo() {
  if (typeof navigator === 'undefined') return null;
  return navigator.connection || navigator.mozConnection || navigator.webkitConnection || null;
}

/** Probe WebGL2 once and immediately release the temporary context. */
export function probeWebGL2() {
  if (typeof document === 'undefined') return false;
  let canvas = null;
  let gl = null;
  try {
    canvas = document.createElement('canvas');
    gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false });
    if (!gl) return false;
    const ext = gl.getExtension('WEBGL_lose_context');
    if (ext) ext.loseContext();
    return true;
  } catch (error) {
    return false;
  } finally {
    gl = null;
    canvas = null;
  }
}

export function bootScene({ container, paused = false, manualTier = null, onError = null, onStateChange = null, appModule = null, tuning = null, composition = 'zen-stack', cameraMode = 'CINEMATIC', lighting = null, material = null, candle = null, water = null, steam = null } = {}) {
  const registry = new DisposableRegistry();
  const listeners = new Set();
  let disposed = false;
  let app = null;
  let status = 'idle';
  let reason = null;
  let error = null;
  let loading = false;
  let generation = 0;
  let tearingDown = false;
  let manual = isValidTier(manualTier) ? manualTier : null;
  let forceStatic = isValidTier(manualTier) && manualTier === 'STATIC';
  let pausedFlag = Boolean(paused);
  let reducedMotion = Boolean(motionQuery()?.matches);
  let saveData = Boolean(connectionInfo()?.saveData);
  let webgl2 = null;
  let resolveReady;
  let readySettled = false;
  const ready = new Promise((resolve) => {
    resolveReady = resolve;
  });

  function settleReady(value) {
    if (readySettled) return;
    readySettled = true;
    resolveReady(value);
  }

  function getState() {
    const appSnap = app ? app.getSnapshot() : null;
    return {
      status,
      reason,
      error: error ? String(error.message || error) : null,
      paused: pausedFlag,
      manualTier: manual,
      reducedMotion,
      saveData,
      webgl2,
      tier: appSnap ? appSnap.tier : null,
      auto: appSnap ? appSnap.auto : true,
      host: appSnap ? appSnap.host : null,
      info: appSnap ? appSnap.info : null,
      metrics: appSnap ? appSnap.metrics : null,
      demo: appSnap ? appSnap.demo : null,
      world: appSnap ? appSnap.world : null,
      composition: appSnap ? appSnap.composition : composition,
      cameraMode: appSnap ? appSnap.cameraMode : cameraMode,
      lighting: appSnap ? appSnap.lighting : null,
      material: appSnap ? appSnap.material : material,
      candle: appSnap ? appSnap.candle : candle,
      water: appSnap ? appSnap.water : water,
      steam: appSnap ? appSnap.steam : steam,
      toneMapping: appSnap ? appSnap.toneMapping : null,
      loop: appSnap ? appSnap.loop : null,
      contextLost: appSnap ? appSnap.contextLost : false,
      suspended: appSnap ? appSnap.suspended : false,
      visible: appSnap ? appSnap.visible : null,
      tabHidden: appSnap ? appSnap.tabHidden : null,
      wireframe: appSnap ? appSnap.wireframe : false,
      pixelBudget: appSnap ? appSnap.pixelBudget : 0,
      app: appSnap,
    };
  }

  function notify() {
    const snap = getState();
    for (const fn of [...listeners]) {
      try {
        fn(snap);
      } catch (listenerError) {
        console.warn('[scene] boot listener failed', listenerError);
      }
    }
    if (onStateChange) {
      try {
        onStateChange(snap);
      } catch (listenerError) {
        console.warn('[scene] boot onStateChange failed', listenerError);
      }
    }
  }

  function subscribe(fn) {
    if (typeof fn !== 'function') return () => {};
    listeners.add(fn);
    return () => listeners.delete(fn);
  }

  function gate() {
    reducedMotion = Boolean(motionQuery()?.matches);
    saveData = Boolean(connectionInfo()?.saveData);
    if (disposed) return { ok: false, reason: 'disposed' };
    if (reducedMotion) return { ok: false, reason: 'reduced-motion' };
    if (forceStatic) return { ok: false, reason: 'static-tier' };
    if (pausedFlag) return { ok: false, reason: 'paused-before-init' };
    if (saveData) return { ok: false, reason: 'save-data' };
    if (webgl2 === null) webgl2 = probeWebGL2();
    if (!webgl2) return { ok: false, reason: 'no-webgl2' };
    return { ok: true, reason: null };
  }

  function teardownApp() {
    const current = app;
    app = null;
    if (current) {
      // Preserve current user settings across STATIC/reduced-motion recreation.
      const saved = current.getPreset?.();
      if (saved) {
        ({ composition, cameraMode, lighting, material, candle, water, steam } = saved);
      }
      tearingDown = true;
      try {
        current.dispose();
      } catch (cleanupError) {
        console.warn('[scene] app dispose failed', cleanupError);
      } finally {
        tearingDown = false;
      }
    }
  }

  function setStatic(why) {
    generation += 1; // invalidate any pending asynchronous website initialization
    teardownApp();
    loading = false;
    status = 'static';
    reason = why;
    error = null;
    notify();
    settleReady(null);
  }

  function fail(initError, why = 'init-failed') {
    teardownApp();
    loading = false;
    status = 'error';
    reason = why;
    error = initError instanceof Error ? initError : new Error(String(initError));
    if (onError) {
      try {
        onError(error);
      } catch (callbackError) {
        console.warn('[scene] onError failed', callbackError);
      }
    }
    notify();
    settleReady(null);
  }

  function onAppState(appSnapshot) {
    if (disposed || tearingDown) return;
    if (appSnapshot.status === 'disposed') {
      // The app disposed itself unexpectedly (e.g. failed context restore).
      const failure = appSnapshot.error ? new Error(appSnapshot.error) : new Error('Scene disposed');
      app = null;
      fail(failure, appSnapshot.reason || 'app-disposed');
      return;
    }
    if (appSnapshot.status === 'error') {
      app = null;
      fail(new Error(appSnapshot.error || 'Scene error'), appSnapshot.reason || 'init-failed');
      return;
    }
    status = appSnapshot.status === 'context-lost' ? 'ready' : appSnapshot.status;
    reason = appSnapshot.status === 'context-lost' ? 'context-lost' : null;
    notify();
  }

  function loadModule() {
    if (appModule) return Promise.resolve(appModule);
    return import('./app.js');
  }

  function maybeInit() {
    if (disposed || app || loading) return;
    const check = gate();
    if (!check.ok) {
      if (status !== 'static' || reason !== check.reason) setStatic(check.reason);
      return;
    }
    const token = ++generation;
    loading = true;
    status = 'loading';
    reason = null;
    error = null;
    notify();
    loadModule()
      .then(async (mod) => {
        if (disposed || token !== generation) return;
        const recheck = gate();
        if (!recheck.ok) {
          setStatic(recheck.reason);
          return;
        }
        if (typeof mod.createSceneApp !== 'function') throw new Error('Scene app module is invalid');
        const instance = await mod.createSceneApp({
          container,
          manualTier: manual,
          onStateChange: (snapshot) => { if (app && token === generation) onAppState(snapshot); },
          tuning: tuning?.website ? {...tuning, cancelled: () => disposed || token !== generation || !gate().ok} : tuning || undefined,
          composition,
          cameraMode,
          lighting,
          material,
          candle,
          water,
          steam,
        });
        // Guard against dispose / gate change / newer generation while creating.
        if (disposed || token !== generation) {
          safeDispose(() => instance.dispose());
          return;
        }
        const after = gate();
        if (!after.ok) {
          safeDispose(() => instance.dispose());
          setStatic(after.reason);
          return;
        }
        app = instance;
        app.setPaused(pausedFlag);
        loading = false;
        status = instance.getSnapshot().status;
        reason = null;
        notify();
        settleReady(instance);
      })
      .catch((importError) => {
        if (disposed || token !== generation) return;
        const check = gate();
        if (!check.ok) setStatic(check.reason);
        else fail(importError, 'init-failed');
      });
  }

  function refresh() {
    if (disposed) return;
    const check = gate();
    if (!check.ok) {
      if (app) setStatic(check.reason);
      else if (status !== 'static' || reason !== check.reason) setStatic(check.reason);
      return;
    }
    if (!app && !loading) maybeInit();
  }

  function setPaused(value) {
    if (disposed) return;
    pausedFlag = Boolean(value);
    if (app) {
      app.setPaused(pausedFlag);
      notify();
      return;
    }
    if (pausedFlag) {
      // Manual pause before init keeps the static fallback and cancels pending work.
      generation += 1;
      loading = false;
      setStatic('paused-before-init');
    } else {
      maybeInit();
    }
  }

  function setManualTier(tier) {
    if (disposed) return false;
    if (tier === null || tier === undefined || tier === 'AUTO') {
      manual = null;
      forceStatic = false;
      if (app) app.setManualTier(null);
      else maybeInit();
      return true;
    }
    if (!isValidTier(tier)) return false;
    if (tier === 'STATIC') {
      manual = 'STATIC';
      forceStatic = true;
      setStatic('static-tier');
      return true;
    }
    manual = tier;
    forceStatic = false;
    if (app) {
      app.setManualTier(tier);
    } else if (!loading) {
      maybeInit();
    }
    return true;
  }

  function setWireframe(enabled) {
    if (!app) return;
    app.setWireframe(enabled);
  }

  function requestRender() {
    if (!app) return false;
    return app.requestRender();
  }

  function forward(method, ...args) {
    if (!app || typeof app[method] !== 'function') return false;
    return app[method](...args);
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    generation += 1;
    loading = false;
    registry.dispose();
    listeners.clear();
    teardownApp();
    status = 'disposed';
    reason = 'disposed';
    notify();
    settleReady(null);
  }

  // Environment reactions (only while the boot is alive).
  const mq = motionQuery();
  if (mq) {
    const onMotionChange = () => refresh();
    if (typeof mq.addEventListener === 'function') registry.addListener(mq, 'change', onMotionChange);
    else if (typeof mq.addListener === 'function') {
      mq.addListener(onMotionChange);
      registry.add(() => mq.removeListener(onMotionChange));
    }
  }
  const connection = connectionInfo();
  if (connection && typeof connection.addEventListener === 'function') {
    registry.addListener(connection, 'change', () => refresh());
  }
  if (typeof window !== 'undefined') {
    registry.addListener(window, 'pagehide', (event) => {
      if (!event.persisted) dispose();
    });
    registry.addListener(window, 'pageshow', (event) => {
      if (event.persisted && !disposed) refresh();
    });
  }

  if (!container) {
    disposed = true;
    status = 'error';
    reason = 'no-container';
    error = new Error('Scene container not found');
    settleReady(null);
  } else {
    maybeInit();
  }

  return {
    ready,
    subscribe,
    getState,
    refresh,
    setPaused,
    setQuality: setManualTier,
    setManualTier,
    setWireframe,
    requestRender,
    setComposition: (name, options) => forward('setComposition', name, options),
    setCameraMode: (mode, options) => forward('setCameraMode', mode, options),
    setCameraProgress: (value) => forward('setCameraProgress', value),
    applyLighting: (settings) => forward('applyLighting', settings),
    applyMaterial: (settings) => forward('applyMaterial', settings),
    applyCandle: (settings) => forward('applyCandle', settings),
    applyWater: (settings) => forward('applyWater', settings),
    applySteam: (settings) => forward('applySteam', settings),
    setSteamProgress: (value) => forward('setSteamProgress', value),
    testSteamInteraction: () => forward('testSteamInteraction'),
    testRipple: () => forward('testRipple'),
    applyPreset: (preset) => forward('applyPreset', preset),
    resetAll: () => forward('resetAll'),
    dispose,
    get app() {
      return app;
    },
  };
}
