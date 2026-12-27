/** Thermal volumes, not camera cards. position encodes (cos azimuth, height, sin azimuth).
 * Each closed skin is an isodensity sheet; several differently folded sheets share a source.
 * The gas is lit, not emissive. Coordinates and density stay attached to the world in ORBIT. */
export const steamVertex = /* glsl */`
attribute vec2 aCell;
uniform vec3 uAnchor[3],uFlame;
uniform vec4 uEvent[4];
uniform vec2 uPush[4];
uniform float uClock,uFlow,uTurb,uSwirl,uWarm,uLight,uInteract,uEventLive;
varying vec3 vLocal;
varying vec4 vField;
varying vec3 vColor;
#if LAYER == 0
varying vec2 vRaySection;
#endif
#if LAYER != 0
varying vec3 vEllipsoid,vObserver,vCenter,vExtent;
#endif
vec2 spine(float h,float src,float ph) {
  float s=src*2.7;
  vec2 broad=vec2(sin(h*6.6-ph*.53+s)-sin(-ph*.53+s),cos(h*5.2-ph*.42+s)-cos(-ph*.42+s));
  vec2 curl=vec2(sin(h*12.7-ph*.84+s*.8),cos(h*10.4-ph*.61+s*.66));
  return h*vec2(.56-sin(s)*.13,-.055)+(.052+.19*h)*broad*(.35+.65*uSwirl)
         +h*(.016+.040*h)*curl*uTurb;
}
void main() {
  float h=position.y, src=aCell.x, band=aCell.y;
  vec2 radial=position.xz;
  float s=src*2.7, phase=uFlow*(1.+.055*src);
  vec3 world;
  float optical=1., fadeEdge=1.;
#if LAYER == 0
  float height=src<.5?1.80:(src<1.5?1.12:.84);
  float unit=src<.5?1.:(src<1.5?.71:.55);
  float side=band-.82;
  vec2 centre=spine(h,src,phase)*unit;
  // A thin oval section unfolds and turns in depth. Its two folds do not move in phase.
  float angle=.38+side*1.13+uSwirl*(h*3.4+.68*sin(h*5.4-phase*.35+s)+.32*sin(h*10.2-phase*.67+band));
  vec2 tangent=vec2(cos(angle),sin(angle)), ortho=vec2(-tangent.y,tangent.x);
  float billow=.75+.21*sin(h*9.1-phase*.82+s)+.15*cos(h*15.3-phase*.67+s*.4+side);
  float breadth=(.137+.34*h+.17*h*h)*billow*unit*(.85+.22*band);
  centre+=side*(.048+.10*h)*tangent+side*ortho*(.015+.072*h)*sin(h*8.6-phase*.53+s);
  vec2 fold=tangent*(radial.x*breadth)+ortho*(radial.y*breadth*(.37+.11*band)
           +(radial.x*radial.x-.4)*breadth*.63*sin(h*6.4-phase*.43+s));
  world=uAnchor[int(src)]+vec3(centre.x+fold.x,h*height,centre.y+fold.y);
  if(uEventLive>.5){
    for(int k=0;k<4;k++){
      float age=uClock-uEvent[k].w;
      if(age>=0. && age<3.6){
        vec3 delta=world-uEvent[k].xyz; delta.y-=age*.16;
        float falloff=exp(-dot(delta,delta)*6.8)*smoothstep(0.,.20,age)*(1.-smoothstep(.26,3.6,age))*uInteract;
        world.xz+=falloff*(uPush[k]*(.19+.045*age)+radial*.062+vec2(-delta.z,delta.x)*.42);
      }
    }
  }
  // Differentiate the folded oval in azimuth, rather than lighting its enclosing cylinder.
  float curve=.63*sin(h*6.4-phase*.43+s);
  vec2 approxN=tangent*(radial.x*(.37+.11*band)-2.*radial.x*radial.y*curve)+ortho*radial.y;
  vec2 dir=normalize(cameraPosition.xz-world.xz+vec2(.0001));
  float path=abs(dot(normalize(approxN),dir));
  float dx=dot(tangent,dir),dz=dot(ortho,dir);
  vRaySection=normalize(vec2(dx,(dz-2.*radial.x*curve*dx)/(.37+.11*band)));
  // Approximated soft extinction: no hard rim on grazing angles.
  fadeEdge=smoothstep(.14,.83,path);
  optical=(src<.5?1.:(src<1.5?.38:.31))*(band<.5?.91:(band<1.5?.68:.37));
  vLocal=vec3(radial.x,h,radial.y);
#else
  // Confined ellipsoidal lobes, not a screen-space fog or rectangular card.
  float lat=(h-.5)*3.14159265;
  vec3 n=vec3(radial.x*cos(lat),sin(lat),radial.y*cos(lat));
#if LAYER == 1
  vec3 centre=src<.5?vec3(-2.80,.085,1.20):(src<1.5?vec3(2.05,.080,1.89):vec3(3.43,.044,-.82));
  vec3 extent=src<.5?vec3(1.05,.147,.48):(src<1.5?vec3(1.05,.17,.56):vec3(.69,.157,1.13));
  float tide=phase*.22+s;
  centre.x+=.22*sin(tide);centre.z+=.12*cos(tide*.76);
  world=centre+n*extent;
#else
  vec3 centre=src<.5?vec3(1.15,1.20,-1.92):vec3(-1.3,1.3,-2.82);
  vec3 extent=src<.5?vec3(1.72,1.48,.65):vec3(1.8,.78,.85);
  world=centre+extent*n;
#endif
  vEllipsoid=n;vObserver=(cameraPosition-centre)/extent;vCenter=centre;vExtent=extent;
  vec3 N=normalize(n/extent);
  fadeEdge=pow(abs(dot(N,normalize(cameraPosition-world))),.67);
  vLocal=world;
#endif
  vec3 toFire=world-uFlame;
  float fire=uLight/(1.+.72*dot(toFire,toFire));
  float warm=clamp(.24*uWarm+.68*uWarm*fire,0.,.90);
  vColor=mix(vec3(.41,.309,.225),vec3(.72,.363,.150),warm)*(.78+.46*fire);
  vField=vec4(src,band,optical,fadeEdge);
  gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
}`;
export const steamFragment = /* glsl */`
uniform highp sampler3D uNoise;
uniform float uFlow,uDensity,uDiss;
varying vec3 vLocal;
varying vec4 vField;
varying vec3 vColor;
#if LAYER == 0
varying vec2 vRaySection;
#endif
#if LAYER != 0
varying vec3 vEllipsoid,vObserver,vCenter,vExtent;
#endif
void main(){
  float src=vField.x,band=vField.y,s=src*2.7,ph=uFlow*(1.+.055*src);
  float a;
#if LAYER != 0
  // Analytic optical path through this bounded 3D cell. Midpoint samples remain in
  // world space as the camera moves. Extinction goes to zero before its polygonal hull.
  vec3 sight=normalize(vEllipsoid-vObserver);
  vec3 closest=vObserver-sight*dot(sight,vObserver);
  float q=max(0.,1.-dot(closest,closest)), halfChord=sqrt(q);
  vec3 pMid=vCenter+closest*vExtent;
  float opacity=q*smoothstep(.04,.44,halfChord);
#endif
#if LAYER == 0
  float h=vLocal.y;
  vec2 axis=normalize(vRaySection),face=vLocal.xz;
  vec2 mid=face-axis*dot(face,axis);
  float q=max(0.,1.-dot(mid,mid)), chord=sqrt(q);
  vec2 sampleP=mid+axis*chord*.31;
  vec3 p=vec3(sampleP.x*.29+s,h*1.14-ph*.079, sampleP.y*.18+band*.11+s*.5);
  float n=texture(uNoise,p*.46).r;
  float grain=texture(uNoise,p+vec3(n*.14,n*.16,ph*.016)).r;
  float ridges=sin(sampleP.x*(3.8+.83*sin(4.5*h-ph*.61))+sampleP.y*.68
                   +2.6*n+3.*grain+h*5.4+band)-.26;
  float film=.31+.69*exp(-ridges*ridges*2.65);
  float vapor=smoothstep(.22,.80,.52*n+.48*grain);
  float envelope=smoothstep(0.,.039,h)*(1.-smoothstep(.52-.075*uDiss,1.-.065*uDiss,h));
  float softPath=chord*smoothstep(.04,.77,chord)*(.68+.32*vField.w);
  // Translucent moving folds, with pockets of clear air between condensate filaments.
  float breath=.74+.26*sin(h*10.1-ph*.71+band*1.6+s);
  a=.323*vField.z*softPath*envelope*film*(.23+1.06*vapor)*breath*(1.+.13*(1.-smoothstep(.0,.38,h)))*uDensity;
#elif LAYER == 1
  vec3 stepWorld=sight*vExtent*(.47*halfChord);
  vec3 p=(pMid-stepWorld)*vec3(.28,.62,.34)+vec3(-ph*.024,ph*.009,s);
  float large=texture(uNoise,p*.50).r;
  float fine=texture(uNoise,p+2.*stepWorld*vec3(.28,.62,.34)+vec3(.14*large)).r;
  float vapor=smoothstep(.27,.75,.51*large+.49*fine);
  float layering=.55+.45*smoothstep(-.82,.83,sin(pMid.z*5.6+pMid.x*2.7-ph*.24+large*5.8));
  a=.158*opacity*vapor*(.48+.52*fine)*layering*uDensity;
#else
  float n=texture(uNoise,pMid*.12+vec3(ph*.008,s,0.)).r;
  a=.027*opacity*(.18+.82*smoothstep(.25,.72,n))*uDensity;
#endif
  gl_FragColor=vec4(vColor,clamp(a,0.,.52));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;
