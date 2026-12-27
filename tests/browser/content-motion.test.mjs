/** SPA-012–014: the actual packaged page, real scroll and browser interaction. */
import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {webkit} from 'playwright';
import {buildProduction,startStaticServer,launchChromium,newInstrumentedContext,assertNoErrors} from './helpers.mjs';
import {sectionProgress,videoEmphasis} from '../../js/content-motion.js';

let built,server,browser;
before(async()=>{built=buildProduction('content-motion');server=await startStaticServer(built.root);({browser}=await launchChromium());});
after(async()=>{await browser?.close();await server?.close();if(built)fs.rmSync(built.parent,{recursive:true,force:true});});
const prop={services:'--services-progress',session:'--video-progress',about:'--about-progress'};
async function withPage(query,fn,options={}){
  const {context,page,errors,requests}=await newInstrumentedContext(browser,options);
  try{await page.goto(server.url(query));await fn(page,requests,errors);assertNoErrors(errors);}finally{await context.close();}
}
async function go(page,id,p){
  // WebKit can apply the native hash jump or font geometry a frame after load.
  // Recompute the same absolute target after that layout settles, never relax the assertion.
  for(let attempt=0;attempt<3;attempt++){
    await page.evaluate(({id,p})=>{const r=document.getElementById(id).getBoundingClientRect();scrollTo({top:scrollY+r.top-innerHeight+(innerHeight+r.height)*p,behavior:'instant'});},{id,p});
    try{
      await page.waitForFunction(({id,key,p})=>Math.abs(parseFloat(document.getElementById(id).style.getPropertyValue(key))-p)<.012,{id,key:prop[id],p},{timeout:2000});
      return;
    }catch(error){if(attempt===2)throw error;}
  }
}
async function styles(page,id,selector,keys){
  return page.evaluate(({id,selector,keys})=>{const s=document.getElementById(id);return {values:keys.map(k=>s.style.getPropertyValue(k)),transforms:[...s.querySelectorAll(selector)].map(e=>getComputedStyle(e).transform)};},{id,selector,keys});
}
test('section progress and video emphasis are bounded, reversible pure functions',()=>{
  assert.equal(sectionProgress(800,600,800),0);
  assert.equal(sectionProgress(-600,600,800),1);
  assert.equal(sectionProgress(100,600,800),.5);
  assert.equal(videoEmphasis(.1),0);
  assert.equal(videoEmphasis(.62),1);
  assert.equal(videoEmphasis(1),0);
});
test('absolute services progress and stagger restore after rapid reverse scrolling',async()=>{
  await withPage('#services',async page=>{
    await page.evaluate(()=>document.fonts.ready);
    await go(page,'services',.43);
    await page.waitForTimeout(100);
    const y=await page.evaluate(()=>scrollY);
    const first=await styles(page,'services','.price-row',[prop.services]);
    for(const p of [.75,.16,.68,.26])await go(page,'services',p);
    await page.evaluate(y=>scrollTo({top:y,behavior:'instant'}),y);
    await page.waitForFunction(p=>Math.abs(parseFloat(document.querySelector('#services').style.getPropertyValue('--services-progress'))-p)<.0025,parseFloat(first.values[0]));
    await page.waitForTimeout(100);
    const last=await styles(page,'services','.price-row',[prop.services]);
    assert.equal(await page.evaluate(()=>scrollY),y);
    assert.ok(Math.abs(parseFloat(last.values[0])-parseFloat(first.values[0]))<.0025);
    // Browser subpixel rounding/font metrics may differ by fractions of a pixel.
    const components=t=>t.match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi).map(Number);
    for(let i=0;i<first.transforms.length;i++)assert.ok(components(first.transforms[i]).every((x,j)=>Math.abs(x-components(last.transforms[i])[j])<.1));
    await go(page,'services',.18);
    const vals=await page.locator('.price-row').evaluateAll(rows=>rows.map(r=>parseFloat(r.style.getPropertyValue('--card-reveal'))));
    assert.ok(vals[0]>vals[1]&&vals[1]>=vals[2],JSON.stringify(vals));
    assert.deepEqual((await page.locator('.price-row strong').allTextContents()).map(s=>s.replace(/\s/g,'')),['1500₽','2000₽','2500₽']);
  });
});
test('desktop card tilt is limited and returns without adding a renderer or persistent rAF',async()=>{
  await withPage('#services',async page=>{
    await go(page,'services',.46);
    const row=page.locator('.price-row').first();const box=await row.boundingBox();assert.ok(box);
    await page.mouse.move(box.x+box.width*.8,box.y+box.height*.2);
    await page.waitForFunction(()=>parseFloat(document.querySelector('.price-row').style.getPropertyValue('--card-tilt-y'))>1);
    const [x,y]=await row.evaluate(e=>['--card-tilt-x','--card-tilt-y'].map(k=>parseFloat(e.style.getPropertyValue(k))));
    assert.ok(Math.abs(x)<=3&&Math.abs(y)<=3);
    await page.mouse.move(2,2);
    await page.waitForFunction(()=>document.querySelector('.price-row').style.getPropertyValue('--card-tilt-y')==='0deg');
    await page.waitForTimeout(300);
    assert.equal(await page.locator('.hero canvas').count(),0);
    assert.equal(await page.evaluate(()=>window.__qa.raf.pending.size),0);
  });
});
test('video grows, holds and returns at matching positions; source is lazy and aspect ratio preserved',async()=>{
  await withPage('#session',async(page,requests)=>{
    await go(page,'session',.25);const start=await styles(page,'session','.film-reel',[prop.session,'--video-emphasis']);
    await go(page,'session',.62);const peak=await styles(page,'session','.film-reel',[prop.session,'--video-emphasis']);
    assert.ok(parseFloat(peak.values[1])>parseFloat(start.values[1]));
    assert.notDeepEqual(peak.transforms,start.transforms);
    await go(page,'session',.9);const end=await styles(page,'session','.film-reel',[prop.session,'--video-emphasis']);
    assert.ok(parseFloat(end.values[1])<parseFloat(peak.values[1]));
    await go(page,'session',.62);assert.deepEqual(await styles(page,'session','.film-reel',[prop.session,'--video-emphasis']),peak);
    const preview=page.locator('.film-preview');assert.equal(await preview.evaluate(v=>v.muted),true);
    assert.equal(await preview.evaluate(v=>v.playsInline),true);
    assert.equal(await preview.evaluate(v=>getComputedStyle(v).objectFit),'contain');
    assert.equal(requests.some(r=>r.includes('massage-intro.mp4')),false);
    await page.locator('#contact').scrollIntoViewIfNeeded();
    await page.waitForFunction(()=>document.querySelector('.film-preview').paused);
  });
});
test('manual video dialog opens only on user gesture, scroll stays contained and focus returns',async()=>{
  await withPage('#session',async(page,requests)=>{
    await go(page,'session',.62);
    const cta=page.locator('.film-button');
    const cdp=await page.context().newCDPSession(page);
    const {result}=await cdp.send('Runtime.evaluate',{expression:'document'});
    const modalListeners=async()=> (await cdp.send('DOMDebugger.getEventListeners',{objectId:result.objectId})).listeners.filter(x=>['wheel','touchstart','touchmove'].includes(x.type)).length;
    const initialListeners=await modalListeners();
    const {result:windowResult}=await cdp.send('Runtime.evaluate',{expression:'window'});
    const rootScrollListeners=async()=> (await cdp.send('DOMDebugger.getEventListeners',{objectId:windowResult.objectId})).listeners.filter(x=>x.type==='scroll').length;
    const initialRootScroll=await rootScrollListeners();
    assert.equal(requests.some(r=>r.includes('massage-intro.mp4')),false);
    await cta.click();const dialog=page.locator('.film-dialog');
    assert.ok(await dialog.evaluate(el=>el.open));
    assert.equal(await page.locator('.film-player').count(),1);
    assert.ok(await page.locator('.film-player').getAttribute('src'));
    assert.equal(await page.locator('body').evaluate(el=>el.classList.contains('motion-content-active')),false);
    assert.equal(await page.locator('.film-preview').evaluate(v=>v.paused),true);
    const y=await page.evaluate(()=>scrollY);await page.mouse.move(5,5);await page.mouse.wheel(0,200);await page.waitForTimeout(200);
    assert.ok(await dialog.evaluate(el=>el.open), 'wheel never dismisses video');
    assert.ok(Math.abs(await page.evaluate(()=>scrollY)-y)<3,'backdrop contains scroll');
    await page.keyboard.press('Escape');
    await page.waitForFunction(()=>!document.querySelector('.film-dialog').open);
    await page.waitForFunction(()=>!document.querySelector('.film-player'));
    assert.equal(await cta.evaluate(el=>document.activeElement===el),true);
    assert.ok(await page.locator('body').evaluate(el=>el.classList.contains('motion-content-active')));
    assert.equal(await modalListeners(),initialListeners);
    assert.equal(await rootScrollListeners(),initialRootScroll);
    for(let i=0;i<2;i++){
      await cta.click();assert.equal(await modalListeners(),initialListeners+3);assert.equal(await rootScrollListeners(),initialRootScroll+1);
      await page.keyboard.press('Escape');
      await page.waitForFunction(()=>!document.querySelector('.film-player'));
      assert.equal(await modalListeners(),initialListeners);
      assert.equal(await rootScrollListeners(),initialRootScroll);
    }
    await cdp.detach();
  });
});
test('portrait parallax is reversible and original portrait is not cropped or replaced',async()=>{
  await withPage('#about',async page=>{
    await go(page,'about',.29);const first=await styles(page,'about','.portrait,.story',[prop.about]);
    await go(page,'about',.7);const last=await styles(page,'about','.portrait,.story',[prop.about]);
    assert.notDeepEqual(last.transforms,first.transforms);
    await go(page,'about',.29);assert.deepEqual(await styles(page,'about','.portrait,.story',[prop.about]),first);
    const photo=page.locator('.portrait img');
    assert.equal(await photo.getAttribute('src'),'assets/images/hero.jpg');
    assert.equal(await photo.getAttribute('alt'),'Илья Маханек, массажист');
    assert.equal(await photo.evaluate(e=>getComputedStyle(e).objectFit),'contain');
  });
});
test('global pause and reduced motion stop decorative motion and preview, all content remains readable',async()=>{
  await withPage('',async page=>{
    await page.waitForFunction(()=>document.querySelector('.hero').dataset.heroState==='ready');
    await page.locator('.steam-toggle').click();
    assert.equal(await page.locator('body').evaluate(e=>e.classList.contains('motion-content-active')),false);
    await page.locator('#session').scrollIntoViewIfNeeded();
    await page.waitForTimeout(250);
    assert.equal(await page.locator('.film-preview').evaluate(v=>v.paused),true);
    assert.ok(await page.locator('#session h2').isVisible());
    assert.equal(await page.locator('.film-reel').evaluate(e=>getComputedStyle(e).transform),'none');
  });
  await withPage('#about',async page=>{
    assert.equal(await page.locator('body').evaluate(e=>e.classList.contains('motion-content-active')),false);
    assert.equal(await page.locator('.portrait').evaluate(e=>getComputedStyle(e).transform),'none');
    assert.ok(await page.locator('#about h2').isVisible());
  },{reducedMotion:'reduce'});
});
test('all content preserved with no JavaScript and all requested screen sizes have no horizontal overflow',async()=>{
  const sizes=[[320,568],[375,667],[390,844],[430,932],[768,1024],[1024,768],[1280,800],[1440,900],[1920,1080]];
  for(const [w,h] of sizes){
    await withPage('#services',async page=>{
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,w+'×'+h);
      for(const id of ['services','about','session']){
        await page.locator('#'+id).scrollIntoViewIfNeeded();
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,id+' '+w+'×'+h);
        assert.ok(await page.locator('#'+id+' h2').isVisible());
      }
    },{viewport:{width:w,height:h},isMobile:w<600,hasTouch:w<600});
  }
  const ctx=await browser.newContext({javaScriptEnabled:false,viewport:{width:390,height:844}});
  try{const p=await ctx.newPage();await p.goto(server.url('#session'));for(const s of ['#services h2','#about h2','#session h2','.film-button','.portrait img'])assert.ok(await p.locator(s).isVisible());assert.match(await p.locator('.film-button').getAttribute('href'),/massage-intro\.mp4$/);}
  finally{await ctx.close();}
});
test('repeated anchor/resize and BFCache events do not accumulate delegated listeners or queued frames',async()=>{
  await withPage('#services',async page=>{
    await go(page,'services',.75);await page.waitForTimeout(100);
    const original=await page.evaluate(()=>window.__qa.listenerSnapshot());
    for(let i=0;i<5;i++){
      await go(page,'session',.62);await go(page,'about',.45);await go(page,'services',.75);
    }
    await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));
    await page.waitForTimeout(100);
    assert.equal(await page.evaluate(()=>window.__qa.raf.pending.size),0);
    await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
    await go(page,'services',.75);await page.waitForTimeout(250);
    assert.deepEqual(await page.evaluate(()=>window.__qa.listenerSnapshot()),original);
    assert.equal(await page.evaluate(()=>window.__qa.raf.pending.size),0);
  });
});
test('WebKit content progress, portrait and keyboard film dialog remain functional',async()=>{
  const wk=await webkit.launch({headless:true});
  try{
    for(const mobile of [false,true]){
      const ctx=await wk.newContext({viewport:{width:mobile?390:1280,height:mobile?844:800},isMobile:mobile,hasTouch:mobile});
      const p=await ctx.newPage();const errors=[];p.on('pageerror',e=>errors.push(e.message));await p.goto(server.url('#services'));await p.evaluate(()=>document.fonts.ready);
      await go(p,'services',.5);await go(p,'about',.5);await go(p,'session',.62);
      assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
      await p.locator('.film-button').click();assert.ok(await p.locator('.film-dialog').evaluate(el=>el.open));
      if(!mobile){
        const y=await p.evaluate(()=>scrollY);await p.mouse.move(5,5);await p.mouse.wheel(0,200);await p.waitForTimeout(250);
        assert.ok(Math.abs(await p.evaluate(()=>scrollY)-y)<3,'WebKit modal backdrop contains scroll');
      }
      await p.keyboard.press('Escape');await p.waitForFunction(()=>!document.querySelector('.film-dialog').open);
      assert.deepEqual(errors,[]);await ctx.close();
    }
  }finally{await wk.close();}
});

test('decorative arrow controls keep descriptive accessible names and keyboard focus outline',async()=>{
  await withPage('#services',async page=>{
    const jump=page.getByRole('link',{name:'Перейти к услугам и ценам',exact:true});
    const prev=page.getByRole('button',{name:'Предыдущий отзыв',exact:true});
    const next=page.getByRole('button',{name:'Следующий отзыв',exact:true});
    for(const control of [jump,prev,next]){
      assert.equal(await control.count(),1);
      assert.equal(await control.locator('span').getAttribute('aria-hidden'),'true');
    }
    await next.focus();
    await page.keyboard.press('Tab');
    await page.keyboard.press('Shift+Tab');
    assert.equal(await next.evaluate(e=>document.activeElement===e),true);
    assert.notEqual(await next.evaluate(e=>getComputedStyle(e).outlineStyle),'none');
  });
});
