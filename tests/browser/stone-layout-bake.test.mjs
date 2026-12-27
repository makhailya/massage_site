import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Group } from '../../js/vendor/three/three.module.js';
import { AUTO_TIERS, COMPOSITIONS, PROFILES } from '../../js/scene/config.js';
import { createStoneField } from '../../js/scene/world/stones.js';

// A numeric tolerance covers tiny V8 math differences on different platforms.
function assertEquivalent(a, b) {
  if(typeof a === 'number') { assert.ok(Math.abs(a-b)<1e-7, `${a} != ${b}`);return; }
  if(a && typeof a==='object'){
    assert.deepEqual(Object.keys(a),Object.keys(b));
    for(const key of Object.keys(a))assertEquivalent(a[key],b[key]);
  }else assert.equal(a,b);
}
test('all 12 baked layouts match independent live raycasts, geometry, droplets and framing',()=>{
  for(const tier of AUTO_TIERS)for(const composition of COMPOSITIONS){
    const options={quality:{profile:PROFILES[tier]},composition};
    const baked=createStoneField({...options,group:new Group()});
    const live=createStoneField({...options,group:new Group(),useBakedLayout:false});
    try{
      assertEquivalent(baked.getStats(),live.getStats());
      for(let i=0;i<baked.stones.length;i++){
        assertEquivalent(baked.stones[i].position.toArray(),live.stones[i].position.toArray());
        assert.deepEqual(baked.stones[i].geometry.attributes.position.array,live.stones[i].geometry.attributes.position.array);
        assert.deepEqual(baked.stones[i].geometry.index.array,live.stones[i].geometry.index.array);
      }
      assert.equal(baked.droplets.count,live.droplets.count);
      assertEquivalent(baked.droplets.instanceMatrix.array,live.droplets.instanceMatrix.array);
    }finally{baked.dispose();live.dispose();}
  }
});
