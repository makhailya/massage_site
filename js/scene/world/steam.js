import * as T from '../../vendor/three/three.module.js';
import {STEAM_DEFAULTS} from '../config.js';
import {steamVertex,steamFragment} from '../shaders/steam.js';

// [azimuth, height intervals, sheets per hot source, stone sources, water lobes, haze lobes]
const LEVELS={LOW:[10,22,2,2,2,1],MEDIUM:[14,30,2,3,3,2],HIGH:[20,42,3,3,3,2],ULTRA:[24,50,3,3,3,2]};
const CAPACITY=4,LIFE=3.6;
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
function sanitize(base,input={}){
  const next={...base};
  for(const key of Object.keys(STEAM_DEFAULTS)){
    if(input?.[key]===undefined)continue;
    if(key==='enabled'){if(typeof input[key]==='boolean')next.enabled=input.enabled;continue;}
    if(key==='steamQuality'){if(['AUTO','HIGH','MEDIUM','LOW'].includes(input[key]))next[key]=input[key];continue;}
    const v=input[key];if(typeof v==='number' && Number.isFinite(v))next[key]=clamp(v,0,key==='progress'?1:2);
  }
  return next;
}
// A tiny tile of smooth, seeded scalar noise, generated once and shared by all three layers.
// Both octaves wrap across the texture's six faces, so advected structures never jump.
function noiseTile(){
  const size=32, data=new Uint8Array(size**3), smooth=t=>t*t*(3-2*t), mix=(a,b,t)=>a+(b-a)*t;
  function val(x,y,z){let n=Math.imul(x+23,73856093)^Math.imul(y+7,19349663)^Math.imul(z+11,83492791);n=Math.imul(n^(n>>>16),0x45d9f3b);return ((n^(n>>>16))>>>0)/4294967295;}
  function lattice(x,y,z,k){
    x=x*k/size;y=y*k/size;z=z*k/size;
    const i=Math.floor(x),j=Math.floor(y),l=Math.floor(z),a=smooth(x-i),b=smooth(y-j),c=smooth(z-l);
    const v=(dx,dy,dz)=>val((i+dx)%k,(j+dy)%k,(l+dz)%k);
    return mix(mix(mix(v(0,0,0),v(1,0,0),a),mix(v(0,1,0),v(1,1,0),a),b),
      mix(mix(v(0,0,1),v(1,0,1),a),mix(v(0,1,1),v(1,1,1),a),b),c);
  }
  for(let z=0;z<size;z++)for(let y=0;y<size;y++)for(let x=0;x<size;x++)
    data[x+size*(y+size*z)]=Math.round(255*(.78*lattice(x,y,z,8)+.22*lattice(x,y,z,16)));
  const tex=new T.Data3DTexture(data,size,size,size);tex.name='steam-periodic-noise';tex.format=T.RedFormat;tex.type=T.UnsignedByteType;
  tex.minFilter=tex.magFilter=T.LinearFilter;tex.wrapS=tex.wrapT=tex.wrapR=T.RepeatWrapping;tex.unpackAlignment=1;tex.needsUpdate=true;return tex;
}
function makeLayer(layer,level){
  const az=layer?Math.max(10,level[0]):level[0], steps=layer?Math.ceil(az*.59):level[1];
  const cells=layer===0?level[3]:level[layer+3], bands=layer===0?level[2]:1;
  const pos=[],attr=[],idx=[];
  for(let i=0;i<cells;i++)for(let band=0;band<bands;band++){
    const start=pos.length/3;
    for(let j=0;j<=steps;j++)for(let k=0;k<az;k++){
      const phi=k*Math.PI*2/az;
      pos.push(Math.cos(phi),j/steps,Math.sin(phi));attr.push(i,band);
    }
    for(let j=0;j<steps;j++)for(let k=0;k<az;k++){
      const a=start+j*az+k,b=start+j*az+(k+1)%az;
      idx.push(a,a+az,b,b,a+az,b+az);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geo.setAttribute('aCell',new T.Float32BufferAttribute(attr,2));geo.setIndex(idx);return geo;
}
function chooseTier(profile,s){
  const supported=Object.keys(LEVELS);
  const max=supported.indexOf(profile?.name??profile);
  const chosen=s.steamQuality==='AUTO'?max:Math.min(max,supported.indexOf(s.steamQuality));
  return supported[Math.max(0,chosen)]??'LOW';
}
export function createSteam({root,renderer,camera,profile,input,stones,slate,candle,water}){
  let s=sanitize(STEAM_DEFAULTS,input), tier=chooseTier(profile,s),clock=0,flow=0,eventCount=0,nextEvent=0,active=0,disposed=false,lastMove=-10;
  const group=new T.Group();group.name='thermal-atmosphere';root.add(group);
  const tex=noiseTile(),anchors=Array.from({length:3},()=>new T.Vector3());
  const ev=Array.from({length:CAPACITY},()=>new T.Vector4(0,0,0,-10));
  const push=Array.from({length:CAPACITY},()=>new T.Vector2(.88,.24));
  const uni=v=>({value:v});
  const uniforms={uClock:uni(0),uFlow:uni(0),uEvent:uni(ev),uPush:uni(push),uAnchor:uni(anchors),uFlame:uni(candle.state.position),
    uTurb:uni(1),uSwirl:uni(1),uWarm:uni(1),uLight:uni(1),uInteract:uni(1),uDiss:uni(1),uNoise:uni(tex),uEventLive:uni(0)};
  const level=()=>LEVELS[tier];
  const layers=['stone-steam','water-mist','ambient-haze'].map((name,i)=>{
    const mat=new T.ShaderMaterial({defines:{LAYER:i},uniforms:{...uniforms,uDensity:uni(1)},vertexShader:steamVertex,
      fragmentShader:steamFragment,transparent:true,depthWrite:false,depthTest:true,side:T.FrontSide});
    mat.name=name;
    const mesh=new T.Mesh(makeLayer(i,level()),mat);mesh.name=name;mesh.frustumCulled=false;mesh.renderOrder=5-i;
    group.add(mesh);return mesh;
  });
  const ray=new T.Raycaster(),ndc=new T.Vector2(),hit=new T.Vector3(),probe=new T.Vector3(),tmp=new T.Vector3(),hits=[];
  const down=new T.Vector3(0,-1,0), blockers=[...stones,...slate.children];
  const lastNDC=new T.Vector2(),right=new T.Vector3(),up=new T.Vector3();
  function refreshObjects(){
    if(disposed)return;
    for(let i=0;i<3;i++){
      const mesh=stones[[2,1,0][i]];if(!mesh)continue;
      mesh.updateWorldMatrix(true,false);const b=mesh.geometry.boundingBox;
      const x=(b.max.x+b.min.x)*.5+(b.max.x-b.min.x)*[.035,-.23,-.35][i];
      const z=(b.max.z+b.min.z)*.5+(b.max.z-b.min.z)*[-.08,-.28,-.04][i];
      tmp.set(x,b.max.y+.2,z);mesh.localToWorld(tmp);ray.set(tmp,down);ray.far=Infinity;hits.length=0;ray.intersectObject(mesh,false,hits);
      if(hits.length)anchors[i].copy(hits[0].point);else{tmp.set(0,b.max.y,0);anchors[i].copy(mesh.localToWorld(tmp));}
      anchors[i].y-=.011;
    }
  }
  function sync(){
    const reveal=s.progress;
    group.visible=s.enabled && reveal>0;
    for(let i=0;i<3;i++){
      const density=i===0?s.stoneDensity:i===1?(water.mesh.visible?s.waterDensity:0):s.hazeDensity;
      layers[i].visible=density>0;layers[i].material.uniforms.uDensity.value=density*reveal;
    }
    uniforms.uClock.value=clock;uniforms.uFlow.value=flow;uniforms.uDiss.value=s.dissipation;
    uniforms.uTurb.value=s.turbulence;uniforms.uSwirl.value=s.swirlIntensity;uniforms.uInteract.value=s.interactionStrength;
    uniforms.uWarm.value=s.warmth;uniforms.uLight.value=candle.group.visible?candle.state.intensity:0;uniforms.uEventLive.value=active;
  }
  function update(dt=0){
    if(disposed)return;
    if(s.enabled && Number.isFinite(dt) && dt>0){dt=Math.min(.1,dt);clock+=dt;flow+=dt*.86*s.riseSpeed;}
    active=0;for(let i=0;i<CAPACITY;i++)if(clock-ev[i].w<LIFE)active++;
    sync();
  }
  function applyQuality(p){
    if(disposed)return;profile=p;const q=chooseTier(profile,s);
    if(q!==tier){tier=q;for(let i=0;i<3;i++){const old=layers[i].geometry;layers[i].geometry=makeLayer(i,level());old.dispose();}}
  }
  function apply(next){
    if(disposed)return {...s};
    s=sanitize(s,next);
    if(!s.enabled||s.progress<=0||s.interactionStrength===0){for(const e of ev)e.w=-10;active=0;}
    applyQuality(profile);sync();return {...s};
  }
  // Mirror the medial axis of the GPU field for bounded picking. No ray hits the huge
  // world plane, the invisible housing, or background simply because its screen bbox overlaps.
  function centre(h,i,out){
    const src=i*2.7,ph=flow*(1+.055*i),unit=[1,.71,.55][i],sway=(.052+.19*h)*(.35+.65*s.swirlIntensity),curl=h*(.016+.040*h)*s.turbulence;
    const x=h*(.56-Math.sin(src)*.13)+sway*(Math.sin(h*6.6-ph*.53+src)-Math.sin(-ph*.53+src))+curl*Math.sin(h*12.7-ph*.84+src*.8);
    const z=-.055*h+sway*(Math.cos(h*5.2-ph*.42+src)-Math.cos(-ph*.42+src))+curl*Math.cos(h*10.4-ph*.61+src*.66);
    return out.copy(anchors[i]).add(tmp.set(x*unit,h*[1.80,1.12,.84][i],z*unit));
  }
  function pick(){
    let dist=Infinity;
    for(let i=0;i<level()[3];i++)for(let j=1;j<=17;j++){
      const h=.075+j*.041;centre(h,i,probe);
      const r=(.044+.104*h)*(i===0?1:i===1?.71:.55),d2=ray.ray.distanceSqToPoint(probe);
      if(d2>=r*r)continue;
      ray.ray.closestPointToPoint(probe,tmp);
      const t=tmp.distanceTo(ray.ray.origin)-Math.sqrt(r*r-d2);if(t>0&&t<dist){dist=t;ray.ray.at(t,hit);}
    }
    if(!Number.isFinite(dist))return false;
    ray.far=dist-.006;hits.length=0;
    for(const obj of blockers){if(obj.visible)ray.intersectObject(obj,false,hits);if(hits.length)return false;}
    if(candle.group.visible)for(const obj of candle.occluders){if(obj.visible)ray.intersectObject(obj,false,hits);if(hits.length)return false;}
    return !candle.blocksFlame?.(ray.ray,dist);
  }
  function pointer(x,y,kind){
    if(disposed||!s.enabled||s.progress<=0||s.interactionStrength<=0||s.stoneDensity<=.006||!Number.isFinite(x)||!Number.isFinite(y)||(kind!=='down'&&kind!=='move'))return false;
    const r=renderer.domElement.getBoundingClientRect();if(!r.width||!r.height||x<r.left||x>r.right||y<r.top||y>r.bottom)return false;
    ndc.set((x-r.left)/r.width*2-1,1-(y-r.top)/r.height*2);
    const dx=ndc.x-lastNDC.x,dy=ndc.y-lastNDC.y;lastNDC.copy(ndc);
    ray.far=Infinity;ray.setFromCamera(ndc,camera);
    if(!pick())return false;
    // A hit still consumes the pointer while throttled, so it cannot make a ripple beneath visible gas.
    if(kind==='move' && (clock-lastMove<.22 || dx*dx+dy*dy<1e-8))return true;
    if(kind==='move')lastMove=clock;
    right.setFromMatrixColumn(camera.matrixWorld,0);up.setFromMatrixColumn(camera.matrixWorld,1);
    const scroll=kind==='move' && dx*dx+dy*dy>.000001;
    const vx=scroll?dx:.82,vz=scroll?dy:.37;
    const dir=push[nextEvent];dir.set(right.x*vx+up.x*vz,right.z*vx+up.z*vz);if(dir.lengthSq()<1e-8)dir.set(1,0);
    dir.normalize();if(kind==='move')dir.multiplyScalar(.67);
    ev[nextEvent].set(hit.x,hit.y,hit.z,clock);nextEvent=(nextEvent+1)%CAPACITY;eventCount++;active=Math.min(active+1,CAPACITY);uniforms.uEventLive.value=active;return true;
  }
  function testInteraction(){
    if(disposed||!s.enabled||s.progress<=0||s.stoneDensity<=.006)return false;
    camera.updateWorldMatrix(true,false);
    const rect=renderer.domElement.getBoundingClientRect();
    for(const h of [.31,.18,.44,.60,.09,.13,.23,.38,.72]){
      centre(h,0,probe);probe.project(camera);
      if(probe.z>=-1&&probe.z<=1 && pointer(rect.left+(probe.x+1)*rect.width*.5,rect.top+(1-probe.y)*rect.height*.5,'down'))return true;
    }return false;
  }
  function interactionPoint(){
    if(disposed||!s.enabled||s.progress<=0||s.stoneDensity<=.006)return null;
    camera.updateWorldMatrix(true,false);
    const rect=renderer.domElement.getBoundingClientRect();
    for(const h of [.31,.18,.44,.60,.09,.13,.23,.38,.72]){
      centre(h,0,probe);probe.project(camera);
      if(Math.abs(probe.x)>=1||Math.abs(probe.y)>=1||Math.abs(probe.z)>=1)continue;
      ndc.set(probe.x,probe.y);ray.far=Infinity;ray.setFromCamera(ndc,camera);
      const x=rect.left+(ndc.x+1)*rect.width*.5,y=rect.top+(1-ndc.y)*rect.height*.5;
      if(pick())return {x,y};
    }return null;
  }
  function getStats(){
    return {tier,quality:tier,time:clock,phase:flow,activeEvents:active,eventCount,eventCapacity:CAPACITY,capacity:CAPACITY,progress:s.progress,
      layers:{stone:group.visible&&layers[0].visible,water:group.visible&&layers[1].visible,haze:group.visible&&layers[2].visible},
      sources:level()[3],get interactionPoint(){return interactionPoint();},sourcePositions:anchors.map(v=>v.toArray()),sheetsPerSource:level()[2],triangles:disposed?0:layers.reduce((v,m)=>v+m.geometry.index.count/3,0),
      geometries:disposed?0:3,materials:disposed?0:3,noiseTextures:disposed?0:1,renderTargets:0,
      uniformsFinite:[clock,flow,uniforms.uLight.value,...Object.values(s).filter(v=>typeof v==='number')].every(Number.isFinite),disposed};
  }
  refreshObjects();sync();
  return {group,settings:()=>({...s}),apply,applyQuality,update,refreshObjects,pointer,testInteraction,
    setProgress(v){if(Number.isFinite(v)){s.progress=clamp(v,0,1);sync();}return s.progress;}, getStats,
    onContextRestored(){if(!disposed)tex.needsUpdate=true;},
    dispose(){if(disposed)return;disposed=true;root.remove(group);for(const mesh of layers){mesh.geometry.dispose();mesh.material.dispose();}tex.dispose();group.clear();}
  };
}
