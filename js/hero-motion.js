/** One website scene, two stages. Both HTML sections work independently of WebGL. */
import { createScrollController, smoothStep } from './scene/core/scroll.js';
import { createContentMotion, sectionProgress } from './content-motion.js';
import { finalePose, SELECTED_FINALE } from './finale-camera.js';

const hero = document.querySelector('.hero');
const stage = hero?.querySelector('[data-hero-scene]');
const services = document.getElementById('services');
const pauseButton = hero?.querySelector('.steam-toggle');
const contact = document.getElementById('contact');
const finaleStage = contact?.querySelector('[data-finale-scene]');
const modalOpen = () => Boolean(document.querySelector('dialog[open]'));
const finaleCamera = (aspect,p) => finalePose(SELECTED_FINALE,aspect,p);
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
let mountedStage = null, desiredStage = null, finaleProgress = .5, lastFinaleProgress = null;
const active = () => !paused && !reduced.matches && !explicitStatic && !connection?.saveData && !document.hidden && !modalOpen();
const ui = target => target instanceof Element && Boolean(target.closest('a,button,input,select,textarea,summary,[role="button"],.hero__copy,dialog'));
function inView(el) {
  if(!el)return false;
  const r=el.getBoundingClientRect();
  return r.bottom>1&&r.top<innerHeight-1;
}
function setMode() {
  const state=boot?.getState();
  const ready=state?.status==='ready'&&!state.contextLost&&!failed&&!reduced.matches&&!explicitStatic&&!connection?.saveData;
  hero.classList.toggle('hero--webgl-ready',Boolean(ready&&mountedStage===stage));
  contact?.classList.toggle('contact--webgl-ready',Boolean(ready&&mountedStage===finaleStage));
  hero.dataset.heroState=ready?'ready':failed||state?.status==='error'?'error':'poster';
  if(contact)contact.dataset.finaleState=ready&&mountedStage===finaleStage?'ready':'poster';
  if(state?.status==='error')failed=true;
}
function refreshStage(){
  const heroInView=inView(hero);
  if(!heroInView&&awaitingInitialAnchor)anchorReached=true;
  visible=heroInView;
  const r=contact?.getBoundingClientRect();
  if(r)finaleProgress=sectionProgress(r.top,r.height,innerHeight);
  // Before the native initial hash jump, do not initialize the unseen Hero.
  const allowedHero=heroInView&&(!awaitingInitialAnchor||anchorReached||!location.hash);
  desiredStage=allowedHero&&(controller?.progress??0)<.995?stage:inView(finaleStage)?finaleStage:null;
  if(boundApp&&!boundApp.disposed){
    const app=boundApp;
    if(desiredStage&&desiredStage!==mountedStage){
      app.setVisible(false);
      hero.classList.remove('hero--webgl-ready');
      contact?.classList.remove('contact--webgl-ready');
      mountedStage=desiredStage;
      pointer=null;touch=null;
      app.world.cameraRig.setFinalePose(mountedStage===finaleStage?finaleCamera:null,finaleProgress);
      lastFinaleProgress=finaleProgress;
      app.world.setCameraProgress(controller?.progress??0);
      app.moveStage(mountedStage);
      // Paint the new pose before unveiling, even when manually paused.
      if(!modalOpen()&&!document.hidden)app.requestRender();
      setMode();
    }
    app.setVisible(Boolean(desiredStage));
  }
  if(desiredStage)scheduleStart();
}
function updateVisualProgress(p) {
  hero.style.setProperty('--hero-progress',String(reduced.matches?0:p));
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
    if(boundApp&&!boundApp.disposed) boundApp.setSuspended(modalOpen());
    if (reduced.matches||connection?.saveData) boot.refresh();
  }
  refreshStage();setMode();
  contentMotion?.setActive(active()&&!failed);
  if(active())scheduleStart();
}
function frameTask(frame) {
  const app=boundApp;
  if(!app||app.disposed)return;
  const p=controller.progress;
  const w=app.world;
  // Absolute scroll progress is independent from the ambient simulation time.
  if(mountedStage===finaleStage){
    const old=w.steam.settings();
    if(Math.abs(old.stoneDensity-1)>.005||Math.abs(old.waterDensity-1)>.005||Math.abs(old.hazeDensity-1)>.005||Math.abs(old.warmth-1)>.005)w.steam.apply({stoneDensity:1,waterDensity:1,hazeDensity:1,warmth:1});
    if(lastFinaleProgress!==finaleProgress){w.cameraRig.setFinalePose(finaleCamera,finaleProgress);lastFinaleProgress=finaleProgress;}
    return;
  }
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
    mountedStage=app.host.container;
    app.setVisible(false);
    app.setSuspended(modalOpen());
    if(mountedStage===finaleStage){app.world.cameraRig.setFinalePose(finaleCamera,finaleProgress);lastFinaleProgress=finaleProgress;}
    if(desiredStage===mountedStage&&!modalOpen()&&!document.hidden)app.requestRender();
    refreshStage();
  } else if(!app&&boundApp){
    removeFrameTask?.();removeFrameTask=null;boundApp=null;mountedStage=null;
  }
  setMode();
}
async function start() {
  idle=null;
  if(starting||boot||failed||disposed||!active()||!desiredStage)return;
  starting=true;
  try {
    const {bootScene}=await import('./scene/boot.js');
    if(disposed||!active()||!desiredStage)return;
    boot=bootScene({container:desiredStage,tuning:{website:true},steam:{stoneDensity:1.55,waterDensity:1.2,hazeDensity:1.3,warmth:1.15},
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
  if(awaitingInitialAnchor&&(anchorReached||!location.hash))awaitingInitialAnchor=false;
  if(boot||starting||failed||disposed||idle!==null||!active()||!desiredStage||document.readyState!=='complete')return;
  if('requestIdleCallback' in window)idle=requestIdleCallback(start,{timeout:1600});
  else idle=setTimeout(start,200);
}
function interact(event,kind) {
  if(!boundApp||boundApp.disposed||!active()||!visible||mountedStage!==stage||ui(event.target))return;
  const w=boundApp.world;
  if(w.steamPointer(event.clientX,event.clientY,kind)||w.waterPointer(event.clientX,event.clientY,kind))boundApp.requestRender();
}
function setup() {
  if(!hero||!stage||!services)return;
  hero.dataset.heroState='poster';
  contentMotion=createContentMotion({services,video:document.getElementById('session'),about:document.getElementById('about'),gift:document.getElementById('gift'),reviews:document.getElementById('reviews'),contact});
  controller=createScrollController(hero,services,updateVisualProgress,()=>{contentMotion.scrolled();refreshStage();});
  if('IntersectionObserver' in window){
    const observer=new IntersectionObserver(refreshStage,{threshold:0});
    observer.observe(hero);
    if(finaleStage)observer.observe(finaleStage);
    window.addEventListener('pagehide',event=>{if(!event.persisted)observer.disconnect();});
  }
  pauseButton?.addEventListener('click',()=>{paused=!paused;updateMotion();});
  reduced.addEventListener('change',updateMotion);
  connection?.addEventListener?.('change',updateMotion);
  document.addEventListener('warm-modal-change',updateMotion);
  document.addEventListener('visibilitychange',updateMotion);
  window.addEventListener('load',refreshStage,{once:true});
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
export function readHeroState(){return {status:hero?.dataset.heroState,stage:mountedStage===finaleStage&&finaleStage?'finale':mountedStage===stage?'hero':null,progress:controller?.progress,finaleProgress,paused,scene:boot?.getState()};}
export function getHeroApp(){return boundApp;}
