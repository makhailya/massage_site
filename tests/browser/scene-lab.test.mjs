import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { webkit } from 'playwright';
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

let built;
let server;
let browser;
let backend;

before(async () => {
  built = buildPreview('smoke');
  server = await startStaticServer(built.root);
  const launched = await launchChromium();
  browser = launched.browser;
  backend = launched.backend;
});

after(async () => {
  await browser?.close();
  await server?.close();
  if (built?.parent) fs.rmSync(built.parent, { recursive: true, force: true });
});

test('initializes one real WebGL2 renderer, draws the first frame and reveals the canvas', async () => {
  const { context, page, errors } = await newInstrumentedContext(browser);
  try {
    await page.goto(labUrl(server, 'debug=1'));
    const state = await waitForScene(page);

    assert.equal(state.status, 'ready');
    assert.equal(state.webgl2, true);
    assert.equal(state.host.webgl2, true);
    assert.equal(state.host.revealed, true);
    assert.ok(state.host.cssWidth > 0 && state.host.cssHeight > 0);
    assert.equal(state.host.drawingBufferWidth, Math.floor(state.host.cssWidth * state.host.pixelRatio));
    assert.equal(state.host.drawingBufferHeight, Math.floor(state.host.cssHeight * state.host.pixelRatio));
    assert.ok(state.info.render.calls >= 5, `expected draw calls, got ${state.info.render.calls}`);
    assert.ok(state.info.render.triangles > 1000);
    assert.ok(state.info.memory.geometries >= 7);
    assert.equal(state.demo.stones, 4);
    assert.equal(state.demo.meshes, 5);
    assert.equal(state.demo.composition, 'zen-stack');
    assert.equal(state.demo.invalidVertices, false);
    assert.equal(state.demo.boundingBoxOverlaps, 0);
    assert.ok(['ULTRA', 'HIGH', 'MEDIUM', 'LOW'].includes(state.tier));

    const canvas = await page.evaluate(() => {
      const c = document.querySelector('#scene canvas');
      return c ? { hidden: c.hidden, width: c.width, height: c.height, connected: c.isConnected, ariaHidden: c.getAttribute('aria-hidden') } : null;
    });
    assert.deepEqual(canvas, {
      hidden: false,
      width: state.host.drawingBufferWidth,
      height: state.host.drawingBufferHeight,
      connected: true,
      ariaHidden: 'true',
    });

    const qa = await page.evaluate(() => ({
      connectedCreated: window.__qa.contexts.connectedCreated,
      getWebgl2: window.__qa.contexts.getWebgl2,
      loseCalls: window.__qa.contexts.loseCalls,
      pending: window.__qa.raf.pending.size,
      maxPending: window.__qa.raf.maxPending,
      active: window.__qa.activeContexts(),
    }));
    // One probe context (released immediately) + one renderer context.
    assert.equal(qa.connectedCreated, 1);
    assert.ok(qa.getWebgl2 >= 2, `probe + renderer expected, got ${qa.getWebgl2}`);
    assert.ok(qa.loseCalls >= 1, 'WebGL2 probe must be released via WEBGL_lose_context');
    assert.ok(qa.pending <= 1, `single loop expected, pending rAF=${qa.pending}`);
    assert.equal(qa.maxPending, 1, 'only one rAF may be scheduled at a time');
    assert.equal(qa.active, 1);

    const loopA = state.loop.frame;
    await page.waitForTimeout(250);
    const loopB = (await getState(page)).loop.frame;
    assert.ok(loopB > loopA, 'animation loop should advance frames');
    assertNoErrors(errors);
  } finally {
    await context.close();
  }
});

test('Scene Lab labels zen-stack as Zen Ritual', async () => {
  const { context, page, errors } = await newInstrumentedContext(browser);
  try {
    await page.goto(labUrl(server));
    await waitForScene(page);
    const label = await page.locator('#composition option[value="zen-stack"]').textContent();
    assert.equal(label.trim(), 'Zen Ritual');
    assertNoErrors(errors);
  } finally {
    await context.close();
  }
});

test('reference comparison exposes four modes and accepts local images', async () => {
  const { context, page, errors } = await newInstrumentedContext(browser);
  try {
    await page.addInitScript(() => {
      window.__referenceUrls = { created: [], revoked: [] };
      const create = URL.createObjectURL.bind(URL);
      const revoke = URL.revokeObjectURL.bind(URL);
      URL.createObjectURL = (blob) => {
        const url = create(blob);
        window.__referenceUrls.created.push(url);
        return url;
      };
      URL.revokeObjectURL = (url) => {
        window.__referenceUrls.revoked.push(url);
        return revoke(url);
      };
    });
    await page.goto(labUrl(server));
    await waitForScene(page);

    const mode = page.getByLabel('Comparison view');
    const file = page.getByLabel('Local reference image');
    const opacity = page.getByLabel('Overlay opacity');
    assert.equal(await mode.count(), 1);
    assert.equal(await file.count(), 1);
    assert.equal(await opacity.count(), 1);
    assert.equal(await mode.inputValue(), 'render', 'render only is the initial comparison mode');
    assert.equal(await page.locator('#lab').getAttribute('data-compare-mode'), 'render');
    assert.equal(await page.locator('#scene').evaluate((element) => getComputedStyle(element).visibility), 'visible');
    assert.equal(await page.locator('#reference-layer').evaluate((element) => getComputedStyle(element).display), 'none');
    assert.deepEqual(await mode.locator('option').evaluateAll((options) =>
      options.map((option) => option.value)), ['reference', 'render', 'side-by-side', 'overlay']);
    assert.equal(await page.locator('#reference-empty').isVisible(), false);
    assert.equal(await page.locator('#reference-image').isVisible(), false);

    const before = await page.evaluate(() => ({
      canvases: document.querySelectorAll('canvas').length,
      contexts: window.__qa.contexts.connectedCreated,
    }));
    assert.equal(before.canvases, 1);
    assert.equal(await page.evaluate(() =>
      getComputedStyle(document.querySelector('#reference-layer')).pointerEvents), 'none');

    for (const value of ['reference', 'render', 'side-by-side', 'overlay']) {
      await mode.selectOption(value);
      await page.waitForFunction((expected) =>
        document.querySelector('#lab').dataset.compareMode === expected, value);
      const state = await page.evaluate(() => ({
        mode: document.querySelector('#lab').dataset.compareMode,
        sceneVisibility: getComputedStyle(document.querySelector('#scene')).visibility,
        sceneLeftFraction: document.querySelector('#scene').getBoundingClientRect().left / window.innerWidth,
        referenceOpacity: getComputedStyle(document.querySelector('#reference-layer')).opacity,
        referenceDisplay: getComputedStyle(document.querySelector('#reference-layer')).display,
      }));
      assert.equal(state.mode, value);
      assert.equal(await page.locator('#reference-empty').isVisible(), value !== 'render');
      if (value === 'reference') {
        assert.equal(state.sceneVisibility, 'hidden');
        assert.equal(state.referenceDisplay, 'flex');
      }
      if (value === 'render') assert.equal(state.referenceDisplay, 'none');
      if (value === 'side-by-side') {
        assert.equal(state.referenceDisplay, 'flex');
        assert.ok(Math.abs(state.sceneLeftFraction - 0.5) < 0.01);
      }
      if (value === 'overlay') {
        assert.equal(state.referenceDisplay, 'flex');
        assert.equal(await opacity.isDisabled(), false);
      }
    }

    await page.setViewportSize({ width: 390, height: 844 });
    await mode.selectOption('side-by-side');
    await page.waitForFunction(() =>
      document.querySelector('#lab').dataset.compareMode === 'side-by-side');
    const mobile = await page.evaluate(() => ({
      viewportWidth: window.innerWidth,
      documentWidth: document.documentElement.scrollWidth,
      sceneLeft: document.querySelector('#scene').getBoundingClientRect().left,
      sceneWidth: document.querySelector('#scene').getBoundingClientRect().width,
    }));
    assert.ok(mobile.documentWidth <= mobile.viewportWidth, `mobile comparison overflow: ${JSON.stringify(mobile)}`);
    assert.ok(Math.abs(mobile.sceneLeft - 195) < 1);
    assert.ok(Math.abs(mobile.sceneWidth - 195) < 1);

    await page.setViewportSize({ width: 1280, height: 800 });
    await mode.selectOption('overlay');
    await page.waitForFunction(() =>
      document.querySelector('#lab').dataset.compareMode === 'overlay');

    await opacity.evaluate((input) => {
      input.value = '37';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    assert.equal(await opacity.inputValue(), '37');
    assert.equal(await page.evaluate(() =>
      getComputedStyle(document.querySelector('#reference-layer')).opacity), '0.37');

    const png = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGP4DwQACfsD/fteaysAAAAASUVORK5CYII=',
      'base64',
    );
    await file.setInputFiles({ name: 'reference-a.png', mimeType: 'image/png', buffer: png });
    await page.waitForFunction(() => {
      const image = document.querySelector('#reference-image');
      return image.complete && image.naturalWidth > 0;
    });
    assert.equal(await page.locator('#reference-empty').isVisible(), false);
    assert.equal(await page.locator('#reference-image').isVisible(), true);
    const firstUrl = await page.locator('#reference-image').getAttribute('src');

    await file.setInputFiles({ name: 'reference-b.png', mimeType: 'image/png', buffer: png });
    await page.waitForFunction((oldUrl) =>
      window.__referenceUrls.revoked.includes(oldUrl), firstUrl);
    const secondUrl = await page.locator('#reference-image').getAttribute('src');
    assert.notEqual(secondUrl, firstUrl, 'replacement must use a new local object URL');

    await file.setInputFiles({
      name: 'not-an-image.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('not an image'),
    });
    await page.waitForFunction(() =>
      document.querySelector('#lab-message').textContent.toLowerCase().includes('raster'));
    assert.equal(await page.locator('#reference-image').isVisible(), true,
      'invalid replacement must not discard the last valid reference');

    await mode.focus();
    assert.equal(await page.evaluate(() => document.activeElement.id), 'compare-mode',
      'native mode selector must be keyboard focusable');

    const after = await page.evaluate(() => ({
      canvases: document.querySelectorAll('canvas').length,
      contexts: window.__qa.contexts.connectedCreated,
    }));
    assert.deepEqual(after, before, 'comparison must not create another canvas/context');

    await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
    await page.waitForFunction((url) => window.__referenceUrls.revoked.includes(url), secondUrl);
    assertNoErrors(errors);
  } finally {
    await context.close();
  }
});

test('droplet mode selector switches shading without creating another renderer', async () => {
  const { context, page, errors } = await newInstrumentedContext(browser);
  try {
    await page.goto(labUrl(server));
    await waitForScene(page);
    const selector = page.getByLabel('Water lens mode');
    assert.equal(await selector.count(), 1);
    assert.deepEqual(await selector.locator('option').evaluateAll((options) =>
      options.map((option) => option.value)), ['fresnel', 'transmission']);

    const before = await page.evaluate(() => {
      const app = window.__sceneLab.boot.app;
      return {
        canvases: document.querySelectorAll('canvas').length,
        geometry: app.world.stones.droplets.geometry.uuid,
        instanced: app.world.stones.droplets.isInstancedMesh,
      };
    });
    await selector.selectOption('transmission');
    await page.waitForFunction(() =>
      window.__sceneLab.getState().material.dropletMode === 'transmission');
    const transmissionIor = await page.evaluate(() =>
      window.__sceneLab.boot.app.world.stones.droplets.material.ior);
    assert.equal(transmissionIor, 1.333);

    await selector.selectOption('fresnel');
    await page.waitForFunction(() =>
      window.__sceneLab.getState().material.dropletMode === 'fresnel');
    const after = await page.evaluate(() => {
      const app = window.__sceneLab.boot.app;
      return {
        canvases: document.querySelectorAll('canvas').length,
        geometry: app.world.stones.droplets.geometry.uuid,
        instanced: app.world.stones.droplets.isInstancedMesh,
      };
    });
    assert.deepEqual(after, before, 'switching modes must reuse the renderer and lens geometry');
    assertNoErrors(errors);
  } finally {
    await context.close();
  }
});

test('Debug HUD shows real metrics and updates DOM about 4 times per second', async () => {
  const { context, page, errors } = await newInstrumentedContext(browser);
  try {
    await page.goto(labUrl(server, 'debug=1'));
    await waitForScene(page);
    await page.waitForTimeout(1200);
    const hud = await page.evaluate(() => {
      const root = document.getElementById('hud');
      const text = (key) => root.querySelector(`[data-key="${key}"]`)?.textContent ?? '';
      return {
        hidden: root.hidden,
        fps: text('fps'),
        frame: text('frame'),
        quality: text('quality'),
        dpr: text('dpr'),
        buffer: text('buffer'),
        calls: text('drawCalls'),
        triangles: text('triangles'),
        geometries: text('geometries'),
        textures: text('textures'),
        webgl: text('webgl'),
        pause: text('pause'),
        visibility: text('visibility'),
        status: text('status'),
        running: window.__sceneLab.hud.running,
      };
    });
    assert.equal(hud.hidden, false);
    assert.match(hud.fps, /^\d+(\.\d+)? fps$/);
    const fps = Number.parseFloat(hud.fps);
    assert.ok(fps > 0, `HUD fps must be measured, got ${hud.fps}`);
    assert.match(hud.frame, /^\d+(\.\d+)? \/ \d+(\.\d+)?$/);
    assert.match(hud.quality, /^(ULTRA|HIGH|MEDIUM|LOW) \((авто|вручную)\)$/);
    assert.match(hud.dpr, /^\d+(\.\d+)? → \d+(\.\d+)?$/);
    assert.match(hud.buffer, /^\d+×\d+ \(\d+\)$/);
    assert.ok(Number(hud.calls) >= 5);
    assert.ok(Number(hud.triangles) > 1000);
    assert.ok(Number(hud.geometries) >= 4);
    assert.ok(Number(hud.textures) >= 1);
    assert.match(hud.webgl, /^WebGL2/);
    assert.equal(hud.pause, 'нет');
    assert.equal(hud.visibility, 'видима');
    assert.match(hud.status, /^ready/);
    assert.equal(hud.running, true);

    const updates = await page.evaluate(
      () => new Promise((resolve) => {
        let batches = 0;
        const root = document.getElementById('hud');
        const observer = new MutationObserver(() => { batches += 1; });
        observer.observe(root, { subtree: true, childList: true, characterData: true });
        setTimeout(() => {
          observer.disconnect();
          resolve(batches);
        }, 1100);
      })
    );
    // ~4 Hz -> 4-5 updates per 1.1 s; accept a small scheduling margin.
    assert.ok(updates >= 2 && updates <= 7, `HUD DOM updates in 1.1s should be ~4, got ${updates}`);

    await page.click('#btn-debug');
    const afterHide = await page.evaluate(() => ({
      hidden: document.getElementById('hud').hidden,
      running: window.__sceneLab.hud.running,
    }));
    assert.deepEqual(afterHide, { hidden: true, running: false });
    assertNoErrors(errors);
  } finally {
    await context.close();
  }
});

test('resize updates drawing buffer, camera aspect and avoids overflow', async () => {
  const { context, page, errors } = await newInstrumentedContext(browser, { viewport: { width: 1000, height: 700 } });
  try {
    await page.goto(labUrl(server));
    const first = await waitForScene(page);
    assert.equal(first.host.cssWidth, 1000);
    await page.setViewportSize({ width: 800, height: 600 });
    await page.waitForFunction(() => window.__sceneLab.getState().app?.host?.cssWidth === 800, null, { timeout: 8000 });
    const state = await getState(page);
    assert.equal(state.host.cssHeight, 600);
    assert.equal(state.host.drawingBufferWidth, Math.floor(800 * state.host.pixelRatio));
    assert.equal(state.host.drawingBufferHeight, Math.floor(600 * state.host.pixelRatio));
    assert.notEqual(state.host.drawingBufferWidth, first.host.drawingBufferWidth);
    const layout = await page.evaluate(() => {
      const app = window.__sceneLab.boot.app;
      const canvas = app.domElement;
      const rect = canvas.getBoundingClientRect();
      return {
        aspect: app.camera.aspect,
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        rect: [rect.width, rect.height],
      };
    });
    assert.ok(Math.abs(layout.aspect - 800 / 600) < 1e-6);
    assert.ok(layout.overflow <= 0, `horizontal overflow ${layout.overflow}`);
    assert.deepEqual(layout.rect.map(Math.round), [800, 600]);
    assertNoErrors(errors);
  } finally {
    await context.close();
  }
});

test('pause stops frames, keeps the last canvas, requestRender is static, resume does not jump time', async () => {
  const { context, page, errors } = await newInstrumentedContext(browser);
  try {
    await page.goto(labUrl(server));
    await waitForScene(page);
    await page.waitForTimeout(200);
    await page.click('#btn-pause');
    await page.waitForFunction(() => window.__sceneLab.getState().paused === true);
    const paused = await getState(page);
    assert.equal(paused.loop.running, false);
    assert.equal(paused.host.revealed, true);
    await page.waitForTimeout(350);
    const still = await getState(page);
    assert.equal(still.loop.frame, paused.loop.frame);
    assert.equal(still.loop.elapsed, paused.loop.elapsed);
    const pauseUi = await page.evaluate(() => ({
      pressed: document.getElementById('btn-pause').getAttribute('aria-pressed'),
      label: document.getElementById('btn-pause').textContent.trim(),
      canvasHidden: document.querySelector('#scene canvas').hidden,
    }));
    assert.equal(pauseUi.pressed, 'true');
    assert.match(pauseUi.label, /Продолжить/);
    assert.equal(pauseUi.canvasHidden, false);

    // A static re-render (e.g. after resize/wireframe) must draw without advancing ambient time.
    const beforeStatic = await getState(page);
    await page.evaluate(() => window.__sceneLab.boot.requestRender());
    const afterStatic = await getState(page);
    assert.equal(afterStatic.loop.elapsed, beforeStatic.loop.elapsed);
    assert.ok(afterStatic.host.revealed);
    assert.equal(afterStatic.paused, true);

    const elapsedBeforeResume = afterStatic.loop.elapsed;
    await page.click('#btn-pause');
    await page.waitForFunction(() => window.__sceneLab.getState().paused === false && window.__sceneLab.getState().loop.running === true);
    await page.waitForTimeout(300);
    const resumed = await getState(page);
    assert.ok(resumed.loop.frame > afterStatic.loop.frame);
    assert.ok(resumed.loop.elapsed > elapsedBeforeResume);
    assert.ok(resumed.loop.elapsed - elapsedBeforeResume < 0.6, 'timer must reset after resume, no jump');
    assertNoErrors(errors);
  } finally {
    await context.close();
  }
});

test('quality tiers apply DPR caps and drawing-buffer pixel budget; manual mode disables auto', async () => {
  const { context, page, errors } = await newInstrumentedContext(browser, {
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
  });
  try {
    await page.goto(labUrl(server, 'quality=ULTRA'));
    const ultra = await waitForScene(page);
    assert.equal(ultra.tier, 'ULTRA');
    assert.equal(ultra.auto, false);
    assert.equal(ultra.manualTier, 'ULTRA');
    assert.equal(ultra.host.devicePixelRatio, 2);
    assert.ok(Math.abs(ultra.host.pixelRatio - 1.8) < 0.002, `expected 1.8, got ${ultra.host.pixelRatio}`);
    assert.equal(ultra.host.drawingBufferWidth, 2592);
    assert.equal(ultra.host.drawingBufferHeight, 1620);
    assert.ok(ultra.host.bufferPixels <= 4_200_000);
    assert.equal(ultra.demo.segments, 144);
    assert.equal(ultra.host.shadowMapEnabled, true);
    assert.equal(ultra.host.shadowMapType, 1); // PCFShadowMap

    await page.selectOption('#quality', 'LOW');
    await page.waitForFunction(() => window.__sceneLab.getState().tier === 'LOW');
    const low = await getState(page);
    assert.equal(low.auto, false);
    assert.ok(low.host.pixelRatio <= 1.25);
    assert.ok(low.host.bufferPixels <= 1_400_000);
    assert.equal(low.demo.segments, 48);
    assert.equal(low.host.shadowMapType, 0); // BasicShadowMap
    assert.ok(low.host.drawingBufferWidth < ultra.host.drawingBufferWidth);

    await page.selectOption('#quality', 'MEDIUM');
    await page.waitForFunction(() => window.__sceneLab.getState().tier === 'MEDIUM');
    const medium = await getState(page);
    assert.ok(medium.host.pixelRatio <= 1.5);
    assert.ok(medium.host.bufferPixels <= 2_200_000);
    assert.equal(medium.demo.segments, 72);

    await page.selectOption('#quality', '');
    await page.waitForFunction(() => window.__sceneLab.getState().auto === true);
    const auto = await getState(page);
    assert.equal(auto.auto, true);
    assert.equal(auto.manualTier, null);
    assert.ok(['ULTRA', 'HIGH', 'MEDIUM', 'LOW'].includes(auto.tier));
    assertNoErrors(errors);
  } finally {
    await context.close();
  }
});

test('initial manual tier applies shadows, DPR and geometry before the first frame', async () => {
  const { context, page, errors } = await newInstrumentedContext(browser, {
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 2,
  });
  try {
    await page.goto(labUrl(server, 'quality=LOW'));
    const low = await waitForScene(page);
    assert.equal(low.tier, 'LOW');
    assert.equal(low.auto, false);
    assert.equal(low.demo.segments, 48);
    assert.equal(low.host.shadowMapType, 0); // BasicShadowMap from the first frame
    assert.ok(low.host.pixelRatio <= 1.25);
    assert.ok(low.host.bufferPixels <= low.pixelBudget);
    assert.ok(low.host.drawingBufferWidth <= Math.floor(1440 * 1.25));
    const shadow = await page.evaluate(() => {
      const light = window.__sceneLab.boot.app.scene.children.find((c) => c.isDirectionalLight && c.castShadow);
      return { mapSize: light.shadow.mapSize.toArray(), castShadow: light.castShadow };
    });
    assert.deepEqual(shadow, { mapSize: [512, 512], castShadow: true });
    assertNoErrors(errors);
  } finally {
    await context.close();
  }
});

test('wireframe toggle, auto-rotate toggle, camera reset and clean mode', async () => {
  const { context, page, errors } = await newInstrumentedContext(browser);
  try {
    await page.goto(labUrl(server, 'clean=1'));
    await waitForScene(page);
    await page.waitForFunction(() => Boolean(window.__sceneLab.controls), null, { timeout: 8000 });
    const clean = await page.evaluate(() => ({
      clean: document.getElementById('lab').classList.contains('is-clean'),
      panelDisplay: getComputedStyle(document.getElementById('panel')).display,
      hudHidden: document.getElementById('hud').hidden,
      canvasVisible: !document.querySelector('#scene canvas').hidden,
      exitHidden: document.getElementById('btn-exit-clean').hidden,
    }));
    assert.equal(clean.clean, true);
    assert.equal(clean.panelDisplay, 'none');
    assert.equal(clean.hudHidden, true);
    assert.equal(clean.canvasVisible, true);
    assert.equal(clean.exitHidden, false);

    await page.keyboard.press('Escape');
    const shown = await page.evaluate(() => getComputedStyle(document.getElementById('panel')).display);
    assert.notEqual(shown, 'none');
    await page.click('#btn-clean');
    assert.equal(await page.evaluate(() => getComputedStyle(document.getElementById('panel')).display), 'none');

    await page.keyboard.press('Escape');
    // CINEMATIC mode drifts the camera on its ambient cycle.
    const cameraA = await page.evaluate(() => window.__sceneLab.boot.app.camera.position.toArray());
    await page.waitForTimeout(600);
    const cameraB = await page.evaluate(() => window.__sceneLab.boot.app.camera.position.toArray());
    assert.notDeepEqual(cameraA, cameraB, 'ambient cinematic drift should move the camera by default');

    // Auto-rotate is an Orbit-mode control: switch modes first.
    await page.selectOption('#camera-mode', 'ORBIT');
    await page.waitForFunction(() => window.__sceneLab.getState().cameraMode === 'ORBIT');
    assert.equal(await page.evaluate(() => document.getElementById('btn-auto-rotate').disabled), false);
    await page.waitForTimeout(250);
    const orbitA = await page.evaluate(() => window.__sceneLab.boot.app.camera.position.toArray());
    await page.waitForTimeout(500);
    const orbitB = await page.evaluate(() => window.__sceneLab.boot.app.camera.position.toArray());
    assert.notDeepEqual(orbitA, orbitB, 'orbit auto-rotate should move the camera');
    await page.click('#btn-auto-rotate');
    const rotateOff = await page.evaluate(() => ({
      pressed: document.getElementById('btn-auto-rotate').getAttribute('aria-pressed'),
      autoRotate: window.__sceneLab.controls.autoRotate,
    }));
    assert.deepEqual(rotateOff, { pressed: 'false', autoRotate: false });
    await page.waitForTimeout(250);
    const orbitC = await page.evaluate(() => window.__sceneLab.boot.app.camera.position.toArray());
    await page.waitForTimeout(500);
    const orbitD = await page.evaluate(() => window.__sceneLab.boot.app.camera.position.toArray());
    assert.deepEqual(orbitC, orbitD, 'camera should stay still with auto-rotate off');

    await page.click('#btn-reset');
    await page.waitForFunction(() => window.__sceneLab.getState().cameraMode === 'CINEMATIC');
    const reset = await page.evaluate(() => {
      const app = window.__sceneLab.boot.app;
      return {
        position: app.camera.position.toArray(),
        base: app.world.cameraRig.getBasePose(0, 'CINEMATIC').position,
      };
    });
    for (let i = 0; i < 3; i += 1) {
      assert.ok(Math.abs(reset.position[i] - reset.base[i]) < 0.3,
        `camera reset expected near cinematic pose, got ${reset.position} vs ${reset.base}`);
    }

    await page.click('#btn-wireframe');
    await page.waitForFunction(() => window.__sceneLab.getState().wireframe === true);
    const wire = await page.evaluate(() => ({
      pressed: document.getElementById('btn-wireframe').getAttribute('aria-pressed'),
      materials: window.__sceneLab.boot.app.scene.getObjectByName('basalt-stones').children
        .filter((child) => child.isMesh && !child.isInstancedMesh).every((mesh) => mesh.material.wireframe),
    }));
    assert.deepEqual(wire, { pressed: 'true', materials: true });
    await page.click('#btn-wireframe');
    await page.waitForFunction(() => window.__sceneLab.getState().wireframe === false);
    assertNoErrors(errors);
  } finally {
    await context.close();
  }
});

test('reduced motion keeps static fallback, never imports Three.js, and re-initializes when preference changes', async () => {
  const { context, page, errors, requests } = await newInstrumentedContext(browser, { reducedMotion: 'reduce' });
  try {
    await page.goto(labUrl(server, 'debug=1'));
    const state = await waitForScene(page, { allowStatic: true });
    assert.equal(state.status, 'static');
    assert.equal(state.reason, 'reduced-motion');
    assert.equal(state.reducedMotion, true);
    assert.equal(state.host, null);
    assert.equal(await page.locator('#scene canvas').count(), 0);
    const fallback = await page.locator('#fallback').textContent();
    assert.match(fallback, /prefers-reduced-motion/);
    assert.equal(requests.filter((url) => /js\/vendor\/|js\/scene\/app\.js/.test(url)).length, 0,
      'Three.js and app.js must not be requested for reduced motion');
    const initial = await page.evaluate(() => ({
      connected: window.__qa.contexts.connectedCreated,
      pending: window.__qa.raf.pending.size,
      lose: window.__qa.contexts.loseCalls,
    }));
    assert.deepEqual(initial, { connected: 0, pending: 0, lose: 0 }, 'no WebGL context or rAF in static mode');

    await page.emulateMedia({ reducedMotion: 'no-preference' });
    const ready = await waitForScene(page);
    assert.equal(ready.status, 'ready');
    assert.equal(ready.reducedMotion, false);
    assert.ok(requests.some((url) => /js\/vendor\/three\/three\.module\.js/.test(url)));
    assert.equal(await page.locator('#scene canvas').count(), 1);
    assert.equal(await page.evaluate(() => window.__qa.activeContexts()), 1);

    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForFunction(() => window.__sceneLab.getState().status === 'static', null, { timeout: 8000 });
    const back = await page.evaluate(() => ({
      state: window.__sceneLab.getState(),
      canvases: document.querySelectorAll('#scene canvas').length,
      pending: window.__qa.raf.pending.size,
      active: window.__qa.activeContexts(),
    }));
    assert.equal(back.state.reason, 'reduced-motion');
    assert.equal(back.canvases, 0);
    assert.equal(back.pending, 0);
    assert.equal(back.active, 0);
    assertNoErrors(errors);
  } finally {
    await context.close();
  }
});

test('WebGL2 unavailable keeps static fallback without loading Three.js', async () => {
  const { context, page, errors, requests } = await newInstrumentedContext(browser);
  try {
    await context.addInitScript(() => {
      const orig = HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext = function patched(type, ...args) {
        if (type === 'webgl2' || type === 'webgl') return null;
        return orig.call(this, type, ...args);
      };
    });
    await page.goto(labUrl(server));
    const state = await waitForScene(page, { allowStatic: true });
    assert.equal(state.status, 'static');
    assert.equal(state.reason, 'no-webgl2');
    assert.equal(state.webgl2, false);
    assert.equal(await page.locator('#scene canvas').count(), 0);
    assert.match(await page.locator('#fallback').textContent(), /WebGL2/);
    assert.equal(requests.filter((url) => /js\/vendor\/|js\/scene\/app\.js/.test(url)).length, 0);
    const pending = await page.evaluate(() => window.__qa.raf.pending.size);
    assert.equal(pending, 0);
    assertNoErrors(errors);
  } finally {
    await context.close();
  }
});

test('Save-Data and paused-before-init gates work', async () => {
  const saveCtx = await newInstrumentedContext(browser);
  try {
    await saveCtx.context.addInitScript(() => {
      Object.defineProperty(navigator, 'connection', {
        configurable: true,
        value: {
          saveData: true,
          addEventListener() {},
          removeEventListener() {},
        },
      });
    });
    await saveCtx.page.goto(labUrl(server));
    const saveState = await waitForScene(saveCtx.page, { allowStatic: true });
    assert.equal(saveState.status, 'static');
    assert.equal(saveState.reason, 'save-data');
    assert.equal(saveCtx.requests.filter((url) => /js\/vendor\/|js\/scene\/app\.js/.test(url)).length, 0);
    assertNoErrors(saveCtx.errors);
  } finally {
    await saveCtx.context.close();
  }

  const pausedCtx = await newInstrumentedContext(browser);
  try {
    await pausedCtx.page.goto(labUrl(server, 'paused=1'));
    const pausedState = await waitForScene(pausedCtx.page, { allowStatic: true });
    assert.equal(pausedState.status, 'static');
    assert.equal(pausedState.reason, 'paused-before-init');
    assert.equal(pausedCtx.requests.filter((url) => /js\/vendor\/|js\/scene\/app\.js/.test(url)).length, 0);
    assert.equal(await pausedCtx.page.locator('#scene canvas').count(), 0);
    await pausedCtx.page.click('#btn-pause');
    const ready = await waitForScene(pausedCtx.page);
    assert.equal(ready.status, 'ready');
    assert.equal(ready.paused, false);
    assert.equal(await pausedCtx.page.locator('#scene canvas').count(), 1);
    await pausedCtx.page.click('#btn-pause');
    await pausedCtx.page.waitForFunction(() => window.__sceneLab.getState().paused === true);
    const kept = await getState(pausedCtx.page);
    assert.equal(kept.status, 'ready');
    assert.equal(kept.loop.running, false);
    assert.equal(await pausedCtx.page.locator('#scene canvas').count(), 1);
    assertNoErrors(pausedCtx.errors);
  } finally {
    await pausedCtx.context.close();
  }
});

test('WebGL context loss stops rendering; restore resumes the same scene', async () => {
  const { context, page, errors } = await newInstrumentedContext(browser);
  try {
    await page.goto(labUrl(server));
    await waitForScene(page);
    await page.waitForTimeout(200);
    await page.evaluate(() => {
      const gl = window.__sceneLab.boot.app.host.renderer.getContext();
      window.__loseExt = gl.getExtension('WEBGL_lose_context');
      window.__loseExt.loseContext();
    });
    await page.waitForFunction(() => {
      const s = window.__sceneLab.getState();
      return s.contextLost === true && s.loop.running === false;
    }, null, { timeout: 8000 });
    const lost = await getState(page);
    assert.equal(lost.contextLost, true);
    assert.equal(lost.host.contextLost, true);
    await page.waitForTimeout(300);
    const lostLater = await getState(page);
    assert.equal(lostLater.loop.frame, lost.loop.frame, 'frames must stop while context is lost');
    assert.equal(await page.locator('#scene canvas').count(), 1);

    await page.evaluate(() => window.__loseExt.restoreContext());
    await page.waitForFunction(() => {
      const s = window.__sceneLab.getState();
      return s.contextLost === false && s.host?.contextLost === false && s.loop.running === true;
    }, null, { timeout: 10000 });
    await page.waitForTimeout(400);
    const restored = await getState(page);
    assert.equal(restored.status, 'ready');
    assert.ok(restored.info.render.calls >= 5, 'restored renderer must draw the scene again');
    assert.ok(restored.loop.frame > lostLater.loop.frame);
    assertNoErrors(errors);
  } finally {
    await context.close();
  }
});

test('visibilitychange stops the loop on hidden tab and resets timer on return', async () => {
  const { context, page, errors } = await newInstrumentedContext(browser);
  try {
    await page.goto(labUrl(server));
    await waitForScene(page);
    await page.waitForTimeout(200);
    await page.evaluate(() => {
      window.__qaHidden = false;
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => window.__qaHidden });
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => (window.__qaHidden ? 'hidden' : 'visible') });
      window.__qaHidden = true;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForFunction(() => window.__sceneLab.getState().loop.running === false);
    const hidden = await getState(page);
    assert.equal(hidden.tabHidden, true);
    await page.waitForTimeout(300);
    const hiddenLater = await getState(page);
    assert.equal(hiddenLater.loop.frame, hidden.loop.frame);
    assert.equal(hiddenLater.loop.running, false);

    await page.evaluate(() => {
      window.__qaHidden = false;
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForFunction(() => window.__sceneLab.getState().loop.running === true);
    await page.waitForTimeout(300);
    const visible = await getState(page);
    assert.equal(visible.tabHidden, false);
    assert.ok(visible.loop.frame > hiddenLater.loop.frame);
    assert.ok(visible.loop.elapsed - hiddenLater.loop.elapsed < 0.6, 'hidden period must not add elapsed time');
    assertNoErrors(errors);
  } finally {
    await context.close();
  }
});

test('BFCache pagehide keeps scene alive, pageshow resumes, non-persisted pagehide disposes', async () => {
  const { context, page, errors } = await newInstrumentedContext(browser);
  try {
    await page.goto(labUrl(server));
    await waitForScene(page);
    await page.waitForTimeout(150);
    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true })));
    await page.waitForFunction(() => window.__sceneLab.getState().suspended === true);
    const suspended = await getState(page);
    assert.equal(suspended.loop.running, false);
    assert.equal(await page.locator('#scene canvas').count(), 1, 'BFCache suspend must not destroy the canvas');
    await page.waitForTimeout(300);
    const suspendedLater = await getState(page);
    assert.equal(suspendedLater.loop.frame, suspended.loop.frame);

    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true })));
    await page.waitForFunction(() => window.__sceneLab.getState().suspended === false && window.__sceneLab.getState().loop.running === true);
    await page.waitForTimeout(300);
    const resumed = await getState(page);
    assert.equal(resumed.status, 'ready');
    assert.ok(resumed.loop.frame > suspendedLater.loop.frame);
    assert.ok(resumed.loop.elapsed - suspendedLater.loop.elapsed < 0.6);

    await page.evaluate(() => window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false })));
    await page.waitForFunction(() => window.__sceneLab.getState().status === 'disposed');
    const disposed = await page.evaluate(() => ({
      state: window.__sceneLab.getState(),
      canvases: document.querySelectorAll('#scene canvas').length,
      pending: window.__qa.raf.pending.size,
      active: window.__qa.activeContexts(),
    }));
    assert.equal(disposed.state.status, 'disposed');
    assert.equal(disposed.canvases, 0);
    assert.equal(disposed.pending, 0);
    assert.equal(disposed.active, 0);
    assertNoErrors(errors);
  } finally {
    await context.close();
  }
});

test('dispose during import resolves ready=null and never starts the scene', async () => {
  const { context, page, errors } = await newInstrumentedContext(browser);
  try {
    await page.goto(server.url('404.html'));
    const result = await page.evaluate(async () => {
      const { bootScene } = await import('/massage_site/js/scene/boot.js');
      const container = document.createElement('div');
      container.style.cssText = 'position:fixed;left:0;top:0;width:320px;height:240px';
      document.body.appendChild(container);
      const boot = bootScene({ container });
      const ready = boot.ready;
      boot.dispose();
      const resolved = await ready;
      await new Promise((resolve) => setTimeout(resolve, 250));
      const state = boot.getState();
      const snapshot = {
        readyIsNull: resolved === null,
        status: state.status,
        canvases: container.querySelectorAll('canvas').length,
        pending: window.__qa.raf.pending.size,
        connected: window.__qa.contexts.connectedCreated,
      };
      container.remove();
      return snapshot;
    });
    assert.equal(result.readyIsNull, true);
    assert.equal(result.status, 'disposed');
    assert.equal(result.canvases, 0);
    assert.equal(result.pending, 0);
    assert.equal(result.connected, 0);
    assertNoErrors(errors);
  } finally {
    await context.close();
  }
});

test('reduced-motion change during dynamic import aborts initialization after re-check', async () => {
  const { context, page, errors } = await newInstrumentedContext(browser);
  try {
    await page.route('**/js/scene/app.js', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 500));
      await route.continue();
    });
    await page.goto(server.url('404.html'));
    await page.evaluate(async () => {
      const { bootScene } = await import('/massage_site/js/scene/boot.js');
      const container = document.createElement('div');
      container.id = 'race-container';
      container.style.cssText = 'position:fixed;left:0;top:0;width:320px;height:240px';
      document.body.appendChild(container);
      window.__raceBoot = bootScene({ container });
    });
    await page.waitForFunction(() => window.__sceneLab === undefined && window.__raceBoot?.getState().status === 'loading');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const result = await page.evaluate(async () => {
      const resolved = await window.__raceBoot.ready;
      await new Promise((resolve) => setTimeout(resolve, 100));
      return {
        isNull: resolved === null,
        state: window.__raceBoot.getState(),
        canvases: document.querySelectorAll('#race-container canvas').length,
        pending: window.__qa.raf.pending.size,
        connected: window.__qa.contexts.connectedCreated,
      };
    });
    assert.equal(result.isNull, true);
    assert.equal(result.state.status, 'static');
    assert.equal(result.state.reason, 'reduced-motion');
    assert.equal(result.canvases, 0);
    assert.equal(result.pending, 0);
    assert.equal(result.connected, 0, 'no renderer context may be created after late gate failure');
    assertNoErrors(errors);
  } finally {
    await context.close();
  }
});

test('12 init/dispose cycles plus late dispose leave no canvases, contexts, rAF or listener growth', async () => {
  const { context, page, errors } = await newInstrumentedContext(browser);
  try {
    await page.goto(server.url('404.html'));
    const result = await page.evaluate(async () => {
      const { bootScene } = await import('/massage_site/js/scene/boot.js');
      const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      const before = window.__qa.listenerSnapshot();
      const heapBefore = performance.memory?.usedJSHeapSize ?? null;
      window.__qa.resetRafPeak();
      const cycles = [];
      for (let i = 0; i < 12; i += 1) {
        const container = document.createElement('div');
        container.style.cssText = 'position:fixed;left:0;top:0;width:320px;height:240px';
        document.body.appendChild(container);
        const boot = bootScene({ container });
        const app = await boot.ready;
        await sleep(80);
        const state = boot.getState();
        cycles.push({
          ready: Boolean(app),
          tier: state.tier,
          calls: state.info?.render.calls ?? 0,
          canvases: container.querySelectorAll('canvas').length,
          connected: window.__qa.contexts.connectedCreated,
        });
        boot.dispose();
        await sleep(40);
        cycles[i].afterCanvases = container.querySelectorAll('canvas').length;
        cycles[i].afterPending = window.__qa.raf.pending.size;
        container.remove();
      }
      // Late dispose while the dynamic import may still be in flight.
      const lateContainer = document.createElement('div');
      lateContainer.style.cssText = 'position:fixed;left:0;top:0;width:320px;height:240px';
      document.body.appendChild(lateContainer);
      const lateBoot = bootScene({ container: lateContainer });
      const lateReady = lateBoot.ready;
      lateBoot.dispose();
      const lateResolved = await lateReady;
      await sleep(150);
      const after = window.__qa.listenerSnapshot();
      const snapshot = {
        cycles,
        before,
        late: {
          isNull: lateResolved === null,
          status: lateBoot.getState().status,
          canvases: lateContainer.querySelectorAll('canvas').length,
        },
        after,
        pending: window.__qa.raf.pending.size,
        maxPending: window.__qa.raf.maxPending,
        connected: window.__qa.contexts.connectedCreated,
        active: window.__qa.activeContexts(),
        loseCalls: window.__qa.contexts.loseCalls,
        heapBefore,
        heapAfter: performance.memory?.usedJSHeapSize ?? null,
      };
      lateContainer.remove();
      return snapshot;
    });
    assert.equal(result.cycles.length, 12);
    for (const [index, cycle] of result.cycles.entries()) {
      assert.equal(cycle.ready, true, `cycle ${index} ready`);
      assert.ok(cycle.calls >= 5, `cycle ${index} rendered, calls=${cycle.calls}`);
      assert.equal(cycle.canvases, 1, `cycle ${index} canvas created`);
      assert.equal(cycle.afterCanvases, 0, `cycle ${index} canvas removed`);
      assert.equal(cycle.afterPending, 0, `cycle ${index} rAF cancelled`);
      assert.equal(cycle.connected, index + 1, `cycle ${index} creates exactly one connected context`);
    }
    assert.deepEqual(result.late, { isNull: true, status: 'disposed', canvases: 0 });
    assert.equal(result.pending, 0);
    assert.equal(result.maxPending, 1, `only one rAF at a time, saw ${result.maxPending}`);
    assert.equal(result.connected, 12);
    assert.equal(result.active, 0, 'all WebGL contexts must be released');
    assert.ok(result.loseCalls >= 12);
    assert.deepEqual(result.after, result.before, 'listeners must return to baseline after 12 cycles');
    assertNoErrors(errors);
    console.log(`[cycles] activeContexts=0 pendingRaf=0 maxPendingRaf=1 connectedCreated=12 ` +
      `loseContextCalls=${result.loseCalls} listeners=${JSON.stringify(result.after)} ` +
      `heapBefore=${result.heapBefore ?? 'n/a'} heapAfter=${result.heapAfter ?? 'n/a'}`);
  } finally {
    await context.close();
  }
});

test('mobile viewport 390x844 has no overflow and preserves scroll/pinch outside Orbit', async () => {
  const { context, page, errors } = await newInstrumentedContext(browser, {
    viewport: { width: 390, height: 844 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  });
  try {
    await page.goto(labUrl(server));
    const state = await waitForScene(page);
    assert.ok(state.host.bufferPixels <= state.pixelBudget);
    const layout = await page.evaluate(() => {
      const panel = document.getElementById('panel').getBoundingClientRect();
      const canvas = document.querySelector('#scene canvas');
      const style = getComputedStyle(canvas);
      return {
        overflow: document.documentElement.scrollWidth - window.innerWidth,
        panelLeft: panel.left,
        panelRight: panel.right,
        panelBottom: window.innerHeight - panel.bottom,
        panelTop: panel.top,
        touchAction: style.touchAction,
        scrollHeight: document.documentElement.scrollHeight - window.innerHeight,
      };
    });
    assert.ok(layout.overflow <= 0, `horizontal overflow ${layout.overflow}`);
    assert.ok(layout.scrollHeight <= 1, `vertical page overflow ${layout.scrollHeight}`);
    assert.ok(layout.panelLeft >= 0 && layout.panelRight <= 390, 'panel inside viewport');
    assert.ok(layout.panelBottom >= 0, 'panel visible in viewport');
    // SPA-006: only deliberate orbit mode captures touch gestures.
    assert.equal(layout.touchAction, 'pan-y pinch-zoom');
    await page.selectOption('#camera-mode', 'ORBIT');
    await page.waitForFunction(() => getComputedStyle(document.querySelector('#scene canvas')).touchAction === 'none');
    await page.selectOption('#camera-mode', 'CINEMATIC');
    await page.waitForFunction(() => getComputedStyle(document.querySelector('#scene canvas')).touchAction === 'pan-y pinch-zoom');
    assertNoErrors(errors);
  } finally {
    await context.close();
  }
});

test('WebKit smoke: real WebGL2 or documented limitation', async () => {
  let wk;
  try {
    wk = await webkit.launch({ headless: true });
  } catch (error) {
    console.log(`[webkit] launch unavailable in this environment: ${error.message.split('\n')[0]}`);
    return;
  }
  const context = await wk.newContext({ viewport: { width: 1000, height: 700 } });
  await context.addInitScript(() => {
    const orig = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (type, ...args) {
      const ctx = orig.call(this, type, ...args);
      if (type === 'webgl2' && ctx) window.__webgl2Created = (window.__webgl2Created || 0) + 1;
      return ctx;
    };
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => { if (message.type() === 'error') errors.push(message.text()); });
  try {
    await page.goto(labUrl(server));
    const state = await waitForScene(page);
    if (state.status === 'static') {
      // WebKit headless without WebGL2 is a documented limitation, not a fake pass.
      console.log(`[webkit] static fallback: ${state.reason}`);
      assert.equal(state.reason, 'no-webgl2');
      assert.equal(await page.locator('#scene canvas').count(), 0);
    } else {
      assert.equal(state.status, 'ready');
      assert.equal(state.host.webgl2, true);
      assert.ok(state.info.render.calls >= 5);
      assert.equal(await page.evaluate(() => window.__webgl2Created), 2, 'probe + renderer context in WebKit');
      await page.evaluate(() => window.__sceneLab.boot.setPaused(true));
      await page.waitForFunction(() => window.__sceneLab.getState().paused === true);
      const pausedFrame = await page.evaluate(() => window.__sceneLab.getState().loop.frame);
      await page.waitForTimeout(300);
      const stillFrame = await page.evaluate(() => window.__sceneLab.getState().loop.frame);
      assert.equal(stillFrame, pausedFrame, 'WebKit pause must stop frames');
      console.log(`[webkit] WebGL2 ready: tier=${state.tier} calls=${state.info.render.calls} triangles=${state.info.render.triangles}`);
    }
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
    await wk.close();
  }
});

test('[context] chromium backend in use', () => {
  assert.ok(['angle-metal', 'swiftshader'].includes(backend));
  console.log(`[backend] chromium headless WebGL2 backend: ${backend}`);
});
