/** SPA-005/006: living flame, water, one frame loop and resource ownership. */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { assertNoErrors, buildPreview, getState, labUrl, launchChromium,
  newInstrumentedContext, startStaticServer, waitForScene } from './helpers.mjs';

let built, server, browser;
before(async () => {
  built = buildPreview('living-ritual');
  server = await startStaticServer(built.root);
  ({ browser } = await launchChromium());
});
after(async () => {
  await browser?.close();
  await server?.close();
  if (built) fs.rmSync(built.parent, { recursive: true, force: true });
});

async function withScene(query, fn, options = {}) {
  const { context, page, errors } = await newInstrumentedContext(browser, options);
  try {
    await page.goto(labUrl(server, query));
    assert.equal((await waitForScene(page)).status, 'ready');
    await fn(page);
    assertNoErrors(errors);
  } finally { await context.close(); }
}

test('live flame state drives wax, light and water; pause freezes, resume advances', async () => {
  await withScene('quality=HIGH&clean=1', async page => {
    const initial = (await getState(page)).world;
    await page.waitForFunction(t => window.__sceneLab.getState().world.flameState.time > t + .25, initial.flameState.time);
    const live = (await getState(page)).world;
    assert.notEqual(live.flameState.intensity, initial.flameState.intensity);
    assert.ok(live.candleDiagnostics.lightIntensity > 0);
    assert.ok(live.candleDiagnostics.waxEmission > 0);
    for (const [k,v] of Object.entries(live.flameState)) {
      if (typeof v === 'number') assert.ok(Number.isFinite(v), k);
      if (Array.isArray(v)) assert.ok(v.every(Number.isFinite), k);
    }
    await page.evaluate(() => window.__sceneLab.boot.setPaused(true));
    const a = (await getState(page)).world;
    await page.waitForTimeout(300);
    await page.evaluate(() => window.__sceneLab.boot.requestRender());
    const b = (await getState(page)).world;
    assert.deepEqual(b.flameState, a.flameState);
    assert.equal(b.waterDiagnostics.time, a.waterDiagnostics.time);
    assert.equal((await getState(page)).loop.running, false);
    await page.evaluate(() => window.__sceneLab.boot.setPaused(false));
    await page.waitForFunction(t => window.__sceneLab.getState().world.flameState.time > t, b.flameState.time);
    const reentrant = await page.evaluate(() => new Promise(resolve => {
      const app=window.__sceneLab.boot.app;
      const off=app.addFrameTask(frame=>{
        off();
        const accepted=app.testRipple();
        resolve({accepted, frame:frame.frame, after:app.loop.frame});
      });
    }));
    assert.equal(reentrant.accepted,true);
    assert.equal(reentrant.after,reentrant.frame,'ripple during frame must not trigger renderOnce recursively');
    const result = await page.evaluate(() => {
      const app = window.__sceneLab.boot.app;
      app.applyCandle({lightIntensity:0, flameIntensity:0});
      const w = app.getSnapshot().world;
      return [w.flameState.intensity, w.candleDiagnostics.lightIntensity, w.candleDiagnostics.waxEmission];
    });
    assert.deepEqual(result, [0,0,0]);
    const bad = await page.evaluate(() => {
      const bad=[]; const app=window.__sceneLab.boot.app;
      const finite=v=>typeof v==='number'?Number.isFinite(v):Array.isArray(v)?v.every(finite):v?.isVector2||v?.isVector3||v?.isVector4||v?.isMatrix4?v.toArray().every(finite):true;
      app.scene.traverse(obj => {
        for(const [key,uniform] of Object.entries(obj.material?.uniforms || {})) {
          if(!finite(uniform.value)) bad.push([obj.name,key]);
        }
      });
      return bad;
    });
    assert.deepEqual(bad, []);
    const support=await page.evaluate(async ()=>{
      const THREE=await import('/massage_site/js/vendor/three/three.module.js');
      const app=window.__sceneLab.boot.app, world=app.world;
      const results=[];
      const ray=new THREE.Raycaster(),down=new THREE.Vector3(0,-1,0);
      app.setPaused(true);
      for(const composition of ['zen-stack','natural-spa','editorial-hero']){
        app.setComposition(composition,{immediate:true});
        const candle=world.candle.group, body=world.candle.body;
        body.geometry.computeBoundingBox();
        const radius=Math.min(body.geometry.boundingBox.max.x,body.geometry.boundingBox.max.z)*candle.scale.x*.99;
        const gaps=[];
        for(let i=0;i<32;i++){
          const ang=i*Math.PI*2/32;
          ray.set(new THREE.Vector3(candle.position.x+radius*Math.cos(ang),.10,candle.position.z+radius*Math.sin(ang)),down);
          const hit=ray.intersectObject(world.slate.children[0],false)[0];
          if(hit)gaps.push(Math.abs(hit.point.y-candle.position.y));
        }
        let finite=true;
        candle.traverse(obj=>{if(obj.geometry)finite&&=obj.geometry.attributes.position.array.every(Number.isFinite);});
        results.push({composition,hits:gaps.length,maxGap:Math.max(...gaps),finite});
      }
      app.setComposition('zen-stack',{immediate:true});
      app.setPaused(false);
      return results;
    });
    for(const result of support){
      assert.equal(result.hits,32,result.composition);
      assert.ok(result.maxGap<.05,JSON.stringify(result));
      assert.ok(result.finite,result.composition);
    }
    await page.evaluate(()=>window.__sceneLab.boot.app.setVisible(false));
    const stopped = (await getState(page)).world;
    await page.waitForTimeout(300);
    assert.equal((await getState(page)).world.waterDiagnostics.time,stopped.waterDiagnostics.time);
    await page.evaluate(()=>window.__sceneLab.boot.app.setVisible(true));
    await page.waitForFunction(t=>window.__sceneLab.getState().world.waterDiagnostics.time>t,stopped.waterDiagnostics.time);
  });
});

test('effect controls, URL, clean modes, preset validation and static recreation', async () => {
  await withScene('quality=HIGH&candle=0&water=1&waveAmplitude=1.5&reflectionQuality=ANALYTIC', async page => {
    let snap = await getState(page);
    assert.equal(snap.candle.enabled,false);
    assert.equal(snap.water.waveAmplitude,1.5);
    assert.equal(snap.world.waterDiagnostics.reflectionMode,'ANALYTIC');
    await page.selectOption('#effects-mode','none');
    snap = await getState(page);
    assert.equal(snap.candle.enabled,false);
    assert.equal(snap.water.enabled,false);
    await page.selectOption('#effects-mode','both');
    snap = await getState(page);
    assert.equal(snap.candle.enabled,true);
    assert.equal(snap.water.enabled,true);
    const preset = await page.evaluate(() => window.__sceneLab.getPreset());
    await page.evaluate(() => window.__sceneLab.applyPreset({candle:{flameIntensity:999, flickerStrength:NaN,enabled:'no'},water:{waveSpeed:-3,reflectionQuality:'invalid'}}));
    snap = await getState(page);
    assert.equal(snap.candle.flameIntensity,2);
    assert.equal(snap.candle.flickerStrength,1);
    assert.equal(snap.candle.enabled,true);
    assert.equal(snap.water.waveSpeed,0);
    assert.equal(snap.water.reflectionQuality,'ANALYTIC');
    assert.equal(await page.evaluate(p=>window.__sceneLab.applyPreset(p),preset),true);
    assert.deepEqual((await getState(page)).water,preset.water);
    const frequency=await page.evaluate(preset=>{
      const app=window.__sceneLab.boot.app;
      app.applyWater({rippleFrequency:1.75});
      const value=app.world.water.mesh.material.uniforms.uRingFrequency.value;
      app.applyWater({rippleFrequency:0});
      const disabled=app.testRipple();
      app.applyPreset(preset);
      return {value,disabled};
    },preset);
    assert.equal(frequency.value,1.75);
    assert.equal(frequency.disabled,false);
    await page.selectOption('#quality','STATIC');
    await page.waitForFunction(()=>window.__sceneLab.getState().status==='static');
    assert.equal(await page.locator('canvas').count(),0);
    await page.selectOption('#quality','HIGH');
    assert.equal((await waitForScene(page)).status,'ready');
    snap = await getState(page);
    assert.deepEqual(snap.water,preset.water);
    assert.deepEqual(snap.candle,preset.candle);
    assert.equal(await page.locator('canvas').count(),1);
  });
});

test('reflection target lifecycle, quality changes, bounded ripple pool and one WebGL context', async () => {
  await withScene('quality=ULTRA&clean=1', async page => {
    const sizes = await page.evaluate(async () => {
      const app=window.__sceneLab.boot.app;
      app.setPaused(true);
      const state=()=>app.getSnapshot().world.waterDiagnostics;
      const before=state(), sizes=[], memoryByCycle=[];
      for(let i=0;i<5;i++){
        for(const tier of ['LOW','MEDIUM','HIGH','ULTRA']){
          app.setManualTier(tier);
          const d=state(); sizes.push([tier,d.reflectionSize,d.reflectionMode,d.reflectionTargets]);
        }
        app.applyWater({enabled:false});
        sizes.push(['OFF',state().reflectionSize,state().reflectionMode,state().reflectionTargets]);
        app.applyWater({enabled:true});
        app.requestRender();
        memoryByCycle.push({...app.host.renderer.info.memory});
      }
      const after=state();
      app.setPaused(false);
      for(let i=0;i<20;i++) app.testRipple();
      const ripples=state();
      return {sizes,before,after,memoryByCycle,ripples,contexts:window.__qa.activeContexts(),raf:window.__qa.raf.maxPending};
    });
    for(const [tier,size,mode,targets] of sizes.sizes) {
      if(['LOW','MEDIUM','OFF'].includes(tier)) assert.equal(size,0);
      else assert.ok(size>0);
      assert.equal(targets,size>0?1:0);
      assert.equal(mode,tier==='OFF'?'OFF':size>0?'PLANAR':'ANALYTIC');
    }
    assert.ok(sizes.sizes.find(x=>x[0]==='ULTRA')[1]>sizes.sizes.find(x=>x[0]==='HIGH')[1]);
    // First cycle uploads meshes initially outside the frustum; after that no accumulation.
    for (const memory of sizes.memoryByCycle.slice(1)) assert.deepEqual(memory,sizes.memoryByCycle[0]);
    assert.equal(sizes.ripples.activeRipples,sizes.ripples.rippleCapacity);
    assert.equal(sizes.contexts,1);
    assert.ok(sizes.raf<=1);
    await page.waitForFunction(()=>window.__sceneLab.getState().world.waterDiagnostics.activeRipples===0,null,{timeout:15000});
  });
});

test('actual pointer input accepts water, rejects stone and candle; touch drag/cancel does not ripple', async () => {
  await withScene('quality=HIGH&camera=CINEMATIC&clean=1', async page => {
    const touchAction=await page.locator('canvas').evaluate(canvas=>canvas.style.touchAction);
    await page.evaluate(()=> {
      const app=window.__sceneLab.boot.app;
      app.world.setMotionEnabled(false);
      app.setCameraMode('CINEMATIC',{immediate:true});
      app.camera.updateMatrixWorld(true);
      app.world.root.updateMatrixWorld(true);
    });
    const positions=await page.evaluate(async ()=>{
      const THREE=await import('/massage_site/js/vendor/three/three.module.js');
      const a=window.__sceneLab.boot.app,rect=a.domElement.getBoundingClientRect();
      const pt=(v)=>{v.project(a.camera);return [(v.x+1)*rect.width/2+rect.left,(1-v.y)*rect.height/2+rect.top];};
      const stone=a.world.stones.stones[0],p=stone.geometry.boundingBox.getCenter(stone.position.clone()).applyMatrix4(stone.matrixWorld);
      const candle=a.world.candle.group.position.clone();candle.y+=.55;
      const water=[rect.left + rect.width * .13, rect.top + rect.height * .80];
      // Find a ray into the underlying plane beyond the shader's opaque footprint.
      const ray=new THREE.Raycaster(), plane=new THREE.Plane(new THREE.Vector3(0,1,0),-a.getSnapshot().world.waterDiagnostics.waterY);
      let invisible=null;
      for(let y=.12;y<.60&&!invisible;y+=.015)for(const x of [.1,.18,.26,.34]){
        ray.setFromCamera(new THREE.Vector2(x*2-1,1-y*2),a.camera);
        const hit=ray.ray.intersectPlane(plane,new THREE.Vector3());
        if(hit && Math.hypot(hit.x-.3,hit.z)>11.0 && Math.hypot(hit.x,hit.z)<19.0) {
          invisible=[rect.left+x*rect.width,rect.top+y*rect.height];break;
        }
      }
      return {stone:pt(p),candle:pt(candle),water,invisible};
    });
    assert.equal(touchAction,'pan-y pinch-zoom');
    const event=async (type,xy,extra={})=>page.locator('canvas').dispatchEvent(type,{clientX:xy[0],clientY:xy[1],pointerId:1,pointerType:'touch',isPrimary:true,button:0,...extra});
    const events=async()=> (await getState(page)).world.waterDiagnostics.rippleEvents;
    const before=await events();
    await event('pointerdown',positions.water);await event('pointerup',positions.water);
    assert.equal(await events(),before+1, 'visible water tap');
    await event('pointerdown',positions.stone);await event('pointerup',positions.stone);
    assert.equal(await events(),before+1,'stone must block touch');
    await event('pointerdown',positions.candle);await event('pointerup',positions.candle);
    assert.equal(await events(),before+1,'candle must block touch');
    assert.ok(positions.invisible,'test needs a ray into fully faded backing plane');
    await event('pointerdown',positions.invisible);await event('pointerup',positions.invisible);
    assert.equal(await events(),before+1,'invisible backing plane must not receive touches');
    await event('pointerdown',positions.water);await event('pointermove',[positions.water[0]+30,positions.water[1]+35]);await event('pointerup',positions.water);
    await event('pointerdown',positions.water);await event('pointercancel',positions.water);await event('pointerup',positions.water);
    assert.equal(await events(),before+1);
    await event('pointerdown',positions.water,{pointerType:'mouse'});
    assert.equal(await events(),before+2);
  },{hasTouch:true});
});

test('context restore recreates reflection contents without a second context or advancing paused time', async () => {
  await withScene('quality=HIGH&clean=1', async page=>{
    const before=await page.evaluate(()=>{
      const app=window.__sceneLab.boot.app;
      app.setPaused(true);
      const gl=app.host.renderer.getContext(), ext=gl.getExtension('WEBGL_lose_context');
      window.__ritualLose=ext;
      const w=app.getSnapshot().world;
      ext.loseContext();
      return w;
    });
    await page.waitForFunction(()=>window.__sceneLab.getState().contextLost);
    await page.waitForTimeout(100);
    await page.evaluate(()=>window.__ritualLose.restoreContext());
    await page.waitForFunction(()=>!window.__sceneLab.getState().contextLost && window.__sceneLab.getState().status==='ready',null,{timeout:15000});
    const after=await getState(page);
    assert.equal(after.world.flameState.time,before.flameState.time);
    assert.equal(after.world.waterDiagnostics.time,before.waterDiagnostics.time);
    assert.equal(after.world.waterDiagnostics.reflectionTargets,1);
    assert.ok(after.world.waterDiagnostics.reflectionPasses>before.waterDiagnostics.reflectionPasses);
    assert.equal(await page.evaluate(()=>window.__qa.activeContexts()),1);
    assert.equal(after.loop.running,false);
  });
});
