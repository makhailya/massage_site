/** Dev-only Debug HUD. Reads real app state and refreshes DOM ~4 times per second. */

function format(value, fallback = '—') {
  return value === null || value === undefined ? fallback : String(value);
}

function buildRows(root) {
  const title = document.createElement('h2');
  title.className = 'hud__title';
  title.textContent = 'Debug HUD';
  const list = document.createElement('dl');
  list.className = 'hud__rows';
  const note = document.createElement('p');
  note.className = 'hud__note';
  note.textContent = 'FPS и frame time — CPU/rAF pacing по Performance API, не GPU-таймер.';
  root.replaceChildren(title, list, note);
  const values = {};
  const labels = [
    ['fps', 'FPS'],
    ['frame', 'Frame avg / p95, ms'],
    ['quality', 'Качество'],
    ['dpr', 'DPR устройство → render'],
    ['buffer', 'Drawing buffer'],
    ['drawCalls', 'Draw calls'],
    ['triangles', 'Triangles'],
    ['geometries', 'Geometries'],
    ['textures', 'Textures'],
    ['programs', 'Programs'],
    ['flame', 'Пламя / свет'],
    ['reflection', 'Отражения / target'],
    ['steam', 'Пар / события'],
    ['ripples', 'Круги / буфер'],
    ['webgl', 'WebGL'],
    ['pause', 'Пауза'],
    ['visibility', 'Видимость'],
    ['suspended', 'BFCache suspend'],
    ['status', 'Статус'],
  ];
  for (const [key, label] of labels) {
    const dt = document.createElement('dt');
    dt.textContent = label;
    const dd = document.createElement('dd');
    dd.dataset.key = key;
    list.append(dt, dd);
    values[key] = dd;
  }
  return values;
}

export function createDebugHud({ mount, getState, refreshMs = 250 }) {
  const values = buildRows(mount);
  let timer = null;
  let disposed = false;
  let lastUpdate = 0;

  function render() {
    if (disposed) return;
    const state = getState();
    if (!state) return;
    lastUpdate = Date.now();
    const host = state.host;
    const info = state.info;
    const metrics = state.metrics;
    const active = state.status === 'ready' && Boolean(state.app);
    values.fps.textContent = active && metrics ? `${format(metrics.fps)} fps` : '—';
    values.frame.textContent = active && metrics ? `${format(metrics.avgFrameMs)} / ${format(metrics.p95FrameMs)}` : '—';
    values.quality.textContent = active
      ? `${format(state.tier)}${state.auto ? ' (авто)' : ' (вручную)'}`
      : format(state.manualTier);
    values.dpr.textContent = host ? `${format(host.devicePixelRatio)} → ${format(host.pixelRatio)}` : '—';
    values.buffer.textContent = host ? `${host.drawingBufferWidth}×${host.drawingBufferHeight} (${format(host.bufferPixels)})` : '—';
    values.drawCalls.textContent = info ? format(info.render.calls) : '—';
    values.triangles.textContent = info ? format(info.render.triangles) : '—';
    values.geometries.textContent = info ? format(info.memory.geometries) : '—';
    values.textures.textContent = info ? format(info.memory.textures) : '—';
    values.programs.textContent = info ? format(info.programs) : '—';
    const world = state.world;
    const flame = world?.flameState, candle = world?.candleDiagnostics, water = world?.waterDiagnostics;
    values.flame.textContent = flame && candle ? `${flame.intensity.toFixed(2)} / ${candle.lightIntensity.toFixed(2)}` : '—';
    values.reflection.textContent = water ? `${water.reflectionMode} / ${water.reflectionSize ? water.reflectionSize + '²' : '—'}` : '—';
    const steam = world?.steamDiagnostics;
    values.steam.textContent = steam ? `${steam.quality ?? '—'} / ${steam.activeEvents ?? 0}` : '—';
    values.ripples.textContent = water ? `${water.activeRipples} / ${water.rippleCapacity}` : '—';

    values.webgl.textContent = host
      ? host.contextLost
        ? 'WebGL2 · контекст потерян'
        : `WebGL2 · ${format(host.shadowMapEnabled ? 'shadow on' : 'shadow off')}`
      : state.webgl2 === false
        ? 'WebGL2 недоступен'
        : 'WebGL2 · не создан';
    values.webgl.classList.toggle('hud__bad', Boolean(host && host.contextLost) || state.webgl2 === false);
    values.pause.textContent = state.paused ? 'да' : 'нет';
    const hidden = Boolean(state.app && state.app.tabHidden);
    const sceneVisible = state.visible;
    values.visibility.textContent = hidden ? 'вкладка скрыта' : sceneVisible === false ? 'вне вьюпорта' : 'видима';
    values.suspended.textContent = state.suspended ? 'да' : 'нет';
    values.status.textContent = state.reason ? `${state.status} · ${state.reason}` : state.status;
  }

  function start() {
    if (timer !== null || disposed) return;
    render();
    timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      render();
    }, refreshMs);
  }

  function stop() {
    if (timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    stop();
    mount.replaceChildren();
  }

  return {
    start,
    stop,
    render,
    dispose,
    get running() {
      return timer !== null;
    },
    get lastUpdate() {
      return lastUpdate;
    },
  };
}
