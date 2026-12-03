import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

/**
 * Wash state painted in the model's UV space (texture the size of SIZE²):
 *   R = foam (0..1), G = wet (0..1), B = shine (0..1), A = clean (0 dirty .. 1 clean)
 *
 * At load we bake, once per model:
 *   - position + normal of every texel (world space), dilated past UV island borders so
 *     painting and sampling never leave seams;
 *   - reachability: which texels are visible from the orbit camera (underside and interior are not),
 *     so progress can reach 100%.
 * Every brush stroke is then a single full-screen pass over the mask (ping-pong), no mesh drawing.
 */

const SIZE = 1024;
const STATS = 128;
const MAX_PTS = 16;
/**
 * A texel is washable if it is on the outside of the body (exterior.ts) and at least this share
 * of orbit viewpoints sees it (drops the underside and deep crevices).
 */
export const PAINTABLE = 0.03;

const rt = (size: number, type: THREE.TextureDataType = THREE.HalfFloatType) =>
  new THREE.WebGLRenderTarget(size, size, {
    type, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter,
    depthBuffer: false, generateMipmaps: false,
  });

const UV_VERT = /* glsl */ `
  varying vec3 vPos; varying vec3 vN;
  void main(){
    vec4 w = modelMatrix * vec4(position, 1.0);
    vPos = w.xyz; vN = normalize(mat3(modelMatrix) * normal);
    gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0);
  }`;

const QUAD_VERT = /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

export interface WashStats { foam: number; rinse: number; polish: number }

export type BrushMode = 'sponge' | 'hose' | 'cloth';
const MODE: Record<BrushMode, number> = { sponge: 0, hose: 1, cloth: 2 };

export class PaintMask {
  private pos = rt(SIZE);
  private nrm = rt(SIZE);
  /** R = share of orbit viewpoints that see this texel (0..1) */
  private reach = rt(SIZE);
  private a = rt(SIZE);
  private b = rt(SIZE);
  private stats = rt(STATS, THREE.UnsignedByteType);
  private statsBuf = new Uint8Array(STATS * STATS * 4);
  private quad = new FullScreenQuad();
  private opMat: THREE.ShaderMaterial;
  private pts = Array.from({ length: MAX_PTS }, () => new THREE.Vector3());

  /** current mask texture for the surface shader */
  get texture() { return this.a.texture; }
  get reachTexture() { return this.reach.texture; }

  constructor(private renderer: THREE.WebGLRenderer) {
    this.opMat = new THREE.ShaderMaterial({
      vertexShader: QUAD_VERT,
      uniforms: {
        uPrev: { value: null }, uPos: { value: this.pos.texture }, uNrm: { value: this.nrm.texture },
        uPts: { value: this.pts }, uN: { value: 0 }, uR: { value: 0.1 }, uMode: { value: 0 },
        uAmount: { value: 0 }, uView: { value: new THREE.Vector3() },
        uReach: { value: this.reach.texture }, uOpen: { value: PAINTABLE },
      },
      fragmentShader: /* glsl */ `
        varying vec2 vUv;
        uniform sampler2D uPrev, uPos, uNrm;
        uniform vec3 uPts[${MAX_PTS}]; uniform int uN; uniform float uR, uAmount; uniform int uMode; uniform vec3 uView;
        uniform sampler2D uReach; uniform float uOpen;
        void main(){
          vec4 c = texture2D(uPrev, vUv);
          vec4 P = texture2D(uPos, vUv);
          if (P.w < 0.1) { gl_FragColor = c; return; }
          // cabin, underside and other hidden spots are never painted (only the global cleanup modes touch them)
          vec2 rc = texture2D(uReach, vUv).rg;
          bool open = rc.r >= uOpen && rc.g > 0.5;
          if (!open && (uMode < 10 || uMode == 11 || uMode == 13)) { gl_FragColor = c; return; }
          vec3 N = normalize(texture2D(uNrm, vUv).xyz);
          float f = 0.0;
          if (uMode < 10) {
            for (int i = 0; i < ${MAX_PTS}; i++) {
              if (i >= uN) break;
              float d = distance(P.xyz, uPts[i]);
              f = max(f, sqrt(clamp(1.0 - d / uR, 0.0, 1.0)));
            }
            // only surfaces facing the player: no painting through the roof onto the seats
            f *= smoothstep(0.0, 0.35, dot(N, -uView));
          } else f = 1.0;
          float a = uAmount * f;
          if (uMode == 0) {                      // sponge: build foam
            c.r = min(1.0, c.r + a);
          } else if (uMode == 1) {               // hose: wash foam away, take the dirt with it
            float had = c.r;
            c.r = max(0.0, c.r - a);
            if (f > 0.01) c.g = max(c.g, f);
            if (had > 0.02 && c.r < 0.05) c.a = 1.0;
          } else if (uMode == 2) {               // cloth: dry and polish where there is no foam
            if (c.r < 0.05) { c.g = max(0.0, c.g - a * 1.5); c.b = min(1.0, c.b + a); }
          } else if (uMode == 10) {              // leftover foam slides off on its own
            float had = c.r;
            c.r = max(0.0, c.r - uAmount);
            if (had > 0.0 && c.r < 0.05) { c.a = 1.0; c.g = max(c.g, 0.8); }
          } else if (uMode == 11) {              // polish the rest to a shine
            c.b = min(1.0, c.b + uAmount); c.g = max(0.0, c.g - uAmount);
          } else if (uMode == 12) {              // reset to a dirty, dry car
            c = vec4(0.0);
          } else if (uMode == 13) {              // foam spreads over the rest of the body
            c.r = min(1.0, c.r + uAmount);
          } else if (uMode == 14) {              // clear a sphere completely (her face when she appears), any facing
            float d = distance(P.xyz, uPts[0]);
            float k = 1.0 - smoothstep(uR * 0.8, uR, d);
            c.r *= 1.0 - k; c.a = max(c.a, k); c.g = max(c.g, k * 0.6);
          }
          gl_FragColor = c;
        }`,
    });
  }

  /** Bake positions, normals and reachability for this mesh. `views` = camera positions to test from. */
  bake(mesh: THREE.Mesh, scene: THREE.Scene, views: THREE.Vector3[], target: THREE.Vector3) {
    const r = this.renderer;
    const prevRT = r.getRenderTarget(), prevAuto = r.autoClear, prevColor = r.getClearColor(new THREE.Color()), prevAlpha = r.getClearAlpha();
    r.setClearColor(0x000000, 0);
    mesh.updateMatrixWorld(true);

    // 1. world position and normal per texel
    const uvScene = new THREE.Scene();
    const uvMesh = new THREE.Mesh(mesh.geometry);
    uvMesh.matrixAutoUpdate = false;
    uvMesh.matrix.copy(mesh.matrixWorld);
    uvMesh.matrixWorld.copy(mesh.matrixWorld);
    uvMesh.frustumCulled = false;
    uvScene.add(uvMesh);
    const cam = new THREE.Camera();
    const mk = (frag: string) => new THREE.ShaderMaterial({ vertexShader: UV_VERT, fragmentShader: frag, side: THREE.DoubleSide, depthTest: false });
    uvMesh.material = mk('varying vec3 vPos; varying vec3 vN; void main(){ gl_FragColor = vec4(vPos, 1.0); }');
    r.setRenderTarget(this.pos); r.clear(); r.render(uvScene, cam);
    uvMesh.material = mk('varying vec3 vPos; varying vec3 vN; void main(){ gl_FragColor = vec4(normalize(vN), 1.0); }');
    r.setRenderTarget(this.nrm); r.clear(); r.render(uvScene, cam);
    // exterior flag per texel (from the per-vertex `exterior` attribute, see exterior.ts)
    const ext = rt(SIZE);
    const hasExt = !!mesh.geometry.attributes.exterior;
    uvMesh.material = new THREE.ShaderMaterial({
      vertexShader: hasExt
        ? 'attribute float exterior; varying float vE; void main(){ vE = exterior; gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0); }'
        : 'varying float vE; void main(){ vE = 1.0; gl_Position = vec4(uv * 2.0 - 1.0, 0.0, 1.0); }',
      fragmentShader: 'varying float vE; void main(){ gl_FragColor = vec4(vec3(vE), 1.0); }',
      side: THREE.DoubleSide, depthTest: false,
    });
    r.setRenderTarget(ext); r.clear(); r.render(uvScene, cam);

    // 2. dilate both a few texels past island borders (dilated texels get w = 0.5)
    const dil = new THREE.ShaderMaterial({
      vertexShader: QUAD_VERT,
      uniforms: { uSrc: { value: null }, uTexel: { value: 1 / SIZE } },
      fragmentShader: /* glsl */ `
        varying vec2 vUv; uniform sampler2D uSrc; uniform float uTexel;
        void main(){
          vec4 c = texture2D(uSrc, vUv);
          if (c.w > 0.1) { gl_FragColor = c; return; }
          vec4 s = vec4(0.0); float n = 0.0;
          for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
            vec4 t = texture2D(uSrc, vUv + vec2(float(x), float(y)) * uTexel);
            if (t.w > 0.1) { s += vec4(t.xyz, 1.0); n += 1.0; }
          }
          gl_FragColor = n > 0.0 ? vec4(s.xyz / n, 0.5) : vec4(0.0);
        }`,
    });
    for (const target of [this.pos, this.nrm, ext]) {
      const tmp = rt(SIZE);
      let src = target, dst = tmp;
      for (let i = 0; i < 6; i++) {
        dil.uniforms.uSrc.value = src.texture;
        this.quad.material = dil; r.setRenderTarget(dst); this.quad.render(r);
        [src, dst] = [dst, src];
      }
      if (src !== target) { this.copy(src, target); }
      tmp.dispose();
    }

    // 3. reachability: depth-test every texel against renders from orbit viewpoints
    const depthRT = new THREE.WebGLRenderTarget(512, 512, { depthTexture: new THREE.DepthTexture(512, 512) });
    const vcam = new THREE.PerspectiveCamera(45, 1, 0.1, 30);
    const LAYER = 7;
    const layerBackup = mesh.layers.mask;
    mesh.layers.enable(LAYER);
    vcam.layers.set(LAYER);
    const reachMat = new THREE.ShaderMaterial({
      vertexShader: QUAD_VERT,
      uniforms: {
        uPos: { value: this.pos.texture }, uNrm: { value: this.nrm.texture }, uDepth: { value: depthRT.depthTexture },
        uVP: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Vector3() }, uNear: { value: vcam.near }, uFar: { value: vcam.far },
        uWeight: { value: 1 / views.length },
      },
      fragmentShader: /* glsl */ `
        varying vec2 vUv; uniform sampler2D uPos, uNrm, uDepth; uniform mat4 uVP; uniform vec3 uCam; uniform float uNear, uFar, uWeight;
        float lin(float d){ float z = d * 2.0 - 1.0; return 2.0 * uNear * uFar / (uFar + uNear - z * (uFar - uNear)); }
        void main(){
          vec4 P = texture2D(uPos, vUv);
          if (P.w < 0.1) { gl_FragColor = vec4(0.0); return; }
          vec3 N = normalize(texture2D(uNrm, vUv).xyz);
          vec4 clip = uVP * vec4(P.xyz, 1.0);
          vec3 ndc = clip.xyz / clip.w;
          vec2 s = ndc.xy * 0.5 + 0.5;
          float vis = 0.0;
          if (clip.w > 0.0 && all(greaterThan(s, vec2(0.0))) && all(lessThan(s, vec2(1.0)))) {
            float scene = lin(texture2D(uDepth, s).x);
            float me = lin(ndc.z * 0.5 + 0.5);
            if (me <= scene + 0.03 && dot(N, normalize(uCam - P.xyz)) > 0.15) vis = 1.0;
          }
          gl_FragColor = vec4(vis * uWeight, 0.0, 0.0, 0.0);
        }`,
      // summed over all viewpoints: exterior panels are seen from dozens, the cabin only through a window from a few
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor,
      transparent: true,
    });
    r.setRenderTarget(this.reach); r.clear();
    r.autoClear = false;
    const bg = scene.background, fog = scene.fog;
    scene.background = null; scene.fog = null;
    for (const v of views) {
      vcam.position.copy(v); vcam.lookAt(target); vcam.updateMatrixWorld(); vcam.updateProjectionMatrix();
      r.setRenderTarget(depthRT); r.clear(); r.render(scene, vcam);
      reachMat.uniforms.uVP.value.multiplyMatrices(vcam.projectionMatrix, vcam.matrixWorldInverse);
      reachMat.uniforms.uCam.value.copy(v);
      this.quad.material = reachMat; r.setRenderTarget(this.reach); this.quad.render(r);
    }
    scene.background = bg; scene.fog = fog;
    mesh.layers.mask = layerBackup;
    depthRT.dispose();
    // G channel of the reach map = exterior flag (additive on top of the view share in R)
    const extMat = new THREE.ShaderMaterial({
      vertexShader: QUAD_VERT, uniforms: { t: { value: ext.texture } },
      fragmentShader: 'varying vec2 vUv; uniform sampler2D t; void main(){ gl_FragColor = vec4(0.0, step(0.5, texture2D(t, vUv).r), 0.0, 0.0); }',
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, transparent: true,
    });
    this.quad.material = extMat; r.setRenderTarget(this.reach); this.quad.render(r);
    extMat.dispose(); ext.dispose();

    r.autoClear = prevAuto;
    r.setClearColor(prevColor, prevAlpha);
    r.setRenderTarget(prevRT);
    this.reset();
  }

  private copy(src: THREE.WebGLRenderTarget, dst: THREE.WebGLRenderTarget) {
    const m = new THREE.ShaderMaterial({ vertexShader: QUAD_VERT, uniforms: { t: { value: src.texture } }, fragmentShader: 'varying vec2 vUv; uniform sampler2D t; void main(){ gl_FragColor = texture2D(t, vUv); }' });
    this.quad.material = m; this.renderer.setRenderTarget(dst); this.quad.render(this.renderer); m.dispose();
  }

  private run(mode: number, amount: number) {
    const u = this.opMat.uniforms;
    u.uPrev.value = this.a.texture; u.uMode.value = mode; u.uAmount.value = amount;
    const prev = this.renderer.getRenderTarget();
    this.quad.material = this.opMat;
    this.renderer.setRenderTarget(this.b); this.quad.render(this.renderer);
    this.renderer.setRenderTarget(prev);
    [this.a, this.b] = [this.b, this.a];
  }

  reset() { this.run(12, 0); }

  /** paint with a tool at world points; viewDir = camera forward (for facing) */
  brush(points: THREE.Vector3[], radius: number, mode: BrushMode, amount: number, viewDir: THREE.Vector3) {
    for (let i = 0; i < points.length; i += MAX_PTS) {
      const chunk = points.slice(i, i + MAX_PTS);
      chunk.forEach((p, k) => this.pts[k].copy(p));
      const u = this.opMat.uniforms;
      u.uN.value = chunk.length; u.uR.value = radius; u.uView.value.copy(viewDir);
      this.run(MODE[mode], amount);
    }
  }

  /** auto-finish steps: foam slides off (rinse) or the whole car gets buffed (polish) */
  dissolveFoam(amount: number) { this.run(10, amount); }
  spreadFoam(amount: number) { this.run(13, amount); }
  /** remove foam (and dirt) inside a sphere regardless of which way surfaces face */
  clearSphere(center: THREE.Vector3, radius: number) {
    this.pts[0].copy(center);
    this.opMat.uniforms.uR.value = radius;
    this.run(14, 1);
  }
  polishAll(amount: number) { this.run(11, amount); }

  /** fractions of the reachable surface that are done for each step */
  private statsMat?: THREE.ShaderMaterial;
  /** debug: sum of reachable weight in the last stats read */
  lastWeight = 0;

  readStats(): WashStats {
    const mat = this.statsMat ??= new THREE.ShaderMaterial({
      vertexShader: QUAD_VERT,
      uniforms: { uMask: { value: this.a.texture }, uReach: { value: this.reach.texture }, uPos: { value: this.pos.texture }, uOpen: { value: PAINTABLE } },
      fragmentShader: /* glsl */ `
        varying vec2 vUv; uniform sampler2D uMask, uReach, uPos; uniform float uOpen;
        void main(){
          vec4 m = texture2D(uMask, vUv);
          vec2 rc = texture2D(uReach, vUv).rg;
          float w = step(uOpen, rc.r) * step(0.5, rc.g) * step(0.9, texture2D(uPos, vUv).w);
          gl_FragColor = vec4(step(0.8, m.r), step(m.r, 0.05), step(0.75, m.b), 1.0) * w;
        }`,
    });
    mat.uniforms.uMask.value = this.a.texture;
    const prev = this.renderer.getRenderTarget();
    this.quad.material = mat;
    this.renderer.setRenderTarget(this.stats); this.quad.render(this.renderer);
    this.renderer.readRenderTargetPixels(this.stats, 0, 0, STATS, STATS, this.statsBuf);
    this.renderer.setRenderTarget(prev);
    let w = 0, f = 0, r = 0, p = 0;
    const d = this.statsBuf;
    for (let i = 0; i < d.length; i += 4) { w += d[i + 3]; f += d[i]; r += d[i + 1]; p += d[i + 2]; }
    this.lastWeight = w;
    w = Math.max(w, 1);
    return { foam: f / w, rinse: r / w, polish: p / w };
  }

  /**
   * State at a UV from the last readStats(): bit flags 1 = rinsed (no foam), 2 = polished (dry, shiny),
   * 4 = paintable exterior. Cheap: reads the 128² buffer already on the CPU.
   */
  stateAt(u: number, v: number) {
    const x = Math.min(STATS - 1, Math.max(0, Math.floor(u * STATS))), y = Math.min(STATS - 1, Math.max(0, Math.floor(v * STATS)));
    const i = (y * STATS + x) * 4, d = this.statsBuf;
    return (d[i + 1] > 127 ? 1 : 0) | (d[i + 2] > 127 ? 2 : 0) | (d[i + 3] > 127 ? 4 : 0);
  }

  dispose() {
    for (const t of [this.pos, this.nrm, this.reach, this.a, this.b, this.stats]) t.dispose();
    this.opMat.dispose();
    this.statsMat?.dispose();
    this.quad.dispose();
  }
}
