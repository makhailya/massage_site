/** Deterministic volcanic basalt stones: geometry, compositions, seating and droplets (SPA-004). */
import * as THREE from '../../vendor/three/three.module.js';
import { BAKED_STONE_LAYOUTS } from './stone-layouts.baked.js';
import { COMPOSITIONS, MATERIAL_DEFAULTS, isComposition } from '../config.js';
import { safeDispose } from '../core/lifecycle.js';
import { createBasaltMaterial, setContactPads, createWaterLensMaterial, updateBasaltMaterial } from './materials.js';

/** Vertical segment count for each horizontal LOD. */
function detailForSegments(segments) {
  return Math.max(8, Math.round(segments * 0.61));
}

function hash3(x, y, z) {
  let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967295;
}

function valueNoise3(x, y, z) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const iz = Math.floor(z);
  let fx = x - ix;
  let fy = y - iy;
  let fz = z - iz;
  fx = fx * fx * (3 - 2 * fx);
  fy = fy * fy * (3 - 2 * fy);
  fz = fz * fz * (3 - 2 * fz);
  const c000 = hash3(ix, iy, iz);
  const c100 = hash3(ix + 1, iy, iz);
  const c010 = hash3(ix, iy + 1, iz);
  const c110 = hash3(ix + 1, iy + 1, iz);
  const c001 = hash3(ix, iy, iz + 1);
  const c101 = hash3(ix + 1, iy, iz + 1);
  const c011 = hash3(ix, iy + 1, iz + 1);
  const c111 = hash3(ix + 1, iy + 1, iz + 1);
  const x00 = c000 + (c100 - c000) * fx;
  const x10 = c010 + (c110 - c010) * fx;
  const x01 = c001 + (c101 - c001) * fx;
  const x11 = c011 + (c111 - c011) * fx;
  const y0 = x00 + (x10 - x00) * fy;
  const y1 = x01 + (x11 - x01) * fy;
  return y0 + (y1 - y0) * fz;
}

function fbm3(x, y, z, octaves = 3) {
  let sum = 0;
  let amp = 0.55;
  let freq = 1;
  for (let i = 0; i < octaves; i += 1) {
    sum += (valueNoise3(x * freq, y * freq, z * freq) * 2 - 1) * amp;
    freq *= 2.07;
    amp *= 0.5;
  }
  return sum;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Stone definitions: four individual basalt forms with their own seeds and proportions. */
export const STONE_DEFS = Object.freeze([
  { name: 'basalt-large', seed: 11.37, dims: [1.54, 0.42, 0.99] },
  { name: 'basalt-medium', seed: 23.71, dims: [1.09, 0.34, 0.73] },
  { name: 'basalt-small', seed: 37.19, dims: [0.75, 0.27, 0.52] },
  { name: 'basalt-front', seed: 51.93, dims: [0.47, 0.21, 0.36] },
]);

/** Composition layouts: [x, z, rotationY] for each stone in STONE_DEFS order. */
export const COMPOSITION_LAYOUTS = Object.freeze({
  'zen-stack': [
    [0, 0, 0.12],
    [0.11, -0.045, -0.24],
    [0.23, -0.055, 0.22],
    [1.04, 1.05, -0.42],
  ],
  'natural-spa': [
    [-0.42, -0.08, 0.2],
    [0.48, 0.26, 0.7],
    [-0.1, 0.72, -0.4],
    [1.38, -0.78, -0.8],
  ],
  'editorial-hero': [
    [1.08, 0.08, -0.3],
    [1.16, 0.02, 0.55],
    [1.72, 0.6, -0.5],
    [2.75, 1.24, -0.4],
  ],
});

function buildUniqueSphere(widthSegments, heightSegments) {
  const raw = new THREE.SphereGeometry(1, widthSegments, heightSegments);
  const src = raw.attributes.position;
  const rawIndex = raw.index?.array;
  const map = new Map();
  const vertices = [];
  const sourceToUnique = new Uint32Array(src.count);
  const keyOf = (x, y, z) => `${Math.round(x * 1e5)},${Math.round(y * 1e5)},${Math.round(z * 1e5)}`;

  for (let i = 0; i < src.count; i += 1) {
    const x = src.getX(i);
    const y = src.getY(i);
    const z = src.getZ(i);
    const key = keyOf(x, y, z);
    let index = map.get(key);
    if (index === undefined) {
      index = vertices.length / 3;
      map.set(key, index);
      const len = Math.hypot(x, y, z) || 1;
      vertices.push(x / len, y / len, z / len);
    }
    sourceToUnique[i] = index;
  }

  const indices = [];
  if (rawIndex) {
    for (let i = 0; i < rawIndex.length; i += 1) indices.push(sourceToUnique[rawIndex[i]]);
  } else {
    for (let i = 0; i < sourceToUnique.length; i += 1) indices.push(sourceToUnique[i]);
  }
  raw.dispose();
  return { vertices, indices };
}

/**
 * Build one deterministic, asymmetric volcanic stone.
 * The mesh is generated from a welded latitude/longitude sphere with seeded FBM lobes, planar facet cuts
 * and a compressed flat base; geometry is baked in world units with base at y = 0.
 */
export function createStoneGeometry(def, segments) {
  const widthSegments = Math.max(16, Math.round(segments));
  const heightSegments = detailForSegments(widthSegments);
  const { vertices, indices } = buildUniqueSphere(widthSegments, heightSegments);
  const sx = def.dims[0];
  const sy = def.dims[1];
  const sz = def.dims[2];
  const seed = [def.seed * 0.37, def.seed * 0.61, def.seed * 0.19];

  const count = vertices.length / 3;
  const positions = new Float32Array(count * 3);
  const seedsArr = new Float32Array(count * 3);
  let minY = Infinity;

  for (let i = 0; i < count; i += 1) {
    const dx = vertices[i * 3];
    const dy = vertices[i * 3 + 1];
    const dz = vertices[i * 3 + 2];

    const broad = fbm3(dx * 1.2 + seed[0], dy * 1.2 + seed[1], dz * 1.2 + seed[2], 3);
    const lobes = fbm3(dx * 2.4 + seed[2], dy * 2.4 + seed[0], dz * 2.4 + seed[1], 2);
    const radius = THREE.MathUtils.clamp(1 + broad * 0.07 + lobes * 0.022, 0.84, 1.16);

    const x = dx * radius * sx + Math.sin(dy * 2.1 + seed[0]) * sx * 0.024;
    const z = dz * radius * sz + Math.sin(dx * 2.3 + seed[2]) * sz * 0.018;
    // Gently flatten the crown and roll over the shoulder, rather than a ball
    // squeezed between two planes. The seed bends each longitudinal profile.
    const crown = Math.sign(dy) * Math.pow(Math.abs(dy), 0.80);
    const tilt = def.name === 'basalt-front' ? 0.45 : .03+.025*Math.sin(seed[1]);
    const rawY = (crown * radius + dx*tilt*(1.-dy*dy)*THREE.MathUtils.smoothstep(dy,-.72,-.05)) * sy;
    const baseBlend = THREE.MathUtils.smoothstep(dy, -0.96, -0.72);
    const y = THREE.MathUtils.lerp(-sy * 0.78, rawY, baseBlend);

    positions[i * 3] = x;
    positions[i * 3 + 1] = y;
    positions[i * 3 + 2] = z;
    seedsArr[i * 3] = seed[0];
    seedsArr[i * 3 + 1] = seed[1];
    seedsArr[i * 3 + 2] = seed[2];
    if (y < minY) minY = y;
  }

  for (let i = 0; i < count; i += 1) positions[i * 3 + 1] -= minY;

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aStoneSeed', new THREE.BufferAttribute(seedsArr, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

/** Validate vertex data (used by tests and diagnostics). */
export function geometryHasInvalidValues(geometry) {
  const pos = geometry?.attributes?.position;
  if (!pos) return true;
  for (let i = 0; i < pos.array.length; i += 1) {
    if (!Number.isFinite(pos.array[i])) return true;
  }
  const normal = geometry.attributes.normal;
  if (normal) {
    for (let i = 0; i < normal.array.length; i += 1) {
      if (!Number.isFinite(normal.array[i])) return true;
    }
  }
  return false;
}

export function createStoneField({ group, quality, composition = 'zen-stack', settings = {}, onDroplets = null, useBakedLayout = true }) {
  let disposed = false;
  let wireframe = false;
  let currentComposition = isComposition(composition) ? composition : 'zen-stack';
  let segments = quality.profile.segments;
  let dropletsEnabled = settings.droplets ?? MATERIAL_DEFAULTS.droplets;
  let materialSettings = { ...MATERIAL_DEFAULTS, ...settings };

  const basalt = createBasaltMaterial(materialSettings);
  basalt.name = 'basalt-procedural';

  const stonesGroup = new THREE.Group();
  stonesGroup.name = 'basalt-stones';
  group.add(stonesGroup);

  const dropGeometry = new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2);
  const dropletMaterials = {
    fresnel: createWaterLensMaterial('fresnel'),
    transmission: createWaterLensMaterial('transmission'),
  };
  let dropletMode = materialSettings.dropletMode === 'transmission' ? 'transmission' : 'fresnel';
  materialSettings.dropletMode = dropletMode;
  const droplets = new THREE.InstancedMesh(dropGeometry, dropletMaterials[dropletMode], 28);
  droplets.name = 'water-droplets';
  droplets.count = 0;
  droplets.frustumCulled = false;
  droplets.renderOrder = 2;
  droplets.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  stonesGroup.add(droplets);

  const raycaster = new THREE.Raycaster();
  const down = new THREE.Vector3(0, -1, 0);
  const up = new THREE.Vector3(0, 1, 0);
  const tmpMatrix = new THREE.Matrix4();
  const tmpQuat = new THREE.Quaternion();
  const tmpPos = new THREE.Vector3();
  const tmpScale = new THREE.Vector3();
  const tmpNormal = new THREE.Vector3();

  const stones = STONE_DEFS.map((def) => {
    const geometry = createStoneGeometry(def, segments);
    const mesh = new THREE.Mesh(geometry, basalt);
    mesh.name = def.name;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.userData.stone = def;
    stonesGroup.add(mesh);
    return {
      def,
      mesh,
      geometry,
      base: { position: new THREE.Vector3(), rotationY: 0 },
      seatedOn: null,
      supportBottomGeometry: null,
      supportBottomHeights: null,
      dropCandidates: [],
    };
  });

  let frame = {
    center: new THREE.Vector3(0, 0.5, 0),
    radius: 2.1,
    detailPoint: new THREE.Vector3(0.1, 0.85, 0.1),
  };
  let layoutStats = { contacts: [], intersections: 0 };

  function supportAt(x, z, placed) {
    if (placed.length === 0) return { height: 0, mesh: null };
    raycaster.set(tmpPos.set(x, 14, z), down);
    raycaster.far = 30;
    const hits = raycaster.intersectObjects(placed, false);
    if (hits.length === 0) return { height: 0, mesh: null };
    return { height: hits[0].point.y, mesh: hits[0].object };
  }

  function measureSupport(entry, expectedSupport) {
    const { mesh, geometry } = entry;
    const bbox = geometry.boundingBox;
    const halfX = (bbox.max.x - bbox.min.x) * 0.5;
    const halfZ = (bbox.max.z - bbox.min.z) * 0.5;
    // Validate the flattened contact pad on an independent 7x7 grid.
    const gridSteps = 6;
    const sampleRadius = 0.35;
    const sampleSide = gridSteps + 1;
    const c = Math.cos(mesh.rotation.y);
    const s = Math.sin(mesh.rotation.y);
    let supportSamples = 0;
    let contactSamples = 0;
    let contactGap = Infinity;
    let supportPenetration = 0;

    if (entry.supportBottomGeometry !== geometry) {
      entry.supportBottomGeometry = geometry;
      entry.supportBottomHeights = new Float32Array(sampleSide * sampleSide);
      entry.supportBottomHeights.fill(NaN);
      for (let iz = 0; iz <= gridSteps; iz += 1) {
        const lz = (iz / gridSteps * 2 - 1) * halfZ * sampleRadius;
        for (let ix = 0; ix <= gridSteps; ix += 1) {
          const lx = (ix / gridSteps * 2 - 1) * halfX * sampleRadius;
          const x = mesh.position.x + lx * c + lz * s;
          const z = mesh.position.z - lx * s + lz * c;

          raycaster.set(tmpPos.set(x, mesh.position.y + bbox.min.y - 0.05, z), up);
          raycaster.far = bbox.max.y - bbox.min.y + 0.1;
          const bottom = raycaster.intersectObject(mesh, false)[0];
          if (bottom) {
            entry.supportBottomHeights[iz * sampleSide + ix] = bottom.point.y - mesh.position.y;
          }
        }
      }
    }

    for (let iz = 0; iz <= gridSteps; iz += 1) {
      const lz = (iz / gridSteps * 2 - 1) * halfZ * sampleRadius;
      for (let ix = 0; ix <= gridSteps; ix += 1) {
        const lx = (ix / gridSteps * 2 - 1) * halfX * sampleRadius;
        const x = mesh.position.x + lx * c + lz * s;
        const z = mesh.position.z - lx * s + lz * c;
        const bottomY = entry.supportBottomHeights[iz * sampleSide + ix];
        if (!Number.isFinite(bottomY)) continue;

        let supportHeight = 0;
        if (expectedSupport) {
          raycaster.set(tmpPos.set(x, 14, z), down);
          raycaster.far = 30;
          const support = raycaster.intersectObject(expectedSupport, false)[0];
          if (!support) continue;
          supportHeight = support.point.y;
        }

        const signedGap = mesh.position.y + bottomY - supportHeight;
        supportSamples += 1;
        contactGap = Math.min(contactGap, Math.max(0, signedGap));
        supportPenetration = Math.max(supportPenetration, Math.max(0, -signedGap));
        if (Math.abs(signedGap) <= 0.04) contactSamples += 1;
      }
    }

    return {
      supportSamples,
      contactSamples,
      contactGap: Number.isFinite(contactGap) ? contactGap : 0,
      supportPenetration,
    };
  }

  function seatStone(entry, x, z, rotY, placed) {
    const { mesh, geometry } = entry;
    mesh.rotation.set(0, rotY, 0);
    mesh.position.set(x, 0, z);
    mesh.updateMatrixWorld(true);

    const bbox = geometry.boundingBox;
    const halfX = (bbox.max.x - bbox.min.x) * 0.5;
    const halfZ = (bbox.max.z - bbox.min.z) * 0.5;
    const c = Math.cos(rotY);
    const s = Math.sin(rotY);
    const localSamples = [
      [0, 0],
      [halfX * 0.28, 0],
      [-halfX * 0.28, 0],
      [0, halfZ * 0.28],
      [0, -halfZ * 0.28],
      [halfX * 0.22, halfZ * 0.22],
      [halfX * 0.22, -halfZ * 0.22],
      [-halfX * 0.22, halfZ * 0.22],
      [-halfX * 0.22, -halfZ * 0.22],
    ];
    const samples = localSamples.map(([lx, lz]) => {
      const wx = x + lx * c + lz * s;
      const wz = z - lx * s + lz * c;
      const support = supportAt(wx, wz, placed);
      return { x: wx, z: wz, ...support };
    });
    let best = { height: 0, mesh: null };
    for (const sample of samples) {
      if (sample.height >= best.height) best = sample;
    }
    const contactY = Math.max(0, best.height);
    mesh.position.set(x, contactY, z);
    mesh.updateMatrixWorld(true);
    entry.base.position.set(x, contactY, z);
    entry.base.rotationY = rotY;
    entry.seatedOn = best.mesh ? best.mesh.name : 'slate';
    const support = measureSupport(entry, best.mesh);
    placed.push(mesh);
    return {
      x,
      z,
      y: contactY,
      surface: entry.seatedOn,
      ...support,
    };
  }

  function measureGap(entry, placedWithoutSelf) {
    const { mesh, geometry } = entry;
    const bbox = geometry.boundingBox;
    const cx = mesh.position.x;
    const cz = mesh.position.z;
    // Approximate ground/support gap at the stone centre just below its base.
    raycaster.set(tmpPos.set(cx, mesh.position.y - 0.002, cz), down);
    raycaster.far = 1;
    const hits = raycaster.intersectObjects(placedWithoutSelf, false);
    const support = hits.length ? hits[0].point.y : 0;
    return Math.max(0, mesh.position.y - support);
  }

  function layoutComposition(name) {
    const layout = COMPOSITION_LAYOUTS[name] || COMPOSITION_LAYOUTS['zen-stack'];
    // Standard layouts depend only on deterministic geometry and segment count.
    // The offline bake uses the same raycasts below, retaining exact contact diagnostics.
    const baked = useBakedLayout && BAKED_STONE_LAYOUTS[segments]?.[name];
    if (baked) {
      for (let i = 0; i < stones.length; i += 1) {
        const entry = stones[i], contact = baked.contacts[i];
        entry.mesh.position.set(contact.x, contact.y, contact.z);
        entry.mesh.rotation.set(0, layout[i][2], 0);
        entry.base.position.copy(entry.mesh.position);
        entry.base.rotationY = layout[i][2];
        entry.seatedOn = contact.surface;
      }
      stonesGroup.updateMatrixWorld(true);
      frame = {
        center: new THREE.Vector3().fromArray(baked.frame.center),
        radius: baked.frame.radius,
        detailPoint: new THREE.Vector3().fromArray(baked.frame.detailPoint),
      };
      layoutStats = { contacts: baked.contacts.map(contact => ({...contact})), intersections: baked.intersections };
      setContactPads(basalt, stones.map(e => e.mesh));
      buildDropletCandidates();
      updateDroplets();
      return frame;
    }
    for (const entry of stones) {
      entry.mesh.position.set(0, 0, 0);
      entry.mesh.rotation.set(0, 0, 0);
    }
    const placed = [];
    const contacts = [];
    for (let i = 0; i < stones.length; i += 1) {
      const entry = stones[i];
      const [x, z, rotY] = layout[i];
      const placedOn = seatStone(entry, x, z, rotY, placed);
      contacts.push({
        stone: entry.def.name,
        ...placedOn,
      });
    }
    // Update world matrices once before measuring and framing.
    stonesGroup.updateMatrixWorld(true);

    const box = new THREE.Box3();
    for (const entry of stones) box.expandByObject(entry.mesh);
    const center = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const radius = Math.sqrt((size.x * 0.5) ** 2 + (size.z * 0.5) ** 2 + (size.y * 0.5) ** 2);
    let topStone = stones[0];
    let topY = stones[0].mesh.position.y;
    for (const entry of stones) {
      if (entry.mesh.position.y > topY) {
        topY = entry.mesh.position.y;
        topStone = entry;
      }
    }
    const topBox = new THREE.Box3().setFromObject(topStone.mesh);
    frame = {
      center: new THREE.Vector3(center.x, center.y, center.z),
      radius: Math.max(0.7, radius),
      detailPoint: new THREE.Vector3(topStone.mesh.position.x, topBox.max.y * 0.72, topStone.mesh.position.z),
    };

    // Contact sanity: support pairs legitimately touch. For the rest, a vertex counts
    // as penetrating only when real geometry of the neighbour sits above it in the same
    // column (raycast up), so AABB corner overlaps never register as intersections.
    let intersections = 0;
    for (let i = 0; i < stones.length; i += 1) {
      const a = new THREE.Box3().setFromObject(stones[i].mesh);
      for (let j = i + 1; j < stones.length; j += 1) {
        if (stones[j].seatedOn === stones[i].def.name || stones[i].seatedOn === stones[j].def.name) continue;
        const b = new THREE.Box3().setFromObject(stones[j].mesh);
        if (!a.intersectsBox(b)) continue;
        const pos = stones[j].geometry.attributes.position;
        let inside = 0;
        let sampled = 0;
        for (let k = 0; k < pos.count; k += Math.max(1, Math.floor(pos.count / 60))) {
          sampled += 1;
          tmpPos.fromBufferAttribute(pos, k).applyMatrix4(stones[j].mesh.matrixWorld);
          if (!a.containsPoint(tmpPos)) continue;
          raycaster.set(tmpPos, up);
          raycaster.far = 0.6;
          const hit = raycaster.intersectObject(stones[i].mesh, false)[0];
          if (hit && hit.point.y > tmpPos.y + 0.03) inside += 1;
        }
        if (sampled > 0 && inside / sampled > 0.15) intersections += 1;
      }
    }
    layoutStats = { contacts, intersections };
    setContactPads(basalt, stones.map(e => e.mesh));
    buildDropletCandidates();
    updateDroplets();
    return frame;
  }

  function buildDropletCandidates() {
    for (const entry of stones) {
      const pos = entry.geometry.attributes.position;
      const normal = entry.geometry.attributes.normal;
      const top = entry.geometry.boundingBox.max.y;
      const candidates = [];
      for (let i = 0; i < pos.count; i += 1) {
        tmpNormal.fromBufferAttribute(normal, i);
        const y = pos.getY(i);
        if (tmpNormal.y > 0.21 && y > top * 0.40) {
          tmpPos.fromBufferAttribute(pos,i).applyMatrix4(entry.mesh.matrixWorld);
          // Omit permanently buried points and favor surfaces visible from the hero lens.
          if (tmpPos.z < entry.mesh.position.z + entry.def.dims[2] * .06) continue;
          if (stones.some(other => other.seatedOn === entry.def.name &&
            ((tmpPos.x - other.mesh.position.x)/(other.def.dims[0]*.91))**2 +
            ((tmpPos.z - other.mesh.position.z)/(other.def.dims[2]*.91))**2 < 1)) continue;
          candidates.push(i);
        }
      }
      entry.dropCandidates = candidates;
    }
  }

  function profileDropletCount(profile) {
    const base = profile?.droplets ?? 14;
    return Math.max(0, Math.min(28, Math.round(base)));
  }

  function updateDroplets() {
    if (disposed) return;
    const profile = quality.profile;
    const wanted = dropletsEnabled ? profileDropletCount(profile) : 0;
    if (wanted === 0) {
      droplets.count = 0;
      droplets.visible = false;
      return;
    }
    droplets.visible = true;
    const maxCount = droplets.instanceMatrix.count;
    const total = Math.min(wanted, maxCount);
    const rnd = mulberry32(9001 + currentComposition.length * 131 + total * 17);
    const groups = stones.map((entry) => {
      const size = entry.geometry.boundingBox.getSize(new THREE.Vector3());
      return {
        entry,
        weight: Math.max(0.56, size.x * size.z) ** 0.68,
        chosen: [],
        indexes: [...entry.dropCandidates],
      };
    });
    if (groups.every((group) => group.indexes.length === 0)) {
      droplets.count = 0;
      return;
    }
    for (let i = 0; i < total; i += 1) {
      const eligible = groups.filter((group) => group.indexes.length > 0);
      if (eligible.length === 0) break;
      const weightSum = eligible.reduce((sum, group) => sum + group.weight, 0);
      let pick = rnd() * weightSum;
      let selected = eligible[eligible.length - 1];
      for (const group of eligible) {
        pick -= group.weight;
        if (pick <= 0) {
          selected = group;
          break;
        }
      }
      const positions = selected.entry.geometry.attributes.position;
      let candidateSlot = 0;
      for (let k=0;k<12;k++) {
        candidateSlot = Math.floor(rnd() * selected.indexes.length);
        tmpPos.fromBufferAttribute(positions, selected.indexes[candidateSlot]);
        if (selected.chosen.every(other => tmpPos.distanceToSquared(other) > .010)) break;
      }
      selected.chosen.push(tmpPos.clone());
      const index = selected.indexes[candidateSlot];
      selected.indexes[candidateSlot] = selected.indexes[selected.indexes.length - 1];
      selected.indexes.pop();
      const entry = selected.entry;
      const pos = entry.geometry.attributes.position;
      const normal = entry.geometry.attributes.normal;
      tmpPos.fromBufferAttribute(pos, index);
      tmpNormal.fromBufferAttribute(normal, index).normalize();
      tmpPos.applyMatrix4(entry.mesh.matrixWorld);
      tmpNormal.transformDirection(entry.mesh.matrixWorld).normalize();
      const baseRadius = 0.010 + 0.048 * rnd() ** 1.35;
      const lensHeight = baseRadius * (0.43 + rnd() * 0.31);
      tmpQuat.setFromUnitVectors(up, tmpNormal);
      tmpPos.addScaledVector(tmpNormal, -baseRadius * 0.065);
      tmpScale.set(baseRadius * (0.86 + .28*rnd()), lensHeight, baseRadius);
      tmpMatrix.compose(tmpPos, tmpQuat, tmpScale);
      droplets.setMatrixAt(i, tmpMatrix);
    }
    droplets.count = total;
    droplets.instanceMatrix.needsUpdate = true;
    droplets.computeBoundingSphere();
    if (typeof onDroplets === 'function') onDroplets(total);
  }

  function rebuildGeometry(nextSegments) {
    segments = nextSegments;
    for (const entry of stones) {
      const previous = entry.geometry;
      entry.geometry = createStoneGeometry(entry.def, segments);
      entry.mesh.geometry = entry.geometry;
      safeDispose(() => previous.dispose());
    }
    layoutComposition(currentComposition);
  }

  function applyQuality(profile) {
    if (disposed) return;
    if (profile.segments !== segments) rebuildGeometry(profile.segments);
    else updateDroplets();
  }

  function setComposition(name) {
    if (disposed || !isComposition(name)) return false;
    currentComposition = name;
    layoutComposition(name);
    return true;
  }

  function setWireframe(enabled) {
    wireframe = Boolean(enabled);
    basalt.wireframe = wireframe;
  }

  function applyMaterial(next = {}) {
    if (disposed) return;
    const nextMode = next.dropletMode === 'transmission' || next.dropletMode === 'fresnel'
      ? next.dropletMode
      : dropletMode;
    materialSettings = { ...materialSettings, ...next, dropletMode: nextMode };
    if (nextMode !== dropletMode) {
      dropletMode = nextMode;
      droplets.material = dropletMaterials[dropletMode];
      droplets.userData.dropletMode = dropletMode;
    }
    updateBasaltMaterial(basalt, materialSettings);
    if (next.droplets !== undefined) {
      dropletsEnabled = Boolean(next.droplets);
      updateDroplets();
    }
  }

  function reset() {
    if (disposed) return;
    materialSettings = { ...MATERIAL_DEFAULTS };
    dropletsEnabled = materialSettings.droplets;
    updateBasaltMaterial(basalt, materialSettings);
    for (const entry of stones) {
      entry.mesh.position.copy(entry.base.position);
      entry.mesh.rotation.set(0, entry.base.rotationY, 0);
    }
    stonesGroup.updateMatrixWorld(true);
    updateDroplets();
  }

  function getStats() {
    let triangles = 0;
    let vertices = 0;
    let invalid = false;
    let minY = Infinity;
    for (const entry of stones) {
      const g = entry.geometry;
      triangles += g.index ? g.index.count / 3 : g.attributes.position.count / 3;
      vertices += g.attributes.position.count;
      if (!invalid && geometryHasInvalidValues(g)) invalid = true;
      const b = new THREE.Box3().setFromObject(entry.mesh);
      minY = Math.min(minY, b.min.y);
    }
    return {
      stones: stones.length,
      meshes: stones.length + 1,
      segments,
      detail: detailForSegments(segments),
      triangles: Math.round(triangles),
      vertices,
      droplets: droplets.count,
      dropletsEnabled,
      dropletMode,
      invalidVertices: invalid,
      lowestY: Number.isFinite(minY) ? Number(minY.toFixed(4)) : 0,
      composition: currentComposition,
      wireframe,
      contacts: layoutStats.contacts,
      boundingBoxOverlaps: layoutStats.intersections,
      frame: {
        center: frame.center.toArray(),
        radius: frame.radius,
        detailPoint: frame.detailPoint.toArray(),
      },
      material: { ...materialSettings },
    };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    group.remove(stonesGroup);
    for (const entry of stones) {
      stonesGroup.remove(entry.mesh);
      safeDispose(() => entry.geometry.dispose());
    }
    stonesGroup.remove(droplets);
    droplets.dispose();
    safeDispose(() => dropGeometry.dispose());
    for (const lensMaterial of Object.values(dropletMaterials)) safeDispose(() => lensMaterial.dispose());
    safeDispose(() => basalt.dispose());
    stones.length = 0;
  }

  // Initial layout (stones start empty until positioned by the active composition).
  layoutComposition(currentComposition);

  return {
    group: stonesGroup,
    stones: stones.map((entry) => entry.mesh),
    material: basalt,
    droplets,
    setComposition,
    setWireframe,
    applyMaterial,
    applyQuality,
    get materialSettings() {
      return { ...materialSettings };
    },
    get composition() {
      return currentComposition;
    },
    get frame() {
      return {
        center: frame.center.clone(),
        radius: frame.radius,
        detailPoint: frame.detailPoint.clone(),
      };
    },
    getStats,
    reset,
    dispose,
  };
}

export function listCompositions() {
  return [...COMPOSITIONS];
}
