import * as T from '../../vendor/three/three.module.js';
import {flameVertex,flameFragment,glowVertex,glowFragment} from '../shaders/flame.js';
import {disposeObject3D} from '../core/lifecycle.js';
import {CANDLE_DEFAULTS} from '../config.js';

const PLACEMENTS={'zen-stack':[1.84,-.003,-.53],'natural-spa':[1.90,-.003,.09],'editorial-hero':[-.68,-.003,-.63]};
export function candlePosition(composition){return PLACEMENTS[composition] || PLACEMENTS['zen-stack'];}
const TOP=1.095, POOL=1.023, FIRE_BASE=1.052, FIRE_HEIGHT=.478;
export function effectSettings(defaults,old,input={}) {
  const next={...old};
  if (!input || typeof input!=='object') return next;
  for(const key of Object.keys(defaults)) {
    if (!Object.hasOwn(input,key)) continue;
    const v=input[key];
    if (typeof defaults[key]==='number') { if(typeof v==='number' && Number.isFinite(v)) next[key]=T.MathUtils.clamp(v,0,2); }
    else if(typeof defaults[key]==='boolean' && typeof v==='boolean') next[key]=v;
    else if(key==='reflectionQuality' && ['AUTO','PLANAR','ANALYTIC'].includes(v)) next[key]=v;
  }
  return next;
}
function waxGeometry(segments){
  // Closed lathed wall, rolled lip, then a shallow concave melt bowl, all one continuous skin.
  const profile=[[.001,0],[.362,0],[.391,.012],[.398,.035],[.4,.15],[.4,.43],[.401,.77],
    [.401,1.01],[.399,1.065],[.392,1.087],[.378,TOP],[.357,TOP-.007],[.326,1.065],[.27,1.043],[.202,1.027],[.09,POOL],[.001,POOL]];
  const g=new T.LatheGeometry(profile.map(([r,y])=>new T.Vector2(r,y)),segments);
  const a=g.attributes.position;
  for(let i=0;i<a.count;i++){
    const x=a.getX(i), y=a.getY(i),z=a.getZ(i),theta=Math.atan2(z,x),r=Math.hypot(x,z);
    const bulge=1.+.007*Math.sin(3*theta+.5)+.004*Math.sin(7*theta+y*1.6)+.002*Math.cos(11*theta-2*y);
    const lip=T.MathUtils.smoothstep(y,.90,1.08)*T.MathUtils.smoothstep(r,.18,.37);
    a.setXYZ(i,x*bulge,y+lip*(.012*Math.sin(3*theta+.7)+.007*Math.sin(5*theta-.2)),z*bulge);
  }
  g.computeVertexNormals();
  const normals=g.attributes.normal,rows=profile.length;
  const left=new T.Vector3(),right=new T.Vector3();
  for(let j=0;j<rows;j++){
    left.fromBufferAttribute(normals,j);right.fromBufferAttribute(normals,segments*rows+j);left.add(right).normalize();
    normals.setXYZ(j,left.x,left.y,left.z);normals.setXYZ(segments*rows+j,left.x,left.y,left.z);
  }
  return g;
}
function fireGeometry(segments){
  const profile=[], steps=24;
  for(let i=0;i<=steps;i++){
    const h=i/steps; const r=.077*Math.pow(Math.sin(Math.PI*h),.63)*(1-.72*h);
    profile.push(new T.Vector2(Math.max(.00025,r),FIRE_HEIGHT*h));
  }
  return new T.LatheGeometry(profile,segments);
}
const shellSegments={ULTRA:80,HIGH:64,MEDIUM:40,LOW:24};
function noise(t,seed){
  const hash=k=>{const f=Math.sin(k*127.1+seed*79.7)*43758.5453; return 2*(f-Math.floor(f))-1;};
  const i=Math.floor(t), f=t-i;return T.MathUtils.lerp(hash(i),hash(i+1),f*f*(3-2*f));
}

export function createCandle(parent,profile,input,composition){
  const group=new T.Group();group.name='ritual-candle';group.position.set(...candlePosition(composition));group.scale.set(1.15,.86,1.15);parent.add(group);
  let settings=effectSettings(CANDLE_DEFAULTS,CANDLE_DEFAULTS,input);
  const waxGlow={value:1};
  const wax=new T.MeshPhysicalMaterial({color:0xbeb9a8,roughness:.69,metalness:0,clearcoat:.06,clearcoatRoughness:.65});
  wax.onBeforeCompile=s=>{
    s.uniforms.uWaxGlow=waxGlow;
    s.vertexShader=s.vertexShader.replace('#include <common>','#include <common>\nvarying vec3 vWax;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvWax=position;');
    s.fragmentShader=s.fragmentShader.replace('#include <common>','#include <common>\nvarying vec3 vWax; uniform float uWaxGlow;')
      .replace('#include <color_fragment>',`#include <color_fragment>
      float meltDepth=length(vec3(vWax.x,.96*(vWax.y-1.11),vWax.z));
      float streak=sin(vWax.y*62. + 2.4*sin(vWax.x*13. + vWax.z*29.) + .69*sin(vWax.x*61.-vWax.y*36.));
      float skinGrain=sin(vWax.x*201.+vWax.y*109.+sin(vWax.z*181.))*sin(vWax.y*223.-vWax.z*113.);
      diffuseColor.rgb *= (.97+.022*skinGrain+.019*streak)*mix(vec3(.33,.32,.30),vec3(.73,.65,.53),smoothstep(.01,.94,vWax.y));`)
      .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
      float bowl=(1.-smoothstep(.15,.36,length(vWax.xz)))*smoothstep(.97,1.02,vWax.y);
      roughnessFactor=mix(roughnessFactor*(.96+.037*streak),.26,bowl);`)
      .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
      totalEmissiveRadiance+=vec3(1.75,.54,.076)*exp(-5.3*meltDepth)*uWaxGlow;
      totalEmissiveRadiance+=vec3(.26,.061,.006)*smoothstep(.50,1.10,vWax.y)*uWaxGlow;`);
  };
  const body=new T.Mesh(waxGeometry(shellSegments[profile.name]||40),wax);
  body.name='wax-pillar';body.castShadow=true;body.receiveShadow=true;group.add(body);
  const pool=new T.Mesh(new T.SphereGeometry(1,32,12),new T.MeshPhysicalMaterial({color:0xc29d69,roughness:.23,clearcoat:.8,clearcoatRoughness:.12}));
  pool.position.y=POOL+.001;pool.scale.set(.178,.006,.165);pool.name='melt-pool';group.add(pool);
  const wickCurve=new T.QuadraticBezierCurve3(new T.Vector3(0,POOL,0),new T.Vector3(.012,1.084,0),new T.Vector3(-.011,1.11,.007));
  const wick=new T.Mesh(new T.TubeGeometry(wickCurve,7,.009,7,false),new T.MeshStandardMaterial({color:0x241914,roughness:.96}));
  wick.name='charred-wick';group.add(wick);
  const emberMat=new T.MeshBasicMaterial({color:new T.Color().setRGB(.83,.095,.011)});
  const ember=new T.Mesh(new T.SphereGeometry(.009,8,6),emberMat);
  ember.name='wick-ember';ember.position.copy(wickCurve.v2);group.add(ember);
  const uniforms={uShape:{value:new T.Vector4(1,1,0,0)},uIntensity:{value:1}};
  const flame=new T.Mesh(fireGeometry(profile.name==='LOW'?12:profile.name==='MEDIUM'?20:28),new T.ShaderMaterial({vertexShader:flameVertex,fragmentShader:flameFragment,uniforms,transparent:true,depthWrite:false}));
  flame.name='flame-envelope';flame.position.set(-.002,FIRE_BASE,.002);flame.renderOrder=3;group.add(flame);
  const glow=new T.Mesh(new T.PlaneGeometry(.53,.65),new T.ShaderMaterial({vertexShader:glowVertex,fragmentShader:glowFragment,uniforms:{uIntensity:uniforms.uIntensity},transparent:true,blending:T.AdditiveBlending,depthWrite:false}));
  glow.name='flame-local-scatter';glow.position.set(0,FIRE_BASE+.19,0);glow.renderOrder=2;group.add(glow);
  const light=new T.PointLight(0xffae60,1.6,4.2,2);
  light.name='flame-light';light.castShadow=false;group.add(light);
  const state={time:0,intensity:1,height:1,width:1,tiltX:0,tiltZ:0,tipOffset:0,warmth:1940,position:new T.Vector3()};
  let phase=0, tier=profile.name;
  function update(dt=0){
    group.visible=settings.enabled;
    if(settings.enabled){state.time+=dt;phase+=dt*settings.flickerSpeed;}
    const a=noise(phase*1.23,2),b=noise(phase*3.47,7),c=noise(phase*.47,12);
    const flick=settings.flickerStrength, sway=(a*.64+c*.36)*flick;
    state.height=1+(.033*a+.026*b)*flick;state.width=1+(.039*b-.024*a)*flick;
    state.tiltX=.039*sway+.014*flick*noise(phase*1.84,4);state.tiltZ=.025*flick*noise(phase*1.36,9);
    state.tipOffset=Math.hypot(state.tiltX,state.tiltZ);
    state.intensity=(settings.enabled?settings.flameIntensity:0)*(1+flick*(.038*a+.022*b+.016*c));
    state.warmth=1940+flick*(57*a+26*b);
    flame.visible=state.intensity>.001; ember.visible=flame.visible;glow.visible=flame.visible;
    uniforms.uShape.value.set(state.height,state.width,state.tiltX,state.tiltZ); uniforms.uIntensity.value=state.intensity;
    light.position.set(flame.position.x+state.tiltX*.3,FIRE_BASE+.145*state.height,flame.position.z+state.tiltZ*.3);
    light.color.setRGB(1,.407+.025*a*flick,.098+.006*b*flick);
    light.intensity=1.17*state.intensity*settings.lightIntensity;
    light.visible=settings.enabled && settings.lightIntensity>0 && settings.flameIntensity>0;
    state.position.copy(light.position).multiply(group.scale).add(group.position);
    waxGlow.value=state.intensity*settings.waxGlow;
    emberMat.color.setRGB(.86*state.intensity,.096*state.intensity,.009);
  }
  update();
  const near=new T.Vector3(),far=new T.Vector3(),onRay=new T.Vector3();
  function blocksFlame(ray,maxDistance){
    if(!flame.visible||!group.visible)return false;
    near.set(0,FIRE_BASE+.013,0).multiply(group.scale).add(group.position);
    far.set(state.tiltX*1.25,FIRE_BASE+state.height*FIRE_HEIGHT,state.tiltZ*1.25).multiply(group.scale).add(group.position);
    const d2=ray.distanceSqToSegment(near,far,onRay);
    return d2<.052*.052 && onRay.distanceToSquared(ray.origin)<maxDistance*maxDistance;
  }
  return {group,state,body,update,blocksFlame,occluders:[body,pool,wick,ember],
    setComposition(name){group.position.set(...candlePosition(name));update();},
    apply(input){settings=effectSettings(CANDLE_DEFAULTS,settings,input);update();return {...settings};},
    settings:()=>({...settings}),getStats:()=>({tier,lightIntensity:light.intensity,waxEmission:waxGlow.value,segments:shellSegments[tier]||40}),
    applyQuality(p){if(tier===p.name)return;tier=p.name;body.geometry.dispose();body.geometry=waxGeometry(shellSegments[tier]||24);flame.geometry.dispose();flame.geometry=fireGeometry(tier==='LOW'?12:tier==='MEDIUM'?20:28);},
    dispose(){parent.remove(group);disposeObject3D(group);light.dispose();}
  };
}
