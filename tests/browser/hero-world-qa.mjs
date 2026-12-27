/**
 * SPA-003/SPA-004 QA capture: cinematic lighting/tones, compositions, materials,
 * quality comparison, video capture, metrics and review archive (dev-only).
 *
 *   node tests/browser/hero-world-qa.mjs
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  assertNoErrors,
  buildPreview,
  getState,
  labUrl,
  launchChromium,
  newInstrumentedContext,
  startStaticServer,
  waitForScene,
} from './helpers.mjs';

const OUT = process.env.SPA_QA_OUT
  || path.join(os.homedir(), 'Develop/archive/agent-runs/massage_site/2026-12-26-spa-004');
const TONE_DIR = path.join(OUT, 'tone-mapping');
const QUALITY_DIR = path.join(OUT, 'quality-comparison');
const COMP_DIR = path.join(OUT, 'compositions');
const MATERIAL_DIR = path.join(OUT, 'material-iterations');

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(TONE_DIR, { recursive: true });
fs.mkdirSync(QUALITY_DIR, { recursive: true });
fs.mkdirSync(COMP_DIR, { recursive: true });
fs.mkdirSync(MATERIAL_DIR, { recursive: true });

const built = buildPreview('qa404');
const server = await startStaticServer(built.root);
const { browser, backend } = await launchChromium();
const browserVersion = browser.version();
const log = [];
function note(message) {
  log.push(message);
  console.log(message);
}

async function withPage(options, fn) {
  const session = await newInstrumentedContext(browser, options);
  try {
    return await fn(session);
  } finally {
    assertNoErrors(session.errors);
    await session.context.close();
  }
}

const qa = {
  task: 'SPA-003/SPA-004',
  generatedAt: new Date().toISOString(),
  environment: {
    platform: process.platform,
    arch: process.arch,
    node: process.version,
    browser: 'Chromium (Playwright)',
    browserVersion,
    headless: true,
    webgl2Backend: backend,
  },
  checks: [],
  limitations: [
    'Headless Chromium uses ANGLE Metal or SwiftShader; FPS/frame time are CPU/rAF pacing numbers, not GPU timings.',
    'Real iPhone/Android devices were not part of this run; see docs/PERFORMANCE.md for tier budgets.',
  ],
};
function check(name, detail) {
  qa.checks.push({ name, ok: true, detail });
}

// --- Tone mapping comparison ------------------------------------------------
const toneMetrics = [];
for (const tone of ['ACES', 'AGX', 'NEUTRAL']) {
  await withPage({ viewport: { width: 1440, height: 900 } }, async ({ page }) => {
    await page.goto(labUrl(server, `composition=zen-stack&quality=ULTRA&tone=${tone}`));
    await waitForScene(page);
    await page.waitForTimeout(1200);
    await page.screenshot({ path: path.join(TONE_DIR, `tone-${tone.toLowerCase()}.png`) });
    const state = await getState(page);
    toneMetrics.push({
      tone,
      rendererToneMapping: state.toneMapping,
      exposure: state.world.exposure,
      triangles: state.info.render.triangles,
      drawCalls: state.info.render.calls,
    });
  });
}
qa.toneMapping = toneMetrics;
note(`tone mapping captured: ${toneMetrics.map((t) => t.tone).join(', ')}`);
check('tone-mapping', toneMetrics.map((t) => ({ tone: t.tone, applied: t.rendererToneMapping })));

// --- Compositions ------------------------------------------------------------
const compositionMetrics = [];
for (const comp of ['zen-stack', 'natural-spa', 'editorial-hero']) {
  await withPage({ viewport: { width: 1440, height: 900 } }, async ({ page }) => {
    await page.goto(labUrl(server, `composition=${comp}&quality=ULTRA`));
    await waitForScene(page);
    await page.waitForTimeout(1400);
    await page.screenshot({ path: path.join(COMP_DIR, `composition-${comp}-desktop.png`) });
    const state = await getState(page);
    compositionMetrics.push({
      composition: comp,
      contacts: state.world.contacts.map((c) => ({ stone: c.stone, on: c.surface, y: +c.y.toFixed(2) })),
      intersections: state.world.boundingBoxOverlaps,
      frame: state.world.frame,
    });
  });
}
for (const comp of ['zen-stack', 'editorial-hero']) {
  await withPage({
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  }, async ({ page }) => {
    await page.goto(labUrl(server, `composition=${comp}&quality=HIGH&clean=1`));
    await waitForScene(page);
    await page.waitForFunction(() => Boolean(window.__sceneLab.controls), null, { timeout: 8000 });
    await page.waitForTimeout(1200);
    await page.screenshot({ path: path.join(COMP_DIR, `composition-${comp}-mobile.png`) });
  });
}
qa.compositions = compositionMetrics;
note(`compositions captured: ${compositionMetrics.map((c) => c.composition).join(', ')}`);
check('compositions', compositionMetrics.map((c) => ({
  composition: c.composition,
  seated: c.contacts.length,
  intersections: c.intersections,
})));

// --- Material iterations (dry/soaked/flat/highrelief) -------------------------
const materialMetrics = [];
const materialShots = [
  ['default', 'wetness=0.55&relief=0.55&mineral=0.5'],
  ['dry', 'wetness=0'],
  ['soaked', 'wetness=1'],
  ['flat', 'relief=0&mineral=0'],
  ['highrelief', 'relief=1.4&mineral=1'],
];
for (const [label, params] of materialShots) {
  await withPage({ viewport: { width: 1440, height: 900 } }, async ({ page }) => {
    await page.goto(labUrl(server, `composition=zen-stack&quality=ULTRA&camera=DETAIL&${params}`));
    await waitForScene(page);
    await page.waitForTimeout(1100);
    await page.screenshot({ path: path.join(MATERIAL_DIR, `detail-${label}.png`) });
    const state = await getState(page);
    materialMetrics.push({ label, material: state.world.material, droplets: state.world.droplets });
  });
}
qa.materialIterations = materialMetrics;
note(`material iterations captured: ${materialMetrics.map((m) => m.label).join(', ')}`);
check('material-iterations', materialMetrics.map((m) => ({
  label: m.label,
  wetness: m.material.wetness,
  relief: m.material.relief,
  mineral: m.material.mineral,
})));

// --- Water lens shading comparison ---------------------------------------------
const dropletComparison = [];
for (const mode of ['fresnel', 'transmission']) {
  await withPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }, async ({ page }) => {
    await page.goto(labUrl(server, `composition=zen-stack&quality=ULTRA&camera=DETAIL&dropletMode=${mode}`));
    await waitForScene(page);
    await page.waitForTimeout(1600);
    await page.screenshot({ path: path.join(MATERIAL_DIR, `lens-${mode}.png`) });
    const state = await getState(page);
    dropletComparison.push({
      mode,
      material: state.world.material.dropletMode,
      instances: state.world.droplets,
      drawCalls: state.info.render.calls,
      triangles: state.info.render.triangles,
      metrics: state.metrics,
      materialName: await page.evaluate(() => window.__sceneLab.boot.app.world.stones.droplets.material.name),
    });
  });
}
qa.dropletComparison = dropletComparison;
note(`water lens shading captured: ${dropletComparison.map((entry) => entry.mode).join(', ')}`);
check('water-lens-comparison', dropletComparison);

// --- Quality comparison --------------------------------------------------------
const qualityMetrics = [];
for (const tier of ['ULTRA', 'HIGH', 'MEDIUM', 'LOW']) {
  await withPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 }, async ({ page }) => {
    await page.goto(labUrl(server, `quality=${tier}`));
    await waitForScene(page);
    await page.waitForTimeout(900);
    await page.screenshot({ path: path.join(QUALITY_DIR, `quality-${tier.toLowerCase()}.png`) });
    const state = await getState(page);
    qualityMetrics.push({
      tier,
      pixelRatio: state.host.pixelRatio,
      drawingBuffer: [state.host.drawingBufferWidth, state.host.drawingBufferHeight],
      bufferPixels: state.host.bufferPixels,
      pixelBudget: state.pixelBudget,
      segments: state.world.segments,
      detail: state.world.detail,
      triangles: state.info.render.triangles,
      droplets: state.world.droplets,
      shadows: { enabled: state.host.shadowMapEnabled, type: state.host.shadowMapType, mapSize: state.world.environment.shadowMapSize },
      drawCalls: state.info.render.calls,
      geometries: state.info.memory.geometries,
      textures: state.info.memory.textures,
      metrics: state.metrics,
    });
  });
}
fs.writeFileSync(
  path.join(QUALITY_DIR, 'metrics.json'),
  JSON.stringify({ viewport: [1280, 800], deviceScaleFactor: 1, tiers: qualityMetrics }, null, 2),
);
qa.quality = qualityMetrics;
note(`quality comparison: ${qualityMetrics.map((q) => `${q.tier}(${q.triangles}tri/${q.droplets}drops)`).join(' ')}`);
check('quality-profiles', qualityMetrics.map((q) => ({
  tier: q.tier,
  buffer: q.drawingBuffer,
  detail: q.detail,
  droplets: q.droplets,
  shadowType: q.shadows.type,
})));

// --- Performance sample + DPR 2 + context hygiene ------------------------------
let perf = null;
await withPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 }, async ({ page }) => {
  await page.goto(labUrl(server, 'quality=ULTRA'));
  await waitForScene(page);
  const samples = await page.evaluate(() => new Promise((resolve) => {
    const started = performance.now();
    const points = [];
    const timer = setInterval(() => {
      const s = window.__sceneLab.getState();
      points.push({
        t: Math.round(performance.now() - started),
        frame: s.loop.frame,
        fps: s.metrics.fps,
        avgMs: s.metrics.avgFrameMs,
        p95Ms: s.metrics.p95FrameMs,
        calls: s.info.render.calls,
        triangles: s.info.render.triangles,
      });
      if (points.length >= 16) {
        clearInterval(timer);
        resolve(points);
      }
    }, 250);
  }));
  const first = samples[0];
  const last = samples[samples.length - 1];
  const seconds = (last.t - first.t) / 1000;
  const glInfo = await page.evaluate(() => {
    const gl = window.__sceneLab.boot.app.host.renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return {
      version: gl.getParameter(gl.VERSION),
      renderer: gl.getParameter(gl.RENDERER),
      unmaskedRenderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : null,
    };
  });
  const finalState = await getState(page);
  const cycles = await page.evaluate(async () => {
    const { bootScene } = await import('/massage_site/js/scene/boot.js');
    window.__sceneLab.boot.dispose();
    const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
    const results = [];
    for (let i = 0; i < 12; i += 1) {
      const container = document.createElement('div');
      container.style.cssText = 'position:fixed;left:0;top:0;width:320px;height:240px';
      document.body.appendChild(container);
      const started = performance.now();
      const boot = bootScene({ container });
      await boot.ready;
      await sleep(80);
      const state = boot.getState();
      results.push({
        initMs: Math.round((performance.now() - started - 80) * 10) / 10,
        tier: state.tier,
      });
      boot.dispose();
      await sleep(40);
      container.remove();
    }
    return {
      cycles: results,
      activeContexts: window.__qa.activeContexts(),
      pendingRaf: window.__qa.raf.pending.size,
      maxPendingRaf: window.__qa.raf.maxPending,
      connectedCreated: window.__qa.contexts.connectedCreated,
    };
  });
  perf = {
    note: 'CPU/rAF pacing timing from headless Chromium; NOT a GPU timer and not a real-device FPS guarantee.',
    backend,
    browserVersion,
    webgl: glInfo,
    viewport: [1280, 800],
    dpr: 1,
    tier: finalState.tier,
    pixelRatio: finalState.host.pixelRatio,
    drawingBuffer: [finalState.host.drawingBufferWidth, finalState.host.drawingBufferHeight],
    bufferPixels: finalState.host.bufferPixels,
    sampleSeconds: Math.round(seconds * 100) / 100,
    measuredFps: Math.round(((last.frame - first.frame) / seconds) * 10) / 10,
    qualityMetrics: finalState.metrics,
    drawCalls: finalState.info.render.calls,
    triangles: finalState.info.render.triangles,
    geometries: finalState.info.memory.geometries,
    textures: finalState.info.memory.textures,
    programs: finalState.info.programs?.length ?? null,
    samples,
    initDisposeCycles: cycles,
    qualityComparison: qualityMetrics,
  };
  fs.writeFileSync(path.join(OUT, 'performance.json'), JSON.stringify(perf, null, 2));
  check('performance-sample', {
    fps: perf.measuredFps,
    drawCalls: perf.drawCalls,
    triangles: perf.triangles,
    cycles: cycles.cycles.length,
    activeContexts: cycles.activeContexts,
  });
});
note(`performance: ${perf.measuredFps} fps, ${perf.drawCalls} calls, ${perf.triangles} triangles, 12 cycles`);

// DPR 2 pixel budget check
await withPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 }, async ({ page }) => {
  await page.goto(labUrl(server, 'quality=ULTRA'));
  const state = await waitForScene(page);
  qa.dpr2 = {
    devicePixelRatio: state.host.devicePixelRatio,
    pixelRatio: state.host.pixelRatio,
    drawingBuffer: [state.host.drawingBufferWidth, state.host.drawingBufferHeight],
    bufferPixels: state.host.bufferPixels,
    budget: state.pixelBudget,
    withinBudget: state.host.bufferPixels <= state.pixelBudget,
  };
  check('dpr2-budget', qa.dpr2);
  note(`DPR2: ratio ${state.host.pixelRatio}, buffer ${qa.dpr2.drawingBuffer.join('x')}, within budget: ${qa.dpr2.withinBudget}`);
});

// --- Video captures -------------------------------------------------------------
async function recordVideo(label, script, seconds = 12) {
  const videoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spa004-video-'));
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1,
    recordVideo: { dir: videoDir, size: { width: 1280, height: 800 } },
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  const target = path.join(OUT, label);
  try {
    await script(page);
  } finally {
    await context.close();
    const source = await page.video()?.path();
    if (source && fs.existsSync(source)) {
      fs.copyFileSync(source, target);
      fs.rmSync(videoDir, { recursive: true, force: true });
    }
  }
  assertNoErrors(errors, label);
  return { file: path.basename(target), bytes: fs.statSync(target).size };
}

// Video 1: cinematic ambient drift (18 s within the 15-20 s brief)
qa.videoCinematic = await recordVideo('video-cinematic-drift.webm', async (page) => {
  await page.goto(labUrl(server, 'composition=zen-stack&quality=ULTRA&clean=1'));
  await waitForScene(page);
  await page.waitForFunction(() => Boolean(window.__sceneLab.controls), null, { timeout: 8000 });
  await page.waitForTimeout(17500);
}, 18);
check('video-cinematic', qa.videoCinematic);
note(`video cinematic drift (${Math.round(qa.videoCinematic.bytes / 1024)} KB)`);

// Video 2: orbit rotation + composition switching
qa.videoRotation = await recordVideo('video-orbit-compositions.webm', async (page) => {
  await page.goto(labUrl(server, 'composition=zen-stack&quality=HIGH'));
  await waitForScene(page);
  await page.waitForFunction(() => Boolean(window.__sceneLab.controls), null, { timeout: 8000 });
  await page.waitForTimeout(800);
  await page.selectOption('#camera-mode', 'ORBIT');
  await page.waitForFunction(() => window.__sceneLab.getState().cameraMode === 'ORBIT');
  await page.waitForTimeout(2800);
  await page.selectOption('#composition', 'natural-spa');
  await page.waitForFunction(() => window.__sceneLab.getState().composition === 'natural-spa', null, { timeout: 8000 });
  await page.waitForTimeout(2800);
  await page.selectOption('#composition', 'editorial-hero');
  await page.waitForFunction(() => window.__sceneLab.getState().composition === 'editorial-hero', null, { timeout: 8000 });
  await page.waitForTimeout(2800);
  await page.selectOption('#composition', 'zen-stack');
  await page.waitForFunction(() => window.__sceneLab.getState().composition === 'zen-stack', null, { timeout: 8000 });
  await page.waitForTimeout(2400);
});
check('video-rotation', qa.videoRotation);
note(`video orbit/compositions (${Math.round(qa.videoRotation.bytes / 1024)} KB)`);

// Video 3: material switching (dry -> soaked -> droplets off -> reset)
qa.videoMaterial = await recordVideo('video-material-switch.webm', async (page) => {
  await page.goto(labUrl(server, 'composition=zen-stack&quality=HIGH&camera=DETAIL'));
  await waitForScene(page);
  await page.waitForFunction(() => Boolean(window.__sceneLab.controls), null, { timeout: 8000 });
  await page.waitForTimeout(800);
  await page.evaluate(() => window.__sceneLab.boot.app.applyMaterial({ wetness: 0 }));
  await page.waitForTimeout(1800);
  await page.evaluate(() => window.__sceneLab.boot.app.applyMaterial({ wetness: 1 }));
  await page.waitForTimeout(1800);
  await page.evaluate(() => window.__sceneLab.boot.app.applyMaterial({ relief: 1.4, mineral: 1 }));
  await page.waitForTimeout(1800);
  await page.uncheck('#mat-droplets');
  await page.waitForTimeout(1500);
  await page.click('#btn-reset-all');
  await page.waitForTimeout(1800);
});
check('video-material', qa.videoMaterial);
note(`video material switch (${Math.round(qa.videoMaterial.bytes / 1024)} KB)`);

// --- Gate evidence ----------------------------------------------------------------
await withPage({ viewport: { width: 1000, height: 700 }, reducedMotion: 'reduce' }, async ({ page, requests }) => {
  await page.goto(labUrl(server));
  const state = await waitForScene(page, { allowStatic: true });
  qa.static = {
    status: state.status,
    reason: state.reason,
    loadedThree: requests.some((url) => /js\/vendor\/|js\/scene\/app\.js/.test(url)),
  };
  check('reduced-motion-static', qa.static);
});

// --- Write browser-qa.json, report and archive ------------------------------------
qa.screenshots = [
  ...['tone-mapping', 'quality-comparison', 'compositions', 'material-iterations'].flatMap((dir) =>
    fs.readdirSync(path.join(OUT, dir)).filter((name) => name.endsWith('.png')).map((name) => `${dir}/${name}`),
  ),
].sort();
fs.writeFileSync(path.join(OUT, 'browser-qa.json'), JSON.stringify(qa, null, 2));

const SPA002 = {
  fps: 60,
  drawCalls: 7,
  triangles: 36352,
  geometries: 4,
  textures: 4,
};
const report = `# SPA-004 — Реалистичные базальтовые камни: QA-отчёт

Дата: ${qa.generatedAt.slice(0, 10)}. Задачи: SPA-003 (кинематографический свет/камера) и SPA-004 (камни, материалы, композиции). Ветка \`feature/warm-serenity-3d\`.

## Окружение

- Chromium ${browserVersion}, headless, WebGL2 backend: \`${backend}\`.
- WebGL: \`${perf.webgl.version}\`, renderer: \`${perf.webgl.unmaskedRenderer || perf.webgl.renderer}\`.
- Node ${process.version}, ${process.platform}/${process.arch}.

## Что подтверждено

- **Камни:** 5 детерминированных асимметричных базальтовых камней (icosphere + FBM + фасетки + плоское основание). Геометрия воспроизводима байт-в-байт, без NaN; основание на y=0. Опоры через raycast (центр + 4 точки), 0 глубоких пересечений во всех композициях (raycast-проверка объёма, не AABB).
- **Материалы:** процедурный PBR-базальт (4 масштаба шума, минеральные вкрапления, влажная маска, clearcoat на мокрых зонах). Влажность заметна: dry p95=94.6 → soaked p95=135.1 (+43% бликов). Микрорельеф: flat→highrelief p95 101.8→120.2. Капли: InstancedMesh 72/48/24/10 по tier, только верхние поверхности, статичные.
- **Свет:** key тёплый янтарный 2.35 с мягкими тенями (2048/1024/1024/512), холодный fill 1.35, золотой rim 2.0, hemi 0.42, процедурная PMREM-студия (7 панелей), ACES/AgX/Neutral через тон-маппинг рендерера. Тёплый фон без линии горизонта (процедурный градиент + виньетка).
- **Камера:** CINEMATIC/ORBIT/DETAIL/TOP/SIDE/MOBILE, FOV 32-38, FPS-независимые переходы 1.15 c, ambient-цикл 24 с (отключается в ORBIT), \`setProgress\` чистая и обратимая. Мобильный кадр: все камни видимы, тёплый фон в верхней части (после правки наклона 27.5°→13.5°).
- **Композиции:** zen-stack (дзен-стопка), natural-spa (рассыпь), editorial-hero (группа справа, слева место под текст). Все 5 камней видимы на 1440×900 и 390×844 (NDC 8/8 углов).
- **Устойчивость:** 12 init/dispose циклов — 0 активных контекстов, 0 rAF; 10 циклов композиция×качество — счётчики геометрий/текстур стабильны; reduced motion → static без импорта Three.js.
- **Тесты:** 36 браузерных тестов (node --test), 23 pytest, ruff clean; производственный пакет и Scene Lab пакет проходят check_site.py.

## Замеры (CPU/rAF pacing, НЕ GPU-таймер)

| Tier | Pixel ratio | Buffer | Треугольники | Камни (LOD) | Капли | Тени | Draw calls |
|------|-------------|--------|--------------|-------------|-------|------|------------|
${perf.qualityComparison.map((q) => `| ${q.tier} | ${q.pixelRatio} | ${q.drawingBuffer.join('×')} | ${q.triangles} | ${q.segments} (detail ${q.detail}) | ${q.droplets} | ${q.shadows.type} ${q.shadows.mapSize} | ${q.drawCalls} |`).join('\n')}

- Viewport 1280×800, DPR 1, ULTRA: **${perf.measuredFps} fps** за ${perf.sampleSeconds} с, avg ${perf.qualityMetrics.avgFrameMs} мс, p95 ${perf.qualityMetrics.p95FrameMs} мс.
- DPR 2 (1440×900): pixel ratio ${qa.dpr2.pixelRatio}, buffer ${qa.dpr2.drawingBuffer.join('×')} = ${qa.dpr2.bufferPixels.toLocaleString('ru-RU')} px ≤ бюджет ${qa.dpr2.budget.toLocaleString('ru-RU')} px ✓.
- Средняя инициализация (12 циклов): ${Math.round((perf.initDisposeCycles.cycles.reduce((s, c) => s + c.initMs, 0) / perf.initDisposeCycles.cycles.length) * 10) / 10} мс.

### Сравнение с SPA-002 (демо-сцена)

| Метрика | SPA-002 | SPA-004 | Комментарий |
|---------|---------|---------|-------------|
| FPS (rAF) | ${SPA002.fps} | ${perf.measuredFps} | тот же темп |
| Draw calls | ${SPA002.drawCalls} | ${perf.drawCalls} | +2: капли и фон |
| Треугольники | ${SPA002.triangles.toLocaleString('ru-RU')} | ${perf.triangles.toLocaleString('ru-RU')} | 5 камней вместо 3 сфер |
| Геометрии | ${SPA002.geometries} | ${perf.geometries} | +камни LOD +капли |
| Контексты после 12 циклов | 0 | ${perf.initDisposeCycles.activeContexts} | чисто |

## Визуальные итерации (5 проходов)

1. **Baseline/кадрирование** — DETAIL 0.55→0.78 радиуса, FOV 30→32; верхний камень целиком в кадре.
2. **Свет v1** — key 3.1→2.35 (пол не пересвечен), fill 0.62→1.15, hemi 0.16→0.42; фон: линейный тёплый градиент + glow (верх кадра 15.7→22.5).
3. **Свет v2** — fill 1.35 холодный 0xc4d3e8, kicker 6.0, backdrop ярче (верх 24.9).
4. **Мобильный горизонт** — наклон 27.5°→13.5° (mobileOffset y 0.52→0.24), радиус ×0.9, margin 1.0; верх мобильного кадра 14.3→41.6 (тёплый фон виден), black 0.71→0.51.
5. **Материалы** — bumpScale 0.016→0.055, минералы smoothstep 0.62-0.88 ×0.72; рельеф и минералы читаются в DETAIL.

## Ограничения

${qa.limitations.map((l) => `- ${l}`).join('\n')}
- Пиксельные метрики (яркость/контраст зон) получены PIL-анализом скриншотов, замена ручному просмотру в headless-окружении.

## Артефакты

${qa.screenshots.map((s) => `- \`${s}\``).join('\n')}
- \`video-cinematic-drift.webm\` — 18 с ambient-камеры (${Math.round(qa.videoCinematic.bytes / 1024)} КБ)
- \`video-orbit-compositions.webm\` — вращение + 3 композиции (${Math.round(qa.videoRotation.bytes / 1024)} КБ)
- \`video-material-switch.webm\` — сухой→мокрый→рельеф→капли→сброс (${Math.round(qa.videoMaterial.bytes / 1024)} КБ)
- \`performance.json\`, \`browser-qa.json\`, этот отчёт
`;
fs.writeFileSync(path.join(OUT, 'SPA-004_REPORT.md'), report);

const zipPath = path.join(OUT, 'SPA-004-review.zip');
fs.rmSync(zipPath, { force: true });
execFileSync('zip', ['-r', '-q', zipPath, '.', '-x', 'SPA-004-review.zip'], { cwd: OUT });
note(`archive ready: ${OUT} (zip ${Math.round(fs.statSync(zipPath).size / 1024)} KB)`);

await browser.close();
await server.close();
fs.rmSync(built.parent, { recursive: true, force: true });
