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
  /** where the hose jet hits and how hard it is running (0..1): foamy water runs down below it */
  uHosePos: { value: THREE.Vector3 };
  uHoseOn: { value: number };
  /** her lamps light up (0 off .. 1 on; vertices marked by addLampWeights) */
  uLampOn: { value: number };
  /** rgb = a set colour for her lamps, a = its strength (0 = glow in the texture's own colour) */
  uLampTint: { value: THREE.Vector4 };
  /** rgb = colour of the current running over her once she's started, a = strength (0 = none) */
  uZap: { value: THREE.Vector4 };
  /** model wheels rolling: cut the car's own tyres away (uWheelM: world -> wheel frame; A/B: axle y, z, radius; X: outer, inner |x|) */
  uWheelOn: { value: number };
  uWheelM: { value: THREE.Matrix4 };
  uWheelA: { value: THREE.Vector3 };
  uWheelB: { value: THREE.Vector3 };
  uWheelX: { value: THREE.Vector2 };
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
  // how much foam piles up here (0 thin .. 1 a thick cap): clumpy; on steep sides the pattern is
  // stretched into vertical streaks that creep slowly downwards, as if the foam were sagging
  float wClump(vec3 p, float side, float t){
    vec3 q = vec3(p.x * 2.6, p.y * mix(2.6, 0.9, side) + t * 0.06 * side, p.z * 2.6);
    return smoothstep(0.3, 0.7, wFbm(q) * 0.8 + wNoise(p * 9.0) * 0.2 + 0.1);
  }
`;

/**
 * Smooth normals for the foam: one direction per spot, whatever the shading normals are split by
 * (hard edges, UV seams). Foam pushed along split normals tears the surface into loose triangles.
 */
export function addFoamNormals(geo: THREE.BufferGeometry) {
  const P = geo.attributes.position, n = P.count, idx = geo.index;
  const key = new Int32Array(n), ids = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    const k = `${Math.round(P.getX(i) * 2000)},${Math.round(P.getY(i) * 2000)},${Math.round(P.getZ(i) * 2000)}`;
    let id = ids.get(k);
    if (id === undefined) { id = ids.size; ids.set(k, id); }
    key[i] = id;
  }
  const sum = new Float32Array(ids.size * 3);
  // one mask spot per weld group too: the copies of a vertex on UV seams sit in different charts, and
  // sampled apart they get different foam, push apart and crack. All copies read the mask at the uv of the
  // copy on the biggest neighbouring triangle, nudged into that triangle (off the chart's empty gutter).
  const UV = geo.attributes.uv, bestA = new Float32Array(ids.size).fill(-1), bestV = new Int32Array(ids.size), bestT = new Int32Array(ids.size);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  const tris = idx ? idx.count / 3 : n / 3;
  for (let t = 0; t < tris; t++) {
    const i0 = idx ? idx.getX(t * 3) : t * 3, i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1, i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
    a.fromBufferAttribute(P, i0); b.fromBufferAttribute(P, i1).sub(a); c.fromBufferAttribute(P, i2).sub(a);
    b.cross(c); // area-weighted face normal
    const area = b.length();
    for (const i of [i0, i1, i2]) {
      const k = key[i] * 3; sum[k] += b.x; sum[k + 1] += b.y; sum[k + 2] += b.z;
      if (area > bestA[key[i]]) { bestA[key[i]] = area; bestV[key[i]] = i; bestT[key[i]] = t; }
    }
  }
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    const k = key[i] * 3; a.set(sum[k], sum[k + 1], sum[k + 2]).normalize();
    out[i * 3] = a.x; out[i * 3 + 1] = a.y; out[i * 3 + 2] = a.z;
  }
  geo.setAttribute('foamNormal', new THREE.BufferAttribute(out, 3));
  if (!UV) return;
  const fuv = new Float32Array(n * 2), g = new Float32Array(ids.size * 2), TEX = 1 / 1024;
  for (let k = 0; k < ids.size; k++) {
    const v = bestV[k], t = bestT[k];
    const tv = [0, 1, 2].map((j) => (idx ? idx.getX(t * 3 + j) : t * 3 + j));
    const cu = (UV.getX(tv[0]) + UV.getX(tv[1]) + UV.getX(tv[2])) / 3, cv = (UV.getY(tv[0]) + UV.getY(tv[1]) + UV.getY(tv[2])) / 3;
    const u0 = UV.getX(v), v0 = UV.getY(v), du = cu - u0, dv = cv - v0, d = Math.hypot(du, dv);
    const s = d > 0 ? Math.min(0.35, (2.5 * TEX) / d) : 0;
    g[k * 2] = u0 + du * s; g[k * 2 + 1] = v0 + dv * s;
  }
  for (let i = 0; i < n; i++) { fuv[i * 2] = g[key[i] * 2]; fuv[i * 2 + 1] = g[key[i] * 2 + 1]; }
  geo.setAttribute('foamUv', new THREE.BufferAttribute(fuv, 2));
}

/** vertex code: how far the foam pushes a vertex out (shared by the paint and the blur's depth pass) */
const FOAM_PUSH = /* glsl */ `
  uniform sampler2D uMask; uniform float uFoamH, uTime;
  attribute vec3 foamNormal; attribute vec2 foamUv;
  ${NOISE}
  // foam stands proud of the surface: thick caps and thin patches, lumpy, a little slimmer on steep sides
  vec3 wFoamPush(vec3 pos, vec3 objN, vec2 uv0) {
    bool weld = dot(foamNormal, foamNormal) > 0.5;
    vec3 n = weld ? foamNormal : objN;
    vec3 seed = (modelMatrix * vec4(pos, 1.0)).xyz;
    float foam = texture2D(uMask, weld ? foamUv : uv0).r;
    float side = 1.0 - abs(normalize(mat3(modelMatrix) * n).y);
    float thick = foam * (0.25 + 1.1 * wClump(seed, side, uTime));
    float lump = wNoise(seed * 6.0) * 0.65 + wNoise(seed * 15.0) * 0.35;
    return n * smoothstep(0.15, 0.8, thick) * uFoamH * (0.2 + 1.6 * lump * lump) * (1.0 - 0.3 * side);
  }
`;

/**
 * The depth-of-field depth pass (one override material for the whole scene) with the same foam push, so a
 * foamy outline is depth-tested where it is drawn. Only meshes with foam normals (the wash subjects) move.
 * `u` holds the visible subject's mask, foam height and time (only one subject shows at a time).
 */
export function patchDepthForFoam(material: THREE.Material, u: Pick<WashUniforms, 'uMask' | 'uFoamH' | 'uTime'>) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        ${FOAM_PUSH}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        if (dot(foamNormal, foamNormal) > 0.5 && uFoamH > 0.0) transformed += wFoamPush(position, vec3(0.0), uv);`);
  };
  material.customProgramCacheKey = () => 'foam-depth-v1';
  material.needsUpdate = true;
}

/** marks her lamps: vertices within `r` of any of `lamps` (mesh-local) glow when uLampOn rises */
export function addLampWeights(geo: THREE.BufferGeometry, lamps: [number, number, number][], r: number) {
  const P = geo.attributes.position, n = P.count, w = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    for (const l of lamps) {
      const d = Math.hypot(x - l[0], y - l[1], z - l[2]);
      if (d < r) w[i] = Math.max(w[i], 1 - Math.pow(d / r, 4));
    }
  }
  geo.setAttribute('lampW', new THREE.BufferAttribute(w, 1));
}

export function applyWashShader(material: THREE.MeshStandardMaterial, u: WashUniforms) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        ${FOAM_PUSH}
        attribute float lampW; varying float vLamp;
        varying vec2 vWashUv; varying vec3 vWashPos; varying vec3 vWashN;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vWashUv = uv; vLamp = lampW;
        vWashN = normalize(mat3(modelMatrix) * objectNormal);
        transformed += wFoamPush(position, objectNormal, uv);
        vWashPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`);

    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uLampOn; uniform vec4 uLampTint, uZap; varying float vLamp;
        uniform float uWheelOn; uniform mat4 uWheelM; uniform vec3 uWheelA, uWheelB; uniform vec2 uWheelX;
        uniform sampler2D uMask, uReach; uniform float uCarH, uTime, uHint, uSweep, uSweepOn, uBuffOn, uWater, uBlushR, uBlushT, uHoseOn; uniform vec3 uBlushPos, uHosePos; uniform int uHintMode; uniform vec3 uBuffPos;
        varying vec2 vWashUv; varying vec3 vWashPos; varying vec3 vWashN;
        ${NOISE}
        vec4 wM; float wDirt; float wBubbles; float wFoamA; float wWater; float wGlint;
        float wBH; float wRun; float wSpark; vec3 wFoamCol;`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        // while the model wheels roll over them, the car's own tyres are cut away (they showed through the treads)
        if (uWheelOn > 0.5) {
          vec3 wq = (uWheelM * vec4(vWashPos, 1.0)).xyz;
          float wx = abs(wq.x);
          if (wx > uWheelX.y && wx < uWheelX.x
            && (length(wq.yz - uWheelA.xy) < uWheelA.z || length(wq.yz - uWheelB.xy) < uWheelB.z)) discard;
        }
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
        // foam: uneven — thick caps, thinner patches where the paint shows through, and where it is
        // nearly gone only a lace of bubble walls is left; three sizes of bubbles, domed (see normals)
        float sideF = 1.0 - abs(normalize(vWashN).y);
        float thick = wM.r * (0.25 + 1.1 * wClump(vWashPos, sideF, uTime));
        // bubbles that would be only a few pixels on screen fade to their average instead of turning into noise
        float fw = length(fwidth(vWashPos));
        float a1 = 1.0 - smoothstep(0.2, 0.5, fw * 30.0), a2 = 1.0 - smoothstep(0.2, 0.5, fw * 12.0), a3 = 1.0 - smoothstep(0.2, 0.5, fw * 60.0);
        float c1 = mix(0.6, wCell(vWashPos * 30.0), a1), c2 = mix(0.6, wCell(vWashPos * 12.0 + 3.1), a2), c3 = mix(0.6, wCell(vWashPos * 60.0 + 7.7), a3);
        wBubbles = max((1.0 - smoothstep(0.0, 0.95, c1)) * a1, 0.8 * (1.0 - smoothstep(0.0, 0.95, c2)) * a2);
        // dome height of the bubbles under the light (0 in the gaps .. 1 on top)
        float d1 = mix(0.55, sqrt(max(0.0, 1.0 - c1 * c1 * 1.6)), a1), d2 = mix(0.55, sqrt(max(0.0, 1.0 - c2 * c2 * 1.3)), a2), d3 = mix(0.55, sqrt(max(0.0, 1.0 - c3 * c3 * 1.8)), a3);
        float edgeN = wNoise(vWashPos * 14.0);
        float dense = smoothstep(0.2 + 0.15 * edgeN, 0.5 + 0.15 * edgeN, thick);
        float lace = smoothstep(0.4, 0.62, min(c1 + 0.12, c2 * 1.6)) * smoothstep(0.03, 0.12, thick) * 0.9;   // walls between small bubbles
        float foamA = max(dense, lace);
        wFoamA = foamA;
        wBH = mix(d1 * 0.3 + d2 * 0.3 + d3 * 0.4, 1.0 - smoothstep(0.4, 0.62, c1), 1.0 - dense) * foamA;
        float shade = 0.88 + 0.12 * wFbm(vWashPos * 6.0);
        // white on the bubble tops, cool grey-blue down in the gaps; thin foam is a touch greyer
        vec3 foamCol = mix(vec3(0.84, 0.87, 0.93), vec3(0.98, 0.985, 1.0), 0.4 + 0.6 * wBH) * shade * mix(0.9, 1.0, dense);
        // soap-film rainbow on the bubble walls, stronger at grazing angles
        float facing = abs(dot(normalize(cameraPosition - vWashPos), normalize(vWashN)));
        {
          float film = wBubbles * 0.9 + (1.0 - facing) * 1.4 + wNoise(vWashPos * 9.0) * 0.6;
          vec3 rainbow = 0.5 + 0.5 * cos(6.2832 * (film + vec3(0.0, 0.33, 0.67)));
          foamCol = mix(foamCol, foamCol * (0.75 + 0.5 * rainbow), 0.35 * wBubbles);
        }
        wFoamCol = foamCol;
        // tiny glints on wet bubble tops, each twinkling on its own
        {
          vec3 sc = vWashPos * 90.0; float hs = wHash(floor(sc));
          float dot0 = 1.0 - smoothstep(0.08, 0.2, length(fract(sc) - 0.5));
          float tw = pow(max(0.0, sin(uTime * (1.5 + 3.0 * hs) + hs * 40.0)), 16.0);
          wSpark = (1.0 - smoothstep(0.15, 0.35, fw * 90.0)) * step(0.95, hs) * dot0 * tw * smoothstep(0.55, 0.9, wBH) * dense * (0.5 + 0.5 * (1.0 - facing));
        }
        diffuseColor.rgb = mix(diffuseColor.rgb, foamCol, foamA);
        // under the hose: foamy water runs down from the spot being rinsed, in streaks full of small bubbles
        {
          vec3 d = vWashPos - uHosePos;
          float below = -d.y, horiz = length(d.xz);
          float region = uHoseOn * smoothstep(-0.05, 0.12, below) * (1.0 - smoothstep(0.2, 1.5, below))
                       * (1.0 - smoothstep(0.1, 0.24 + below * 0.12, horiz));
          float str = wNoise(vec3(vWashPos.x * 24.0 + vWashPos.z * 9.0, (vWashPos.y + uTime * 0.6) * 2.0, vWashPos.z * 24.0 - vWashPos.x * 7.0));
          float rb = 1.0 - smoothstep(0.0, 0.55, wCell(vWashPos * 70.0 + vec3(0.0, uTime * 40.0, 0.0)));
          wRun = smoothstep(0.5, 0.7, str) * region * (0.4 + 0.6 * sideF) * (1.0 - foamA);
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.92, 0.94, 0.98), wRun * (0.5 + 0.4 * rb));
        }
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
        roughnessFactor = mix(roughnessFactor, mix(0.6, 0.16, wBH), wFoamA); // wet bubble tops glint, the gaps are matt
        roughnessFactor = mix(roughnessFactor, 0.1, wRun);`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        metalnessFactor = mix(metalnessFactor, 0.0, wFoamA);
        metalnessFactor *= 1.0 - wDirt * 0.6;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        // domed bubbles: bend the normal by the slope of the bubble height (screen-space bump)
        {
          vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
          float h = wBH * 0.005;
          vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
          float det = dot(sx, r1) * faceDirection;
          vec3 grad = sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
          normal = normalize(mix(normal, normalize(abs(det) * normal - grad), wFoamA));
        }`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
          // the lacquer layer: dull under dirt and foam, a mirror when wet or freshly polished
          float wGloss = max(wM.g, wM.b);
          material.clearcoat *= (0.2 + 0.8 * wGloss) * (1.0 - wFoamA) * (1.0 - wDirt);
          material.clearcoatRoughness = mix(material.clearcoatRoughness, 0.0525 + geometryRoughness, wGloss);
        #endif`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        // her lamps glow in their own colour (white lenses white, tail lights red, indicators amber), brighter
        // where the lens is bright; the black housing stays dark
        if (vLamp > 0.001 && uLampOn > 0.001) {
          float mx = max(diffuseColor.r, max(diffuseColor.g, diffuseColor.b));
          vec3 hue = diffuseColor.rgb / max(mx, 0.04);
          float lum = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
          if (uLampTint.a > 0.0) // a set colour: the whole lens glows, dark lenses too
            totalEmissiveRadiance += uLampTint.rgb * uLampTint.a * (0.35 + 0.65 * smoothstep(0.02, 0.25, mx)) * vLamp * uLampOn;
          else
            totalEmissiveRadiance += hue * (2.2 + 5.0 * smoothstep(0.3, 0.6, lum)) * smoothstep(0.06, 0.22, mx) * vLamp * uLampOn;
        }
        // an electric current runs up over her every few seconds once she's started: thin wiggly arcs in a band
        if (uZap.a > 0.0 && uLampOn > 0.001) {
          vec3 q = vWashPos / uCarH * 7.0;
          float n = wNoise(q + vec3(0.0, uTime * 1.3, uTime * 0.7)) * 0.65 + wNoise(q * 2.3 - vec3(uTime * 2.1)) * 0.35;
          float arc = 1.0 - smoothstep(0.0, 0.025, abs(n - 0.5));
          float ph = fract(uTime / 2.6), hh = vWashPos.y / uCarH;
          float wave = exp(-pow((hh - (ph * 1.5 - 0.25)) / 0.1, 2.0));
          float crackle = 0.75 + 0.25 * wHash(vec3(floor(uTime * 30.0), 1.0, 2.0));
          totalEmissiveRadiance += uZap.rgb * uZap.a * arc * wave * crackle * uLampOn;
        }
        // pulse on reachable spots that still need the current tool
        vec2 rc = texture2D(uReach, vWashUv).rg;
        float reach = step(0.03, rc.r) * step(0.5, rc.g); // same rule as PaintMask (PAINTABLE + exterior)
        float todo = uHintMode == 0 ? step(wM.r, 0.8) : uHintMode == 1 ? step(0.05, wM.r) : step(wM.b, 0.75);
        totalEmissiveRadiance += vec3(1.0, 0.15, 0.25) * uHint * todo * reach * pow(max(0.0, sin(uTime * 2.5)), 6.0) * 0.4; // a short flash every ~2.5 s, dark in between
        // blush: a pink glow spreading from where she was touched, fading in a couple of seconds
        {
          float bt = uTime - uBlushT;
          float bf = (1.0 - smoothstep(0.0, 1.0, distance(vWashPos, uBlushPos) / uBlushR)) * smoothstep(0.0, 0.25, bt) * exp(-max(bt, 0.0) * 1.1);
          totalEmissiveRadiance += vec3(1.0, 0.22, 0.42) * 0.45 * bf;
        }
        // foam lets light through: never dead grey in the shade, edges and thin foam glow a little
        {
          float facingE = abs(dot(normalize(cameraPosition - vWashPos), normalize(vWashN)));
          totalEmissiveRadiance += wFoamCol * wFoamA * (0.06 + 0.07 * pow(1.0 - facingE, 2.0));
          totalEmissiveRadiance += vec3(1.6) * wSpark;
          totalEmissiveRadiance += vec3(0.05) * wRun;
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
  material.customProgramCacheKey = () => 'wash-v15c';
  material.needsUpdate = true;
}

export function makeWashUniforms(): WashUniforms {
  return {
    uMask: { value: null }, uReach: { value: null }, uFoamH: { value: 0.03 }, uCarH: { value: 1 },
    uTime: { value: 0 }, uHint: { value: 0 }, uHintMode: { value: 0 }, uSweep: { value: -9 }, uSweepOn: { value: 0 },
    uBuffPos: { value: new THREE.Vector3() }, uBuffOn: { value: 0 }, uWater: { value: 1 },
    uBlushPos: { value: new THREE.Vector3() }, uBlushR: { value: 0.3 }, uBlushT: { value: -99 },
    uHosePos: { value: new THREE.Vector3(0, -99, 0) }, uHoseOn: { value: 0 }, uLampOn: { value: 0 }, uLampTint: { value: new THREE.Vector4(0, 0, 0, 0) }, uZap: { value: new THREE.Vector4(0, 0, 0, 0) },
    uWheelOn: { value: 0 }, uWheelM: { value: new THREE.Matrix4() }, uWheelA: { value: new THREE.Vector3() }, uWheelB: { value: new THREE.Vector3() }, uWheelX: { value: new THREE.Vector2() },
  };
}
