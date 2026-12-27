// Surface geometry stays nearly still. Long swells move the silhouette by millimetres;
// the broken light comes from derivatives of independent, phase-warped wave layers.
export const waterVertex=/* glsl */`
uniform float uPhase,uAmp;
varying vec3 vWorld;
void main(){
  vec4 p=modelMatrix*vec4(position,1.);
  p.y+=uAmp*(.0040*sin(.87*p.x+1.61*p.z+.43*uPhase)+.0023*cos(-1.43*p.x+1.13*p.z-.31*uPhase));
  vWorld=p.xyz;
  gl_Position=projectionMatrix*viewMatrix*p;
}`;
export const waterFragment=/* glsl */`
uniform float uPhase,uTime,uAmp,uReflection,uIntensity,uWax,uTier,uPlanar,uRingPower,uRingFrequency;
uniform vec3 uFlame,uCandleBase;
uniform mat4 uMirror;
uniform sampler2D uMap;
uniform vec4 uRings[6], uStoneBounds[4];
uniform int uCapacity;
varying vec3 vWorld;
float sq(float x){return x*x;}
vec2 waterSlope(vec2 p,float t,float fade){
  p=vec2(1.04*p.x,1.31*p.y);
  vec2 warped=p+.12*vec2(sin(1.73*p.y+.87*p.x+.17*t),cos(1.94*p.x-.72*p.y-.14*t));
  p=mix(p,warped,.83);
  float warp=.57*sin(p.x*1.37-p.y*.82+t*.14)+.46*cos(.72*p.x+p.y*.49-t*.12);
  vec2 slope=vec2(.024,.046)*cos(.78*p.x+1.51*p.y+.45*t+warp)
    +vec2(-.031,.057)*sin(-1.05*p.x+2.35*p.y-.61*t-.45*warp);
  slope+=fade*(vec2(.021,.055)*sin(3.1*p.x+9.3*p.y+.86*t+1.7*warp)
    +vec2(-.021,.038)*cos(-4.87*p.x+12.1*p.y-1.6*t+.75*warp));
  if(uTier>1.5) {
    float rough=.64+.36*sin(.95*p.x-.71*p.y+.19*t);
    slope+=fade*fade*rough*(vec2(.010,.036)*sin(9.7*p.x+27.28*p.y+2.13*t+1.3*sin(p.x*2.7-p.y*.89+warp))
      + vec2(-.017,.021)*sin(-17.2*p.x+19.7*p.y-1.11*t+1.63*warp));
  }
  return slope*uAmp;
}
vec2 rings(vec2 p) {
  vec2 slope=vec2(0.);
  for(int i=0;i<6;i++) {
    if(i>=uCapacity)break;
    float age=uTime-uRings[i].z;
    if(age<0. || age>4.5 || uRings[i].w<=0.)continue;
    vec2 d=p-uRings[i].xy;float r=length(d),x=r-.50*age;
    float env=exp(-sq(x/(.19+.03*age)))*exp(-age*.68)*smoothstep(0.,.09,age)*(1.-smoothstep(3.9,4.5,age));
    slope+=d/max(.018,r)*uRings[i].w*uRingPower*.160*env*cos(32.*x*max(.15,uRingFrequency));
  }
  return slope;
}
// A stretched area lobe; reflected direction is distorted by the actual local normal.
float strip(vec3 r,vec3 l,vec2 spreads){
  vec2 delta=vec2(r.x*l.z-r.z*l.x, r.y-l.y);
  return exp(-dot(delta/spreads,delta/spreads))*smoothstep(.0,.54,dot(r,l));
}
void main(){
  vec2 p=vWorld.xz;
  // Fully transparent far water contributes no color or depth; skip expensive lighting.
  float opacity=1.-smoothstep(3.1,10.8,length(p-vec2(.3,0.)));
  opacity*=.24+.76*smoothstep(-7.3,-1.3,p.y);
  if(opacity<=0.)discard;
  vec3 eye=cameraPosition-vWorld;float dist=length(eye);
  float nearWeight=1.-smoothstep(5.,30.,dist);
  vec2 ring=rings(p);vec2 slope=waterSlope(p,uPhase,nearWeight)+ring;
  vec3 n=normalize(vec3(-slope.x,1.,-slope.y)), v=normalize(eye), r=reflect(-v,n);
  float fres=.029+.94*pow(1.-clamp(dot(n,v),0.,1.),4.5);
  vec3 deep=vec3(.0099,.0080,.0060);
  vec3 refl=vec3(0.);
  if(uReflection>0.) {
  // A soft amber interval and a grazing warm studio strip, separated by dark flags.
  vec3 sky=mix(vec3(.038,.021,.011),vec3(.011,.013,.016),smoothstep(.05,.81,r.y));
  vec3 left=normalize(vec3(-5.15,1.60,-2.14)-vWorld);
  vec3 farRight=normalize(vec3(2.92,1.53,-1.59)-vWorld);
  sky+=vec3(.32,.122,.040)*strip(r,left,vec2(.21,.105)) + vec3(1.85,.78,.26)*strip(r,left,vec2(.093,.037));
  sky+=vec3(.26,.12,.046)*strip(r,farRight,vec2(.19,.12)) + vec3(1.05,.44,.121)*strip(r,farRight,vec2(.11,.053));
  // Elongated secondary caustic streaks break up otherwise broad studio lobes.
  sky+=vec3(.18,.072,.020)*strip(r,normalize(vec3(-3.1,1.08,-1.7)-vWorld),vec2(.084,.035));
  refl=sky;
  if(uPlanar>.5){
    vec4 projected=uMirror*vec4(vWorld,1.);
    vec2 uv=projected.xy/max(.001,projected.w)*.5+.5;
    uv+=vec2(-slope.x,slope.y)*clamp(.06+dist*.003,.065,.13);
    vec4 objects=texture2D(uMap,clamp(uv,.001,.999));
    float inner=smoothstep(.0,.025,min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y)));
    refl=mix(refl,objects.rgb*.61,objects.a*inner*.88);
  } else {
    // Implicit wax cylinder and dark slab in reflection-ray space (no target on lower tiers).
    vec3 dc=uCandleBase+vec3(0.,.53,0.)-vWorld;
    float travel=max(0.,dot(dc,r));vec3 offset=r*travel-dc;
    float shape=(1.-smoothstep(.77,1.13,length(offset/vec3(.43,.58,.43))));
    refl=mix(refl,vec3(.43,.227,.072),shape*uWax);
    for(int i=0;i<4;i++){
      vec3 center=uStoneBounds[i].xyz-vWorld;
      vec3 separation=r*max(0.,dot(center,r))-center;
      float radius=uStoneBounds[i].w;
      float ell=length(separation/(radius*vec3(1.,.34,.66)));
      refl=mix(refl,vec3(.045,.037,.031),.65*(1.-smoothstep(.70,1.15,ell)));
    }
    vec3 stage=vec3(.32,.08,.10)-vWorld;
    float nearSlab=length((r*max(0.,dot(stage,r))-stage)/vec3(2.5,.20,1.5));
    refl=mix(refl,vec3(.039,.032,.025),.59*(1.-smoothstep(.75,1.25,nearSlab)));
  }
  vec3 delta=uFlame-vWorld, l=normalize(delta);
  float trail=strip(r,l,vec2(.063,.135));
  float core=strip(r,l,vec2(.029,.053));
  refl+=uIntensity*(vec3(2.2,.83,.15)*trail+vec3(3.0,1.65,.56)*core)/(1.+.23*dot(delta,delta));
  }
  // Ambient light in the undulating surface remains visible between discrete specular tracks.
  float crest=clamp(.42 + slope.y*2.7 + slope.x*1.7,0.,1.);
  vec3 rgb=deep*(.79+.61*crest) + uReflection*(.10+.90*fres)*refl;
  rgb+=vec3(.077,.056,.031)*dot(ring,vec2(.14,.81));
  gl_FragColor=vec4(rgb,opacity);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
