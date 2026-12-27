/** SPA-018–021: actual Pages packaging, extended responsive matrix and GPU upload fault. */
import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';
import {webkit,firefox} from 'playwright';
import {buildProduction,startStaticServer,launchChromium,REPO_ROOT,newInstrumentedContext,assertNoErrors} from './helpers.mjs';
let built,server,browser;
const mod='/massage_site/js/hero-motion.js';
const sizes=[[320,568],[360,800],[375,667],[390,844],[393,852],[430,932],[768,1024],[1024,768],[1280,800],[1440,900],[1920,1080],[2560,1440]];
const anchors=['services','session','about','gift','reviews','area','contact','help','top'];
before(async()=>{
  built=buildProduction('rc1');
  const actual=path.join(built.parent,'pages');
  execFileSync('python3',[path.join(REPO_ROOT,'scripts/package_site.py'),actual,'--repair-url','https://makhailya.github.io/repair_site/']);
  server=await startStaticServer(actual);({browser}=await launchChromium());
});
after(async()=>{await browser?.close();await server?.close();if(built)fs.rmSync(built.parent,{recursive:true,force:true});});
async function state(page){
  return page.evaluate(async path=>(await import(path)).readHeroState(),mod);
}
async function terminal(page){
  for(let i=0;i<200;i++){
    const s=await state(page);
    if(['ready','static','error'].includes(s.scene?.status))return s;
    await page.waitForTimeout(100);
  }
  assert.fail('scene did not reach a terminal state');
}
test('RC matrix: 12 viewport sizes per available Chromium, WebKit and Firefox',async()=>{
  const engines=[['Chromium',browser],['WebKit',await webkit.launch({headless:true})]];
  // Firefox headless on this Mac failed in RenderCompositorSWGL. Opt in on a host with a working Firefox preflight.
  if(process.env.RC_FIREFOX==='1'){try{engines.push(['Firefox',await firefox.launch({headless:true,timeout:10000})]);}catch(e){console.log('[RC Firefox unavailable]',e.message);}}
  try{
    for(const [name,engine] of engines){
      for(const [width,height] of sizes){
        const mobile=width<=430;
        const opts={viewport:{width,height},hasTouch:mobile,deviceScaleFactor:mobile?2:1};
        if(name!=='Firefox')opts.isMobile=mobile;
        const c=await engine.newContext(opts);const p=await c.newPage();const errors=[];const failures=[];const rejections=[];
        p.on('pageerror',e=>errors.push(e.message));p.on('requestfailed',r=>{if(!/ABORTED|NS_BINDING_ABORTED/.test(r.failure()?.errorText??''))failures.push(r.url()+' '+r.failure()?.errorText);});
        p.on('response',r=>{if(r.status()>=400)failures.push(r.url()+' '+r.status());});
        await c.addInitScript(()=>{window.__rejections=[];window.addEventListener('unhandledrejection',e=>window.__rejections.push(String(e.reason)));});
        try{
          await p.goto(server.url(''));await p.evaluate(()=>document.fonts.ready);
          const hero=await terminal(p);
          // If the engine cannot expose WebGL2, retain genuine poster fallback;
          // do not pretend a software/unavailable context is a live render.
          if(name!=='Firefox')assert.equal(hero.scene.status,'ready',JSON.stringify({name,width,height,status:hero.scene.status,reason:hero.scene.reason}));
          const geometry=await p.evaluate(()=>{
            const els=['.hero .button--amber','.nav-book','.service-book','.film-button','.gift__actions .button--dark','#contact .button--amber'];
            return {overflow:document.documentElement.scrollWidth>innerWidth,controls:els.map(s=>{const e=document.querySelector(s),r=e.getBoundingClientRect();return {selector:s,x:r.x,right:r.right,width:r.width};})};
          });
          assert.equal(geometry.overflow,false,JSON.stringify({name,width,height,geometry}));
          for(const r of geometry.controls)assert.ok(r.width>0&&r.x>=-1&&r.right<=width+1,JSON.stringify({name,width,height,r}));
          await p.evaluate(()=>document.getElementById('contact').scrollIntoView({block:'center',behavior:'instant'}));
          let finale;
          if(hero.scene.status==='ready'){
            await p.waitForFunction(()=>document.querySelector('.contact--webgl-ready canvas'),null,{timeout:20000});
            finale='ready';assert.equal(await p.locator('canvas.scene-canvas').count(),1);
          }else{
            finale='poster';assert.equal(await p.locator('canvas.scene-canvas').count(),0);
          }
          const cta=p.locator('#contact .button--amber');await cta.scrollIntoViewIfNeeded();
          assert.equal(await cta.evaluate(e=>{const r=e.getBoundingClientRect();return e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}),true);
          assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
          if(mobile){
            await p.setViewportSize({width,height:height-100});await p.setViewportSize({width,height});
            assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
          }
          rejections.push(...await p.evaluate(()=>window.__rejections));
          assert.deepEqual(errors,[]);assert.deepEqual(failures,[]);assert.deepEqual(rejections,[]);
          console.log('[RC matrix]',JSON.stringify({engine:name,version:engine.version(),width,height,mobile,hero:hero.scene.status,reason:hero.scene.reason,finale,overflow:false,errors,failures,rejections}));
        }finally{await c.close();}
      }
    }
  }finally{for(const [,engine] of engines)if(engine!==browser)await engine.close();}
});
test('all direct legacy anchors and actual configured repair redirect preserve links; no real contact request',async()=>{
  const {context,page,errors,requests}=await newInstrumentedContext(browser,{viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  try{
    for(const id of anchors){
      // A real direct navigation for each anchor, not a same-document hash change (whose goto response is null).
      await page.goto('about:blank');
      const response=await page.goto(server.url('?static=1#'+id));assert.equal(response.status(),200);
      assert.equal(await page.locator('#'+id).count(),1);
      assert.equal(await page.evaluate(()=>location.hash),'#'+id);
      assert.equal(await page.locator('canvas.scene-canvas').count(),0);
    }
    await page.goto(server.url('massage/?static=1#help'));
    await page.waitForURL(/\/massage_site\/\?static=1#help$/);
    assert.ok(await page.locator('#help').isVisible());
    await context.route('https://makhailya.github.io/repair_site/**',route=>route.fulfill({contentType:'text/html',body:'<h1>Intercepted release QA redirect</h1>'}));
    await page.goto(server.url('repair/#contact'));
    await page.waitForURL('https://makhailya.github.io/repair_site/#contact');
    assert.equal(await page.locator('h1').textContent(),'Intercepted release QA redirect');
    assert.ok(requests.some(r=>r.startsWith('https://makhailya.github.io/repair_site/')));
    assertNoErrors(errors);
  }finally{await context.close();}
});
test('GPU texture upload exception falls back to original poster and all booking links remain accessible',async()=>{
  const {context,page}=await newInstrumentedContext(browser);
  try{
    await context.addInitScript(()=>{
      window.__textureFault=false;window.__rejections=[];
      window.addEventListener('unhandledrejection',e=>window.__rejections.push(String(e.reason)));
      for(const name of ['texImage3D','texSubImage3D']){
        const original=WebGL2RenderingContext.prototype[name];
        if(!original)continue;
        WebGL2RenderingContext.prototype[name]=function(...args){
          if(this.canvas.isConnected){window.__textureFault=true;throw new Error('injected 3D texture upload failure');}
          return original.apply(this,args);
        };
      }
    });
    await page.goto(server.url(''));
    await page.waitForFunction(()=>document.querySelector('.hero').dataset.heroState==='error',{},{timeout:20000});
    assert.equal(await page.evaluate(()=>window.__textureFault),true);
    await page.waitForFunction(()=>document.querySelectorAll('canvas.scene-canvas').length===0);
    assert.equal(await page.locator('.hero__image img').evaluate(e=>e.naturalWidth>0),true);
    assert.ok(await page.locator('.hero .button--amber').isVisible());
    assert.match(await page.locator('.hero .button--amber').getAttribute('href'),/^https:\/\/max\.ru\//);
    assert.ok(await page.locator('#contact .button--amber').isVisible());
    assert.deepEqual(await page.evaluate(()=>window.__rejections),[]);
  }finally{await context.close();}
});
test('keyboard skip link and mobile menu focus order keep primary navigation available',async()=>{
  const {context,page,errors}=await newInstrumentedContext(browser,{viewport:{width:390,height:844},isMobile:true,hasTouch:true});
  try{
    await page.goto(server.url('?static=1'));
    await page.keyboard.press('Tab');
    assert.equal(await page.evaluate(()=>document.activeElement?.className),'skip-link');
    await page.keyboard.press('Enter');assert.equal(await page.evaluate(()=>location.hash),'#top');
    assert.equal(await page.evaluate(()=>document.activeElement?.id),'top');
    await page.locator('.menu-toggle').focus();await page.keyboard.press('Enter');
    assert.equal(await page.locator('.menu-toggle').getAttribute('aria-expanded'),'true');
    await page.keyboard.press('Tab');assert.equal(await page.evaluate(()=>document.activeElement.getAttribute('href')),'#services');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('.menu-toggle').getAttribute('aria-expanded'),'false');
    assert.equal(await page.evaluate(()=>document.activeElement?.className),'menu-toggle');
    await page.keyboard.press('Enter');await page.keyboard.press('Tab');await page.keyboard.press('Enter');
    await page.waitForURL(/#services$/);assert.equal(await page.evaluate(()=>document.activeElement?.id),'services');
    assertNoErrors(errors);
  }finally{await context.close();}
});

test('WebKit cancels pending smooth root scroll while a native dialog is open',async()=>{
  const wk=await webkit.launch({headless:true});
  try{
    const c=await wk.newContext({viewport:{width:1280,height:800}});
    try{
      const p=await c.newPage();await p.goto(server.url('#session'));await p.evaluate(()=>document.fonts.ready);
      await p.locator('.film-button').scrollIntoViewIfNeeded();
      const y=await p.evaluate(()=>{
        const y=scrollY;window.scrollTo({top:Math.max(0,y-400),behavior:'smooth'});
        document.querySelector('.film-button').click();return scrollY;
      });
      assert.equal(await p.locator('.film-dialog').evaluate(e=>e.open),true);
      await p.mouse.move(5,5);await p.mouse.wheel(0,200);await p.waitForTimeout(500);
      assert.ok(Math.abs(await p.evaluate(()=>scrollY)-y)<3);
      await p.keyboard.press('Escape');
      await p.waitForFunction(()=>!document.querySelector('.film-dialog').open&&!document.body.classList.contains('is-modal-open'));
    }finally{await c.close();}
  }finally{await wk.close();}
});
