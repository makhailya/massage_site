/** Procedural PBR materials for basalt stones and the slate stage (SPA-004). */
import * as THREE from '../../vendor/three/three.module.js';

// A single deterministic 64³ scalar field is shared by the stone and slate programs.
// Sampling a volume in physical units avoids seams at the poles and on chipped edges.
let noiseVolume = null;
let noiseUsers = 0;
function retainVolume(material) {
  if (!noiseVolume) {
    const n = 64;
    const field = new Uint8Array(n ** 3);
    let state = 0x5ca179b3;
    for (let i = 0; i < field.length; i++) {
      state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
      field[i] = state >>> 24;
    }
    // Baked central differences in the other channels interpolate smoothly even
    // at macro distance. Differentiating trilinear white noise produces grids.
    const data = new Uint8Array(field.length*4);
    const at = (x,y,z) => field[(x&63)+64*((y&63)+64*(z&63))];
    for (let z=0;z<n;z++) for (let y=0;y<n;y++) for (let x=0;x<n;x++) {
      const o=4*(x+n*(y+n*z));
      data[o]=at(x,y,z);
      data[o+1]=128+.49*(at(x+1,y,z)-at(x-1,y,z));
      data[o+2]=128+.49*(at(x,y+1,z)-at(x,y-1,z));
      data[o+3]=128+.49*(at(x,y,z+1)-at(x,y,z-1));
    }
    noiseVolume = new THREE.Data3DTexture(data, n, n, n);
    noiseVolume.name = 'Seamless basalt density + gradient';
    noiseVolume.format = THREE.RGBAFormat;
    noiseVolume.wrapS = noiseVolume.wrapT = noiseVolume.wrapR = THREE.RepeatWrapping;
    noiseVolume.minFilter = THREE.LinearMipmapLinearFilter;
    noiseVolume.magFilter = THREE.LinearFilter;
    noiseVolume.generateMipmaps = true;
    noiseVolume.needsUpdate = true;
  }
  noiseUsers++;
  const release = () => {
    material.removeEventListener('dispose', release);
    if (--noiseUsers === 0) { noiseVolume.dispose(); noiseVolume = null; }
  };
  material.addEventListener('dispose', release);
  return noiseVolume;
}

function patchProceduralMaterial(material, options) {
  const slate = options.kind === 'slate';
  const uniforms = {
    uRockField: { value: retainVolume(material) },
    uBaseColor: { value: new THREE.Color(options.baseColor) },
    uWetness: { value: options.wetness },
    uRoughness: { value: options.roughness },
    uRelief: { value: options.relief },
    uMineral: { value: options.mineral },
    uRoughRange: { value: new THREE.Vector2(slate ? .51 : .48, slate ? .93 : .85) },
    uWetRough: { value: new THREE.Vector2(slate ? .17 : .14, slate ? .37 : .29) },
    uClearcoat: { value: new THREE.Vector2(.008, slate ? .32 : .31) },
    uContactPads: { value: Array.from({length: 4}, () => new THREE.Vector4(0, -100, 0, 0.1)) },
  };
  material.userData.procUniforms = uniforms;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        varying vec3 vRockPosition;
        varying vec3 vRockWorld;
        ${slate ? '' : 'attribute vec3 aStoneSeed;'}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vRockPosition = position ${slate ? '' : '+ aStoneSeed'};
        vRockWorld = (modelMatrix * vec4(position,1.0)).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform highp sampler3D uRockField;
        uniform mat3 normalMatrix;
        uniform vec3 uBaseColor;
        uniform float uWetness, uRoughness, uRelief, uMineral;
        uniform vec4 uContactPads[4];
        uniform vec2 uRoughRange, uWetRough, uClearcoat;
        varying vec3 vRockPosition, vRockWorld;
        float strata(vec3 p) { return texture(uRockField, p / 64.0).r; }
        float contactAO(vec3 p) {
          float a = 1.;
          for (int i=0; i<4; i++) {
            vec4 pad = uContactPads[i];
            float dy = pad.y - p.y;
            vec2 d = (p.xz-pad.xz) / (pad.w * vec2(0.94,0.70));
            float proximity = exp(-2.2 * dot(d,d)) * exp(-max(0.,dy) * 4.0);
            a *= 1.0 - 0.84 * smoothstep(-0.02,0.015,dy+0.025) * proximity;
          }
          return a;
        }`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        const mat3 twist = mat3(.8,0.,.6, 0.,1.,0., -.6,0.,.8);
        vec3 p = twist * vRockPosition;
        float field = strata(p*3.0+2.7);
        vec4 bedTex = texture(uRockField,(p*13.7 + 7.8)/64.);
        vec4 gritTex = texture(uRockField,(p*105.3+3.1)/64.);
        vec4 dustTex = texture(uRockField,(p*254.0+29.8)/64.);
        float mottle = bedTex.r, grain = gritTex.r, dust=dustTex.r;
        float pores = smoothstep(.59,.82,grain + .22*(mottle-.5));
        float chips = smoothstep(.61,.86,dust + .22*(grain-.5));
        float wetField = .60*field + .32*mottle + .08*grain;
        float wet = smoothstep(.33,.75,wetField + (uWetness-.55)*.76)
                  * smoothstep(0.,.20,uWetness);
        float polish = smoothstep(.30,.75,.66*mottle+.34*field);
        float mantle = mix(1.02,.37,polish)*mix(1.0,.73,wet);
        float ao = contactAO(vRockWorld);
        ${slate ? `
        vec3 cleave = vec3(p.x*.92 + p.z*.38, p.y*3.5, (p.z*.92-p.x*.38)*3.2);
        vec4 lamina = texture(uRockField,(cleave*5.7+vec3(3.0,12.0,8.0)+mottle*.45)/64.);
        float split = lamina.r + .22*(grain-.5);
        float lip = smoothstep(.46,.61,split);
        float vein = smoothstep(.59,.82,strata(cleave*4.8 + mottle*.53));
        vec3 spl = vec3(lamina.g-.5,lamina.b-.5,(lamina.a-.5)*1.5)
            * (.45+.65*(1.-abs(2.*lip-1.))) + vec3(-.22,.04,.65)*(split-.5);
        vec3 slope = spl + (bedTex.gba-.5)*.51 + (gritTex.gba-.5)*.56 + (dustTex.gba-.5)*.44;
        // Local glossy pools between sharp dry foliation ridges.
        wet = clamp(.29*wet + .82*smoothstep(.57,.74,split)*uWetness*1.6,0.,1.);
        float layer = 0.5 + 0.5*sin(185.*vRockPosition.y+field*4.+mottle*.8);
        float edge = smoothstep(.005,.065,-vRockPosition.y);
        vec3 stoneColor = uBaseColor*(.40+.77*mottle+.46*lip+vein*.34)*mix(1.,.61+.82*layer,edge)
          + vec3(.023,.021,.018)*chips*(.25+.75*vein);
        ` : `
        vec3 slope = (bedTex.gba-.5)*.17 + mantle*((gritTex.gba-.5)*(.79+.70*pores)
                  + (dustTex.gba-.5)*.62);
        vec3 stoneColor = uBaseColor*(.59+.79*field+.37*mottle+.35*(grain-.5))
          + vec3(.050,.050,.047)*chips*uMineral;
        stoneColor *= 1.-.39*pores;
        `}
        diffuseColor.rgb = stoneColor * (1.-.34*wet) * ao;`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        float dryR = clamp(uRoughness + .17*(grain-.5) + .09*pores, uRoughRange.x,uRoughRange.y);
        float pooledR = mix(uWetRough.x,uWetRough.y,grain);
        roughnessFactor = mix(dryR,pooledR,wet);`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        vec3 micro = normalMatrix * transpose(twist) * slope;
        normal = normalize(normal - uRelief*(micro - normal*dot(normal,micro)));`)
      .replace('#include <clearcoat_normal_fragment_maps>', `#include <clearcoat_normal_fragment_maps>
        #ifdef USE_CLEARCOAT
         clearcoatNormal = normalize(mix(clearcoatNormal, normal, .82));
        #endif`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
          material.clearcoat = (uClearcoat.x+uClearcoat.y*wet*wet) * ao;
          material.clearcoatRoughness = clamp(.36-.23*wet+.08*(grain-.5),.09,.43);
        #endif`)
      .replace('#include <aomap_fragment>', `#include <aomap_fragment>
        reflectedLight.indirectSpecular *= ao;
        reflectedLight.indirectDiffuse *= ao;`);
  };
  material.customProgramCacheKey = () => 'mineral-volume-004b-'+options.kind;
}

export function setContactPads(material, stones) {
  const pads = material.userData.procUniforms.uContactPads.value;
  for (let i=0; i<stones.length; i++) {
    const mesh = stones[i];
    pads[i].set(mesh.position.x,mesh.position.y,mesh.position.z,mesh.userData.stone.dims[0]);
  }
}

/** A cheap alpha/Fresnel cap and an optional full transmission comparison. */
export function createWaterLensMaterial(mode = 'fresnel') {
  if (mode === 'transmission') {
    const material = new THREE.MeshPhysicalMaterial({
      color: 0xc7d7de,
      roughness: 0.045,
      metalness: 0,
      transmission: 0.94,
      thickness: 0.16,
      ior: 1.333,
      attenuationColor: 0xa9bbc4,
      attenuationDistance: 2.8,
      clearcoat: 0.46,
      clearcoatRoughness: 0.045,
      specularIntensity: 1,
      envMapIntensity: 1.55,
    });
    material.name = 'water-lens-transmission';
    return material;
  }

  const material = new THREE.MeshPhysicalMaterial({
    color: 0xb9c4c7,
    roughness: 0.06,
    metalness: 0,
    ior: 1.333,
    clearcoat: 0.76,
    clearcoatRoughness: 0.035,
    specularIntensity: 1,
    envMapIntensity: 2.1,
  });
  material.transparent = true;
  material.depthWrite = false;
  material.name = 'water-lens-fresnel';
  material.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>
float lensFacing = clamp(dot(normalize(normal), normalize(vViewPosition)), 0.0, 1.0);
float lensFresnel = pow(1.0 - lensFacing, 5.0);
vec3 lensCore = vec3(0.012, 0.018, 0.022);
vec3 lensEdge = vec3(0.13, 0.16, 0.175);
diffuseColor.rgb = mix(lensCore, lensEdge, clamp(lensFresnel * 1.4, 0.0, 1.0));
diffuseColor.a = mix(0.28, 0.94, sqrt(1.0-lensFacing));
roughnessFactor = mix(0.14, 0.055, lensFresnel);`,
    );
  };
  material.customProgramCacheKey = () => 'water-lens-fresnel-004b';
  return material;
}

export function createBasaltMaterial(settings = {}) {
  const material = new THREE.MeshPhysicalMaterial({
    color: settings.basaltColor ?? 0x242424,
    roughness: settings.roughness ?? 0.62,
    metalness: 0.0,
    clearcoat: 0.06,
    clearcoatRoughness: 0.22,
    ior: 1.48,
    specularIntensity: 0.70,
    envMapIntensity: 0.9,
  });
  patchProceduralMaterial(material, {
    kind: 'basalt',
    baseColor: settings.basaltColor ?? 0x242424,
    roughness: settings.roughness ?? 0.62,
    wetness: settings.wetness ?? 0.55,
    relief: settings.relief ?? 0.34,
    mineral: settings.mineral ?? 0.38,
  });
  return material;
}

export function updateBasaltMaterial(material, settings = {}) {
  const u = material?.userData?.procUniforms;
  if (!u) return;
  if (settings.basaltColor !== undefined) u.uBaseColor.value.set(settings.basaltColor);
  if (settings.roughness !== undefined) u.uRoughness.value = settings.roughness;
  if (settings.wetness !== undefined) u.uWetness.value = settings.wetness;
  if (settings.relief !== undefined) u.uRelief.value = settings.relief;
  if (settings.mineral !== undefined) u.uMineral.value = settings.mineral;
}

/** Wet dark slate stage: large-scale mineral variation, soft reflections, fade into fog. */
export function createSlateMaterial(settings = {}) {
  const color = settings.color ?? settings.baseColor ?? 0x141617;
  const baseColor = settings.baseColor ?? color;
  const roughness = settings.roughness ?? 0.86;
  const material = new THREE.MeshPhysicalMaterial({
    color,
    roughness,
    metalness: 0.0,
    clearcoat: 0.005,
    clearcoatRoughness: 0.5,
    specularIntensity: 0.68,
    envMapIntensity: 0.85,
  });
  patchProceduralMaterial(material, {
    kind: 'slate',
    baseColor,
    roughness,
    wetness: settings.wetness ?? 0.16,
    relief: 0.95,
    mineral: 0.72,
  });
  return material;
}

export function updateSlateMaterial(material, wetness = 0.5) {
  const u = material?.userData?.procUniforms;
  if (u) u.uWetness.value = wetness;
}
