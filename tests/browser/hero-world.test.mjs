/** SPA-003/SPA-004 browser tests: hero world, stones, lighting, camera, materials. */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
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
  built = buildPreview('hero');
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

test('stone geometry is deterministic, finite and asymmetric with a flat base', async () => {
  const { context, page, errors } = await newInstrumentedContext(browser);
  try {
    await page.goto(labUrl(server));
    await waitForScene(page);
    const result = await page.evaluate(async () => {
      const { createStoneGeometry, geometryHasInvalidValues, STONE_DEFS } =
        await import('/massage_site/js/scene/world/stones.js');
      return STONE_DEFS.map((def) => {
        const first = createStoneGeometry(def, 36);
        const second = createStoneGeometry(def, 36);
        const pa = first.attributes.position.array;
        const pb = second.attributes.position.array;
        let identical = pa.length === pb.length;
        for (let i = 0; identical && i < pa.length; i += 1) {
          if (pa[i] !== pb[i]) identical = false;
        }
        const bb = first.boundingBox;
        const record = {
          name: def.name,
          identical,
          invalid: geometryHasInvalidValues(first) || geometryHasInvalidValues(second),
          minY: Number(bb.min.y.toFixed(4)),
          size: [bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z].map((v) => Number(v.toFixed(3))),
          asymmetry: Math.max(
            Math.abs(Math.abs(bb.max.x) - Math.abs(bb.min.x)),
            Math.abs(Math.abs(bb.max.z) - Math.abs(bb.min.z)),
          ),
          triangles: first.index.count / 3,
        };
        first.dispose();
        second.dispose();
        return record;
      });
    });
    assert.equal(result.length, 5);
    for (const stone of result) {
      assert.equal(stone.identical, true, `${stone.name} must be deterministic`);
      assert.equal(stone.invalid, false, `${stone.name} must have no NaN/Infinity`);
      assert.ok(Math.abs(stone.minY) < 1e-3, `${stone.name} base must sit at y=0, got ${stone.minY}`);
      assert.ok(stone.size[0] > 0.3 && stone.size[1] > 0.15 && stone.size[2] > 0.25,
        `${stone.name} unexpected size ${stone.size}`);
      assert.ok(stone.asymmetry > 0.01, `${stone.name} must be asymmetric, got ${stone.asymmetry}`);
      assert.ok(stone.triangles > 300, `${stone.name} expected LOD triangles, got ${stone.triangles}`);
    }
    assertNoErrors(errors);
  } finally {
    await context.close();
  }
});

test('LOD profiles map segments to detail levels and all are finite', async () => {
  const { context, page, errors } = await newInstrumentedContext(browser);
  try {
    await page.goto(labUrl(server));
    await waitForScene(page);
    const result = await page.evaluate(async () => {
      const { createStoneGeometry, geometryHasInvalidValues, STONE_DEFS } =
        await import('/massage_site/js/scene/world/stones.js');
      const def = STONE_DEFS[0];
      return [24, 36, 48, 64].map((segments) => {
        const geometry = createStoneGeometry(def, segments);
        const record = {
          segments,
          triangles: geometry.index.count / 3,
          invalid: geometryHasInvalidValues(geometry),
        };
        geometry.dispose();
        return record;
      });
    });
    const triangles = result.map((r) => r.triangles);
    for (let i = 1; i < triangles.length; i += 1) {
      assert.ok(triangles[i] > triangles[i - 1], `LOD triangles must grow with segments: ${triangles}`);
    }
    for (const record of result) assert.equal(record.invalid, false);
    assertNoErrors(errors);
  } finally {
    await context.close();
  }
});

test('compositions switch, reframe, seat all stones and leave no deep intersections or leaks', async () => {
  const { context, page, errors } = await newInstrumentedContext(browser);
  try {
    await page.goto(labUrl(server, 'quality=HIGH'));
    await waitForScene(page);
    const before = await page.evaluate(() => ({
      geometries: window.__sceneLab.boot.app.host.renderer.info.memory.geometries,
      textures: window.__sceneLab.boot.app.host.renderer.info.memory.textures,
    }));
    const seen = {};
    for (const name of ['natural-spa', 'editorial-hero', 'zen-stack']) {
      await page.selectOption('#composition', name);
      await page.waitForFunction(
        (expected) => window.__sceneLab.getState().composition === expected,
        name,
        { timeout: 8000 },
      );
      const world = (await getState(page)).world;
      assert.equal(world.composition, name);
      assert.equal(world.contacts.length, 5, `${name}: every stone must be seated`);
      for (const contact of world.contacts) {
        assert.ok(contact.y >= 0, `${name}: ${contact.stone} floats at y=${contact.y}`);
        assert.ok(typeof contact.surface === 'string' && contact.surface.length > 0,
          `${name}: ${contact.stone} has no support surface`);
      }
      assert.equal(world.boundingBoxOverlaps, 0, `${name}: deep intersections`);
      assert.equal(world.invalidVertices, false);
      seen[name] = world.frame;
    }
    assert.notDeepEqual(seen['zen-stack'].center, seen['editorial-hero'].center,
      'editorial composition must move the stone group right');
    const after = await page.evaluate(() => ({
      geometries: window.__sceneLab.boot.app.host.renderer.info.memory.geometries,
      textures: window.__sceneLab.boot.app.host.renderer.info.memory.textures,
    }));
    assert.equal(after.geometries, before.geometries, 'geometry count must not grow on composition switch');
    assert.equal(after.textures, before.textures, 'texture count must not grow on composition switch');
    assertNoErrors(errors);
  } finally {
    await context.close();
  }
});

test('camera modes return distinct poses; setProgress is pure and reversible', async () => {
  const { context, page, errors } = await newInstrumentedContext(browser);
  try {
    await page.goto(labUrl(server));
    await waitForScene(page);
    const poses = {};
    for (const mode of ['DETAIL', 'TOP', 'SIDE', 'MOBILE', 'CINEMATIC']) {
      await page.selectOption('#camera-mode', mode);
      // Wait for the mode change and its smooth transition to settle.
      await page.waitForFunction(
        (expected) => {
          const state = window.__sceneLab.getState();
          return state.cameraMode === expected && state.world.camera.transitioning === false;
        },
        mode,
        { timeout: 8000 },
      );
      poses[mode] = await page.evaluate(() => window.__sceneLab.boot.app.camera.position.toArray());
    }
    const names = Object.keys(poses);
    for (let i = 0; i < names.length; i += 1) {
      for (let j = i + 1; j < names.length; j += 1) {
        assert.notDeepEqual(poses[names[i]], poses[names[j]], `modes ${names[i]} and ${names[j]} must differ`);
      }
    }

    const purity = await page.evaluate(() => {
      const rig = window.__sceneLab.boot.app.world.cameraRig;
      return {
        p0a: JSON.stringify(rig.getBasePose(0)),
        p1: JSON.stringify(rig.getBasePose(1)),
        p05: JSON.stringify(rig.getBasePose(0.5)),
        p0b: JSON.stringify(rig.getBasePose(0)),
      };
    });
    assert.equal(purity.p0a, purity.p0b, 'getBasePose(0) must be pure');
    assert.notEqual(purity.p0a, purity.p1, 'progress 1 must change the pose');
    assert.notEqual(purity.p0a, purity.p05, 'progress 0.5 must change the pose');

    const reversibility = await page.evaluate(async () => {
      const app = window.__sceneLab.boot.app;
      const before = app.camera.position.toArray();
      app.setCameraProgress(1);
      app.setCameraProgress(0);
      return { before, after: app.camera.position.toArray() };
    });
    for (let i = 0; i < 3; i += 1) {
      assert.ok(Math.abs(reversibility.before[i] - reversibility.after[i]) < 0.3,
        `setProgress(1)->setProgress(0) must return the camera, axis ${i}: ${reversibility.before} vs ${reversibility.after}`);
    }
    assertNoErrors(errors);
  } finally {
    await context.close();
  }
});

test('orbit drag moves the camera in ORBIT mode; reset returns to cinematic', async () => {
  const { context, page, errors } = await newInstrumentedContext(browser);
  try {
    await page.goto(labUrl(server));
    await waitForScene(page);
    await page.waitForFunction(() => Boolean(window.__sceneLab.controls), null, { timeout: 8000 });
    // Orbit controls are enabled only in ORBIT mode; stop auto-rotate for a stable baseline.
    await page.selectOption('#camera-mode', 'ORBIT');
    await page.waitForFunction(() => window.__sceneLab.getState().cameraMode === 'ORBIT');
    await page.click('#btn-auto-rotate');
    await page.waitForFunction(() => window.__sceneLab.controls.autoRotate === false);
    await page.waitForTimeout(400);
    const before = await page.evaluate(() => window.__sceneLab.boot.app.camera.position.toArray());
    await page.mouse.move(640, 400);
    await page.mouse.down();
    await page.mouse.move(840, 400, { steps: 20 });
    await page.mouse.up();
    await page.waitForTimeout(400);
    const after = await page.evaluate(() => window.__sceneLab.boot.app.camera.position.toArray());
    assert.notDeepEqual(before, after, 'orbit drag must move the camera');
    await page.click('#btn-reset');
    await page.waitForFunction(() => window.__sceneLab.getState().cameraMode === 'CINEMATIC');
    assertNoErrors(errors);
  } finally {
    await context.close();
  }
});

test('tone mapping switches update the renderer; lighting values are sanitized', async () => {
  const { context, page, errors } = await newInstrumentedContext(browser);
  try {
    await page.goto(labUrl(server));
    await waitForScene(page);
    const codes = await page.evaluate(async () => {
      const THREE = await import('/massage_site/js/vendor/three/three.module.js');
      return {
        aces: THREE.ACESFilmicToneMapping,
        agx: THREE.AgXToneMapping,
        neutral: THREE.NeutralToneMapping,
      };
    });
    for (const [label, expected] of [['AGX', codes.agx], ['NEUTRAL', codes.neutral], ['ACES', codes.aces]]) {
      await page.selectOption('#tone-mapping', label);
      await page.waitForFunction(
        (wanted) => window.__sceneLab.getState().toneMapping === wanted,
        label,
        { timeout: 8000 },
      );
      const applied = await page.evaluate(() => window.__sceneLab.boot.app.host.renderer.toneMapping);
      assert.equal(applied, expected, `${label} must reach the renderer`);
    }
    const sanitized = await page.evaluate(() => window.__sceneLab.boot.app.applyLighting({
      key: 99,
      fill: -5,
      exposure: 12,
      toneMapping: 'NOT_A_MAPPING',
    }));
    assert.equal(sanitized.key, 3, 'key clamps to 3');
    assert.equal(sanitized.fill, 0, 'fill clamps to 0');
    assert.equal(sanitized.exposure, 2.2, 'exposure clamps to 2.2');
    assert.equal(sanitized.toneMapping, 'ACES', 'unknown tone mapping falls back');
    const rendererExposure = await page.evaluate(() => window.__sceneLab.boot.app.host.renderer.toneMappingExposure);
    assert.ok(Math.abs(rendererExposure - 2.2) < 1e-6, 'exposure must reach the renderer');
    assertNoErrors(errors);
  } finally {
    await context.close();
  }
});

test('material settings sanitize and droplets toggle rebuilds instances', async () => {
  const { context, page, errors } = await newInstrumentedContext(browser);
  try {
    await page.goto(labUrl(server, 'quality=ULTRA'));
    await waitForScene(page);
    const withDrops = (await getState(page)).world.droplets;
    assert.ok(withDrops > 40, `ULTRA droplets expected 40-100, got ${withDrops}`);

    const sanitized = await page.evaluate(() => window.__sceneLab.boot.app.applyMaterial({
      wetness: 5,
      roughness: -1,
      basaltColor: 'oops',
      droplets: false,
    }));
    assert.equal(sanitized.wetness, 1, 'wetness clamps to 1');
    assert.equal(sanitized.roughness, 0.2, 'roughness clamps to 0.2');
    assert.equal(sanitized.basaltColor, '#242424', 'invalid color falls back');
    assert.equal(sanitized.droplets, false);
    const withoutDrops = (await getState(page)).world;
    assert.equal(withoutDrops.droplets, 0, 'droplets must hide');
    assert.equal(withoutDrops.material.droplets, false);

    await page.uncheck('#mat-droplets') /* may already be unchecked */;
    await page.check('#mat-droplets');
    await page.waitForFunction(() => window.__sceneLab.getState().world.droplets > 0, null, { timeout: 8000 });
    const restored = (await getState(page)).world.droplets;
    assert.ok(restored > 40, `droplets must rebuild, got ${restored}`);
    assertNoErrors(errors);
  } finally {
    await context.close();
  }
});

test('preset round-trip: export, mutate, apply, restore', async () => {
  const { context, page, errors } = await newInstrumentedContext(browser);
  try {
    await page.goto(labUrl(server));
    await waitForScene(page);
    const original = await page.evaluate(() => window.__sceneLab.boot.app.getPreset());
    assert.equal(original.composition, 'zen-stack');
    assert.equal(original.cameraMode, 'CINEMATIC');
    assert.equal(original.wireframe, false);

    await page.evaluate(() => {
      const app = window.__sceneLab.boot.app;
      app.setComposition('natural-spa');
      app.applyLighting({ toneMapping: 'AGX', key: 1.6 });
      app.applyMaterial({ wetness: 0.8 });
      app.setWireframe(true);
    });
    const mutated = (await getState(page)).world;
    assert.equal(mutated.composition, 'natural-spa');
    assert.equal(mutated.lighting.toneMapping, 'AGX');

    const applied = await page.evaluate((preset) => window.__sceneLab.boot.app.applyPreset(preset), original);
    assert.equal(applied, true);
    await page.waitForFunction(() => window.__sceneLab.getState().composition === 'zen-stack', null, { timeout: 8000 });
    const restored = (await getState(page)).world;
    assert.equal(restored.composition, 'zen-stack');
    assert.equal(restored.lighting.toneMapping, 'ACES');
    assert.equal(restored.lighting.key, 1);
    assert.equal(restored.material.wetness, 0.55);
    assert.equal((await getState(page)).wireframe, false);
    assertNoErrors(errors);
  } finally {
    await context.close();
  }
});

test('10 quality/composition cycles keep geometry and texture counts stable', async () => {
  const { context, page, errors } = await newInstrumentedContext(browser);
  try {
    await page.goto(labUrl(server, 'quality=ULTRA'));
    await waitForScene(page);
    const result = await page.evaluate(async () => {
      const app = window.__sceneLab.boot.app;
      const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
      const before = { ...app.host.renderer.info.memory };
      for (let i = 0; i < 10; i += 1) {
        for (const composition of ['natural-spa', 'editorial-hero', 'zen-stack']) {
          app.setComposition(composition, { immediate: true });
        }
        for (const tier of ['LOW', 'MEDIUM', 'HIGH', 'ULTRA']) app.setManualTier(tier);
        await sleep(20);
      }
      app.setManualTier(null);
      await sleep(60);
      const snapshot = app.getSnapshot();
      return {
        before: { geometries: before.geometries, textures: before.textures },
        after: {
          geometries: app.host.renderer.info.memory.geometries,
          textures: app.host.renderer.info.memory.textures,
        },
        stats: snapshot.world,
      };
    });
    assert.equal(result.after.geometries, result.before.geometries,
      `geometries leaked: ${result.before.geometries} -> ${result.after.geometries}`);
    assert.equal(result.after.textures, result.before.textures,
      `textures leaked: ${result.before.textures} -> ${result.after.textures}`);
    assert.equal(result.stats.invalidVertices, false);
    assert.equal(result.stats.boundingBoxOverlaps, 0);
    assert.ok(result.stats.contacts.length === 5);
    assertNoErrors(errors);
  } finally {
    await context.close();
  }
});
