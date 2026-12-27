/** Scene Lab controller (dev-only). Not part of the production package. */
import { bootScene } from '../../js/scene/boot.js';
import {
  CAMERA_MODES,
  CANDLE_DEFAULTS,
  WATER_DEFAULTS,
  STEAM_DEFAULTS, STEAM_PRESETS,
  COMPOSITIONS,
  HUD,
  LIGHTING_DEFAULTS,
  MATERIAL_DEFAULTS,
  TONE_MAPPINGS,
  isCameraMode,
  isComposition,
  isValidTier,
} from '../../js/scene/config.js';
import { createDebugHud } from './debug-hud.js';

const params = new URLSearchParams(window.location.search);
const stage = document.getElementById('scene');
const lab = document.getElementById('lab');
const statusEl = document.getElementById('status');
const fallbackEl = document.getElementById('fallback');
const hudEl = document.getElementById('hud');
const messageEl = document.getElementById('lab-message');
const comparisonSelect = document.getElementById('compare-mode');
const referenceInput = document.getElementById('reference-file');
const referenceLayer = document.getElementById('reference-layer');
const referenceImage = document.getElementById('reference-image');
const referenceEmpty = document.getElementById('reference-empty');
const referenceOpacity = document.getElementById('reference-opacity');
const referenceOpacityValue = document.getElementById('reference-opacity-value');
let referenceObjectUrl = null;
const pendingReferenceUrls = new Set();
const activeReferenceUrls = new Set();
let referenceLoadGeneration = 0;
const btnAutoRotate = document.getElementById('btn-auto-rotate');
const btnPause = document.getElementById('btn-pause');
const btnWireframe = document.getElementById('btn-wireframe');
const btnReset = document.getElementById('btn-reset');
const btnResetAll = document.getElementById('btn-reset-all');
const btnExport = document.getElementById('btn-export');
const btnCopy = document.getElementById('btn-copy');
const btnDebug = document.getElementById('btn-debug');
const btnClean = document.getElementById('btn-clean');
const btnExitClean = document.getElementById('btn-exit-clean');
const qualitySelect = document.getElementById('quality');
const compositionSelect = document.getElementById('composition');
const cameraSelect = document.getElementById('camera-mode');
const toneSelect = document.getElementById('tone-mapping');
const importInput = document.getElementById('import-file');
const effectsSelect = document.getElementById('effects-mode');
const btnTestRipple = document.getElementById('btn-test-ripple');
const steamPresetSelect = document.getElementById('steam-preset');
const steamModeSelect = document.getElementById('steam-mode');
const btnTestSteam = document.getElementById('btn-test-steam');

const HEX_COLOR = /^#[0-9a-fA-F]{6}$/;

function numberParam(name, fallback) {
  if (!params.has(name)) return fallback;
  const value = Number(params.get(name));
  return Number.isFinite(value) ? value : fallback;
}

function boolParam(name, fallback) {
  if (!params.has(name)) return fallback;
  const raw = (params.get(name) || '').toLowerCase();
  return !(raw === '0' || raw === 'false' || raw === 'off');
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function initialLighting() {
  const tone = (params.get('tone') || params.get('toneMapping') || LIGHTING_DEFAULTS.toneMapping).toUpperCase();
  return {
    key: clamp(numberParam('key', LIGHTING_DEFAULTS.key), 0, 3),
    fill: clamp(numberParam('fill', LIGHTING_DEFAULTS.fill), 0, 3),
    rim: clamp(numberParam('rim', LIGHTING_DEFAULTS.rim), 0, 3),
    environment: clamp(numberParam('env', LIGHTING_DEFAULTS.environment), 0, 3),
    exposure: clamp(numberParam('exposure', LIGHTING_DEFAULTS.exposure), 0.4, 2.2),
    toneMapping: TONE_MAPPINGS.includes(tone) ? tone : LIGHTING_DEFAULTS.toneMapping,
    shadows: boolParam('shadows', LIGHTING_DEFAULTS.shadows),
  };
}

function initialMaterial() {
  const colorRaw = (params.get('color') || MATERIAL_DEFAULTS.basaltColor).toLowerCase();
  const dropletModeRaw = params.get('dropletMode');
  return {
    basaltColor: HEX_COLOR.test(colorRaw) ? colorRaw : MATERIAL_DEFAULTS.basaltColor,
    roughness: clamp(numberParam('roughness', MATERIAL_DEFAULTS.roughness), 0.2, 0.85),
    wetness: clamp(numberParam('wetness', MATERIAL_DEFAULTS.wetness), 0, 1),
    relief: clamp(numberParam('relief', MATERIAL_DEFAULTS.relief), 0, 1.5),
    mineral: clamp(numberParam('mineral', MATERIAL_DEFAULTS.mineral), 0, 1),
    droplets: boolParam('droplets', MATERIAL_DEFAULTS.droplets),
    dropletMode: dropletModeRaw === 'transmission' || dropletModeRaw === 'fresnel'
      ? dropletModeRaw
      : MATERIAL_DEFAULTS.dropletMode,
  };
}

function initialEffectSettings(name, defaults) {
  const values = {};
  for (const [key, value] of Object.entries(defaults)) {
    if (key === 'enabled') values[key] = boolParam(name, value);
    else if (typeof value === 'number') values[key] = clamp(numberParam(key, value), 0, key === 'progress' ? 1 : 2);
    else {
      const mode = (params.get(key) || value).toUpperCase();
      values[key] = (name === 'steam' ? ['AUTO','HIGH','MEDIUM','LOW'] : ['AUTO', 'PLANAR', 'ANALYTIC']).includes(mode) ? mode : value;
    }
  }
  return values;
}

const initialCandleSettings = initialEffectSettings('candle', CANDLE_DEFAULTS);
const initialWaterSettings = initialEffectSettings('water', WATER_DEFAULTS);
const steamPresetName = (params.get('steamPreset') || 'NATURAL').toUpperCase();
const initialSteamSettings = initialEffectSettings('steam', Object.hasOwn(STEAM_PRESETS, steamPresetName) ? STEAM_PRESETS[steamPresetName] : STEAM_DEFAULTS);

const initialQualityRaw = (params.get('quality') || '').toUpperCase();
const initialCompositionRaw = (params.get('composition') || 'zen-stack').toLowerCase();
const initialCameraRaw = (params.get('camera') || params.get('cameraMode') || 'CINEMATIC').toUpperCase();

let initialLightingSettings = initialLighting();
let initialMaterialSettings = initialMaterial();
let initialComposition = isComposition(initialCompositionRaw) ? initialCompositionRaw : 'zen-stack';
let initialCameraMode = isCameraMode(initialCameraRaw) ? initialCameraRaw : 'CINEMATIC';
let autoRotate = boolParam('rotate', true);
let clean = params.has('clean');
let debugVisible = params.has('debug') && !clean;
const pendingWireframe = params.get('wireframe') === '1';

let controls = null;
let controlsApp = null;
let pendingControlsApp = null;
let controlsToken = 0;
let frameTaskOff = null;
let updatingControls = false;
let pendingCameraMode = null;
let disposedLab = false;

const boot = bootScene({
  container: stage,
  paused: params.get('paused') === '1',
  manualTier: isValidTier(initialQualityRaw) ? initialQualityRaw : null,
  composition: initialComposition,
  cameraMode: initialCameraMode,
  lighting: initialLightingSettings,
  material: initialMaterialSettings,
  candle: initialCandleSettings,
  water: initialWaterSettings,
  steam: initialSteamSettings,
});

const hud = createDebugHud({
  mount: hudEl,
  getState: () => boot.getState(),
  refreshMs: HUD.refreshMs,
});

function setMessage(text) {
  if (messageEl) messageEl.textContent = text;
}

const RASTER_TYPES = new Set([
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/avif',
  'image/gif',
  'image/bmp',
  'image/tiff',
]);
const RASTER_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp', 'avif', 'gif', 'bmp', 'tif', 'tiff']);

function revokeReferenceUrl(url) {
  if (!url || !activeReferenceUrls.delete(url)) return;
  pendingReferenceUrls.delete(url);
  if (referenceObjectUrl === url) referenceObjectUrl = null;
  URL.revokeObjectURL(url);
}

function updateOverlayOpacity(value) {
  if (!referenceOpacity || !referenceLayer) return;
  const opacity = Math.max(0, Math.min(100, Math.round(Number(value) || 0)));
  referenceOpacity.value = String(opacity);
  referenceLayer.style.setProperty('--reference-opacity', String(opacity / 100));
  if (referenceOpacityValue) referenceOpacityValue.textContent = `${opacity}%`;
}

function setComparisonMode(mode) {
  const validModes = new Set(['reference', 'render', 'side-by-side', 'overlay']);
  const nextMode = validModes.has(mode) ? mode : 'render';
  if (!lab || !comparisonSelect) return;
  lab.dataset.compareMode = nextMode;
  comparisonSelect.value = nextMode;
  if (referenceOpacity) referenceOpacity.disabled = nextMode !== 'overlay';
  updateOverlayOpacity(referenceOpacity?.value ?? 50);

  const app = boot.app;
  if (app?.host) {
    app.host.resize();
    app.requestRender();
  }
}

function disposeReference() {
  referenceLoadGeneration += 1;
  for (const url of [...pendingReferenceUrls]) revokeReferenceUrl(url);
  revokeReferenceUrl(referenceObjectUrl);
  if (referenceImage) {
    referenceImage.removeAttribute('src');
    referenceImage.hidden = true;
  }
  if (referenceEmpty) referenceEmpty.hidden = false;
}

function handleReferenceFileChange() {
  const file = referenceInput?.files?.[0];
  if (!file) return;
  const extension = file.name.split('.').pop()?.toLowerCase() || '';
  const mimeType = file.type.toLowerCase();
  if (!RASTER_EXTENSIONS.has(extension) || (mimeType && !RASTER_TYPES.has(mimeType))) {
    setMessage('Choose a supported raster image: PNG, JPEG, WebP, AVIF, GIF, BMP, or TIFF.');
    return;
  }

  let objectUrl;
  try {
    objectUrl = URL.createObjectURL(file);
  } catch {
    setMessage('The local reference image could not be opened.');
    return;
  }
  pendingReferenceUrls.add(objectUrl);
  activeReferenceUrls.add(objectUrl);
  const generation = ++referenceLoadGeneration;
  const candidate = new Image();
  candidate.onload = () => {
    if (generation !== referenceLoadGeneration || disposedLab) {
      revokeReferenceUrl(objectUrl);
      return;
    }
    const previousUrl = referenceObjectUrl;
    pendingReferenceUrls.delete(objectUrl);
    referenceObjectUrl = objectUrl;
    referenceImage.src = objectUrl;
    referenceImage.hidden = false;
    referenceEmpty.hidden = true;
    revokeReferenceUrl(previousUrl);
    setMessage('Local raster reference loaded. It stays in this browser session.');
  };
  candidate.onerror = () => {
    revokeReferenceUrl(objectUrl);
    if (generation === referenceLoadGeneration && !disposedLab) {
      setMessage('That file could not be decoded as a raster image.');
    }
  };
  candidate.src = objectUrl;
}

function formatValue(key, value) {
  if (key === 'basaltColor') return value;
  return Number(value).toFixed(2);
}

function syncUiFromWorld() {
  const snap = boot.getState();
  const app = boot.app;
  const world = app && snap.world ? snap.world : null;
  const lighting = world ? world.lighting : initialLightingSettings;
  const material = world ? world.material : initialMaterialSettings;
  const composition = world ? world.composition : initialComposition;
  const cameraMode = world ? world.camera.mode : initialCameraMode;

  for (const input of document.querySelectorAll('[data-light]')) {
    const key = input.dataset.light;
    if (key === 'shadows') input.checked = Boolean(lighting.shadows);
    else if (input.tagName === 'INPUT') {
      input.value = String(lighting[key]);
      const out = document.querySelector(`[data-out="light-${key === 'environment' ? 'env' : key}"]`);
      if (out) out.textContent = formatValue(key, lighting[key]);
    }
  }
  toneSelect.value = lighting.toneMapping;

  for (const input of document.querySelectorAll('[data-mat]')) {
    const key = input.dataset.mat;
    if (key === 'droplets') input.checked = Boolean(material.droplets);
    else if (input.tagName === 'SELECT') input.value = material[key];
    else if (input.tagName === 'INPUT') {
      input.value = key === 'basaltColor' ? material.basaltColor : String(material[key]);
      const out = document.querySelector(`[data-out="mat-${key === 'basaltColor' ? 'color' : key}"]`);
      if (out) out.textContent = formatValue(key, material[key]);
    }
  }

  const candle = snap.candle || initialCandleSettings;
  const water = snap.water || initialWaterSettings;
  const steam = snap.steam || initialSteamSettings;
  for (const [name, settings] of [['candle', candle], ['water', water], ['steam', steam]]) {
    for (const input of document.querySelectorAll(`[data-${name}]`)) {
      const key = input.dataset[name];
      if (key === 'enabled') input.checked = settings.enabled;
      else {
        input.value = String(settings[key]);
        const out = document.querySelector(`[data-out="${name}-${key}"]`);
        if (out) out.textContent = formatValue(key, settings[key]);
      }
    }
  }
  steamPresetSelect.value = Object.entries(STEAM_PRESETS).find(([,preset])=>Object.keys(preset).every(key=>preset[key]===steam[key]))?.[0] || 'CUSTOM';
  const layers = [steam.stoneDensity, steam.waterDensity, steam.hazeDensity].map(value=>value>0);
  steamModeSelect.value = !steam.enabled ? 'off' : layers.every(Boolean) ? 'all' : layers.filter(Boolean).length===1 ? ['stone','water','haze'][layers.indexOf(true)] : 'custom';
  effectsSelect.value = candle.enabled ? (water.enabled ? 'both' : 'candle') : (water.enabled ? 'water' : 'none');
  if (app?.domElement) app.domElement.style.touchAction = cameraMode === 'ORBIT' ? 'none' : 'pan-y pinch-zoom';
  compositionSelect.value = composition;
  cameraSelect.value = cameraMode;
  btnAutoRotate.setAttribute('aria-pressed', String(autoRotate));
  btnAutoRotate.disabled = !world || cameraMode !== 'ORBIT';
  if (controls) {
    controls.autoRotate = autoRotate && cameraMode === 'ORBIT';
    controls.enabled = cameraMode === 'ORBIT';
  }
}

function teardownControls() {
  controlsToken += 1;
  pendingControlsApp = null;
  if (frameTaskOff) {
    frameTaskOff();
    frameTaskOff = null;
  }
  if (controls) {
    controls.dispose();
    controls = null;
  }
  controlsApp = null;
}

function onControlsChange() {
  const app = boot.app;
  if (!app || !controls) return;
  const rig = app.world?.cameraRig;
  if (rig) rig.setOrbitTarget(controls.target);
  if (!updatingControls && boot.getState().paused && !app.loop?.running) app.requestRender();
}

function onControlsStart() {
  // Any manual orbit drag switches the camera manager into ORBIT mode.
  if (boot.getState().cameraMode === 'ORBIT') return;
  pendingCameraMode = 'ORBIT';
  boot.setCameraMode('ORBIT');
}

function ensureControls(app) {
  if (!app || controlsApp === app || pendingControlsApp === app) return;
  teardownControls();
  pendingControlsApp = app;
  const token = controlsToken;
  // Loaded lazily so STATIC/reduced-motion pages never request Three.js or OrbitControls.
  import('../../js/vendor/three/addons/controls/OrbitControls.js')
    .then(({ OrbitControls }) => {
      if (token !== controlsToken || disposedLab || !app || app.disposed || boot.app !== app) return;
      const world = app.world;
      const state = world?.cameraRig.getState();
      const target = state?.target || world?.stones.frame.center.toArray() || [0, 0.55, 0];
      controls = new OrbitControls(app.camera, app.domElement);
      controls.target.set(target[0], target[1], target[2]);
      controls.enableDamping = true;
      controls.dampingFactor = 0.08;
      controls.enablePan = false;
      controls.minDistance = 1.8;
      controls.maxDistance = 22;
      controls.maxPolarAngle = Math.PI * 0.49;
      controls.autoRotate = autoRotate;
      controls.autoRotateSpeed = 0.65;
      controls.enabled = boot.getState().cameraMode === 'ORBIT';
      app.domElement.style.touchAction = controls.enabled ? 'none' : 'pan-y pinch-zoom';
      controls.addEventListener('change', onControlsChange);
      controls.addEventListener('start', onControlsStart);
      controls.update(0);
      controlsApp = app;
      pendingControlsApp = null;
      frameTaskOff = app.addFrameTask((frame) => {
        if (!controls || !controls.enabled) return;
        updatingControls = true;
        try {
          controls.update(frame.delta);
        } finally {
          updatingControls = false;
        }
      });
      app.requestRender();
    })
    .catch((error) => {
      console.warn('[scene-lab] OrbitControls failed to load', error);
      if (pendingControlsApp === app) pendingControlsApp = null;
    });
}

const STATUS_LABELS = {
  idle: 'Ожидание',
  checking: 'Проверка…',
  loading: 'Загрузка…',
  ready: 'Готово',
  static: 'Статический режим',
  error: 'Ошибка',
  disposed: 'Остановлено',
};

const FALLBACK_TEXT = {
  'reduced-motion': 'Анимация отключена настройкой prefers-reduced-motion. Показана статическая версия сцены.',
  'paused-before-init': 'Сцена поставлена на паузу до запуска. Нажмите «Пауза», чтобы запустить 3D.',
  'save-data': 'Включён режим экономии трафика (Save-Data). 3D-сцена не загружается.',
  'no-webgl2': 'WebGL2 недоступен в этом браузере или окружении. Показана статическая версия.',
  'static-tier': 'Выбран профиль STATIC: 3D-сцена не запускается.',
  'no-container': 'Не найден контейнер сцены.',
  'init-failed': 'Не удалось запустить 3D-сцену. Показана статическая версия.',
  'context-restore-failed': 'Не удалось восстановить WebGL-контекст. Сцена остановлена.',
  'app-disposed': 'Сцена была остановлена.',
};

function applyHudVisibility() {
  const visible = debugVisible && !clean;
  hudEl.hidden = !visible;
  btnDebug.setAttribute('aria-pressed', String(debugVisible));
  if (visible) hud.start();
  else hud.stop();
}

function applyCleanMode() {
  lab.classList.toggle('is-clean', clean);
  document.body.classList.toggle('is-clean', clean);
  btnExitClean.hidden = !clean;
  applyHudVisibility();
}

function renderState(snap) {
  const app = boot.app;
  const active = Boolean(app) && snap.status === 'ready';
  stage.dataset.state = snap.status;
  stage.dataset.reason = snap.reason || '';
  stage.dataset.tier = snap.tier || '';
  stage.dataset.contextLost = String(Boolean(snap.contextLost));
  stage.dataset.composition = snap.composition || '';
  stage.dataset.camera = snap.cameraMode || '';
  stage.dataset.tone = snap.toneMapping || '';
  statusEl.dataset.status = snap.status;
  statusEl.textContent = snap.status === 'ready' && snap.contextLost ? 'Контекст потерян' : STATUS_LABELS[snap.status] || snap.status;

  if (active && !snap.contextLost) ensureControls(app);
  else teardownControls();

  btnPause.disabled = !(app || snap.reason === 'paused-before-init');
  btnPause.setAttribute('aria-pressed', String(snap.paused));
  btnPause.lastChild.textContent = snap.paused ? 'Продолжить' : 'Пауза';
  btnWireframe.disabled = !active;
  btnWireframe.setAttribute('aria-pressed', String(Boolean(snap.wireframe)));
  btnReset.disabled = !active;
  btnResetAll.disabled = !active;
  btnExport.disabled = !active;
  btnCopy.disabled = !active;
  importInput.disabled = !active;
  qualitySelect.disabled = snap.status === 'error';
  qualitySelect.value = snap.manualTier === 'STATIC' ? 'STATIC' : snap.auto ? '' : snap.manualTier || '';
  compositionSelect.disabled = !active;
  cameraSelect.disabled = !active;
  toneSelect.disabled = !active;
  for (const input of document.querySelectorAll('[data-light], [data-mat], [data-candle], [data-water], [data-steam]')) input.disabled = !active;
  effectsSelect.disabled = !active;
  btnTestRipple.disabled = !active || snap.paused || !snap.water?.enabled;
  steamPresetSelect.disabled = !active; steamModeSelect.disabled = !active;
  btnTestSteam.disabled = !active || snap.paused || !snap.steam?.enabled;
  btnDebug.disabled = !active && snap.status !== 'static';

  if (active) syncUiFromWorld();

  if (!app && snap.reason && (snap.status === 'static' || snap.status === 'error')) {
    fallbackEl.hidden = false;
    fallbackEl.textContent = FALLBACK_TEXT[snap.reason] || FALLBACK_TEXT['init-failed'];
  } else {
    fallbackEl.hidden = true;
    fallbackEl.textContent = '';
  }
}

boot.subscribe(renderState);

// --- Composition and camera -------------------------------------------------

compositionSelect.addEventListener('change', () => {
  const name = compositionSelect.value;
  if (!isComposition(name)) return;
  const app = boot.app;
  if (!app) return;
  if (boot.getState().cameraMode === 'ORBIT') {
    // Leave orbit so the camera can smoothly reframe the new composition.
    boot.setCameraMode('CINEMATIC');
    cameraSelect.value = 'CINEMATIC';
  }
  boot.setComposition(name);
  boot.requestRender();
});

cameraSelect.addEventListener('change', () => {
  const mode = cameraSelect.value;
  if (!isCameraMode(mode)) return;
  const app = boot.app;
  if (!app) return;
  if (mode === 'ORBIT') {
    const state = app.world?.cameraRig.getState();
    const target = state?.target || [0, 0.55, 0];
    if (controls) {
      controls.target.set(target[0], target[1], target[2]);
      controls.enabled = true;
      controls.autoRotate = autoRotate;
      controls.update(0);
      app.world?.cameraRig.setOrbitTarget(controls.target);
      controls.saveState();
    }
  } else if (controls) {
    controls.enabled = false;
  }
  boot.setCameraMode(mode);
  boot.requestRender();
});

btnAutoRotate.addEventListener('click', () => {
  autoRotate = !autoRotate;
  if (boot.getState().cameraMode !== 'ORBIT' && autoRotate) {
    cameraSelect.value = 'ORBIT';
    cameraSelect.dispatchEvent(new Event('change'));
  } else if (controls) {
    controls.autoRotate = autoRotate;
    if (!autoRotate) {
      const damping = controls.enableDamping;
      controls.enableDamping = false;
      controls.update(0);
      controls.enableDamping = damping;
    }
  }
  btnAutoRotate.setAttribute('aria-pressed', String(autoRotate));
  boot.requestRender();
});

btnPause.addEventListener('click', () => {
  boot.setPaused(!boot.getState().paused);
});

btnWireframe.addEventListener('click', () => {
  const next = !boot.getState().wireframe;
  boot.setWireframe(next);
  boot.requestRender();
});

function resetCamera() {
  const app = boot.app;
  if (!app) return;
  if (controls) {
    controls.enabled = false;
    controls.autoRotate = false;
  }
  cameraSelect.value = 'CINEMATIC';
  boot.setCameraMode('CINEMATIC', { immediate: true });
  app.resetCamera();
  boot.requestRender();
}
btnReset.addEventListener('click', resetCamera);

btnResetAll.addEventListener('click', () => {
  const app = boot.app;
  if (!app) return;
  boot.setQuality(null);
  app.resetAll();
  initialLightingSettings = initialLighting();
  initialMaterialSettings = initialMaterial();
  initialComposition = 'zen-stack';
  initialCameraMode = 'CINEMATIC';
  autoRotate = false;
  if (controls) {
    controls.enabled = false;
    controls.autoRotate = false;
  }
  setMessage('Настройки сброшены к значениям по умолчанию.');
  syncUiFromWorld();
  boot.requestRender();
});

// --- Lighting and material controls ----------------------------------------

let lightingBatch = 0;
let materialBatch = 0;

function scheduleLighting() {
  if (lightingBatch) return;
  lightingBatch = requestAnimationFrame(() => {
    lightingBatch = 0;
    const app = boot.app;
    if (!app) return;
    const next = {};
    for (const input of document.querySelectorAll('[data-light]')) {
      const key = input.dataset.light;
      next[key] = key === 'shadows' ? input.checked : Number(input.value);
    }
    next.toneMapping = toneSelect.value;
    app.applyLighting(next);
    syncUiFromWorld();
  });
}

toneSelect.addEventListener('change', () => {
  const app = boot.app;
  if (!app) return;
  app.applyLighting({ toneMapping: toneSelect.value });
  syncUiFromWorld();
});

for (const input of document.querySelectorAll('[data-light]')) {
  input.addEventListener('input', () => {
    const key = input.dataset.light;
    const out = document.querySelector(`[data-out="light-${key === 'environment' ? 'env' : key}"]`);
    if (out && input.type === 'range') out.textContent = formatValue(key, Number(input.value));
    scheduleLighting();
  });
  input.addEventListener('change', () => scheduleLighting());
}

function scheduleMaterial() {
  if (materialBatch) return;
  materialBatch = requestAnimationFrame(() => {
    materialBatch = 0;
    const app = boot.app;
    if (!app) return;
    const next = {};
    for (const input of document.querySelectorAll('[data-mat]')) {
      const key = input.dataset.mat;
      next[key] = key === 'droplets'
        ? input.checked
        : key === 'basaltColor' || key === 'dropletMode'
          ? input.value
          : Number(input.value);
    }
    app.applyMaterial(next);
    syncUiFromWorld();
  });
}

for (const input of document.querySelectorAll('[data-mat]')) {
  input.addEventListener('input', () => {
    const key = input.dataset.mat;
    const out = document.querySelector(`[data-out="mat-${key === 'basaltColor' ? 'color' : key}"]`);
    if (out) out.textContent = input.type === 'range' ? formatValue(key, Number(input.value)) : input.value;
    scheduleMaterial();
  });
  input.addEventListener('change', () => scheduleMaterial());
}

// --- Candle and water -------------------------------------------------------
for (const name of ['candle', 'water', 'steam']) {
  const method = {candle:'applyCandle',water:'applyWater',steam:'applySteam'}[name];
  for (const input of document.querySelectorAll(`[data-${name}]`)) {
    input.addEventListener('input', () => {
      const key = input.dataset[name];
      const value = input.type === 'checkbox' ? input.checked : input.tagName === 'SELECT' ? input.value : Number(input.value);
      boot[method]({ [key]: value });
    });
  }
}
effectsSelect.addEventListener('change', () => {
  const mode = effectsSelect.value;
  boot.applyPreset({ candle: { enabled: mode === 'candle' || mode === 'both' }, water: { enabled: mode === 'water' || mode === 'both' } });
});
steamPresetSelect.addEventListener('change',()=>{
  const preset = STEAM_PRESETS[steamPresetSelect.value];
  if (preset) boot.applySteam(preset);
});
steamModeSelect.addEventListener('change',()=>{
  const mode=steamModeSelect.value;
  if(mode==='custom')return;
  if(mode==='off'){boot.applySteam({enabled:false});return;}
  boot.applySteam({enabled:true,stoneDensity:mode==='all'||mode==='stone'?1:0,waterDensity:mode==='all'||mode==='water'?1:0,hazeDensity:mode==='all'||mode==='haze'?1:0});
});
btnTestSteam.addEventListener('click',()=>{
  setMessage(boot.testSteamInteraction() ? 'Локальное завихрение пара создано.' : 'Нет доступного потока или сцена на паузе.');
});
btnTestRipple.addEventListener('click', () => {
  setMessage(boot.testRipple() ? 'Круг на воде создан.' : 'Нет доступного участка воды в кадре или сцена на паузе.');
});

// --- Quality, HUD, presets, clean mode --------------------------------------

comparisonSelect.addEventListener('change', () => setComparisonMode(comparisonSelect.value));
referenceInput.addEventListener('change', handleReferenceFileChange);
referenceOpacity.addEventListener('input', () => updateOverlayOpacity(referenceOpacity.value));
referenceOpacity.addEventListener('change', () => updateOverlayOpacity(referenceOpacity.value));
setComparisonMode(comparisonSelect.value || 'render');

qualitySelect.addEventListener('change', () => {
  const value = qualitySelect.value;
  boot.setQuality(value ? value : null);
});

btnDebug.addEventListener('click', () => {
  debugVisible = !debugVisible;
  applyHudVisibility();
  if (debugVisible) hud.render();
});

function setClean(value) {
  clean = Boolean(value);
  applyCleanMode();
}
btnClean.addEventListener('click', () => setClean(true));
btnExitClean.addEventListener('click', () => setClean(false));

function readPreset() {
  const app = boot.app;
  if (!app) return null;
  return app.getPreset();
}

function exportPreset() {
  const preset = readPreset();
  if (!preset) return null;
  try {
    const blob = new Blob([`${JSON.stringify(preset, null, 2)}\n`], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `warm-serenity-${preset.composition}-${preset.lighting.toneMapping.toLowerCase()}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMessage(`Пресет экспортирован: ${link.download}`);
  } catch (error) {
    console.warn('[scene-lab] export failed', error);
    setMessage('Не удалось экспортировать пресет.');
  }
  return preset;
}

function applyPresetObject(preset) {
  const app = boot.app;
  if (!app || !preset || typeof preset !== 'object') return false;
  const ok = app.applyPreset(preset);
  if (ok) {
    if (preset.composition) initialComposition = preset.composition;
    if (preset.lighting) initialLightingSettings = { ...initialLightingSettings, ...preset.lighting };
    if (preset.material) initialMaterialSettings = { ...initialMaterialSettings, ...preset.material };
    if (preset.cameraMode) initialCameraMode = preset.cameraMode;
    syncUiFromWorld();
    boot.requestRender();
  }
  return ok;
}

async function importPresetText(text) {
  try {
    const parsed = JSON.parse(text);
    const ok = applyPresetObject(parsed);
    setMessage(ok ? 'Пресет импортирован.' : 'Пресет не применён: сцена недоступна.');
    return ok;
  } catch (error) {
    setMessage('Ошибка импорта: файл не является корректным JSON-пресетом.');
    return false;
  }
}

async function copyPreset() {
  const preset = readPreset();
  if (!preset) return false;
  const text = JSON.stringify(preset, null, 2);
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      setMessage('JSON-конфигурация скопирована в буфер обмена.');
      return true;
    }
  } catch {
    /* fall through to legacy copy */
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    const ok = document.execCommand('copy');
    area.remove();
    setMessage(ok ? 'JSON-конфигурация скопирована в буфер обмена.' : 'Копирование недоступно в этом браузере.');
    return ok;
  } catch {
    setMessage('Копирование недоступно в этом браузере.');
    return false;
  }
}

btnExport.addEventListener('click', exportPreset);
btnCopy.addEventListener('click', copyPreset);
importInput.addEventListener('change', async () => {
  const file = importInput.files && importInput.files[0];
  if (!file) return;
  try {
    const text = await file.text();
    await importPresetText(text);
  } catch {
    setMessage('Не удалось прочитать файл пресета.');
  } finally {
    importInput.value = '';
  }
});

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && clean) {
    event.preventDefault();
    setClean(false);
  }
});

window.addEventListener('pagehide', (event) => {
  if (!event.persisted) {
    disposedLab = true;
    disposeReference();
    teardownControls();
    hud.dispose();
  }
});

applyCleanMode();
renderState(boot.getState());
if (pendingWireframe) {
  boot.ready.then((app) => {
    if (app) boot.setWireframe(true);
    setComparisonMode(comparisonSelect.value || 'render');
  });
}

window.__sceneLab = {
  boot,
  hud,
  params,
  getState: () => boot.getState(),
  getPreset: readPreset,
  exportPreset,
  importPresetText,
  applyPreset: applyPresetObject,
  copyPreset,
  setClean,
  resetCamera,
  setComposition: (name) => {
    compositionSelect.value = name;
    compositionSelect.dispatchEvent(new Event('change'));
  },
  setCameraMode: (mode) => {
    cameraSelect.value = mode;
    cameraSelect.dispatchEvent(new Event('change'));
  },
  ready: boot.ready,
  refresh: () => boot.refresh(),
  get controls() {
    return controls;
  },
};

// Re-export for tests that inspect available modes without importing config directly.
export const LAB_OPTIONS = Object.freeze({
  cameraModes: [...CAMERA_MODES],
  compositions: [...COMPOSITIONS],
  toneMappings: [...TONE_MAPPINGS],
});
