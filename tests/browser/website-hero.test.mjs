/** SPA-008..011: actual production artifact, native scroll, lifecycle and HTML controls. */
import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {webkit} from 'playwright';
import {buildProduction,startStaticServer,launchChromium,newInstrumentedContext,assertNoErrors} from './helpers.mjs';
let built,server,browser;
before(async()=>{built=buildProduction('hero-website');server=await startStaticServer(built.root);({browser}=await launchChromium());});
after(async()=>{await browser?.close();await server?.close();if(built)fs.rmSync(built.parent,{recursive:true,force:true});});
const mod='/massage_site/js/hero-motion.js';
async function state(page){return page.evaluate(async path=>(await import(path)).readHeroState(),mod);}
async function ready(page){await page.waitForFunction(()=>document.querySelector('.hero')?.dataset.heroState==='ready',null,{timeout:25000});}
async function withPage(query,fn,options={}) {
  const {context,page,errors,requests}=await newInstrumentedContext(browser,options);
  try{await context.addInitScript(()=>{window.__layoutShift=0;try{new PerformanceObserver(list=>{for(const entry of list.getEntries())if(!entry.hadRecentInput)window.__layoutShift+=entry.value;}).observe({type:'layout-shift',buffered:true});}catch{}});await page.goto(server.url(query));await fn(page,requests,errors);assertNoErrors(errors);}
  finally{await context.close();}
}
async function scrollToProgress(page,p){
  await page.evaluate(p=>{const h=document.querySelector('.hero').getBoundingClientRect(),s=document.querySelector('#services').getBoundingClientRect();const span=s.top-h.top;window.scrollTo({top:window.scrollY+h.top+span*p,behavior:'instant'});},p);
  await page.waitForFunction(async({p,path})=>Math.abs((await import(path)).readHeroState().progress-p)<.015,{p,path:mod},{timeout:8000});
}
test('production Hero is HTML-first, lazy real WebGL, one canvas, no double steam, stable CLS',async()=>{
  await withPage('',async(page,requests)=>{
    await ready(page);
    const s=await state(page);
    assert.equal(s.scene.status,'ready');
    assert.equal(await page.locator('.hero canvas').count(),1);
    assert.equal(await page.locator('canvas.steam').count(),0);
    assert.ok(await page.locator('h1').isVisible());
    assert.match(await page.locator('.hero .button--amber').getAttribute('href'),/^https:\/\/max\.ru\//);
    assert.equal(await page.locator('.hero__scene canvas').evaluate(el=>getComputedStyle(el).pointerEvents),'none');
    assert.equal(await page.locator('.hero').evaluate(el=>el.classList.contains('hero--webgl-ready')),true);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    assert.ok(await page.evaluate(()=>window.__layoutShift)<.025);
    assert.equal(requests.some(r=>r.includes('massage-intro.mp4')),false);
  });
});

test('native scroll is reversible across 10 cycles; ambient phase never reverses and invisible loop stops',async()=>{
  await withPage('',async page=>{
    await ready(page);
    await scrollToProgress(page,.5);
    await page.waitForTimeout(150);
    const first=await state(page);
    const pose=first.scene.world.camera.position;
    for(let i=0;i<10;i++){
      await scrollToProgress(page,1);
      await page.waitForFunction(async path=>(await import(path)).readHeroState().scene?.loop?.running===false,mod,{timeout:8000});
      await scrollToProgress(page,0);
      await page.waitForFunction(async path=>(await import(path)).readHeroState().scene?.loop?.running===true,mod,{timeout:8000});
    }
    await scrollToProgress(page,.5);await page.waitForTimeout(150);
    const last=await state(page);
    for(let i=0;i<3;i++)assert.ok(Math.abs(last.scene.world.camera.position[i]-pose[i])<.08,JSON.stringify({pose,actual:last.scene.world.camera.position}));
    assert.ok(last.scene.world.flameState.time>=first.scene.world.flameState.time);
    assert.ok(last.scene.world.steamDiagnostics.time>=first.scene.world.steamDiagnostics.time);
    assert.equal(await page.locator('.hero canvas').count(),1);
    assert.equal(await page.evaluate(()=>window.__qa.activeContexts()),1);
  });
});

test('manual pause, video dialog, WebGL context restoration and real external link remain usable',async()=>{
  await withPage('',async page=>{
    await ready(page);
    await page.locator('.steam-toggle').click();
    let a=await state(page);assert.equal(a.paused,true);
    await page.waitForTimeout(200);
    let b=await state(page);assert.equal(a.scene.world.flameState.time,b.scene.world.flameState.time);
    await page.locator('.steam-toggle').click();await page.waitForFunction(async path=>(await import(path)).readHeroState().scene.loop.running,mod);
    await page.locator('.hero-film').click();
    assert.equal(await page.locator('.film-dialog').evaluate(el=>el.open),true);
    assert.equal((await state(page)).scene.suspended,true);
    await page.keyboard.press('Escape');
    await page.waitForFunction(async path=>!(await import(path)).readHeroState().scene.suspended,mod);
    const max=await page.locator('.hero .button--amber').getAttribute('href');assert.ok(max.startsWith('https://max.ru/u/'));
    await page.evaluate(async path=>{const a=(await import(path)).getHeroApp();window.__heroLose=a.host.renderer.getContext().getExtension('WEBGL_lose_context');window.__heroLose.loseContext();},mod);
    await page.waitForFunction(()=>!document.querySelector('.hero').classList.contains('hero--webgl-ready'));
    await page.waitForTimeout(150);
    await page.evaluate(()=>window.__heroLose.restoreContext());
    await ready(page);
    assert.equal(await page.locator('.hero canvas').count(),1);
  });
});

test('static, reduced motion, disabled WebGL and direct anchor do not automatically load heavy runtime',async()=>{
  for(const [query,options,setup] of [
    ['?static=1',{},null],['',{reducedMotion:'reduce'},null],['',{},()=>{Object.defineProperty(navigator,'connection',{value:{saveData:true,addEventListener(){},removeEventListener(){}}});}],['',{},()=>{const old=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(type,...args){if(type==='webgl2')return null;return old.call(this,type,...args);};}],['#reviews',{},null]
  ]){
    const {context,page,requests,errors}=await newInstrumentedContext(browser,options);
    try{
      if(setup)await context.addInitScript(setup);
      await page.goto(server.url(query));await page.waitForTimeout(2400);
      assert.equal(await page.locator('.hero canvas').count(),0,query);
      assert.equal(requests.some(r=>String(r.url??r).includes('/js/vendor/three/three.module.js')),false);
      assert.ok(await page.locator('.hero h1').count());
      if(query==='#reviews'){
        await page.evaluate(()=>scrollTo({top:0,behavior:'instant'}));await ready(page);
      }
      assertNoErrors(errors);
    }finally{await context.close();}
  }
});

test('all requested viewport dimensions preserve UI and no horizontal overflow',async()=>{
  for(const [w,h] of [[320,568],[375,667],[390,844],[430,932],[768,1024],[1024,768],[1280,800],[1440,900],[1920,1080]]){
    await withPage('',async page=>{
      await ready(page);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,w);
      const box=await page.locator('.hero .button--amber').boundingBox();assert.ok(box.width>0&&box.x>=0&&box.x+box.width<=w+1,w);
      const hit=await page.locator('.hero .button--amber').evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));});
      assert.ok(hit,JSON.stringify({w,h,box}));
    },{viewport:{width:w,height:h},isMobile:w<600,hasTouch:w<600});
  }
});

test('WebKit production and no-JavaScript poster fallback preserve visible Russian HTML',async()=>{
  const wk=await webkit.launch({headless:true});
  try{
    for(const viewport of [{width:1280,height:800},{width:390,height:844}]){
      const ctx=await wk.newContext({viewport});const p=await ctx.newPage();const errors=[];p.on('pageerror',e=>errors.push(e.message));
      await p.goto(server.url(''));await p.waitForTimeout(2500);
      assert.ok(await p.locator('h1').isVisible());assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);assert.deepEqual(errors,[]);
      console.log('WebKit',viewport,await p.locator('.hero').getAttribute('data-hero-state'));
      await ctx.close();
    }
  }finally{await wk.close();}
  const ctx=await browser.newContext({javaScriptEnabled:false,viewport:{width:390,height:844}});
  try{const p=await ctx.newPage();await p.goto(server.url(''));assert.ok(await p.locator('.hero h1').isVisible());assert.equal(await p.locator('.hero canvas').count(),0);assert.ok(await p.locator('.hero__image img').isVisible());}
  finally{await ctx.close();}
});


test('real pointer parallax and mobile steam tap; mobile navigation, reviews and certificate preserved',async()=>{
  await withPage('',async page=>{
    await ready(page);
    const before=(await state(page)).scene.world.camera.position;
    await page.mouse.move(1100,650);
    await page.waitForTimeout(500);
    const moved=(await state(page)).scene.world.camera.position;
    assert.ok(Math.hypot(...moved.map((x,i)=>x-before[i]))>.01);
    const point=await page.evaluate(async path=>(await import(path)).readHeroState().scene.world.steamDiagnostics.interactionPoint,mod);
    if(point){
      const initial=(await state(page)).scene.world.steamDiagnostics.eventCount;
      await page.mouse.click(point.x,point.y);
      assert.ok((await state(page)).scene.world.steamDiagnostics.eventCount>initial);
    }
    await page.locator('.nav-book').hover();await page.waitForTimeout(1200);
    const final=(await state(page)).scene.world.camera.position;
    const base=await page.evaluate(async path=>(await import(path)).getHeroApp().world.cameraRig.getBasePose().position,mod);
    assert.ok(Math.hypot(...final.map((x,i)=>x-base[i]))<.15);
  },{viewport:{width:1280,height:800}});
  await withPage('',async page=>{
    await ready(page);
    await page.waitForFunction(async path=>Boolean((await import(path)).readHeroState().scene?.world?.steamDiagnostics?.interactionPoint),mod,{timeout:6000});
    const p=(await state(page)).scene.world.steamDiagnostics.interactionPoint;
    const before=(await state(page)).scene.world.steamDiagnostics.eventCount;
    await page.touchscreen.tap(p.x,p.y);
    assert.ok((await state(page)).scene.world.steamDiagnostics.eventCount>before);
    await page.locator('.menu-toggle').click();
    assert.equal(await page.locator('.menu-toggle').getAttribute('aria-expanded'),'true');
    await page.locator('.site-nav a[href="#reviews"]').click();
    await page.waitForTimeout(450);
    assert.equal(await page.locator('.menu-toggle').getAttribute('aria-expanded'),'false');
    await page.locator('.review-scan').first().click();
    assert.equal(await page.locator('dialog[aria-labelledby=review-dialog-title]').evaluate(el=>el.open),true);
    await page.keyboard.press('Escape');
    assert.match(await page.locator('#gift a[href^="https://max.ru"]').getAttribute('href'),/^https:\/\/max\.ru\//);
  },{viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2});
});

test('failed module import and shader compilation recover the visible poster, not a black canvas',async()=>{
  for(const kind of ['import','baked-layout','shader']){
    const {context,page}=await newInstrumentedContext(browser);
    try{
      if(kind==='import')await page.route('**/js/scene/app.js',route=>route.abort());
      else if(kind==='baked-layout')await page.route('**/js/scene/world/stone-layouts.baked.js',route=>route.abort());
      else await page.route('**/js/scene/shaders/steam.js',async route=>{
        const body=fs.readFileSync(built.root+'/js/scene/shaders/steam.js','utf8').replace('void main(){','void main(){INVALID_SHADER_FOR_QA;');
        await route.fulfill({contentType:'text/javascript',body});
      });
      await page.goto(server.url(''));
      await page.waitForFunction(()=>document.querySelector('.hero').dataset.heroState==='error',null,{timeout:20000});
      assert.equal(await page.locator('.hero').evaluate(el=>el.classList.contains('hero--webgl-ready')),false);
      assert.ok(await page.locator('.hero__image img').isVisible());
      assert.ok(await page.locator('.hero .button--amber').isVisible());
    }finally{await context.close();}
  }
});

test('reduced motion during shader precompile cancels pending initialization without an error',async()=>{
  const {context,page,errors}=await newInstrumentedContext(browser);
  try{
    await page.route('**/js/scene/app.js',async route=>{
      const body=fs.readFileSync(built.root+'/js/scene/app.js','utf8').replace('return Promise.race([host.renderer.compileAsync(scene, camera), deadline])','return Promise.race([new Promise(resolve=>setTimeout(resolve,500)).then(()=>host.renderer.compileAsync(scene, camera)), deadline])');
      await route.fulfill({contentType:'text/javascript',body});
    });
    await page.goto(server.url(''));
    await page.waitForFunction(()=>document.querySelector('.hero canvas')&&!document.querySelector('.hero').classList.contains('hero--webgl-ready'));
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.waitForFunction(()=>!document.querySelector('.hero canvas'));
    assert.equal(await page.locator('.hero').getAttribute('data-hero-state'),'poster');
    await page.emulateMedia({reducedMotion:'no-preference'});
    await ready(page);
    assert.equal(await page.locator('.hero canvas').count(),1);
    assertNoErrors(errors);
  }finally{await context.close();}
});

test('website resize, rotation, BFCache events and shutdown preserve position and release GPU',async()=>{
  await withPage('',async page=>{
    await ready(page);
    await scrollToProgress(page,.5);
    await page.waitForTimeout(500); // mobile viewport and any newly visible lazy content settle
    const before=await state(page);
    const initialY=await page.evaluate(()=>scrollY);
    await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));
    await page.waitForFunction(async path=>(await import(path)).readHeroState().scene?.loop?.running===false,mod);
    assert.equal(await page.locator('.hero canvas').count(),1);
    await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
    await page.waitForFunction(async path=>(await import(path)).readHeroState().scene?.loop?.running===true,mod);
    const actual=await state(page);
    const finalY=await page.evaluate(()=>scrollY);
    assert.ok(Math.abs(actual.progress-before.progress)<.015,JSON.stringify({before:before.progress,after:actual.progress,initialY,finalY}));
    await page.setViewportSize({width:844,height:390});
    await page.evaluate(()=>window.dispatchEvent(new Event('orientationchange')));
    await scrollToProgress(page,0);
    await page.waitForTimeout(300);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    assert.equal(await page.locator('.hero canvas').count(),1);
    await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:false})));
    await page.waitForFunction(()=>!document.querySelector('.hero canvas'));
    assert.equal(await page.evaluate(()=>window.__qa.activeContexts()),0);
  },{viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2});
});

test('progressive world initialization releases partial ownership when motion is disabled',async()=>{
  const {context,page,errors}=await newInstrumentedContext(browser);
  try{
    await page.route('**/js/scene/world/hero-scene.js',async route=>{
      const source=fs.readFileSync(built.root+'/js/scene/world/hero-scene.js','utf8');
      const body=source.replace("yield 'lighting';","window.__startupStage='lighting';yield 'lighting';").replace('await yieldTask();','await new Promise(resolve=>setTimeout(resolve,150));await yieldTask();');
      assert.notEqual(body,source);
      await route.fulfill({contentType:'text/javascript',body});
    });
    await page.goto(server.url(''));
    await page.waitForFunction(()=>window.__startupStage==='lighting');
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.waitForFunction(()=>!document.querySelector('.hero canvas'));
    assert.equal(await page.evaluate(()=>window.__qa.activeContexts()),0);
    assert.equal(await page.locator('.hero').getAttribute('data-hero-state'),'poster');
    await page.emulateMedia({reducedMotion:'no-preference'});
    await ready(page);
    assert.equal(await page.locator('.hero canvas').count(),1);
    assert.equal(await page.evaluate(()=>window.__qa.activeContexts()),1);
    assertNoErrors(errors);
  }finally{await context.close();}
});

test('same-tier resize preserves the renderer, shader programs and single canvas',async()=>{
  await withPage('',async page=>{
    await ready(page);
    const get=async()=>page.evaluate(async path=>{
      const a=(await import(path)).getHeroApp();
      return {programs:a.host.renderer.info.programs.map(p=>p.id).sort((a,b)=>a-b),tier:a.getSnapshot().tier,contexts:window.__qa.activeContexts()};
    },mod);
    await page.evaluate(async path=>{const a=(await import(path)).getHeroApp();a.setManualTier(a.getSnapshot().tier);},mod);
    await page.waitForTimeout(300);
    const original=await get();
    for(const viewport of [{width:1440,height:900},{width:1024,height:768},{width:1280,height:800}]){
      await page.setViewportSize(viewport);await page.waitForTimeout(300);
      assert.deepEqual(await get(),original);
      assert.equal(await page.locator('.hero canvas').count(),1);
    }
  });
});
