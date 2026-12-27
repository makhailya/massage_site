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

test('Zen Ritual contains four deterministic flattened stones', async () => {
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
        const size = [bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z];
        const record = {
          name: def.name,
          identical,
          invalid: geometryHasInvalidValues(first) || geometryHasInvalidValues(second),
          minY: Number(bb.min.y.toFixed(4)),
          size: size.map((v) => Number(v.toFixed(3))),
          heightRatio: size[1] / size[0],
          triangles: first.index.count / 3,
        };
        first.dispose();
        second.dispose();
        return record;
      });
    });
    assert.equal(result.length, 4, 'Zen Ritual must contain exactly four stones');
    for (const stone of result) {
      assert.equal(stone.identical, true, `${stone.name} must be deterministic`);
      assert.equal(stone.invalid, false, `${stone.name} must have no NaN/Infinity`);
      assert.ok(Math.abs(stone.minY) < 1e-3, `${stone.name} base must sit at y=0, got ${stone.minY}`);
      assert.ok(stone.size[0] > 0.3 && stone.size[1] > 0.15 && stone.size[2] > 0.25,
        `${stone.name} unexpected size ${stone.size}`);
      // SPA-004B matches the broad, flatter base and chunkier small foreground
      // stone in the approved reference; the two stacked upper forms keep the
      // previous range. These are geometry constraints, not image-score claims.
      const minRatio = stone.name === 'basalt-large' ? 0.23 : 0.25;
      const maxRatio = stone.name === 'basalt-front' ? 0.43 : 0.4;
      assert.ok(stone.heightRatio >= minRatio && stone.heightRatio <= maxRatio,
        `${stone.name} must be flattened, got height/width ${stone.heightRatio}`);
    }
    assert.ok(result[0].size[0] > result[1].size[0], 'middle stone must be narrower than the base');
    assert.ok(result[1].size[0] > result[2].size[0], 'top stone must be narrower than the middle');
    assert.ok(result[2].size[0] > result[3].size[0], 'front stone must be the smallest');
    assert.ok(result[1].size[0] / result[0].size[0] >= 0.7
      && result[1].size[0] / result[0].size[0] <= 0.78, 'middle width must be 70–78% of base');
    assert.ok(result[2].size[0] / result[0].size[0] >= 0.45
      && result[2].size[0] / result[0].size[0] <= 0.55, 'top width must be 45–55% of base');
    assert.ok(result[3].size[0] / result[0].size[0] >= 0.3
      && result[3].size[0] / result[0].size[0] <= 0.38, 'front width must be 30–38% of base');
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
      const { PROFILES } = await import('/massage_site/js/scene/config.js');
      const { createStoneGeometry, geometryHasInvalidValues, STONE_DEFS } =
        await import('/massage_site/js/scene/world/stones.js');
      const expected = [
        ['ULTRA', 144, 25056],
        ['HIGH', 112, 15008],
        ['MEDIUM', 72, 6192],
        ['LOW', 48, 2688],
      ];
      return expected.map(([tier, segments, triangles]) => {
        const geometry = createStoneGeometry(STONE_DEFS[0], PROFILES[tier].segments);
        const record = {
          tier,
          segments: PROFILES[tier].segments,
          expectedSegments: segments,
          triangles: geometry.index.count / 3,
          expectedTriangles: triangles,
          invalid: geometryHasInvalidValues(geometry),
        };
        geometry.dispose();
        return record;
      });
    });
    assert.deepEqual(result.map((r) => r.segments), result.map((r) => r.expectedSegments));
    assert.deepEqual(result.map((r) => r.triangles), result.map((r) => r.expectedTriangles));
    for (const record of result) assert.equal(record.invalid, false, `${record.tier} geometry must be finite`);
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
      assert.equal(world.contacts.length, 4, `${name}: exactly four stones must be seated`);
      const expectedSupport = {
        'basalt-large': 'slate',
        'basalt-medium': 'basalt-large',
        'basalt-small': 'basalt-medium',
        'basalt-front': 'slate',
      };
      for (const contact of world.contacts) {
        assert.ok(contact.y >= 0, `${name}: ${contact.stone} floats at y=${contact.y}`);
        assert.ok(typeof contact.surface === 'string' && contact.surface.length > 0,
          `${name}: ${contact.stone} has no support surface`);
        assert.equal(contact.surface, expectedSupport[contact.stone],
          name + ': ' + contact.stone + ' rests on the wrong surface');
        assert.ok(Number.isInteger(contact.supportSamples) && contact.supportSamples >= 12,
          name + ': ' + contact.stone + ' has fewer than 12 independent support samples');
        assert.ok(Number.isInteger(contact.contactSamples) && contact.contactSamples > 0
          && contact.contactSamples <= contact.supportSamples,
        name + ': ' + contact.stone + ' has no measured near-contact samples');
        assert.ok(Number.isFinite(contact.contactGap),
          name + ': ' + contact.stone + ' has no finite support gap');
        assert.ok(contact.contactGap <= 0.02,
          `${name}: ${contact.stone} contact gap ${contact.contactGap} exceeds 0.02`);
        assert.ok(Number.isFinite(contact.supportPenetration),
          name + ': ' + contact.stone + ' has no finite support penetration');
        assert.ok(contact.supportPenetration <= 0.08,
          `${name}: ${contact.stone} support penetration ${contact.supportPenetration} exceeds 0.08`);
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

test('water lenses are limited, seated instances with two material modes', async () => {
  const { context, page, errors } = await newInstrumentedContext(browser);
  try {
    await page.goto(labUrl(server, 'quality=ULTRA'));
    await waitForScene(page);
    const modes = await page.evaluate(() => {
      const app = window.__sceneLab.boot.app;
      const mesh = app.world.stones.droplets;
      const geometry = mesh.geometry;
      app.world.applyMaterial({ dropletMode: 'fresnel' });
      const fresnel = app.world.getMaterial().dropletMode;
      app.world.applyMaterial({ dropletMode: 'transmission' });
      return {
        modes: [fresnel, app.world.getMaterial().dropletMode],
        ior: mesh.material.ior,
        instanced: mesh.isInstancedMesh,
        initialCount: mesh.count,
        geometryId: geometry.uuid,
      };
    });
    assert.deepEqual(modes.modes, ['fresnel', 'transmission']);
    assert.equal(modes.ior, 1.333, 'transmission water must use IOR 1.333');
    assert.equal(modes.instanced, true, 'droplets must remain one InstancedMesh');

    for (const [tier, expected] of [['ULTRA', 28], ['HIGH', 22], ['MEDIUM', 14], ['LOW', 8]]) {
      await page.selectOption('#quality', tier);
      await page.waitForFunction(
        (count) => window.__sceneLab.getState().world.droplets === count,
        expected,
        { timeout: 8000 },
      );
      const count = await page.evaluate(() => window.__sceneLab.getState().world.droplets);
      assert.equal(count, expected, `${tier} should use at most ${expected} water lenses`);
    }

    await page.selectOption('#quality', 'ULTRA');
    await page.waitForFunction(() => window.__sceneLab.getState().world.droplets === 28);
    const before = await page.evaluate(() => {
      const app = window.__sceneLab.boot.app;
      const mesh = app.world.stones.droplets;
      return {
        geometryId: mesh.geometry.uuid,
        transforms: Array.from(mesh.instanceMatrix.array.slice(0, mesh.count * 16)),
      };
    });
    await page.evaluate(() => window.__sceneLab.boot.app.world.setComposition('zen-stack', { immediate: true }));
    const after = await page.evaluate(() => {
      const app = window.__sceneLab.boot.app;
      const mesh = app.world.stones.droplets;
      return {
        geometryId: mesh.geometry.uuid,
        transforms: Array.from(mesh.instanceMatrix.array.slice(0, mesh.count * 16)),
      };
    });
    assert.equal(after.geometryId, before.geometryId, 'mode/composition switches must reuse the cap geometry');
    assert.deepEqual(after.transforms, before.transforms, 'lens placement must be deterministic');
    await page.evaluate(() => window.__sceneLab.boot.app.world.applyMaterial({ droplets: false }));
    const disabled = await page.evaluate(() => window.__sceneLab.getState().world.droplets);
    assert.equal(disabled, 0, 'disabled lenses must have zero instances');
    assertNoErrors(errors);
  } finally {
    await context.close();
  }
});

test('basalt and slate use restrained nonmetallic PBR settings', async () => {
  const { context, page, errors } = await newInstrumentedContext(browser);
  try {
    await page.goto(labUrl(server));
    await waitForScene(page);
    const result = await page.evaluate(async () => {
      const { createBasaltMaterial, createSlateMaterial } =
        await import('/massage_site/js/scene/world/materials.js');
      const basalt = createBasaltMaterial();
      const slate = createSlateMaterial();
      const basaltData = {
        metalness: basalt.metalness,
        roughness: basalt.roughness,
        clearcoat: basalt.clearcoat,
        dryRange: basalt.userData.procUniforms.uRoughRange.value.toArray(),
        wetRange: basalt.userData.procUniforms.uWetRough.value.toArray(),
        wetClearcoat: basalt.userData.procUniforms.uClearcoat.value.toArray(),
      };
      const slateData = {
        metalness: slate.metalness,
        roughness: slate.roughness,
        color: slate.color.getHex(),
      };
      basalt.dispose();
      slate.dispose();
      return { basaltData, slateData };
    });
    assert.equal(result.basaltData.metalness, 0);
    assert.ok(result.basaltData.roughness >= 0.55 && result.basaltData.roughness <= 0.72,
      `dry basalt roughness should read as dry stone, got ${result.basaltData.roughness}`);
    assert.ok(result.basaltData.clearcoat <= 0.12,
      `baseline clearcoat should not gloss the whole stone, got ${result.basaltData.clearcoat}`);
    assert.ok(result.basaltData.dryRange[0] >= 0.48 && result.basaltData.dryRange[1] <= 0.86);
    assert.ok(result.basaltData.wetRange[0] >= 0.12 && result.basaltData.wetRange[1] <= 0.3);
    assert.ok(result.basaltData.wetClearcoat[0] <= 0.08 && result.basaltData.wetClearcoat[1] <= 0.42,
      `wet clearcoat must stay localized and restrained: ${result.basaltData.wetClearcoat}`);
    assert.equal(result.slateData.metalness, 0);
    assert.ok(result.slateData.roughness >= 0.65, 'slate must read as rough, dark rock');
    assert.ok(result.slateData.color < 0x242424, 'slate should be darker than the stone base');
    assertNoErrors(errors);
  } finally {
    await context.close();
  }
});

test('hero stage is an irregular dark layered slate platform', async () => {
  const { context, page, errors } = await newInstrumentedContext(browser);
  try {
    await page.goto(labUrl(server));
    await waitForScene(page);
    const result = await page.evaluate(() => {
      const app = window.__sceneLab.boot.app;
      const stats = app.world.getStats();
      const stage = app.world.slate;
      const stones = app.world.stones.stones;
      const top = stage.children[0];
      const position = top.geometry.attributes.position;
      let minRadius = Infinity;
      let maxRadius = -Infinity;
      for (let i = 0; i < position.count; i += 1) {
        const radius = Math.hypot(position.getX(i), position.getZ(i));
        minRadius = Math.min(minRadius, radius);
        maxRadius = Math.max(maxRadius, radius);
      }
      return {
        label: stats.stage,
        layers: stage.children.length,
        outlineVariation: maxRadius - minRadius,
        topRoughness: top.material.roughness,
        topColor: top.material.color.getHex(),
        stoneRoughness: stones[0].material.roughness,
        stoneColor: stones[0].material.color.getHex(),
      };
    });
    assert.equal(result.label, 'layered-slate');
    assert.equal(result.layers, 3, 'stage must expose three distinct slate layers');
    assert.ok(result.outlineVariation > 0.08, 'platform outline must not be a perfect circle');
    assert.ok(result.topRoughness > result.stoneRoughness, 'platform should be rougher than the stones');
    assert.ok(result.topColor < result.stoneColor, 'platform should be darker than the stone base');
    assertNoErrors(errors);
  } finally {
    await context.close();
  }
});

test('desktop and mobile camera framing keep the Zen Ritual composition intentional', async () => {
  const { context, page, errors } = await newInstrumentedContext(browser);
  try {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(labUrl(server));
    await waitForScene(page);
    const measureBounds = async () => page.evaluate(() => {
      const app = window.__sceneLab.boot.app;
      app.world.root.updateMatrixWorld(true);
      app.camera.updateMatrixWorld(true);
      const Vector3 = app.camera.position.constructor;
      const projected = [];
      for (const stone of app.world.stones.stones) {
        const box = stone.geometry.boundingBox;
        stone.updateMatrixWorld(true);
        for (let x = 0; x < 2; x += 1) for (let y = 0; y < 2; y += 1) for (let z = 0; z < 2; z += 1) {
          projected.push(new Vector3(
            x ? box.max.x : box.min.x,
            y ? box.max.y : box.min.y,
            z ? box.max.z : box.min.z,
          ).applyMatrix4(stone.matrixWorld).project(app.camera));
        }
      }
      return {
        minX: Math.min(...projected.map((point) => point.x)),
        maxX: Math.max(...projected.map((point) => point.x)),
        minY: Math.min(...projected.map((point) => point.y)),
        maxY: Math.max(...projected.map((point) => point.y)),
        camera: app.world.cameraRig.getState(),
      };
    });
    const desktop = await measureBounds();
    const desktopCenter = (desktop.minX + desktop.maxX) * 0.5;
    assert.ok(desktopCenter >= 0.36 && desktopCenter <= 0.44,
      `stone group should sit at 68–72% of frame width: ${JSON.stringify(desktop)}`);
    assert.ok(desktop.minX > -0.1 && desktop.maxX < 0.95,
      `desktop stones should remain in frame and leave a left text gutter: ${JSON.stringify(desktop)}`);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(80);
    await page.evaluate(() => {
      const rig = window.__sceneLab.boot.app.world.cameraRig;
      rig.setMode('MOBILE', { immediate: true });
      rig.update(0);
    });
    const mobile = await measureBounds();
    assert.ok(mobile.minX >= -0.96 && mobile.maxX <= 0.96,
      `mobile framing must keep all stones visible horizontally: ${JSON.stringify(mobile)}`);
    assert.ok(mobile.minY >= -1 && mobile.maxY <= 1,
      `mobile framing must keep all stones visible vertically: ${JSON.stringify(mobile)}`);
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
    assert.equal(withDrops, 28, `ULTRA uses the 28-lens budget, got ${withDrops}`);

    const sanitized = await page.evaluate(() => window.__sceneLab.boot.app.applyMaterial({
      wetness: 5,
      roughness: -1,
      basaltColor: 'oops',
      droplets: false,
    }));
    assert.equal(sanitized.wetness, 1, 'wetness clamps to 1');
    assert.equal(sanitized.roughness, 0.2, 'roughness clamps to 0.2');
    const defaultColor = await page.evaluate(async () =>
      (await import('/massage_site/js/scene/config.js')).MATERIAL_DEFAULTS.basaltColor);
    assert.equal(sanitized.basaltColor, defaultColor, 'invalid color falls back to the configured default');
    assert.equal(sanitized.droplets, false);
    const withoutDrops = (await getState(page)).world;
    assert.equal(withoutDrops.droplets, 0, 'droplets must hide');
    assert.equal(withoutDrops.material.droplets, false);

    await page.uncheck('#mat-droplets');
    await page.check('#mat-droplets');
    await page.waitForFunction(() => window.__sceneLab.getState().world.droplets > 0, null, { timeout: 8000 });
    const restored = (await getState(page)).world.droplets;
    assert.equal(restored, 28, `droplets must rebuild with the profile cap, got ${restored}`);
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
    assert.ok(result.stats.contacts.length === 4);
    assertNoErrors(errors);
  } finally {
    await context.close();
  }
});

test('shared procedural rock volume is deterministic and released by the last owning material', async () => {
  const { context, page, errors } = await newInstrumentedContext(browser);
  try {
    // Use a non-3D document on the preview origin to isolate material lifetimes.
    await page.goto(server.url('404.html'));
    const result = await page.evaluate(async () => {
      const { createBasaltMaterial, createSlateMaterial } =
        await import('/massage_site/js/scene/world/materials.js');
      const first = createBasaltMaterial();
      const second = createSlateMaterial();
      const volume = first.userData.procUniforms.uRockField.value;
      const shared = volume === second.userData.procUniforms.uRockField.value;
      const sample = Array.from(volume.image.data.slice(0, 64));
      let disposed = 0;
      volume.addEventListener('dispose', () => { disposed += 1; });
      first.dispose();
      first.dispose(); // repeated dispose must not double-release a shared texture
      const afterOne = disposed;
      second.dispose();
      const afterBoth = disposed;
      const fresh = createBasaltMaterial();
      const recreated = fresh.userData.procUniforms.uRockField.value;
      const different = recreated !== volume;
      const deterministic = sample.every((value, i) => value === recreated.image.data[i]);
      const dimensions = [recreated.image.width, recreated.image.height, recreated.image.depth];
      fresh.dispose();
      return { shared, afterOne, afterBoth, different, deterministic, dimensions };
    });
    assert.deepEqual(result, {
      shared: true, afterOne: 0, afterBoth: 1, different: true,
      deterministic: true, dimensions: [64, 64, 64],
    });
    assertNoErrors(errors);
  } finally {
    await context.close();
  }
});


test('direct ORBIT link initializes a camera outside the stone group', async () => {
  const { context, page, errors } = await newInstrumentedContext(browser);
  try {
    await page.goto(labUrl(server, 'quality=HIGH&camera=ORBIT&rotate=0'));
    await waitForScene(page);
    await page.waitForFunction(() => Boolean(window.__sceneLab.controls));
    const framing = await page.evaluate(() => {
      const app = window.__sceneLab.boot.app;
      const state = app.world.cameraRig.getState();
      const frame = app.world.stones.frame;
      return {
        orbit: state.mode,
        distance: state.distance,
        radius: frame.radius,
        targetOffset: Math.hypot(...state.target.map((x, i) => x - frame.center.toArray()[i])),
        controlsEnabled: window.__sceneLab.controls.enabled,
      };
    });
    assert.equal(framing.orbit, 'ORBIT');
    assert.ok(framing.distance > framing.radius * 1.5, 'initial camera must stay outside the composition');
    assert.ok(framing.targetOffset < 0.01, 'direct orbit must rotate about the stone group');
    assert.equal(framing.controlsEnabled, true);
    assertNoErrors(errors);
  } finally {
    await context.close();
  }
});
