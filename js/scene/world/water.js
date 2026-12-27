import * as T from '../../vendor/three/three.module.js';
import {effectSettings} from './candle.js';
import {WATER_DEFAULTS} from '../config.js';
import {createReflections} from './reflections.js';
import {waterVertex,waterFragment} from '../shaders/water.js';
const Y=-.117,LIFE=4.5;
const LEVELS={ULTRA:[3,384,1/14,6,56],HIGH:[2,240,1/10,4,36],MEDIUM:[1,144,1/8,3,20],LOW:[0,96,1/6,2,12]};
export function createWater({root,renderer,camera,profile,input,ground,slate,stones,candle}){
  let settings=effectSettings(WATER_DEFAULTS,WATER_DEFAULTS,input);
  let tier=profile.name, level=LEVELS[tier]||LEVELS.LOW, time=0,phase=0,nextRing=0,events=0,lastHover=-Infinity, disposed=false;
  const rings=Array.from({length:6},()=>new T.Vector4(0,0,-10,0));
  const stoneBounds=stones.map(()=>new T.Vector4());
  const reflections=createReflections(renderer,stones,slate,candle,Y);
  const uniforms={uTime:{value:0},uPhase:{value:0},uTier:{value:level[0]},uAmp:{value:1},uReflection:{value:1},uWax:{value:1},
    uFlame:{value:candle.state.position},uCandleBase:{value:candle.group.position},uIntensity:{value:1},
    uMirror:{value:reflections.matrix},uMap:{value:null},uPlanar:{value:0},uRings:{value:rings},uCapacity:{value:level[3]},uRingPower:{value:1},uRingFrequency:{value:1},
    uStoneBounds:{value:stoneBounds}};
  const mat=new T.ShaderMaterial({uniforms,vertexShader:waterVertex,fragmentShader:waterFragment,transparent:true,depthWrite:false});
  const mesh=new T.Mesh(new T.PlaneGeometry(58,58,level[4],level[4]),mat);
  mesh.name='ritual-water';mesh.rotation.x=-Math.PI/2;mesh.position.y=Y;mesh.renderOrder=-1;root.add(mesh);
  const ray=new T.Raycaster(),ndc=new T.Vector2(),hit=new T.Vector3(), plane=new T.Plane(new T.Vector3(0,1,0),-Y);
  const blockers=[...slate.children,...stones], hits=[];
  const touch=new T.Vector2(-999,-999);
  let hoverTime=-1;
  function mirrorSettings(){
    const want=settings.enabled && settings.reflectionStrength>0 && (settings.reflectionQuality==='PLANAR' || (settings.reflectionQuality==='AUTO' && level[0]>=2));
    reflections.configure(want?level[1]:0);uniforms.uMap.value=reflections.texture;uniforms.uPlanar.value=want?1:0;reflections.refresh();
  }
  function refreshObjects(){
    for(let i=0;i<stones.length;i++){
      const s=stones[i],b=s.geometry.boundingBox;
      stoneBounds[i].set(s.position.x,s.position.y+(b.min.y+b.max.y)*.5,s.position.z,(b.max.x-b.min.x)*.5);
    }
    reflections.refresh();
  }
  function sync(){
    mesh.visible=settings.enabled;ground.visible=!settings.enabled;
    uniforms.uTime.value=time; uniforms.uPhase.value=phase;
    uniforms.uAmp.value=settings.waveAmplitude; uniforms.uReflection.value=settings.reflectionStrength;
    uniforms.uWax.value=candle.group.visible?1:0;uniforms.uIntensity.value=candle.state.intensity;
    uniforms.uRingPower.value=settings.rippleStrength;uniforms.uRingFrequency.value=settings.rippleFrequency;
  }
  function add(x,z,strength){
    if(disposed||!settings.enabled||settings.rippleStrength<=0||settings.rippleFrequency<=0)return false;
    rings[nextRing].set(x,z,time,strength);
    nextRing=(nextRing+1)%level[3];events++;return true;
  }
  function pointer(x,y,kind){
    if(disposed||!settings.enabled||!Number.isFinite(x)||!Number.isFinite(y)||settings.rippleStrength<=0||settings.rippleFrequency<=0)return false;
    if(kind!=='move' && kind!=='down')return false;
    if(kind==='move'){
      // Sample actual pointer speed independently from the event quota. Fast sweeps
      // and the initial pointerenter never make rings; slow glides remain almost imperceptible.
      const now=performance.now(),dt=now-hoverTime,dx=x-touch.x,dy=y-touch.y;
      touch.set(x,y);hoverTime=now;
      if(dt<=0 || dt>380 || (dx*dx+dy*dy)>Math.pow(.33*dt,2) || dx*dx+dy*dy<.20 || time-lastHover<.32/settings.rippleFrequency)return false;
      lastHover=time;
    }
    const rect=renderer.domElement.getBoundingClientRect();
    if(!rect.width||!rect.height||x<rect.left||y<rect.top||x>rect.right||y>rect.bottom)return false;
    ndc.set((x-rect.left)/rect.width*2-1,1-(y-rect.top)/rect.height*2);
    ray.setFromCamera(ndc,camera);
    if(!ray.ray.intersectPlane(plane,hit))return false;
    // Match the shader's visible water extent, not the much larger backing plane.
    const opacity=(1-T.MathUtils.smoothstep(Math.hypot(hit.x-.3,hit.z),3.1,10.8))
      *(.24+.76*T.MathUtils.smoothstep(hit.z,-7.3,-1.3));
    if(opacity<=.01)return false;
    ray.far=ray.ray.origin.distanceTo(hit)+.007;hits.length=0;
    for(const obj of blockers){
      ray.intersectObject(obj,false,hits);
      if(hits.length) return false;
    }
    if(candle.group.visible) {
      for(const obj of candle.occluders){if(obj.visible)ray.intersectObject(obj,false,hits);if(hits.length)return false;}
      if(candle.blocksFlame(ray.ray,ray.far))return false;
    }
    return add(hit.x,hit.z,kind==='move'?.12:1);
  }
  function testRipple(){
    // Choose a genuinely visible patch even after orbiting or changing the camera.
    const r=renderer.domElement.getBoundingClientRect();
    for(const y of [.76,.88,.64,.48])for(const x of [.40,.68,.22,.85,.1]){
      if(pointer(r.left+r.width*x,r.top+r.height*y,'down'))return true;
    }
    return false;
  }
  sync();refreshObjects();mirrorSettings();
  return {mesh, pointer,testRipple,
    settings:()=>({...settings}),refreshObjects,
    beforeRender(){if(!disposed && settings.enabled)reflections.render(camera,time,level[2]);},
    onContextRestored(){reflections.refresh();},
    apply(input){settings=effectSettings(WATER_DEFAULTS,settings,input);if(!settings.enabled)rings.forEach(r=>r.w=0);sync();mirrorSettings();return {...settings};},
    applyQuality(p){if(tier!==p.name){tier=p.name;level=LEVELS[tier]||LEVELS.LOW;
      mesh.geometry.dispose();mesh.geometry=new T.PlaneGeometry(58,58,level[4],level[4]);
      nextRing=0;rings.forEach(r=>r.w=0);
      uniforms.uTier.value=level[0]; uniforms.uCapacity.value=level[3];}
      mirrorSettings();refreshObjects();},
    update(dt){if(settings.enabled){time+=dt;phase+=dt*settings.waveSpeed;}sync();},
    getStats(){return {tier,time,phase,activeRipples:rings.slice(0,level[3]).filter(r=>r.w>0 && time-r.z<LIFE).length,
      rippleCapacity:level[3],rippleEvents:events,reflectionMode:!settings.enabled||!settings.reflectionStrength?'OFF':reflections.size?'PLANAR':'ANALYTIC',
      reflectionSize:reflections.size,reflectionTargets:reflections.size?1:0,reflectionPasses:reflections.passes,waterY:Y};},
    dispose(){if(disposed)return;disposed=true;root.remove(mesh);reflections.dispose();mat.dispose();mesh.geometry.dispose();}
  };
}
