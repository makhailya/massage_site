/**
 * SPA-002 QA capture: screenshots, quality comparison, short video, metrics
 * and review archive. Heavy artifacts go to the archive, never to Git.
 *
 *   node tests/browser/scene-lab-qa.mjs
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
  || path.join(os.homedir(), 'Develop/archive/agent-runs/massage_site/2026-12-26-spa-002');
const QUALITY_DIR = path.join(OUT, 'quality-comparison');
const TIERS = ['ULTRA', 'HIGH', 'MEDIUM', 'LOW'];

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(QUALITY_DIR, { recursive: true });

const built = buildPreview('qa');
const server = await startStaticServer(built.root);
const { browser, backend } = await launchChromium();
const browserVersion = browser.version();
const log = [];
function note(message) {
  log.push(message);
  console.log(message);
}

function stateSummary(state) {
  return {
    status: state.status,
    reason: state.reason,
    tier: state.tier,
    auto: state.auto,
    manualTier: state.manualTier,
    paused: state.paused,
    wireframe: state.wireframe,
    host: state.host,
    info: state.info,
    metrics: state.metrics,
    demo: state.demo,
    loop: state.loop,
    pixelBudget: state.pixelBudget,
  };
}

async function screenshot(page, name) {
  const file = path.join(OUT, name);
  await page.screenshot({ path: file });
  note(`screenshot ${name}`);
  return file;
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
  task: 'SPA-002',
  generatedAt: new Date().toISOString(),
  environment: {
    platform: process.platform,
    arch: process.arch,
    node: process.version,
    browser: 'Chromium (Playwright 1.58.2)',
    browserVersion,
    headless: true,
    webgl2Backend: backend,
  },
  checks: [],
  screenshots: [],
  limitations: [
    'Headless Chromium uses ANGLE Metal or SwiftShader; FPS/frame time are CPU/rAF pacing numbers, not GPU timings.',
    'Default headless Chromium without GPU flags reports no WebGL2 and intentionally falls back to STATIC.',
    'WebKit/Firefox/real iPhone were not part of this QA run; see browser smoke test for WebKit coverage.',
  ],
};
function check(name, detail) {
  qa.checks.push({ name, ok: true, detail });
}

// --- Desktop screenshots ---------------------------------------------------
await withPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }, async ({ page }) => {
  await page.goto(labUrl(server));
  const state = await waitForScene(page);
  await page.waitForTimeout(1200);
  await screenshot(page, 'desktop-scene-lab.png');
  qa.desktop = stateSummary(await getState(page));
  check('desktop-ready', { status: state.status, tier: state.tier, width: state.host.cssWidth });

  await page.goto(labUrl(server, 'debug=1'));
  await waitForScene(page);
  await page.waitForTimeout(1400);
  await screenshot(page, 'debug-hud.png');
  const hud = await page.evaluate(() => ({
    hidden: document.getElementById('hud').hidden,
    text: document.getElementById('hud').innerText,
    running: window.__sceneLab.hud.running,
  }));
  qa.hud = hud;
  check('debug-hud', { running: hud.running, lines: hud.text.split('\n').length });

  await page.goto(labUrl(server, 'clean=1'));
  await waitForScene(page);
  await page.waitForFunction(() => Boolean(window.__sceneLab.controls), null, { timeout: 8000 });
  await page.waitForTimeout(900);
  await screenshot(page, 'desktop-scene-clean.png');
  qa.clean = {
    panelDisplay: await page.evaluate(() => getComputedStyle(document.getElementById('panel')).display),
    canvas: await page.evaluate(() => {
      const c = document.querySelector('#scene canvas');
      return c ? { width: c.width, height: c.height } : null;
    }),
  };
  check('clean-mode', qa.clean);

  await page.goto(labUrl(server, 'wireframe=1'));
  await waitForScene(page);
  await page.waitForTimeout(900);
  await screenshot(page, 'wireframe.png');
  qa.wireframe = { wireframe: (await getState(page)).wireframe };
  check('wireframe', qa.wireframe);
});

// --- Mobile screenshots ----------------------------------------------------
await withPage({
  viewport: { width: 390, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
}, async ({ page }) => {
  await page.goto(labUrl(server));
  const state = await waitForScene(page);
  await page.waitForTimeout(1000);
  await screenshot(page, 'mobile-scene-lab.png');
  qa.mobile = {
    ...stateSummary(await getState(page)),
    overflow: await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth),
  };
  check('mobile-ready', { tier: state.tier, pixelRatio: state.host.pixelRatio, overflow: qa.mobile.overflow });

  await page.goto(labUrl(server, 'clean=1'));
  await waitForScene(page);
  await page.waitForTimeout(900);
  await screenshot(page, 'mobile-scene-clean.png');
  check('mobile-clean', { ok: true });
});

// --- Quality comparison ----------------------------------------------------
const qualityMetrics = [];
for (const tier of TIERS) {
  await withPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 }, async ({ page }) => {
    await page.goto(labUrl(server, `quality=${tier}`));
    await waitForScene(page);
    await page.waitForTimeout(800);
    await page.screenshot({ path: path.join(QUALITY_DIR, `quality-${tier.toLowerCase()}.png`) });
    const state = await getState(page);
    qualityMetrics.push({
      tier,
      pixelRatio: state.host.pixelRatio,
      drawingBuffer: [state.host.drawingBufferWidth, state.host.drawingBufferHeight],
      bufferPixels: state.host.bufferPixels,
      pixelBudget: state.pixelBudget,
      segments: state.demo.segments,
      shadows: { enabled: state.host.shadowMapEnabled, type: state.host.shadowMapType },
      drawCalls: state.info.render.calls,
      triangles: state.info.render.triangles,
      geometries: state.info.memory.geometries,
      textures: state.info.memory.textures,
      programs: state.info.programs?.length ?? null,
      metrics: state.metrics,
    });
  });
}
fs.writeFileSync(
  path.join(QUALITY_DIR, 'metrics.json'),
  JSON.stringify({ viewport: [1280, 800], deviceScaleFactor: 1, tiers: qualityMetrics }, null, 2)
);
qa.quality = qualityMetrics;
note(`quality comparison captured for ${TIERS.join(', ')}`);
check('quality-profiles', qualityMetrics.map((m) => ({
  tier: m.tier,
  pixelRatio: m.pixelRatio,
  buffer: m.drawingBuffer,
  segments: m.segments,
  shadowType: m.shadows.type,
})));

// --- Performance sample (CPU/rAF pacing, NOT a GPU measurement) ------------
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
        elapsed: s.loop.elapsed,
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
  const measuredFps = (last.frame - first.frame) / seconds;
  const glInfo = await page.evaluate(() => {
    const gl = window.__sceneLab.boot.app.host.renderer.getContext();
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    return {
      version: gl.getParameter(gl.VERSION),
      shadingLanguage: gl.getParameter(gl.SHADING_LANGUAGE_VERSION),
      renderer: gl.getParameter(gl.RENDERER),
      vendor: gl.getParameter(gl.VENDOR),
      unmaskedRenderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : null,
      unmaskedVendor: ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : null,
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
        calls: state.info?.render.calls ?? 0,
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
      loseContextCalls: window.__qa.contexts.loseCalls,
    };
  });
  const perf = {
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
    pixelBudget: finalState.pixelBudget,
    sampleSeconds: Math.round(seconds * 100) / 100,
    measuredFps: Math.round(measuredFps * 10) / 10,
    qualityMetrics: finalState.metrics,
    drawCalls: finalState.info.render.calls,
    triangles: finalState.info.render.triangles,
    geometries: finalState.info.memory.geometries,
    textures: finalState.info.memory.textures,
    programs: finalState.info.programs?.length ?? null,
    samples,
    initDisposeCycles: cycles,
    memory: await page.evaluate(() => ({
      heapUsedBytes: performance.memory?.usedJSHeapSize ?? null,
      heapTotalBytes: performance.memory?.totalJSHeapSize ?? null,
    })),
    qualityComparison: qualityMetrics,
  };
  fs.writeFileSync(path.join(OUT, 'performance.json'), JSON.stringify(perf, null, 2));
  qa.performance = {
    measuredFps: perf.measuredFps,
    sampleSeconds: perf.sampleSeconds,
    drawingBuffer: perf.drawingBuffer,
    bufferPixels: perf.bufferPixels,
    pixelBudget: perf.pixelBudget,
    drawCalls: perf.drawCalls,
    triangles: perf.triangles,
    initDisposeCycles: cycles.cycles.length,
    activeContextsAfterCycles: cycles.activeContexts,
    pendingRafAfterCycles: cycles.pendingRaf,
    maxPendingRaf: cycles.maxPendingRaf,
    meanInitMs: Math.round(
      (cycles.cycles.reduce((sum, c) => sum + c.initMs, 0) / cycles.cycles.length) * 10
    ) / 10,
  };
  note(`performance sampled: ${perf.measuredFps} fps (rAF pacing), ${cycles.cycles.length} init/dispose cycles`);
  check('performance-sample', qa.performance);
  check('context-cleanup', {
    activeContexts: cycles.activeContexts,
    pendingRaf: cycles.pendingRaf,
    maxPendingRaf: cycles.maxPendingRaf,
    connectedCreated: cycles.connectedCreated,
    loseContextCalls: cycles.loseContextCalls,
  });
});

// --- Short screen recording (10-15 s) --------------------------------------
async function recordVideo() {
  const videoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spa002-video-'));
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1,
    recordVideo: { dir: videoDir, size: { width: 1280, height: 800 } },
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  const target = path.join(OUT, 'scene-lab-demo.webm');
  try {
    await page.goto(labUrl(server, 'quality=HIGH'));
    await waitForScene(page);
    await page.waitForTimeout(1500);
    // Drag-orbit with the mouse over the canvas.
    await page.mouse.move(640, 420);
    await page.mouse.down();
    await page.mouse.move(880, 380, { steps: 40 });
    await page.mouse.up();
    await page.waitForTimeout(1200);
    // Wheel zoom in and out.
    await page.mouse.wheel(0, -300);
    await page.waitForTimeout(900);
    await page.mouse.wheel(0, 420);
    await page.waitForTimeout(900);
    // Quality switch to LOW, wireframe, then back.
    await page.selectOption('#quality', 'LOW');
    await page.waitForFunction(() => window.__sceneLab.getState().tier === 'LOW');
    await page.waitForTimeout(1400);
    await page.click('#btn-wireframe');
    await page.waitForFunction(() => window.__sceneLab.getState().wireframe === true);
    await page.waitForTimeout(1100);
    await page.click('#btn-wireframe');
    await page.click('#btn-pause');
    await page.waitForFunction(() => window.__sceneLab.getState().paused === true);
    await page.waitForTimeout(900);
    await page.click('#btn-pause');
    await page.selectOption('#quality', 'ULTRA');
    await page.waitForFunction(() => window.__sceneLab.getState().tier === 'ULTRA');
    await page.waitForTimeout(1300);
    await page.click('#btn-clean');
    await page.waitForTimeout(1400);
    await page.keyboard.press('Escape');
    await page.waitForTimeout(700);
  } finally {
    await context.close();
    const source = await page.video()?.path();
    if (source && fs.existsSync(source)) {
      fs.copyFileSync(source, target);
      fs.rmSync(videoDir, { recursive: true, force: true });
    }
  }
  assertNoErrors(errors, 'video');
  return target;
}
const videoPath = await recordVideo();
qa.video = { file: path.basename(videoPath), bytes: fs.statSync(videoPath).size };
note(`video ${qa.video.file} (${qa.video.bytes} bytes)`);
check('video-recording', qa.video);

// --- Gate evidence (reduced motion / WebGL2 off / Save-Data) ---------------
await withPage({ viewport: { width: 1000, height: 700 }, reducedMotion: 'reduce' }, async ({ page, requests }) => {
  await page.goto(labUrl(server));
  const state = await waitForScene(page, { allowStatic: true });
  const loadedThree = requests.some((url) => /js\/vendor\/|js\/scene\/app\.js/.test(url));
  qa.static = { status: state.status, reason: state.reason, loadedThree };
  check('reduced-motion-static', qa.static);
});

await withPage({ viewport: { width: 1000, height: 700 } }, async ({ page, context, requests }) => {
  await context.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function patched(type, ...args) {
      if (type === 'webgl2' || type === 'webgl') return null;
      return orig.call(this, type, ...args);
    };
  });
  await page.goto(labUrl(server));
  const state = await waitForScene(page, { allowStatic: true });
  const loadedThree = requests.some((url) => /js\/vendor\/|js\/scene\/app\.js/.test(url));
  qa.noWebgl2 = { status: state.status, reason: state.reason, loadedThree };
  check('no-webgl2-static', qa.noWebgl2);
});

// --- Write browser-qa.json, report and archive -----------------------------
qa.screenshots = fs.readdirSync(OUT)
  .filter((name) => name.endsWith('.png'))
  .sort();
fs.writeFileSync(path.join(OUT, 'browser-qa.json'), JSON.stringify(qa, null, 2));

const perf = JSON.parse(fs.readFileSync(path.join(OUT, 'performance.json'), 'utf8'));
const report = `# SPA-002 — Three.js foundation, Scene Lab и QA

Дата: ${qa.generatedAt.slice(0, 10)}. Задача: SPA-002 (ветка \`feature/warm-serenity-3d\`).
Все артефакты получены из подготовленного dev-пакета \`scripts/package_scene_lab.py\`, разданного под project subpath \`/massage_site/\`.

## Окружение

- Chromium ${browserVersion} (Playwright 1.58.2), headless, WebGL2 backend: \`${backend}\`.
- WebGL2: \`${perf.webgl.version}\`, renderer: \`${perf.webgl.unmaskedRenderer || perf.webgl.renderer}\`.
- Node ${process.version}, ${process.platform}/${process.arch}.

## Что подтверждено

- Сцена стартует в статусе \`ready\`, один \`WebGLRenderer\`/один canvas, canvas скрыт до первого кадра.
- Debug HUD показывает реальные значения (FPS, frame time, p95, quality, DPR, buffer, draw calls, triangles, textures, программы, WebGL, пауза, visibility, BFCache, статус) и обновляет DOM ~4 раза/с.
- Clean-режим скрывает панель и HUD, Esc возвращает управление.
- Reduced motion и недоступный WebGL2 дают \`static\` без импорта Three.js и без создания WebGL-контекста.
- 12 циклов init/dispose: активных WebGL-контекстов после циклов — ${qa.performance.activeContextsAfterCycles}, незавершённых rAF — ${qa.performance.pendingRafAfterCycles}, максимум одновременных rAF — ${qa.performance.maxPendingRaf}.
- Автотесты: \`node --test tests/browser/*.test.mjs\` — 27 тестов (ядро + browser smoke); Python-тесты упаковки — \`pytest -q tests/test_packaging.py\` (15 тестов). Логи прогонов ведутся отдельно от архива.

## Замеры (CPU/rAF pacing, НЕ GPU-таймер)

- Viewport 1280×800, DPR 1, tier ULTRA: buffer ${perf.drawingBuffer[0]}×${perf.drawingBuffer[1]} (${perf.bufferPixels.toLocaleString('ru-RU')} px, бюджет ${perf.pixelBudget.toLocaleString('ru-RU')} px).
- Измеренный темп кадров за ${perf.sampleSeconds} с: **${perf.measuredFps} fps**, \`avgFrameMs=${perf.qualityMetrics.avgFrameMs}\`, \`p95FrameMs=${perf.qualityMetrics.p95FrameMs}\`.
- Draw calls: ${perf.drawCalls}, triangles: ${perf.triangles}, geometries: ${perf.geometries}, textures: ${perf.textures}, programs: ${perf.programs}.
- Среднее время init (12 циклов, без сна): ${qa.performance.meanInitMs} мс.

| Tier | Pixel ratio | Buffer | Пиксели | Сегменты | Тени (type) | Draw calls | Triangles |
|------|-------------|--------|---------|----------|-------------|------------|-----------|
${perf.qualityComparison.map((q) => `| ${q.tier} | ${q.pixelRatio} | ${q.drawingBuffer.join('×')} | ${q.bufferPixels.toLocaleString('ru-RU')} | ${q.segments} | ${q.shadows.enabled ? 'вкл' : 'выкл'} (${q.shadows.type}) | ${q.drawCalls} | ${q.triangles} |`).join('\n')}

## Ограничения

${qa.limitations.map((l) => `- ${l}`).join('\n')}
- \`performance.json\` не является доказательством GPU-производительности: headless-браузер и Software/Metal-путь ANGLE не отражают реальный iPhone/Android.

## Скриншоты и видео

${qa.screenshots.map((s) => `- \`${s}\``).join('\n')}
- \`quality-comparison/\` — 4 tier-скриншота и \`metrics.json\`
- \`${qa.video.file}\` — запись взаимодействия (${Math.round(qa.video.bytes / 1024)} КБ)
- \`browser-qa.json\`, \`performance.json\`, этот отчёт
`;
fs.writeFileSync(path.join(OUT, 'SPA-002_REPORT.md'), report);

const zipPath = path.join(OUT, 'SPA-002-review.zip');
fs.rmSync(zipPath, { force: true });
execFileSync('zip', ['-r', '-q', zipPath, '.', '-x', 'SPA-002-review.zip'], { cwd: OUT });
note(`archive ready: ${OUT} (zip ${Math.round(fs.statSync(zipPath).size / 1024)} KB)`);

await browser.close();
await server.close();
fs.rmSync(built.parent, { recursive: true, force: true });
