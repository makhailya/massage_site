/** Scene Lab controller (dev-only). Not part of the production package. */
import { bootScene } from '../../js/scene/boot.js';
import { CAMERA, HUD, isRenderTier } from '../../js/scene/config.js';
import { createDebugHud } from './debug-hud.js';

const params = new URLSearchParams(window.location.search);
const stage = document.getElementById('scene');
const panel = document.getElementById('panel');
const lab = document.getElementById('lab');
const statusEl = document.getElementById('status');
const fallbackEl = document.getElementById('fallback');
const hudEl = document.getElementById('hud');
const btnAutoRotate = document.getElementById('btn-auto-rotate');
const btnPause = document.getElementById('btn-pause');
const btnWireframe = document.getElementById('btn-wireframe');
const btnReset = document.getElementById('btn-reset');
const btnDebug = document.getElementById('btn-debug');
const btnClean = document.getElementById('btn-clean');
const btnExitClean = document.getElementById('btn-exit-clean');
const qualitySelect = document.getElementById('quality');

const initialQualityRaw = (params.get('quality') || '').toUpperCase();
let autoRotate = params.get('rotate') !== '0';
let clean = params.has('clean');
let debugVisible = params.has('debug') && !clean;
const pendingWireframe = params.get('wireframe') === '1';

let controls = null;
let controlsApp = null;
let pendingControlsApp = null;
let controlsToken = 0;
let frameTaskOff = null;
let updatingControls = false;

const boot = bootScene({
  container: stage,
  paused: params.get('paused') === '1',
  manualTier: isRenderTier(initialQualityRaw) ? initialQualityRaw : null,
});

const hud = createDebugHud({
  mount: hudEl,
  getState: () => boot.getState(),
  refreshMs: HUD.refreshMs,
});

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
  if (updatingControls) return;
  const app = boot.app;
  if (app && boot.getState().paused && !app.loop?.running) app.requestRender();
}

function fitCamera(app) {
  // Narrow portrait viewports need more distance so the whole composition fits.
  const aspect = app.camera.aspect || 1;
  const factor = Math.max(1, 0.7 / aspect);
  const target = [CAMERA.target[0], CAMERA.target[1], CAMERA.target[2]];
  const position = CAMERA.position.map((value, index) => target[index] + (value - target[index]) * factor);
  app.camera.position.set(...position);
  app.camera.updateMatrixWorld();
  return { position, maxDistance: Math.max(12, 9.6 * factor * 1.3) };
}

function ensureControls(app) {
  if (!app || controlsApp === app || pendingControlsApp === app) return;
  teardownControls();
  pendingControlsApp = app;
  const token = controlsToken;
  // Loaded lazily so STATIC/reduced-motion pages never request Three.js or OrbitControls.
  import('../../js/vendor/three/addons/controls/OrbitControls.js')
    .then(({ OrbitControls }) => {
      if (token !== controlsToken || !app || app.disposed || boot.app !== app) return;
      const fit = fitCamera(app);
      controls = new OrbitControls(app.camera, app.domElement);
      controls.target.set(...CAMERA.target);
      controls.enableDamping = true;
      controls.dampingFactor = 0.08;
      controls.enablePan = false;
      controls.minDistance = 3.2;
      controls.maxDistance = fit.maxDistance;
      controls.maxPolarAngle = Math.PI * 0.49;
      controls.autoRotate = autoRotate;
      controls.autoRotateSpeed = 0.65;
      controls.addEventListener('change', onControlsChange);
      controls.update(0);
      controlsApp = app;
      pendingControlsApp = null;
      frameTaskOff = app.addFrameTask((frame) => {
        if (!controls) return;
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
  statusEl.dataset.status = snap.status;
  statusEl.textContent = snap.status === 'ready' && snap.contextLost ? 'Контекст потерян' : STATUS_LABELS[snap.status] || snap.status;

  if (active && !snap.contextLost) ensureControls(app);
  else teardownControls();

  btnPause.disabled = !(app || snap.reason === 'paused-before-init');
  btnPause.setAttribute('aria-pressed', String(snap.paused));
  btnPause.lastChild.textContent = snap.paused ? 'Продолжить' : 'Пауза';
  btnAutoRotate.disabled = !active;
  btnAutoRotate.setAttribute('aria-pressed', String(autoRotate));
  btnWireframe.disabled = !active;
  btnWireframe.setAttribute('aria-pressed', String(Boolean(snap.wireframe)));
  btnReset.disabled = !active;
  qualitySelect.disabled = snap.status === 'error';
  qualitySelect.value = snap.auto ? '' : snap.manualTier || '';
  btnDebug.disabled = !active && snap.status !== 'static';

  if (!app && snap.reason && (snap.status === 'static' || snap.status === 'error')) {
    fallbackEl.hidden = false;
    fallbackEl.textContent = FALLBACK_TEXT[snap.reason] || FALLBACK_TEXT['init-failed'];
  } else {
    fallbackEl.hidden = true;
    fallbackEl.textContent = '';
  }
}

boot.subscribe(renderState);

btnAutoRotate.addEventListener('click', () => {
  autoRotate = !autoRotate;
  if (controls) {
    controls.autoRotate = autoRotate;
    if (!autoRotate) {
      // Flush damping inertia immediately so the camera stops with the toggle.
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
  boot.setWireframe(!boot.getState().wireframe);
});

function resetCamera() {
  const app = boot.app;
  if (!app) return;
  app.resetCamera();
  if (controls) {
    fitCamera(app);
    controls.target.set(...CAMERA.target);
    controls.update(0);
  }
  boot.requestRender();
}
btnReset.addEventListener('click', resetCamera);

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

document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && clean) {
    event.preventDefault();
    setClean(false);
  }
});

window.addEventListener('pagehide', (event) => {
  if (!event.persisted) teardownControls();
});

applyCleanMode();
renderState(boot.getState());
if (pendingWireframe) {
  boot.ready.then((app) => {
    if (app) boot.setWireframe(true);
  });
}

window.__sceneLab = {
  boot,
  hud,
  getState: () => boot.getState(),
  get controls() {
    return controls;
  },
  setClean,
  resetCamera,
  ready: boot.ready,
  refresh: () => boot.refresh(),
};
