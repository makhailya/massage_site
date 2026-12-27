import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import {
  assertNoErrors,
  buildPreview,
  labUrl,
  launchChromium,
  newInstrumentedContext,
  startStaticServer,
  waitForScene,
} from './helpers.mjs';

const OUT = process.env.SPA_QA_OUT
  || path.join(os.homedir(), 'Develop/archive/agent-runs/massage_site/2026-12-27-spa-004a');
const REFERENCE = path.join(OUT, '00-reference.png');
const BEFORE = path.join(OUT, '01-before.png');
const BASELINE = path.join(OUT, 'baseline/performance.json');
const TIERS = ['ULTRA', 'HIGH', 'MEDIUM', 'LOW'];
const ARTIFACTS = [
  '02-geometry.png',
  '03-material.png',
  '04-lighting.png',
  '05-droplets.png',
  '06-final-desktop.png',
  '07-final-mobile.png',
  '08-reference-vs-render.png',
  '09-macro-basalt.png',
  '10-macro-droplets.png',
  '10-macro-droplets-transmission.png',
  '11-side-view.png',
  '12-top-view.png',
  '13-wireframe.png',
  'video-cinematic-camera.webm',
  'video-orbit-review.webm',
  'video-material-comparison.webm',
];

fs.mkdirSync(OUT, { recursive: true });
assert.ok(fs.existsSync(REFERENCE), 'Expected the supplied local reference at 00-reference.png');
assert.ok(fs.existsSync(BEFORE), 'Expected the saved SPA-004 before image at 01-before.png');

const built = buildPreview('spa004a-qa');
const server = await startStaticServer(built.root);
const launched = await launchChromium();
const browser = launched.browser;
const browserVersion = browser.version();
const qa = {
  task: 'SPA-004A',
  generatedAt: new Date().toISOString(),
  environment: {
    platform: process.platform,
    arch: process.arch,
    node: process.version,
    browser: 'Chromium (Playwright)',
    browserVersion,
    headless: true,
    webgl2Backend: launched.backend,
  },
  checks: [],
  artifacts: [],
};
const performance = {
  task: 'SPA-004A',
  generatedAt: qa.generatedAt,
  environment: qa.environment,
  timingNote: 'FPS and frame time are CPU/rAF pacing measurements, not GPU timings or real-device guarantees.',
  gpuTiming: {
    measured: false,
    extensionAvailability: null,
    note: 'No GPU timer query is collected by this harness.',
  },
  measurements: [],
  baselineComparison: null,
};

function record(name, detail) {
  qa.checks.push({ name, ok: true, detail });
}

async function withPage(options, query, fn) {
  const session = await newInstrumentedContext(browser, options);
  try {
    await session.page.goto(labUrl(server, query));
    await waitForScene(session.page);
    return await fn(session.page, session.errors);
  } finally {
    assertNoErrors(session.errors);
    await session.context.close();
  }
}

async function configure(page, settings = {}) {
  await page.evaluate((next) => {
    const lab = window.__sceneLab;
    const app = lab?.boot?.app;
    if (!app) throw new Error('Scene Lab app is unavailable');
    if (next.tier) app.setManualTier(next.tier);
    if (next.composition) app.setComposition(next.composition, { immediate: true });
    if (next.camera) app.setCameraMode(next.camera, { immediate: true });
    if (next.material) app.applyMaterial(next.material);
    if (next.lighting) app.applyLighting(next.lighting);
    if (Object.hasOwn(next, 'wireframe')) lab.boot.setWireframe(next.wireframe);
    if (Object.hasOwn(next, 'clean')) lab.setClean(next.clean);
  }, settings);
  await page.waitForTimeout(500);
}

async function capture(page, name, settings = {}, viewport = null) {
  if (viewport) await page.setViewportSize(viewport);
  await configure(page, { ...settings, clean: true });
  let currentMode = await page.locator('#lab').getAttribute('data-compare-mode');
  if (!name.startsWith('08-') && currentMode !== 'render') {
    await page.evaluate(() => {
      const selector = document.querySelector('#compare-mode');
      selector.value = 'render';
      selector.dispatchEvent(new Event('change', { bubbles: true }));
    });
    currentMode = await page.locator('#lab').getAttribute('data-compare-mode');
  }
  if (!name.startsWith('08-')) assert.equal(currentMode, 'render', name + ' should use render-only mode');
  const result = await page.evaluate(() => {
    const state = window.__sceneLab.getState();
    return {
      status: state.status,
      composition: state.composition,
      cameraMode: state.cameraMode,
      tier: state.tier,
      rendererCalls: state.info?.render?.calls ?? null,
      rendererTriangles: state.info?.render?.triangles ?? null,
      width: window.innerWidth,
      height: window.innerHeight,
      overflow: document.documentElement.scrollWidth > window.innerWidth,
    };
  });
  assert.equal(result.status, 'ready', name + ' scene must be ready');
  assert.equal(result.overflow, false, name + ' must not overflow horizontally');
  const output = path.join(OUT, name);
  await page.screenshot({ path: output });
  qa.artifacts.push({ file: name, ...result });
  return result;
}

try {
  const visual = await withPage(
    { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 },
    'composition=zen-stack&quality=ULTRA',
    async (page) => {
      const results = [];
      results.push(await capture(page, '02-geometry.png', { camera: 'CINEMATIC', composition: 'zen-stack', tier: 'ULTRA' }));
      results.push(await capture(page, '03-material.png', {
        camera: 'DETAIL',
        material: { wetness: 0.62, relief: 0.58, mineral: 0.54, droplets: false },
      }));
      results.push(await capture(page, '04-lighting.png', {
        camera: 'CINEMATIC',
        lighting: { key: 1.15, fill: 0.58, rim: 1.25, environment: 0.78, exposure: 0.96 },
      }));
      results.push(await capture(page, '05-droplets.png', {
        camera: 'DETAIL',
        material: { wetness: 0.62, relief: 0.58, mineral: 0.54, droplets: true, dropletMode: 'fresnel' },
      }));
      results.push(await capture(page, '06-final-desktop.png', {
        camera: 'CINEMATIC',
        composition: 'zen-stack',
        tier: 'ULTRA',
        material: { wetness: 0.16, relief: 0.22, mineral: 0.18, droplets: true, dropletMode: 'fresnel' },
      }));
      results.push(await capture(page, '07-final-mobile.png', {
        camera: 'MOBILE',
        composition: 'zen-stack',
        tier: 'HIGH',
      }, { width: 390, height: 844 }));

      await page.setViewportSize({ width: 1440, height: 900 });
      await configure(page, { camera: 'CINEMATIC', composition: 'zen-stack', tier: 'ULTRA', clean: false });
      await page.locator('#reference-file').setInputFiles(REFERENCE);
      await page.waitForFunction(() => {
        const image = document.querySelector('#reference-image');
        return image.complete && image.naturalWidth > 0;
      });
      await page.locator('#compare-mode').selectOption('side-by-side');
      await page.waitForFunction(() => document.querySelector('#lab').dataset.compareMode === 'side-by-side');
      await configure(page, { clean: true });
      const comparison = await capture(page, '08-reference-vs-render.png', {}, { width: 1440, height: 900 });

      await page.evaluate(() => window.__sceneLab.setClean(false));
      await page.locator('#compare-mode').selectOption('overlay');
      await page.locator('#reference-opacity').evaluate((input) => {
        input.value = '50';
        input.dispatchEvent(new Event('input', { bubbles: true }));
      });
      await configure(page, { clean: true });
      await page.screenshot({ path: path.join(OUT, '08-reference-vs-render-overlay.png') });
      qa.artifacts.push({ file: '08-reference-vs-render-overlay.png', mode: 'overlay', width: 1440, height: 900 });

      results.push(await capture(page, '09-macro-basalt.png', {
        camera: 'DETAIL',
        material: { wetness: 0.16, relief: 0.48, mineral: 0.36, droplets: false },
      }));
      results.push(await capture(page, '10-macro-droplets.png', {
        camera: 'DETAIL',
        material: { wetness: 0.62, relief: 0.42, mineral: 0.25, droplets: true, dropletMode: 'fresnel' },
      }));
      results.push(await capture(page, '10-macro-droplets-transmission.png', {
        camera: 'DETAIL',
        material: { wetness: 0.62, relief: 0.42, mineral: 0.25, droplets: true, dropletMode: 'transmission' },
      }));
      results.push(await capture(page, '11-side-view.png', { camera: 'SIDE' }));
      results.push(await capture(page, '12-top-view.png', { camera: 'TOP' }));
      results.push(await capture(page, '13-wireframe.png', { camera: 'CINEMATIC', tier: 'HIGH', wireframe: true }));
      const contextSummary = await page.evaluate(() => ({
        canvasCount: document.querySelectorAll('canvas').length,
        connectedContexts: window.__qa.contexts.connectedCreated,
        compareMode: document.querySelector('#lab').dataset.compareMode,
        imageLoaded: document.querySelector('#reference-image').naturalWidth > 0,
      }));
      assert.equal(contextSummary.canvasCount, 1);
      assert.equal(contextSummary.imageLoaded, true);
      assert.equal(contextSummary.compareMode, 'render');
      record('visual-captures-and-local-reference', { outputs: results.length, ...contextSummary });
      return results;
    },
  );

  const measurements = [];
  for (const deviceScaleFactor of [1, 2]) {
    await withPage(
      { viewport: { width: 1280, height: 800 }, deviceScaleFactor },
      'composition=zen-stack&quality=ULTRA',
      async (page) => {
        for (const tier of TIERS) {
          await configure(page, { tier, camera: 'CINEMATIC', composition: 'zen-stack', wireframe: false });
          await page.waitForTimeout(1900);
          const measurement = await page.evaluate((currentTier) => {
            const state = window.__sceneLab.getState();
            const gl = document.querySelector('canvas')?.getContext('webgl2');
            const heap = performance.memory?.usedJSHeapSize ?? null;
            return {
              tier: currentTier,
              viewport: [window.innerWidth, window.innerHeight],
              devicePixelRatio: window.devicePixelRatio,
              pixelRatio: state.host?.pixelRatio ?? null,
              drawingBuffer: state.host
                ? [state.host.drawingBufferWidth, state.host.drawingBufferHeight]
                : null,
              bufferPixels: state.host?.bufferPixels ?? null,
              fps: state.metrics?.fps ?? null,
              avgFrameMs: state.metrics?.avgFrameMs ?? null,
              p95FrameMs: state.metrics?.p95FrameMs ?? null,
              samples: state.metrics?.samples ?? null,
              drawCalls: state.info?.render?.calls ?? null,
              triangles: state.info?.render?.triangles ?? null,
              geometries: state.info?.memory?.geometries ?? null,
              textures: state.info?.memory?.textures ?? null,
              programs: state.info?.programs ?? null,
              jsHeapBytes: heap,
              gpuTimerExtensionAvailable: Boolean(gl?.getExtension('EXT_disjoint_timer_query_webgl2')),
            };
          }, tier);
          measurements.push(measurement);
        }
      },
    );
  }
  performance.measurements = measurements;
  const ultraDpr1 = measurements.find((item) => item.tier === 'ULTRA' && item.devicePixelRatio === 1);
  if (fs.existsSync(BASELINE) && ultraDpr1) {
    const baseline = JSON.parse(fs.readFileSync(BASELINE, 'utf8'));
    performance.baselineComparison = {
      baselinePath: 'baseline/performance.json',
      baselineTier: baseline.tier,
      baselineDpr: baseline.dpr,
      baselineDrawCalls: baseline.drawCalls,
      currentDrawCalls: ultraDpr1.drawCalls,
      drawCallsDelta: ultraDpr1.drawCalls - baseline.drawCalls,
      baselineTriangles: baseline.triangles,
      currentTriangles: ultraDpr1.triangles,
      triangleRatio: baseline.triangles > 0 ? Number((ultraDpr1.triangles / baseline.triangles).toFixed(2)) : null,
      note: 'Different scene scope and detail budgets; this is a renderer-counter comparison, not a visual-quality score.',
    };
  }
  performance.gpuTiming.extensionAvailability = measurements.some((item) => item.gpuTimerExtensionAvailable)
    ? 'available but not measured'
    : 'unavailable in this Chromium/WebGL2 environment';
  record('quality-and-dpr-performance', measurements);

  const videoSpecs = [
    {
      file: 'video-cinematic-camera.webm',
      query: 'composition=zen-stack&quality=ULTRA&clean=1',
      duration: 6500,
      script: async (page) => {
        await page.evaluate(() => window.__sceneLab.boot.app.setCameraMode('CINEMATIC'));
      },
    },
    {
      file: 'video-orbit-review.webm',
      query: 'composition=zen-stack&quality=HIGH&clean=1',
      duration: 7000,
      script: async (page) => {
        await page.evaluate(() => window.__sceneLab.boot.app.setCameraMode('ORBIT'));
        await page.waitForTimeout(1800);
        await page.evaluate(() => window.__sceneLab.boot.app.setComposition('natural-spa', { immediate: true }));
        await page.waitForTimeout(1800);
        await page.evaluate(() => window.__sceneLab.boot.app.setComposition('editorial-hero', { immediate: true }));
        await page.waitForTimeout(1800);
        await page.evaluate(() => window.__sceneLab.boot.app.setComposition('zen-stack', { immediate: true }));
      },
    },
    {
      file: 'video-material-comparison.webm',
      query: 'composition=zen-stack&quality=HIGH&camera=DETAIL&clean=1',
      duration: 7000,
      script: async (page) => {
        await page.evaluate(() => window.__sceneLab.boot.app.applyMaterial({ wetness: 0, dropletMode: 'fresnel' }));
        await page.waitForTimeout(1600);
        await page.evaluate(() => window.__sceneLab.boot.app.applyMaterial({ wetness: 0.7, dropletMode: 'fresnel' }));
        await page.waitForTimeout(1600);
        await page.evaluate(() => window.__sceneLab.boot.app.applyMaterial({ wetness: 0.7, dropletMode: 'transmission' }));
        await page.waitForTimeout(1600);
        await page.evaluate(() => window.__sceneLab.boot.app.applyMaterial({ wetness: 0.7, dropletMode: 'fresnel' }));
      },
    },
  ];

  const videoResults = [];
  for (const spec of videoSpecs) {
    const videoDir = fs.mkdtempSync(path.join(os.tmpdir(), 'spa004a-video-'));
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      deviceScaleFactor: 1,
      recordVideo: { dir: videoDir, size: { width: 1280, height: 800 } },
    });
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    const video = page.video();
    try {
      await page.goto(labUrl(server, spec.query));
      await waitForScene(page);
      await spec.script(page);
      await page.waitForTimeout(spec.duration);
    } finally {
      await context.close();
    }
    assertNoErrors(errors, spec.file);
    const source = await video.path();
    const target = path.join(OUT, spec.file);
    fs.copyFileSync(source, target);
    fs.rmSync(videoDir, { recursive: true, force: true });
    videoResults.push({ file: spec.file, bytes: fs.statSync(target).size });
    qa.artifacts.push({ file: spec.file, kind: 'video', bytes: fs.statSync(target).size });
  }
  record('videos', videoResults);

  for (const artifact of ARTIFACTS) {
    assert.ok(fs.existsSync(path.join(OUT, artifact)), 'Missing QA artifact: ' + artifact);
  }
  qa.summary = {
    screenshotCount: qa.artifacts.filter((item) => item.file.endsWith('.png')).length,
    videoCount: videoResults.length,
    performanceRuns: measurements.length,
    visualReviewRequired: true,
    baselineComparison: performance.baselineComparison,
    note: 'Image judgment is recorded separately from CPU/rAF metrics and renderer counters.',
  };
  fs.writeFileSync(path.join(OUT, 'browser-qa.json'), JSON.stringify(qa, null, 2) + '\n');
  fs.writeFileSync(path.join(OUT, 'performance.json'), JSON.stringify(performance, null, 2) + '\n');

  const report = [
    '# SPA-004A — Zen Ritual visual recovery',
    '',
    'Generated: ' + qa.generatedAt,
    'Browser: Chromium ' + browserVersion + ', WebGL2 backend ' + launched.backend + '.',
    '',
    '## Visual review',
    '',
    'The final four-stone render and matched reference comparison were captured for manual image review. The procedural render remains stylized and is not described as photorealistic. The candle and steam from the reference remain out of scope.',
    '',
    '## Performance',
    '',
    'FPS and frame time below are CPU/rAF pacing measurements only; no GPU timer was collected. Renderer calls and triangles are reported independently.',
    '',
    '| DPR | Tier | FPS | avg ms | p95 ms | Calls | Triangles | Geometries | Textures | Buffer px | GPU timer |',
    '|---:|:---|---:|---:|---:|---:|---:|---:|---:|---:|:---|',
    ...measurements.map((item) => '| ' + item.devicePixelRatio + ' | ' + item.tier + ' | ' + item.fps + ' | ' + item.avgFrameMs + ' | ' + item.p95FrameMs + ' | ' + item.drawCalls + ' | ' + item.triangles + ' | ' + item.geometries + ' | ' + item.textures + ' | ' + item.bufferPixels + ' | ' + (item.gpuTimerExtensionAvailable ? 'available, not measured' : 'unavailable') + ' |'),
    '',
    'Baseline comparison (SPA-004 ULTRA/DPR1): ' + JSON.stringify(performance.baselineComparison),
    '',
    '## Artifacts',
    '',
    'The final image set, two droplet macro variants, three review videos, browser-qa.json, and performance.json are in this archive. The reference image is local-only and is not added to the site package.',
    '',
  ].join('\n');
  fs.writeFileSync(path.join(OUT, 'SPA-004A_REPORT.md'), report);

  const zipPath = path.join(OUT, 'SPA-004A-review.zip');
  const zipScript = [
    'import pathlib, sys, zipfile',
    'root = pathlib.Path(sys.argv[1])',
    'archive = pathlib.Path(sys.argv[2])',
    'names = sys.argv[3:]',
    'with zipfile.ZipFile(archive, "w", compression=zipfile.ZIP_DEFLATED, compresslevel=6) as zf:',
    '    for name in names:',
    '        item = root / name',
    '        if item.is_file(): zf.write(item, arcname=name)',
  ].join('\n');
  execFileSync('python3', ['-c', zipScript, OUT, zipPath, ...ARTIFACTS, '08-reference-vs-render-overlay.png', '00-reference.png', '01-before.png', 'browser-qa.json', 'performance.json', 'SPA-004A_REPORT.md'], { stdio: 'pipe' });
  console.log('QA archive ready: ' + OUT);
  console.log('Browser QA: ' + path.join(OUT, 'browser-qa.json'));
  console.log('Performance: ' + path.join(OUT, 'performance.json'));
  console.log('Report: ' + path.join(OUT, 'SPA-004A_REPORT.md'));
  console.log('ZIP: ' + zipPath + ' (' + fs.statSync(zipPath).size + ' bytes)');
  console.log('Checks: ' + qa.checks.length + ', screenshots: ' + qa.summary.screenshotCount + ', videos: ' + qa.summary.videoCount + ', perf: ' + measurements.length);
} finally {
  await browser.close();
  await server.close();
}
