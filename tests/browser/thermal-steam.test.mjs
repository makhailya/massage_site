/** SPA-007: thermal atmosphere, real pointer arbitration, lifecycle and quality. */
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { assertNoErrors, buildPreview, getState, labUrl, launchChromium, newInstrumentedContext, startStaticServer, waitForScene } from './helpers.mjs';
let built,server,browser;
before(async()=>{built=buildPreview('thermal-steam');server=await startStaticServer(built.root);({browser}=await launchChromium());});
after(async()=>{await browser?.close();await server?.close();if(built)fs.rmSync(built.parent,{recursive:true,force:true});});
async function withScene(query,fn,options={}){
  const {context,page,errors}=await newInstrumentedContext(browser,options);
  try{await page.goto(labUrl(server,query));assert.equal((await waitForScene(page)).status,'ready');await fn(page);assertNoErrors(errors);}
  finally{await context.close();}
}
const diag=async page=>(await getState(page)).world.steamDiagnostics;
test('three independent spatial layers, finite uniforms, ambient advances independently of intensity',async()=>{
  await withScene('quality=HIGH&steamPreset=NATURAL&clean=1',async page=>{
    const a=await diag(page);
    assert.deepEqual(a.layers,{stone:true,water:true,haze:true});
    assert.ok(a.sources>=2 && a.triangles>0);
    assert.equal(a.uniformsFinite,true);
    assert.equal(a.noiseTextures,1);
    assert.equal(a.renderTargets,0);
    await page.waitForFunction(t=>window.__sceneLab.getState().world.steamDiagnostics.time>t+.2,a.time);
    await page.evaluate(()=>window.__sceneLab.boot.applySteam({waterDensity:0,hazeDensity:0}));
    assert.deepEqual((await diag(page)).layers,{stone:true,water:false,haze:false});
    await page.evaluate(()=>window.__sceneLab.boot.setSteamProgress(0));
    const off=await diag(page);
    assert.deepEqual(off.layers,{stone:false,water:false,haze:false});
    await page.waitForFunction(t=>window.__sceneLab.getState().world.steamDiagnostics.time>t+.1,off.time);
    await page.evaluate(()=>window.__sceneLab.boot.setSteamProgress(1));
    assert.equal((await diag(page)).layers.stone,true);
    await page.evaluate(()=>window.__sceneLab.boot.setPaused(true));
    const pause=await diag(page);
    await page.waitForTimeout(300);
    await page.evaluate(()=>window.__sceneLab.boot.requestRender());
    assert.equal((await diag(page)).time,pause.time);
    assert.equal((await diag(page)).phase,pause.phase);
    await page.evaluate(()=>window.__sceneLab.boot.setPaused(false));
    await page.waitForFunction(t=>window.__sceneLab.getState().world.steamDiagnostics.time>t,pause.time);
  });
});

test('URL atmosphere preset, layer chooser, validation and JSON/STATIC recreation',async()=>{
  await withScene('quality=HIGH&steamPreset=THERMAL',async page=>{
    assert.equal(await page.locator('#steam-preset').inputValue(),'THERMAL');
    let start=await getState(page);
    assert.ok(start.steam.waterDensity>1);
    await page.selectOption('#steam-preset','SOFT');
    const soft=(await getState(page)).steam;
    assert.ok(soft.stoneDensity<1);
    await page.selectOption('#steam-mode','water');
    assert.deepEqual((await diag(page)).layers,{stone:false,water:true,haze:false});
    await page.selectOption('#steam-mode','off');
    assert.equal((await getState(page)).steam.enabled,false);
    await page.selectOption('#steam-preset','CINEMATIC');
    const preset=await page.evaluate(()=>window.__sceneLab.getPreset());
    await page.evaluate(()=>window.__sceneLab.boot.applySteam({stoneDensity:99,waterDensity:-4,progress:99,enabled:'no',steamQuality:'invalid',warmth:NaN}));
    const checked=(await getState(page)).steam;
    assert.equal(checked.stoneDensity,2);assert.equal(checked.waterDensity,0);
    assert.equal(checked.progress,1);assert.equal(checked.enabled,true);assert.equal(checked.steamQuality,'AUTO');
    await page.evaluate(p=>window.__sceneLab.applyPreset(p),preset);
    assert.deepEqual((await getState(page)).steam,preset.steam);
    await page.selectOption('#quality','STATIC');
    await page.waitForFunction(()=>window.__sceneLab.getState().status==='static');
    assert.equal(await page.locator('canvas').count(),0);
    await page.selectOption('#quality','HIGH');assert.equal((await waitForScene(page)).status,'ready');
    assert.deepEqual((await getState(page)).steam,preset.steam);
  });
});

test('quality caps, one shared noise texture, stable GPU resources after tier changes',async()=>{
  await withScene('quality=ULTRA&clean=1',async page=>{
    const result=await page.evaluate(()=>{
      const a=window.__sceneLab.boot.app;a.setPaused(true);
      const diagnostics=[],cycles=[];
      for(let i=0;i<5;i++){
        for(const tier of ['LOW','MEDIUM','HIGH','ULTRA']){
          a.setManualTier(tier);a.applySteam({steamQuality:'AUTO',enabled:true});
          const d=a.getSnapshot().world.steamDiagnostics;
          diagnostics.push({tier,d});
        }
        a.applySteam({enabled:false});a.applySteam({enabled:true});a.requestRender();
        cycles.push({...a.host.renderer.info.memory});
      }
      a.setManualTier('LOW');a.applySteam({steamQuality:'HIGH'});
      const capped=a.getSnapshot().world.steamDiagnostics;
      return {diagnostics,cycles,capped,contexts:window.__qa.activeContexts(),raf:window.__qa.raf.maxPending};
    });
    for(const {tier,d} of result.diagnostics){assert.equal(d.quality,tier);assert.equal(d.layers.stone,true);assert.equal(d.noiseTextures,1);assert.equal(d.renderTargets,0);assert.ok(d.uniformsFinite);}
    for(const m of result.cycles.slice(1))assert.deepEqual(m,result.cycles[0]);
    assert.equal(result.capped.quality,'LOW');
    assert.equal(result.contexts,1);assert.ok(result.raf<=1);
  });
});

test('real steam pointer consumes event before water, clean tap, bounded events and expiry',async()=>{
  await withScene('quality=HIGH&camera=STEAM&clean=1',async page=>{
    const state=()=>getState(page);
    await page.evaluate(()=>window.__sceneLab.boot.app.world.setMotionEnabled(false));
    await page.waitForFunction(()=>Boolean(window.__sceneLab.getState().world.steamDiagnostics.interactionPoint),null,{timeout:5000});
    const point=await page.evaluate(()=>window.__sceneLab.getState().world.steamDiagnostics.interactionPoint);
    assert.ok(point,'projected plume point must be on-screen');
    const first=await state();
    // A real click at the diagnosed visible point, not just invoking the controller.
    await page.mouse.click(point.x,point.y);
    const second=await state();
    assert.ok(second.world.steamDiagnostics.eventCount>first.world.steamDiagnostics.eventCount);
    assert.equal(second.world.waterDiagnostics.rippleEvents,first.world.waterDiagnostics.rippleEvents);
    const after=await page.evaluate(()=>{
      const a=window.__sceneLab.boot.app;
      for(let i=0;i<14;i++)a.testSteamInteraction();
      return a.getSnapshot().world.steamDiagnostics;
    });
    assert.ok(after.activeEvents<=after.eventCapacity && after.activeEvents>0);
    await page.evaluate(()=>window.__sceneLab.boot.app.setPaused(true));
    assert.equal(await page.evaluate(()=>window.__sceneLab.boot.testSteamInteraction()),false);
    await page.evaluate(()=>window.__sceneLab.boot.app.setPaused(false));
    await page.waitForFunction(()=>window.__sceneLab.getState().world.steamDiagnostics.activeEvents===0,null,{timeout:15000});
    const before=(await diag(page)).eventCount;
    await page.evaluate(()=>window.__sceneLab.boot.applySteam({interactionStrength:0}));
    assert.equal(await page.evaluate(()=>window.__sceneLab.boot.testSteamInteraction()),false);
    assert.equal((await diag(page)).eventCount,before);
  });
});

test('steam context restore and hidden/visible time freeze without new targets',async()=>{
  await withScene('quality=HIGH&clean=1',async page=>{
    await page.evaluate(()=>window.__sceneLab.boot.app.setVisible(false));
    const stopped=await diag(page);
    await page.waitForTimeout(250);assert.equal((await diag(page)).time,stopped.time);
    await page.evaluate(()=>window.__sceneLab.boot.app.setVisible(true));
    await page.waitForFunction(t=>window.__sceneLab.getState().world.steamDiagnostics.time>t,stopped.time);
    const before=await page.evaluate(()=>{
      const a=window.__sceneLab.boot.app;a.setPaused(true);
      window.__steamLost=a.host.renderer.getContext().getExtension('WEBGL_lose_context');
      const d=a.getSnapshot().world.steamDiagnostics;window.__steamLost.loseContext();return d;
    });
    await page.waitForFunction(()=>window.__sceneLab.getState().contextLost);
    await page.waitForTimeout(100);
    await page.evaluate(()=>window.__steamLost.restoreContext());
    await page.waitForFunction(()=>!window.__sceneLab.getState().contextLost && window.__sceneLab.getState().status==='ready',null,{timeout:15000});
    const after=await diag(page);
    assert.equal(after.time,before.time);assert.equal(after.renderTargets,0);assert.equal(after.noiseTextures,1);
    assert.ok(after.uniformsFinite);
    assert.equal(await page.evaluate(()=>window.__qa.activeContexts()),1);
  });
});


test('mobile conscious touch hits steam without stealing scroll or water events',async()=>{
  await withScene('quality=HIGH&camera=MOBILE&clean=1',async page=>{
    await page.waitForFunction(()=>Boolean(window.__sceneLab.getState().world.steamDiagnostics.interactionPoint),null,{timeout:6000});
    const p=await page.evaluate(()=>window.__sceneLab.getState().world.steamDiagnostics.interactionPoint);
    const before=await getState(page);
    await page.touchscreen.tap(p.x,p.y);
    const after=await getState(page);
    assert.ok(after.world.steamDiagnostics.eventCount>before.world.steamDiagnostics.eventCount);
    assert.equal(after.world.waterDiagnostics.rippleEvents,before.world.waterDiagnostics.rippleEvents);
    assert.equal(await page.locator('canvas').evaluate(el=>el.style.touchAction),'pan-y pinch-zoom');
    const beforeDrag=after.world.steamDiagnostics.eventCount;
    const c=page.locator('canvas');
    const event=async(type,x,y)=>c.dispatchEvent(type,{pointerType:'touch',pointerId:5,isPrimary:true,clientX:x,clientY:y,button:0});
    await event('pointerdown',p.x,p.y);await event('pointermove',p.x,p.y+35);await event('pointerup',p.x,p.y+35);
    assert.equal((await diag(page)).eventCount,beforeDrag);
  },{viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true});
});
