import * as THREE from 'three';

/**
 * Patches the car's own glTF material so the wash mask shows on it:
 * dirt (until rinsed), puffy foam (displaced outward), wet gloss with droplets,
 * polished shine, a pulsing hint on spots still to do, and a light sweep on the final screen.
 */

export interface WashUniforms {
  uMask: { value: THREE.Texture | null };
  uReach: { value: THREE.Texture | null };
  uFoamH: { value: number };
  uCarH: { value: number };
  uTime: { value: number };
  uHint: { value: number };
  /** 0 foam, 1 rinse, 2 polish */
  uHintMode: { value: number };
  uSweep: { value: number };
  uSweepOn: { value: number };
  /** soft glow on fresh polish around the cloth */
  uBuffPos: { value: THREE.Vector3 };
  uBuffOn: { value: number };
  /** running water on wet paint (0 off .. 1 full) */
  uWater: { value: number };
  /** a blush where she was touched: centre, radius, time it started */
  uBlushPos: { value: THREE.Vector3 };
  uBlushR: { value: number };
  uBlushT: { value: number };
}

const NOISE = /* glsl */ `
  // integer-lattice hash (no sin, no blocky patterns at large coordinates)
  float wHash(vec3 p){
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.x + p.y) * p.z);
  }
  float wNoise(vec3 x){
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(wHash(i), wHash(i + vec3(1,0,0)), f.x), mix(wHash(i + vec3(0,1,0)), wHash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(wHash(i + vec3(0,0,1)), wHash(i + vec3(1,0,1)), f.x), mix(wHash(i + vec3(0,1,1)), wHash(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  vec3 wHash3(vec3 p){ return vec3(wHash(p), wHash(p + 17.31), wHash(p + 41.77)); }
  // cellular noise: distance to the nearest random point -> round bubbles
  float wCell(vec3 x){
    vec3 i = floor(x), f = fract(x); float d = 1.0;
    for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int k = -1; k <= 1; k++) {
      vec3 g = vec3(float(k), float(y), float(z));
      vec3 o = wHash3(i + g);
      d = min(d, length(g + o - f));
    }
    return d;
  }
  float wFbm(vec3 p){ return 0.5 * wNoise(p) + 0.25 * wNoise(p * 2.03) + 0.125 * wNoise(p * 4.01); }
`;

export function applyWashShader(material: THREE.MeshStandardMaterial, u: WashUniforms) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D uMask; uniform float uFoamH;
        varying vec2 vWashUv; varying vec3 vWashPos; varying vec3 vWashN;
        ${NOISE}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vWashUv = uv;
        vWashN = normalize(mat3(modelMatrix) * objectNormal);
        vec3 vWashSeed = (modelMatrix * vec4(position, 1.0)).xyz;
        float wFoam = texture2D(uMask, uv).r;
        // foam stands proud of the surface, lumpy
        float lump = wNoise(vWashSeed * 6.0) * 0.65 + wNoise(vWashSeed * 15.0) * 0.35;
        transformed += objectNormal * smoothstep(0.0, 0.6, wFoam) * uFoamH * (0.25 + 1.3 * lump * lump);
        vWashPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`);

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform sampler2D uMask, uReach; uniform float uCarH, uTime, uHint, uSweep, uSweepOn, uBuffOn, uWater, uBlushR, uBlushT; uniform vec3 uBlushPos; uniform int uHintMode; uniform vec3 uBuffPos;
        varying vec2 vWashUv; varying vec3 vWashPos; varying vec3 vWashN;
        ${NOISE}
        vec4 wM; float wDirt; float wBubbles; float wFoamA; float wWater; float wGlint;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        wM = texture2D(uMask, vWashUv);
        vec2 rc0 = texture2D(uReach, vWashUv).rg;
        float washable = step(0.03, rc0.r) * step(0.5, rc0.g);
        // dirt: heavier low on the body, blotchy, gone once rinsed after foam
        float h = clamp(vWashPos.y / max(uCarH, 0.01), 0.0, 1.0);
        float blot = wFbm(vWashPos * vec3(2.2, 5.0, 2.2));
        float streak = wNoise(vWashPos * vec3(18.0, 1.5, 18.0));          // vertical run-off streaks
        float splash = smoothstep(0.6, 0.85, wNoise(vWashPos * 20.0)) * smoothstep(0.55, 0.0, h);
        float amount = mix(0.25, 1.0, smoothstep(0.85, 0.1, h));          // road grime sits low
        wDirt = clamp(amount * (0.45 + 0.4 * blot + 0.25 * streak) + splash * 0.5, 0.0, 1.0) * (1.0 - wM.a) * washable; // cabin and underside stay as they are
        vec3 dust = mix(vec3(0.42, 0.36, 0.28), vec3(0.24, 0.19, 0.13), smoothstep(0.6, 0.0, h));
        diffuseColor.rgb = mix(diffuseColor.rgb, dust, wDirt * 0.62);
        // foam: white with soft blue-grey bubble shading
        float c1 = wCell(vWashPos * 34.0), c2 = wCell(vWashPos * 13.0 + 3.1);
        wBubbles = max(1.0 - smoothstep(0.0, 0.95, c1), 0.8 * (1.0 - smoothstep(0.0, 0.95, c2)));
        float shade = 0.86 + 0.14 * wFbm(vWashPos * 6.0);
        // bubble walls catch a little grey-blue; the gaps between bubbles are darker
        vec3 foamCol = vec3(0.95, 0.96, 0.99) * shade * (0.82 + 0.18 * wBubbles);
        float edgeN = wNoise(vWashPos * 14.0);
        float foamA = smoothstep(0.05 + 0.25 * edgeN, 0.3 + 0.25 * edgeN, wM.r);
        wFoamA = foamA;
        // soap-film rainbow on the bubble walls, stronger at grazing angles
        {
          float facing = abs(dot(normalize(cameraPosition - vWashPos), normalize(vWashN)));
          float film = wBubbles * 0.9 + (1.0 - facing) * 1.4 + wNoise(vWashPos * 9.0) * 0.6;
          vec3 rainbow = 0.5 + 0.5 * cos(6.2832 * (film + vec3(0.0, 0.33, 0.67)));
          foamCol = mix(foamCol, foamCol * (0.72 + 0.56 * rainbow), 0.4 * wBubbles);
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, foamCol, foamA);
        // wet surfaces read darker
        diffuseColor.rgb *= 1.0 - 0.12 * wM.g * (1.0 - foamA);
        // running water on wet paint, slow and glossy: plump drops crawl down the sides leaving a shining trail,
        // thin rivulets, beads on top that twinkle; the cloth dries the paint (mask g) and the water stops there
        {
          vec3 p = vWashPos; float t = uTime;
          float side = smoothstep(0.15, 0.6, 1.0 - abs(normalize(vWashN).y));
          // columns in world xz; each may hold one drop sliding down a 0.9 m track
          const float K = 6.0, P = 0.7;
          vec2 cell = floor(p.xz * K), lc = fract(p.xz * K) - 0.5;
          vec3 hh = wHash3(vec3(cell, 7.0));
          float has = step(0.2, hh.z);
          vec2 off = (hh.xy - 0.5) * 0.5;
          float dh = length(lc - off) / K;                       // horizontal distance to the drop's track (m)
          float sp = 0.035 + 0.05 * hh.x;                         // slow crawl
          float sv = fract(p.y / P + hh.y + t * sp / P) - 0.5;    // 0 = the drop, > 0 = above it
          float dv = sv * P;
          float rw = 0.03 + 0.02 * hh.y, rh = rw * 1.35;
          float e = length(vec2(dh / rw, (dv + rh * 0.25 * step(0.0, -dv)) / rh));   // a bit fuller at the bottom
          float drop = (1.0 - smoothstep(0.75, 1.0, e)) * has;
          float trail = (1.0 - smoothstep(rw * 0.3, rw * 0.6, dh)) * step(0.0, dv) * (1.0 - smoothstep(0.0, 0.45, dv)) * has;
          // the glint: a bright spot high on the drop, a soft rim around it
          float hi = 1.0 - smoothstep(0.0, 0.32, length(vec2(dh / rw + 0.35, (dv - rh * 0.35) / rh)));
          float rim = smoothstep(0.55, 0.85, e) * (1.0 - smoothstep(0.85, 1.0, e)) * has;
          float riv = wNoise(vec3(p.x * 22.0 + p.z * 8.0, (p.y + t * 0.18) * 1.2, p.z * 22.0 - p.x * 6.0));
          float rivLine = smoothstep(0.75, 0.81, riv) * smoothstep(0.45, 0.75, wNoise(p * 2.5 + vec3(0.0, t * 0.08, 0.0)));
          float cb = wCell(p * 22.0);
          float bead = (1.0 - smoothstep(0.05, 0.1, cb)) * step(0.35, wHash(floor(p * 22.0)));
          float twinkle = pow(max(0.0, sin(t * (1.5 + 2.0 * wHash(floor(p * 22.0) + 3.0)) + wHash(floor(p * 22.0)) * 6.3)), 12.0);
          float wet = smoothstep(0.15, 0.6, wM.g) * (1.0 - foamA) * uWater;
          float onSide = max(max(drop, trail * 0.85), rivLine * 0.7) * side;
          float onTop = bead * (1.0 - side);
          wWater = clamp(max(onSide, onTop), 0.0, 1.0) * wet;
          wGlint = (hi * drop * 2.2 + rim * 0.8 + trail * 0.45 + rivLine * 0.4) * side * wet + bead * (0.25 + 1.6 * twinkle) * (1.0 - side) * wet;
          diffuseColor.rgb *= 1.0 - 0.1 * wWater;
        }`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.95, wDirt * 0.8);
        float drops = smoothstep(0.62, 0.7, wNoise(vWashPos * 40.0));
        roughnessFactor = mix(roughnessFactor, mix(0.08, 0.02, drops), wM.g * 0.85);
        roughnessFactor = mix(roughnessFactor, 0.015, wWater);
        roughnessFactor = mix(roughnessFactor, min(roughnessFactor, 0.16), wM.b);
        roughnessFactor = mix(roughnessFactor, mix(0.55, 0.25, wBubbles), wFoamA); // wet bubble tops glint`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        metalnessFactor = mix(metalnessFactor, 0.0, wFoamA);
        metalnessFactor *= 1.0 - wDirt * 0.6;`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
          // the lacquer layer: dull under dirt and foam, a mirror when wet or freshly polished
          float wGloss = max(wM.g, wM.b);
          material.clearcoat *= (0.2 + 0.8 * wGloss) * (1.0 - wFoamA) * (1.0 - wDirt);
          material.clearcoatRoughness = mix(material.clearcoatRoughness, 0.0525 + geometryRoughness, wGloss);
        #endif`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        // pulse on reachable spots that still need the current tool
        vec2 rc = texture2D(uReach, vWashUv).rg;
        float reach = step(0.03, rc.r) * step(0.5, rc.g); // same rule as PaintMask (PAINTABLE + exterior)
        float todo = uHintMode == 0 ? step(wM.r, 0.8) : uHintMode == 1 ? step(0.05, wM.r) : step(wM.b, 0.75);
        totalEmissiveRadiance += vec3(1.0, 0.15, 0.25) * uHint * todo * reach * (0.18 + 0.12 * sin(uTime * 6.0));
        // blush: a pink glow spreading from where she was touched, fading in a couple of seconds
        {
          float bt = uTime - uBlushT;
          float bf = (1.0 - smoothstep(0.0, 1.0, distance(vWashPos, uBlushPos) / uBlushR)) * smoothstep(0.0, 0.25, bt) * exp(-max(bt, 0.0) * 1.1);
          totalEmissiveRadiance += vec3(1.0, 0.22, 0.42) * 0.45 * bf;
        }
        // water catches a little light
        totalEmissiveRadiance += vec3(0.04, 0.04, 0.05) * wWater + vec3(0.42, 0.38, 0.44) * wGlint;
        // final light sweep across the polished body
        float band = 1.0 - smoothstep(0.0, 0.12, abs(vWashPos.x + vWashPos.y * 0.6 - uSweep));
        totalEmissiveRadiance += vec3(1.4) * band * uSweepOn * wM.b;
        // fresh polish glows softly around the cloth while rubbing
        float buff = 1.0 - smoothstep(0.05, 0.35, distance(vWashPos, uBuffPos));
        totalEmissiveRadiance += vec3(1.0, 0.97, 0.92) * buff * wM.b * uBuffOn * 0.22;`);
  };
  material.customProgramCacheKey = () => 'wash-v14';
  material.needsUpdate = true;
}

export function makeWashUniforms(): WashUniforms {
  return {
    uMask: { value: null }, uReach: { value: null }, uFoamH: { value: 0.03 }, uCarH: { value: 1 },
    uTime: { value: 0 }, uHint: { value: 0 }, uHintMode: { value: 0 }, uSweep: { value: -9 }, uSweepOn: { value: 0 },
    uBuffPos: { value: new THREE.Vector3() }, uBuffOn: { value: 0 }, uWater: { value: 1 },
    uBlushPos: { value: new THREE.Vector3() }, uBlushR: { value: 0.3 }, uBlushT: { value: -99 },
  };
}
