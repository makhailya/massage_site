/** Technical demo scene: three procedural SPA-like stones, warm light, soft shadows. */
import * as THREE from '../../vendor/three/three.module.js';
import { disposeObject3D, safeDispose } from '../core/lifecycle.js';

const BACKGROUND = 0x14100d;

function createStoneGeometry(segments, seed, aspect) {
  const widthSegments = Math.max(12, segments);
  const heightSegments = Math.max(9, Math.round(segments * 0.75));
  const geometry = new THREE.SphereGeometry(1, widthSegments, heightSegments);
  const position = geometry.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < position.count; i += 1) {
    v.fromBufferAttribute(position, i);
    const length = v.length() || 1;
    const dx = v.x / length;
    const dy = v.y / length;
    const dz = v.z / length;
    // Deterministic smooth low-frequency lobes make the form asymmetric yet rounded.
    const lobe =
      0.17 * Math.sin(dx * 2.4 + seed) +
      0.12 * Math.cos(dy * 3.3 + seed * 1.9) +
      0.05 * Math.sin((dx + dz) * 4.1 + seed * 0.6) +
      0.035 * Math.cos((dx - dz) * 4.7 + seed * 2.3);
    const radius = 1 + lobe;
    let x = dx * radius * aspect.x;
    let y = dy * radius * aspect.y;
    let z = dz * radius * aspect.z;
    // Flatten the underside softly so stones sit on the slab.
    const bottom = -0.52;
    if (y < bottom) y = bottom + (y - bottom) * 0.18;
    position.setXYZ(i, x, y, z);
  }
  position.needsUpdate = true;
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

export function createDemoScene({ renderer, scene, camera, quality }) {
  const group = new THREE.Group();
  group.name = 'demo-stones';
  scene.add(group);
  scene.background = new THREE.Color(BACKGROUND);
  scene.fog = new THREE.Fog(BACKGROUND, 16, 34);

  const profile = quality.profile;
  let segments = profile.segments;
  let wireframe = false;
  let disposed = false;

  // Subtle procedural environment so the glossy stone picks up warm reflections without external HDR files.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x1a1410);
  const envPanel = new THREE.Mesh(
    new THREE.PlaneGeometry(8, 5),
    new THREE.MeshBasicMaterial({ color: 0xffb066, side: THREE.DoubleSide })
  );
  envPanel.position.set(0, 3.2, -2);
  envScene.add(envPanel);
  const envCube = new THREE.Mesh(
    new THREE.BoxGeometry(1.2, 1.2, 1.2),
    new THREE.MeshBasicMaterial({ color: 0x6d8fb8 })
  );
  envCube.position.set(-4, 2, 2);
  envScene.add(envCube);
  const envTexture = pmrem.fromScene(envScene, 0.04).texture;
  scene.environment = envTexture;
  safeDispose(() => envPanel.geometry.dispose());
  safeDispose(() => envPanel.material.dispose());
  safeDispose(() => envCube.geometry.dispose());
  safeDispose(() => envCube.material.dispose());
  safeDispose(() => pmrem.dispose());

  const stoneDefs = [
    { name: 'basalt-large', seed: 1.3, aspect: { x: 1.12, y: 0.6, z: 0.92 }, position: [-1.35, 0.02, 0.05], rotation: 0.42,
      material: new THREE.MeshStandardMaterial({ color: 0x3a332e, roughness: 0.92, metalness: 0.04 }) },
    { name: 'basalt-small', seed: 3.7, aspect: { x: 0.92, y: 0.5, z: 0.78 }, position: [0.08, -0.08, -0.62], rotation: -0.35,
      material: new THREE.MeshStandardMaterial({ color: 0x4a3e35, roughness: 0.88, metalness: 0.05 }) },
    { name: 'polished-amber', seed: 5.1, aspect: { x: 0.7, y: 0.82, z: 0.68 }, position: [1.22, 0.3, 0.38], rotation: 0.9,
      material: new THREE.MeshPhysicalMaterial({ color: 0x6e3c1c, roughness: 0.14, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.07 }) },
  ];

  const stones = stoneDefs.map((def) => {
    const geometry = createStoneGeometry(segments, def.seed, def.aspect);
    const mesh = new THREE.Mesh(geometry, def.material);
    mesh.name = def.name;
    mesh.position.set(...def.position);
    mesh.rotation.y = def.rotation;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    group.add(mesh);
    return {
      mesh,
      def,
      base: { position: mesh.position.clone(), rotationY: def.rotation },
    };
  });

  const slabMaterial = new THREE.MeshStandardMaterial({ color: 0x1e1814, roughness: 1, metalness: 0 });
  let slabGeometry = new THREE.CylinderGeometry(4.1, 4.35, 0.22, Math.max(32, segments));
  const slab = new THREE.Mesh(slabGeometry, slabMaterial);
  slab.name = 'slab';
  slab.position.set(0, -0.56, 0);
  slab.receiveShadow = true;
  group.add(slab);

  const hemi = new THREE.HemisphereLight(0xffe2c0, 0x231913, 0.5);
  scene.add(hemi);

  const key = new THREE.DirectionalLight(0xffd2a0, 2.35);
  key.position.set(-3.3, 4.8, 3.5);
  key.target.position.set(0, 0.1, 0);
  key.castShadow = true;
  key.shadow.camera.left = -4.5;
  key.shadow.camera.right = 4.5;
  key.shadow.camera.top = 4.5;
  key.shadow.camera.bottom = -4.5;
  key.shadow.camera.near = 0.5;
  key.shadow.camera.far = 16;
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.025;
  key.shadow.radius = 4;
  scene.add(key, key.target);

  const fill = new THREE.DirectionalLight(0x8fb1de, 0.38);
  fill.position.set(4.2, 2.4, -3.2);
  scene.add(fill);

  const rim = new THREE.PointLight(0xff9a4d, 14, 10, 2);
  rim.position.set(1.9, 1.5, -1.7);
  scene.add(rim);

  function applyShadowSettings(activeProfile) {
    const shadow = activeProfile.shadows;
    key.castShadow = Boolean(shadow.enabled);
    if (shadow.enabled) {
      if (key.shadow.mapSize.x !== shadow.mapSize || key.shadow.mapSize.y !== shadow.mapSize) {
        key.shadow.mapSize.set(shadow.mapSize, shadow.mapSize);
        if (key.shadow.map) {
          safeDispose(() => key.shadow.map.dispose());
          key.shadow.map = null;
        }
      }
    }
    for (const { def } of stones) def.material.needsUpdate = true;
    slabMaterial.needsUpdate = true;
  }

  function rebuildGeometry(nextSegments) {
    segments = nextSegments;
    for (const { mesh, def } of stones) {
      const previous = mesh.geometry;
      mesh.geometry = createStoneGeometry(segments, def.seed, def.aspect);
      safeDispose(() => previous.dispose());
    }
    const previousSlab = slab.geometry;
    slabGeometry = new THREE.CylinderGeometry(4.1, 4.35, 0.22, Math.max(32, segments));
    slab.geometry = slabGeometry;
    safeDispose(() => previousSlab.dispose());
  }

  function applyQuality(nextProfile) {
    if (disposed) return;
    if (nextProfile.segments !== segments) rebuildGeometry(nextProfile.segments);
    applyShadowSettings(nextProfile);
  }

  function applyWireframe() {
    for (const { def } of stones) def.material.wireframe = wireframe;
    slabMaterial.wireframe = wireframe;
  }

  function setWireframe(enabled) {
    wireframe = Boolean(enabled);
    applyWireframe();
  }

  function update(frame) {
    if (disposed) return;
    const t = frame.elapsed;
    const [large, small, glossy] = stones;
    large.mesh.rotation.y = large.base.rotationY + Math.sin(t * 0.13) * 0.14;
    large.mesh.position.y = large.base.position.y + Math.sin(t * 0.22) * 0.025;
    small.mesh.rotation.y = small.base.rotationY + Math.sin(t * 0.11 + 1.4) * 0.18;
    small.mesh.position.y = small.base.position.y + Math.sin(t * 0.17 + 0.8) * 0.04;
    glossy.mesh.rotation.y = glossy.base.rotationY + t * 0.14;
    glossy.mesh.position.y = glossy.base.position.y + Math.sin(t * 0.4 + 0.5) * 0.06;
    rim.intensity = 14 + Math.sin(t * 0.7) * 1.3 + Math.sin(t * 1.9) * 0.4;
  }

  function reset() {
    for (const { mesh, base } of stones) {
      mesh.position.copy(base.position);
      mesh.rotation.set(0, base.rotationY, 0);
    }
    rim.intensity = 14;
  }

  function getStats() {
    let triangles = 0;
    for (const { mesh } of stones) {
      const geometry = mesh.geometry;
      triangles += geometry.index ? geometry.index.count / 3 : geometry.attributes.position.count / 3;
    }
    triangles += slab.geometry.index ? slab.geometry.index.count / 3 : 0;
    return {
      stones: stones.length,
      meshes: stones.length + 1,
      segments,
      triangles: Math.round(triangles),
      lights: 4,
      wireframe,
    };
  }

  applyShadowSettings(profile);
  applyWireframe();
  reset();

  function dispose() {
    if (disposed) return;
    disposed = true;
    scene.remove(group, hemi, key, key.target, fill, rim);
    for (const { mesh } of stones) group.remove(mesh);
    group.remove(slab);
    disposeObject3D(group);
    safeDispose(() => hemi.dispose());
    safeDispose(() => key.dispose());
    safeDispose(() => fill.dispose());
    safeDispose(() => rim.dispose());
    if (key.shadow.map) {
      safeDispose(() => key.shadow.map.dispose());
      key.shadow.map = null;
    }
    if (scene.environment === envTexture) scene.environment = null;
    safeDispose(() => envTexture.dispose());
    if (scene.background && scene.background.isColor) scene.background = null;
    scene.fog = null;
  }

  return {
    group,
    stones: stones.map(({ mesh }) => mesh),
    slab,
    lights: { hemi, key, fill, rim },
    update,
    applyQuality,
    setWireframe,
    reset,
    getStats,
    dispose,
  };
}
