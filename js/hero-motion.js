/** Website Hero only. HTML and the optimized poster never depend on WebGL. */
import { createScrollController, smoothStep } from './scene/core/scroll.js';
import { createContentMotion } from './content-motion.js';

const hero = document.querySelector('.hero');
const stage = hero?.querySelector('[data-hero-scene]');
const services = document.getElementById('services');
const pauseButton = hero?.querySelector('.steam-toggle');
const filmDialog = document.querySelector('.film-dialog');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const explicitStatic = new URLSearchParams(location.search).get('static') === '1';
const connection = navigator.connection;
const initialAnchor = location.hash ? document.getElementById(location.hash.slice(1)) : null;
let awaitingInitialAnchor = Boolean(initialAnchor && hero && !hero.contains(initialAnchor) && !initialAnchor.contains(hero));
let anchorReached = false;
let boot = null, boundApp = null, starting = false, disposed = false, failed = false;
let paused = false, visible = false, introElapsed = 0, introStarted = false, introDone = false;
let pointer = null, touch = null, removeFrameTask = null, idle = null;
let controller = null, contentMotion = null;
const active = () => !paused && !reduced.matches && !explicitStatic && !connection?.saveData && !document.hidden && !filmDialog?.open;
const ui = target => target instanceof Element && Boolean(target.closest('a,button,input,select,textarea,summary,[role="button"],.hero__copy,dialog'));
function inside() {
  const r = hero.getBoundingClientRect();
  return r.bottom > 0 && r.top < innerHeight;
}
function setMode() {
  const state = boot?.getState();
  const ready = state?.status === 'ready' && !state.contextLost && !failed && !reduced.matches && !explicitStatic && !connection?.saveData;
  hero.classList.toggle('hero--webgl-ready', Boolean(ready));
  hero.dataset.heroState = ready ? 'ready' : failed || state?.status==='error' ? 'error' : 'poster';
  if (state?.status==='error') failed=true;
}
function updateVisualProgress(p) {
  hero.style.setProperty('--hero-progress', String(reduced.matches ? 0 : p));
  if (boundApp&&!boundApp.disposed) {
    boundApp.setVisible(visible&&p<.995);
  }
  if (!inside() && awaitingInitialAnchor) anchorReached = true;
  if (inside()) scheduleStart();
}
function updateMotion() {
  document.body.classList.toggle('motion-paused',paused||reduced.matches||explicitStatic||failed||Boolean(connection?.saveData));
  if(pauseButton){
    pauseButton.hidden=explicitStatic||reduced.matches||Boolean(connection?.saveData)||failed;
    pauseButton.textContent=paused?'Включить анимацию':'Остановить анимацию';
    pauseButton.setAttribute('aria-pressed',String(paused));
  }
  window.dispatchEvent(new CustomEvent('warm-motion-change',{detail:{paused:paused||reduced.matches||explicitStatic||failed||Boolean(connection?.saveData)}}));
  if(paused||reduced.matches){introDone=true;pointer=null;}
  if(boot) {
    if (paused !== boot.getState().paused) boot.setPaused(paused);
    if(boundApp&&!boundApp.disposed) boundApp.setSuspended(Boolean(filmDialog?.open));
    if (reduced.matches||connection?.saveData) boot.refresh();
  }
  setMode();
  contentMotion?.setActive(active()&&!failed);
  if(active())scheduleStart();
}
function frameTask(frame) {
  const app=boundApp;
  if(!app||app.disposed)return;
  const p=controller.progress;
  const w=app.world;
  // Absolute scroll progress is independent from the ambient simulation time.
  w.setCameraProgress(p);
  w.cameraRig.setPointer?.(...(pointer||[0,0]));
  if(!introDone&&!paused){
    if(!introStarted)introStarted=true;
    introElapsed+=frame.delta;
    if(introElapsed>=5.6||p>.025)introDone=true;
  }
  const intro=introDone?0:1-smoothStep(introElapsed/5.6);
  const transition=Math.sin(Math.PI*p);
  const settings={stoneDensity:1+.55*intro+.17*transition,waterDensity:1+.2*intro,
    hazeDensity:1+.3*intro+.29*transition,warmth:1+.15*intro};
  const old=w.steam.settings();
  if(Object.keys(settings).some(k=>Math.abs(old[k]-settings[k])>.005))w.steam.apply(settings);
  hero.style.setProperty('--hero-reveal',String(1-intro));
}
function syncBoot() {
  if(!boot||disposed)return;
  const app=boot.app;
  if(app&&app!==boundApp){
    removeFrameTask?.();
    boundApp=app;
    app.world.cameraRig.setWebsiteMode?.(true);
    app.world.setMotionEnabled(false);
    app.world.setCameraProgress(controller.progress);
    app.world.steam.apply({stoneDensity:1.55,waterDensity:1.2,hazeDensity:1.3,warmth:1.15});
    removeFrameTask=app.addFrameTask(frameTask);
    app.setVisible(visible&&controller.progress<.995);
    app.setSuspended(Boolean(filmDialog?.open));
    app.requestRender();
  } else if(!app&&boundApp){
    removeFrameTask?.();removeFrameTask=null;boundApp=null;
  }
  setMode();
}
async function start() {
  idle=null;
  if(starting||boot||failed||disposed||!active()||!inside())return;
  starting=true;
  try {
    const {bootScene}=await import('./scene/boot.js');
    if(disposed||!active()||!inside())return;
    boot=bootScene({container:stage,tuning:{website:true},steam:{stoneDensity:1.55,waterDensity:1.2,hazeDensity:1.3,warmth:1.15},
      onStateChange:()=>queueMicrotask(syncBoot),
      onError:()=>{failed=true;queueMicrotask(updateMotion);}
    });
    syncBoot();
  } catch(error) {
    failed=true;setMode();updateMotion();
  } finally {starting=false;}
}
function scheduleStart() {
  // Native hash scrolling can happen after load/idle. Don't pre-init a Hero that
  // is about to leave the viewport; unlock when the visitor actually returns.
  if(awaitingInitialAnchor){
    if(!inside()){anchorReached=true;return;}
    if(anchorReached||!location.hash)awaitingInitialAnchor=false;
    else return;
  }
  if(boot||starting||failed||disposed||idle!==null||!active()||!inside()||document.readyState!=='complete')return;
  if('requestIdleCallback' in window)idle=requestIdleCallback(start,{timeout:1600});
  else idle=setTimeout(start,200);
}
function interact(event,kind) {
  if(!boundApp||boundApp.disposed||!active()||!visible||ui(event.target))return;
  const w=boundApp.world;
  if(w.steamPointer(event.clientX,event.clientY,kind)||w.waterPointer(event.clientX,event.clientY,kind))boundApp.requestRender();
}
function setup() {
  if(!hero||!stage||!services)return;
  hero.dataset.heroState='poster';
  contentMotion=createContentMotion({services,video:document.getElementById('session'),about:document.getElementById('about')});
  controller=createScrollController(hero,services,updateVisualProgress,()=>contentMotion.scrolled());
  if('IntersectionObserver' in window){
    const observer=new IntersectionObserver(([entry])=>{
      visible=entry.isIntersecting;boundApp?.setVisible(visible&&controller.progress<.995);
      if(visible)scheduleStart();else{if(awaitingInitialAnchor)anchorReached=true;pointer=null;touch=null;}
    },{threshold:0});
    observer.observe(hero);
    window.addEventListener('pagehide',event=>{if(!event.persisted)observer.disconnect();});
  }else visible=inside();
  pauseButton?.addEventListener('click',()=>{paused=!paused;updateMotion();});
  reduced.addEventListener('change',updateMotion);
  connection?.addEventListener?.('change',updateMotion);
  filmDialog?.addEventListener('film-state-change',updateMotion);
  document.addEventListener('visibilitychange',updateMotion);
  window.addEventListener('load',scheduleStart,{once:true});
  window.addEventListener('pageshow',()=>{controller.refresh();updateMotion();});
  hero.addEventListener('pointermove',event=>{
    if(event.pointerType==='touch'){
      if(touch&&Math.hypot(event.clientX-touch.x,event.clientY-touch.y)>8)touch=null;
      return;
    }
    if(!ui(event.target)&&event.pointerType==='mouse'&&event.buttons===0){
      const r=stage.getBoundingClientRect();
      pointer=[Math.max(-1,Math.min(1,(event.clientX-r.left)/r.width*2-1)),Math.max(-1,Math.min(1,1-(event.clientY-r.top)/r.height*2))];
      interact(event,'move');
    }else pointer=null;
  },{passive:true});
  hero.addEventListener('pointerdown',event=>{
    if(ui(event.target)){touch=null;pointer=null;return;}
    if(event.pointerType==='touch')touch=event.isPrimary&&!touch?{id:event.pointerId,x:event.clientX,y:event.clientY}:null;
    else if(event.button===0)interact(event,'down');
  },{passive:true});
  hero.addEventListener('pointerup',event=>{
    if(touch?.id===event.pointerId&&Math.hypot(event.clientX-touch.x,event.clientY-touch.y)<=8)interact(event,'down');
    touch=null;
  },{passive:true});
  hero.addEventListener('pointercancel',()=>{touch=null;pointer=null;});
  hero.addEventListener('pointerleave',()=>{touch=null;pointer=null;});
  window.addEventListener('pagehide',event=>{
    if(event.persisted){contentMotion.setActive(false);return;}
    disposed=true;controller.dispose();contentMotion.dispose();removeFrameTask?.();boot?.dispose();
    if(idle!==null){if('cancelIdleCallback' in window)cancelIdleCallback(idle);else clearTimeout(idle);}
  });
  updateMotion();scheduleStart();
}
setup();
// Read-only diagnostics for verifying lifecycle; no visible lab controls or global debug state.
export function readHeroState(){return {status:hero?.dataset.heroState,progress:controller?.progress,paused,scene:boot?.getState()};}
export function getHeroApp(){return boundApp;}
