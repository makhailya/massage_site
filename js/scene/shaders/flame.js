// A closed, deformed envelope (not a billboard). Local UV.y is height from the wick.
export const flameVertex = /* glsl */`
uniform vec4 uShape; // height, width, x bend, z bend
varying float vH;
varying vec3 vEye, vNormal;
void main(){
  vH=uv.y; vec3 p=position;
  float bend=vH*vH;
  p.xz=p.xz*uShape.y + uShape.zw*bend*(1.+.32*vH);
  p.y*=uShape.x;
  vec4 mv=modelViewMatrix*vec4(p,1.);
  vNormal=normalMatrix*normal; vEye=-mv.xyz;
  gl_Position=projectionMatrix*mv;
}`;
export const flameFragment = /* glsl */`
uniform float uIntensity;
varying float vH;
varying vec3 vEye,vNormal;
void main(){
  float path=clamp(dot(normalize(vNormal),normalize(vEye)),0.,1.);
  float root=1.-smoothstep(.12,.35,vH);
  float core=smoothstep(.78,.992,path)*(1.-smoothstep(.64,.99,vH));
  vec3 radiance=mix(vec3(1.9,.20,.004),vec3(3.9,2.1,.60),core);
  radiance=mix(radiance, vec3(.055,.108,.27),root*.99);
  float absorption=(.84+.13*core)*smoothstep(.0,.12,vH)*smoothstep(.035,.67,path)*(1.-.52*root)*(1.-.50*smoothstep(.92,1.,vH));
  gl_FragColor=vec4(radiance*uIntensity,absorption);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

// Very faint optical scatter outside the actual volume, depth-tested against the pillar.
export const glowVertex=/* glsl */`
varying vec2 vUv;
void main(){vUv=uv;vec4 p=modelViewMatrix*vec4(0.,0.,0.,1.);p.xy+=position.xy;gl_Position=projectionMatrix*p;}`;
export const glowFragment=/* glsl */`
uniform float uIntensity;varying vec2 vUv;
void main(){vec2 p=(vUv-.5)*vec2(2.4,2.);float d=dot(p,p);
float a=.235*exp(-4.6*d)*(1.-smoothstep(.48,1.,d));
gl_FragColor=vec4(vec3(1.,.36,.055)*uIntensity,a);
#include <colorspace_fragment>
}`;
