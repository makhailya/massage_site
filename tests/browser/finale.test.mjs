/** SPA-015–017: real packaged site, user-driven review selection and one SceneHost. */
import {before,after,test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {webkit} from 'playwright';
import {buildProduction,startStaticServer,launchChromium,newInstrumentedContext,assertNoErrors} from './helpers.mjs';
import {finalePose,SELECTED_FINALE} from '../../js/finale-camera.js';
let built,server,browser;
const mod='/massage_site/js/hero-motion.js';
before(async()=>{built=buildProduction('finale');server=await startStaticServer(built.root);({browser}=await launchChromium());});
after(async()=>{await browser?.close();await server?.close();if(built)fs.rmSync(built.parent,{recursive:true,force:true});});
async function withPage(query,fn,options={}){
  const {context,page,errors,requests}=await newInstrumentedContext(browser,options);
  try{await page.goto(server.url(query));await page.evaluate(()=>document.fonts.ready);await fn(page,context,requests);assertNoErrors(errors);}finally{await context.close();}
}
const state=p=>p.evaluate(async path=>(await import(path)).readHeroState(),mod);
const waitStage=async(p,stage)=>{
  await p.waitForFunction(stage=>Boolean(document.querySelector(stage==='hero'?'.hero--webgl-ready canvas':'.contact--webgl-ready canvas')),stage,{timeout:25000});
  for(let i=0;i<100;i++){const s=await state(p);if(s.stage===stage&&s.scene?.loop?.running&&s.scene.status==='ready')return;await p.waitForTimeout(50);}
  assert.fail('stage not running: '+JSON.stringify(await state(p)));
};
const scrollSection=(p,id)=>p.evaluate(id=>document.getElementById(id).scrollIntoView({block:'center',behavior:'instant'}),id);
const waitReview=async(p,i)=>{
  try{await p.waitForFunction(i=>document.querySelector('.review-position').textContent===`${i+1} / 5`&&document.querySelectorAll('.review-card')[i].dataset.distance==='0',i,{timeout:6000});}
  catch(e){console.log('review state expected',i,await p.evaluate(()=>({focus:document.activeElement?.className,pos:document.querySelector('.review-position').textContent,left:document.querySelector('.review-track').scrollLeft,distances:[...document.querySelectorAll('.review-card')].map(e=>e.dataset.distance),y:scrollY})));throw e;}
};
test('three camera poses are finite and deterministic across aspect ratios',()=>{
  assert.ok(['candle','water','zen'].includes(SELECTED_FINALE));
  for(const name of ['candle','water','zen'])for(const aspect of [.4,.8,1,1.77,2.4]){
    const a=finalePose(name,aspect,.3),b=finalePose(name,aspect,.8);
    assert.deepEqual(a,finalePose(name,aspect,.3));assert.notDeepEqual(a.position,b.position);
    assert.ok([...a.position,...a.target,a.fov].every(Number.isFinite));
  }
});
test('certificate pointer, flip, full original and zoom use real source, restore focus',async()=>{
  for(const [name,sha] of Object.entries({'gift-certificate.jpg':'94cb924f2b02b2b0007222c010a10d1fa0449d85316a630b99ca53f1df3870dc','gift-certificate.webp':'caa496010e723afcde7f185a356b927d8519b935b6a9f62e021fb3b0ff58cfcb'})){
    assert.equal(createHash('sha256').update(fs.readFileSync(path.join(built.root,'assets/images',name))).digest('hex'),sha);
  }
  await withPage('#gift',async page=>{
    const v=page.locator('.gift__visual');await v.scrollIntoViewIfNeeded();
    const box=await v.boundingBox();await page.mouse.move(box.x+box.width*.72,box.y+box.height*.25);
    await page.waitForFunction(()=>parseFloat(document.querySelector('.gift__visual').style.getPropertyValue('--gift-ry'))>0);
    assert.ok(Math.abs(parseFloat(await v.evaluate(e=>e.style.getPropertyValue('--gift-rx'))))<=8);
    await page.mouse.move(2,2);
    await page.waitForFunction(()=>document.querySelector('.gift__visual').style.getPropertyValue('--gift-ry')==='0deg');
    await page.locator('.gift-flip').click();assert.ok(await v.evaluate(el=>el.classList.contains('is-flipped')));
    assert.equal(await page.locator('.gift__face').evaluate(e=>e.inert),true);
    const open=page.locator('.gift__tools .gift-open');await open.click();
    await page.waitForFunction(()=>document.querySelector('.gift-dialog__image img')?.naturalWidth===1240);
    assert.match(await page.locator('.gift-dialog__image img').getAttribute('src'),/gift-certificate\.jpg$/);
    await page.locator('.gift-zoom').click();assert.equal(await page.locator('.gift-zoom').getAttribute('aria-pressed'),'true');
    assert.ok(await page.locator('.gift-dialog__image').evaluate(e=>e.scrollWidth>e.clientWidth));
    await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('.gift-dialog').open);
    assert.equal(await open.evaluate(e=>e===document.activeElement),true);
    await page.locator('.gift-flip').click();assert.equal(await page.locator('.gift__face').evaluate(e=>e.inert),false);
  });
});
test('5 real reviews selectable, centered, keyboard and each screenshot dialog restore focus and index',async()=>{
  await withPage('#reviews',async page=>{
    const track=page.locator('.review-track');await track.scrollIntoViewIfNeeded();
    await waitReview(page,0);
    assert.deepEqual(await page.locator('.review-name').allTextContents(),['ТМ','Ольга','Антон','Ксения','Ирина']);
    assert.deepEqual(await page.locator('.review-meta time').evaluateAll(es=>es.map(e=>e.dateTime)),['2025-07-14','2024-08-29','2023-06-14','2023-04-26','2023-04-18']);
    assert.deepEqual(await page.locator('.review-card blockquote p').allTextContents(),['Принимает на дому в очень уютном атмосферном пространстве с приятной расслабляющей музыкой. Записалась повторно','Рекомендую этого массажиста как профессионального мастера!','Все прошло отлично, приятный мастер.','почувствовал улучшения после первого массажа. внимательный и техничный подход. сразу записался на еще два.','Спасибо Вам! У Вас золотые руки! Редко пишу отзывы, но это просто что-то райское 😀','Спасибо большое Илье! […] Приятный, вежливый, буду ходить еще!']);
    for(let i=0;i<5;i++){
      await waitReview(page,i);
      const card=page.locator('.review-card').nth(i);
      const centered=await card.evaluate(e=>({i:e.dataset.distance,offset:e.offsetLeft,width:e.offsetWidth,track:e.parentElement.clientWidth,left:e.parentElement.scrollLeft,delta:e.offsetLeft+e.offsetWidth/2-e.parentElement.clientWidth/2-e.parentElement.scrollLeft}));assert.ok(Math.abs(centered.delta)<3,JSON.stringify(centered));
      const link=card.locator('.review-scan');await link.click();
      await page.waitForFunction(()=>document.querySelector('.review-dialog__image img')?.naturalWidth>0);
      assert.equal(await page.locator('.review-dialog__image img').getAttribute('src'),await link.evaluate(e=>e.href));
      await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('dialog[aria-labelledby=review-dialog-title]').open&&!document.body.classList.contains('is-modal-open'));
      assert.ok(await link.evaluate(e=>document.activeElement===e));
      await waitReview(page,i);
      if(i<4)await page.locator('.review-next').click();
    }
    await track.focus();await page.keyboard.press('Home');await waitReview(page,0);
    await page.keyboard.press('ArrowRight');await waitReview(page,1);
    await page.keyboard.press('End');await waitReview(page,4);
    await scrollSection(page,'area');await scrollSection(page,'reviews');await waitReview(page,4);
  });
});
test('native touch swipe advances to next review with vertical page position stable',async()=>{
  await withPage('#reviews',async(page,context)=>{
    const track=page.locator('.review-track');await track.scrollIntoViewIfNeeded();await waitReview(page,0);
    const cdp=await context.newCDPSession(page);const r=await track.boundingBox(),y=r.y+Math.min(r.height/2,120);
    const start=r.x+r.width*.83,end=r.x+r.width*.12;
    const before=await page.evaluate(()=>scrollY);
    await cdp.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:start,y}]});
    for(let i=1;i<=12;i++){await cdp.send('Input.dispatchTouchEvent',{type:'touchMove',touchPoints:[{x:start+(end-start)*i/12,y}]});await page.waitForTimeout(20);}
    await cdp.send('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});
    await page.waitForFunction(()=>Number(document.querySelector('.review-position').textContent.split('/')[0])>1);
    assert.ok(Math.abs(await page.evaluate(()=>scrollY)-before)<5);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth));
  },{viewport:{width:390,height:844},isMobile:true,hasTouch:true});
});
test('ten full Hero–Finale cycles reuse renderer, canvas, scene, GPU resources and preserve physical time',async()=>{
  await withPage('',async page=>{
    await waitStage(page,'hero');
    await page.evaluate(async mod=>{const a=(await import(mod)).getHeroApp();window.__stageRefs=[a,a.host.canvas,a.host.renderer,a.scene,a.camera];},mod);
    await scrollSection(page,'contact');await waitStage(page,'finale');
    await page.waitForTimeout(250);
    const first=await state(page);
    for(let i=0;i<10;i++){
      await scrollSection(page,'about');for(let j=0;j<100&&(await state(page)).scene.loop.running;j++)await page.waitForTimeout(25);assert.equal((await state(page)).scene.loop.running,false);
      await page.evaluate(()=>scrollTo({top:0,behavior:'instant'}));await waitStage(page,'hero');
      assert.equal(await page.locator('.hero canvas').count(),1);
      await scrollSection(page,'contact');await waitStage(page,'finale');
      assert.equal(await page.locator('#contact canvas').count(),1);
      assert.equal(await page.locator('canvas.scene-canvas').count(),1);
    }
    await page.waitForTimeout(250);
    const last=await state(page);
    assert.deepEqual(last.scene.info.memory,first.scene.info.memory);
    assert.equal(last.scene.info.programs,first.scene.info.programs);
    console.log('[SPA-017 cycles]',JSON.stringify({cycles:10,memoryBefore:first.scene.info.memory,memoryAfter:last.scene.info.memory,programsBefore:first.scene.info.programs,programsAfter:last.scene.info.programs,flameBefore:first.scene.world.flameState.time,flameAfter:last.scene.world.flameState.time,activeContexts:await page.evaluate(()=>window.__qa.activeContexts())}));
    assert.ok(last.scene.world.flameState.time>=first.scene.world.flameState.time);
    assert.equal(await page.evaluate(()=>window.__qa.activeContexts()),1);
    assert.equal(await page.evaluate(async mod=>{const a=(await import(mod)).getHeroApp();return [a,a.host.canvas,a.host.renderer,a.scene,a.camera].every((v,i)=>v===window.__stageRefs[i])},mod),true);
    await page.setViewportSize({width:390,height:844});await scrollSection(page,'contact');await waitStage(page,'finale');
    assert.ok(await page.locator('#contact canvas').evaluate(e=>e.width>0&&e.height>0));
    await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pagehide',{persisted:true})));
    assert.equal((await state(page)).scene.loop.running,false);
    await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:true})));
    await waitStage(page,'finale');
    assert.equal(await page.evaluate(async mod=>(await import(mod)).getHeroApp().host.canvas===window.__stageRefs[1],mod),true);
  });
});
test('direct contact, poster, static and reduced motion preserve contacts before any 3D load',async()=>{
  for(const [query,options] of [['#contact',{}],['?static=1#contact',{}],['#contact',{reducedMotion:'reduce'}]]){
    await withPage(query,async(page,context,requests)=>{
      assert.ok(await page.locator('#contact h2').isVisible());
      assert.ok(await page.locator('#contact .button--amber').isVisible());
      await page.waitForFunction(()=>document.querySelector('.finale-poster img').naturalWidth>0);
      if(query.includes('static')||options.reducedMotion){
        assert.equal(await page.locator('canvas.scene-canvas').count(),0);
        assert.equal(requests.some(r=>r.includes('/js/vendor/three/three.module.js')),false);
      }else{
        await waitStage(page,'finale');assert.equal(await page.locator('.hero canvas').count(),0);
        await page.evaluate(()=>scrollTo({top:0,behavior:'instant'}));await waitStage(page,'hero');
        assert.equal(await page.evaluate(()=>window.__qa.activeContexts()),1);
      }
    },options);
  }
});
test('direct contact works while lazy runtime is delayed, with poster and real booking hit target',async()=>{
  const {context,page,errors}=await newInstrumentedContext(browser);
  let release;
  const gate=new Promise(resolve=>{release=resolve;});
  try{
    await context.route('**/js/scene/boot.js',async route=>{await gate;await route.continue();});
    await page.goto(server.url('#contact'),{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>document.querySelector('.finale-poster img').naturalWidth>0);
    assert.equal(await page.locator('canvas.scene-canvas').count(),0);
    const link=page.locator('#contact .button--amber');assert.ok(await link.isVisible());
    assert.match(await link.getAttribute('href'),/^https:\/\/max\.ru\//);
    await link.scrollIntoViewIfNeeded();
    assert.equal(await link.evaluate(e=>{const r=e.getBoundingClientRect();return e.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}),true);
    release();await waitStage(page,'finale');assertNoErrors(errors);
  }finally{release();await context.close();}
});
test('direct contact Save-Data and no WebGL use the same accessible static poster',async()=>{
  for(const setup of [
    ()=>Object.defineProperty(navigator,'connection',{value:{saveData:true,addEventListener(){},removeEventListener(){}}}),
    ()=>{const original=HTMLCanvasElement.prototype.getContext;HTMLCanvasElement.prototype.getContext=function(type,...args){return type==='webgl2'?null:original.call(this,type,...args);};}
  ]){
    const {context,page,requests,errors}=await newInstrumentedContext(browser);
    try{
      await context.addInitScript(setup);await page.goto(server.url('#contact'));
      await page.waitForFunction(()=>document.querySelector('.finale-poster img').naturalWidth>0);
      await page.waitForTimeout(500);
      assert.equal(await page.locator('canvas.scene-canvas').count(),0);
      assert.ok(await page.locator('#contact .button--amber').isVisible());
      assert.equal(requests.some(r=>r.includes('/js/vendor/three/three.module.js')),false);assertNoErrors(errors);
    }finally{await context.close();}
  }
});
test('live Chromium and WebKit at nine responsive sizes: one finale canvas, no page overflow, original accessible',async()=>{
  const wk=await webkit.launch({headless:true});
  try{for(const engine of [browser,wk])for(const [width,height] of [[320,568],[375,667],[390,844],[430,932],[768,1024],[1024,768],[1280,800],[1440,900],[1920,1080]]){
    const c=await engine.newContext({viewport:{width,height},isMobile:width<600,hasTouch:width<600});
    try{const p=await c.newPage();const errors=[];p.on('pageerror',e=>errors.push(e.message));await p.goto(server.url('#contact'));await p.evaluate(()=>document.fonts.ready);
      await waitStage(p,'finale');assert.equal(await p.locator('canvas.scene-canvas').count(),1);assert.deepEqual(errors,[]);
      assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,`${engine.browserType().name()} ${width}`);
      for(const selector of ['#contact .button--amber','.gift__tools .gift-open','.review-next']){
        assert.ok(await p.locator(selector).isVisible());const b=await p.locator(selector).boundingBox();assert.ok(b.width>23&&b.x>=-1&&b.x+b.width<=width+1,JSON.stringify({width,selector,b}));
      }
    }finally{await c.close();}
  }}finally{await wk.close();}
});
test('no JavaScript retains all five quotes, QR original link and static finale',async()=>{
  const ctx=await browser.newContext({javaScriptEnabled:false,viewport:{width:390,height:844}});
  try{const p=await ctx.newPage();await p.goto(server.url('#reviews'));
    assert.equal(await p.locator('.review-card').count(),5);
    assert.equal(await p.locator('.review-scan').count(),5);
    assert.ok(await p.locator('.gift__tools .gift-open').isVisible());
    assert.match(await p.locator('.gift__tools .gift-open').getAttribute('href'),/gift-certificate\.jpg$/);
    assert.equal(await p.locator('canvas').count(),0);
  }finally{await ctx.close();}
});
