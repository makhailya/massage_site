import * as T from '../../vendor/three/three.module.js';
import {createStoneGeometry} from './stones.js';

// The reflected world contains only opaque silhouettes. No wet basalt shader,
// droplet instances, shadow pass, PMREM bake, nested rendering or second renderer.
export function createReflections(renderer, stones, slate, candle, waterY){
  const scene=new T.Scene(), mirror=new T.PerspectiveCamera(), matrix=new T.Matrix4();
  const proxyMat=(color)=>new T.MeshLambertMaterial({color,toneMapped:false});
  const stoneMat=proxyMat(0x51443b), waxMat=proxyMat(0xf3bd79), slateMat=proxyMat(0x392c22);
  const copies=stones.map(obj=>{
    const mesh=new T.Mesh(createStoneGeometry(obj.userData.stone,24),stoneMat);
    scene.add(mesh);return mesh;
  });
  // Share the precise slate outline, but never its expensive material nor its ownership.
  const slab=new T.Group();slab.position.copy(slate.position);
  for(const layer of slate.children)slab.add(new T.Mesh(layer.geometry,slateMat));
  scene.add(slab);
  const pillGeo=new T.CylinderGeometry(.4,.4,1.08,32,5);
  const verts=pillGeo.attributes.position, pigment=[];
  for(let i=0;i<verts.count;i++){const h=T.MathUtils.clamp(verts.getY(i)/1.08+.5,0,1);pigment.push(.27+.66*h,.23+.61*h,.20+.39*h);}
  pillGeo.setAttribute('color',new T.Float32BufferAttribute(pigment,3)); waxMat.vertexColors=true;
  const pillar=new T.Mesh(pillGeo,waxMat);pillar.scale.copy(candle.group.scale);scene.add(pillar);
  scene.add(new T.AmbientLight(0xffdfb8,.64));
  const key=new T.DirectionalLight(0xffce88,1.95);key.position.set(-2,3,-2);scene.add(key);
  let target=null, size=0, passes=0, last=-Infinity, dirty=true, disposed=false;
  const dir=new T.Vector3(), aim=new T.Vector3(), prevPos=new T.Vector3(),prevQuat=new T.Quaternion(), clear=new T.Color();
  function configure(px) {
    if(size===px)return;
    target?.dispose(); target=null;size=px;dirty=true;
    if(px) {target=new T.WebGLRenderTarget(px,px,{depthBuffer:true,stencilBuffer:false,minFilter:T.LinearFilter,magFilter:T.LinearFilter,generateMipmaps:false});target.texture.name='ritual-reflection-proxies';}
  }
  function render(camera,t,interval){
    if(!target||disposed||camera.position.y<=waterY+.002)return false;
    const jumped=prevPos.distanceToSquared(camera.position)>.02 || Math.abs(prevQuat.dot(camera.quaternion))<.998;
    if(!dirty&&!jumped&&t-last<interval) return false;
    dirty=false;last=t;prevPos.copy(camera.position);prevQuat.copy(camera.quaternion);
    for(let i=0;i<copies.length;i++){copies[i].position.copy(stones[i].position); copies[i].quaternion.copy(stones[i].quaternion);}
    pillar.visible=candle.group.visible;pillar.position.copy(candle.group.position);pillar.position.y+=.54*pillar.scale.y;
    mirror.position.copy(camera.position);mirror.position.y=2*waterY-camera.position.y;
    camera.getWorldDirection(dir);dir.y=-dir.y;aim.copy(mirror.position).add(dir);
    mirror.up.set(0,1,0).applyQuaternion(camera.quaternion);mirror.up.y=-mirror.up.y;mirror.lookAt(aim);
    mirror.projectionMatrix.copy(camera.projectionMatrix);mirror.projectionMatrixInverse.copy(camera.projectionMatrixInverse);mirror.updateMatrixWorld();
    matrix.multiplyMatrices(mirror.projectionMatrix,mirror.matrixWorldInverse);
    const previous=renderer.getRenderTarget(), auto=renderer.shadowMap.autoUpdate,alpha=renderer.getClearAlpha(),xr=renderer.xr.enabled;
    renderer.getClearColor(clear);
    try {
      renderer.xr.enabled=false;renderer.shadowMap.autoUpdate=false;
      renderer.setRenderTarget(target);renderer.setClearColor(0,0);renderer.clear();renderer.render(scene,mirror);passes++;
    } finally {renderer.setRenderTarget(previous);renderer.setClearColor(clear,alpha);renderer.shadowMap.autoUpdate=auto;renderer.xr.enabled=xr;}
    return true;
  }
  return {matrix,configure,render,refresh(){dirty=true;},
    get texture(){return target?.texture??null;}, get size(){return size;},get passes(){return passes;},
    dispose(){if(disposed)return;disposed=true;configure(0);
      copies.forEach(m=>m.geometry.dispose());pillar.geometry.dispose();
      stoneMat.dispose();waxMat.dispose();slateMat.dispose();key.dispose();scene.clear();}
  };
}
