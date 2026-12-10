import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { VignetteShader } from 'three/examples/jsm/shaders/VignetteShader.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { BokehPass } from 'three/examples/jsm/postprocessing/BokehPass.js';

/** colour grade in linear HDR before tone mapping: a touch of contrast and saturation, cool shadows, warm highlights */
const GradeShader = {
  uniforms: { tDiffuse: { value: null }, contrast: { value: 1.08 }, saturation: { value: 1.1 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float contrast, saturation; varying vec2 vUv;
    void main(){
      vec4 t = texture2D(tDiffuse, vUv); vec3 c = max(t.rgb, vec3(1e-5));
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = max(mix(vec3(l), c, saturation), vec3(1e-5)); // saturation can push a channel below zero -> NaN in pow
      float k = smoothstep(0.02, 0.5, l);
      c *= mix(vec3(0.93, 0.98, 1.07), vec3(1.05, 1.0, 0.96), k);
      c = pow(c / 0.18, vec3(contrast)) * 0.18;
      gl_FragColor = vec4(c, t.a);
    }`,
};
import { WashBay } from './WashBay';
import { patchDepthForFoam } from '../wash/surfaceShader';

export interface GraphicsSettings {
  /** neon glow; the most expensive pass after the floor mirror */
  bloom: boolean;
  pixelRatioCap: number;
}

/** Renderer + 3D wash bay + bloom. The car is added to `scene` by the caller. */
export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(40, 1, 0.05, 120);
  readonly bay: WashBay;
  private composer: EffectComposer;
  private bloom: UnrealBloomPass;
  private bokeh: BokehPass;
  private quality: 'high' | 'medium' | 'low' = 'high';
  /** depth of field: distance in focus (0 = off); on high quality only */
  dofFocus = 0;
  /** the visible wash subject's foam (mask, height, time): the blur's depth pass pushes the foam out the same way */
  readonly foamDepth = { uMask: { value: null as THREE.Texture | null }, uFoamH: { value: 0 }, uTime: { value: 0 } };
  private pr: number;

  constructor(canvas: HTMLCanvasElement, readonly settings: GraphicsSettings = { bloom: true, pixelRatioCap: 1.75 }) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.pr = Math.min(devicePixelRatio || 1, settings.pixelRatioCap);
    this.renderer.setPixelRatio(this.pr);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.92;
    this.renderer.shadowMap.enabled = true;
    this.renderer.info.autoReset = false; // count the whole frame, not just the last post pass
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const room = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environment = room;
    this.scene.environmentIntensity = 0.45;

    this.scene.add(this.camera);
    // soft key light that rides with the camera, so the side of the car the player sees is never in the dark
    const key = new THREE.DirectionalLight(0xfff0e0, 1.2);
    key.position.set(-2.5, 4, 2);
    const target = new THREE.Object3D();
    target.position.set(0, 0.6, 0);
    this.scene.add(target);
    key.target = target;
    this.camera.add(key);

    this.bay = new WashBay(this.scene, 1280, 720, this.pr);

    // reflections of the bay itself (red neon in the chrome): one cube shot from where the subject stands.
    // Only the car and the robot use it (useSubjectEnv); the bay keeps the soft studio light.
    {
      const rt = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType });
      const cube = new THREE.CubeCamera(0.1, 80, rt);
      cube.position.set(0, 1.8, 2.2);
      this.scene.add(cube);
      this.scene.environment = null;
      const bg = this.scene.background; this.scene.background = new THREE.Color(0x120a0c);
      this.bay.update(0);
      cube.update(this.renderer, this.scene);
      this.scene.background = bg;
      this.scene.remove(cube);
      const bayEnv = pmrem.fromCubemap(rt.texture).texture;
      rt.dispose();
      this.envs = { room, bay: bayEnv };
      this.scene.environment = room;
    }

    // MSAA inside the post chain (the default composer targets are not antialiased)
    const rtMain = new THREE.WebGLRenderTarget(1280, 720, { type: THREE.HalfFloatType, samples: 4 });
    this.composer = new EffectComposer(this.renderer, rtMain);
    this.composer.addPass(new RenderPass(this.scene, this.camera));

    // soft background blur when standing next to the giant (focus set every frame by the game)
    this.bokeh = new BokehPass(this.scene, this.camera, { focus: 3, aperture: 0.003, maxblur: 0.009 });
    this.bokeh.enabled = false;
    // far-only: everything nearer than the focus (the whole subject) stays sharp; blur grows behind it
    const mb = (this.bokeh as unknown as { materialBokeh: THREE.ShaderMaterial }).materialBokeh;
    // only what lies behind the focus gets blurred, and a sharp neighbour (her silhouette) never smears into it:
    // each tap counts only as much as it is blurred itself
    mb.fragmentShader = /* glsl */ `
      #include <common>
      #include <packing>
      varying vec2 vUv;
      uniform sampler2D tColor, tDepth;
      uniform float maxblur, aperture, nearClip, farClip, focus, aspect;
      float coc1(vec2 uv) {
        float z = perspectiveDepthToViewZ(unpackRGBAToDepth(texture2D(tDepth, uv)), nearClip, farClip);
        return clamp(-min(focus + z, 0.0) * aperture, 0.0, maxblur);
      }
      // the depth pass has the foam in it (patchDepthForFoam); a sharp neighbour a pixel or two away still
      // counts, so her outline stays clean without a sharp halo of background around her
      float coc(vec2 uv) {
        vec2 o = vec2(0.0018, 0.0018 * aspect);
        return min(min(coc1(uv), min(coc1(uv + vec2(o.x, 0.0)), coc1(uv - vec2(o.x, 0.0)))), min(coc1(uv + vec2(0.0, o.y)), coc1(uv - vec2(0.0, o.y))));
      }
      void main() {
        vec4 base = texture2D(tColor, vUv);
        float c = coc(vUv);
        if (c < 1e-4) { gl_FragColor = base; return; }
        vec3 sum = base.rgb; float w = 1.0;
        for (int i = 0; i < 24; i++) {
          float a = float(i) * 2.39996, r = sqrt((float(i) + 0.5) / 24.0);
          vec2 uv = vUv + vec2(cos(a), sin(a)) * vec2(1.0, aspect) * r * c;
          float k = smoothstep(0.0, c * 0.6 + 1e-5, coc(uv));
          sum += texture2D(tColor, uv).rgb * k; w += k;
        }
        gl_FragColor = vec4(sum / w, base.a);
      }`;
    mb.needsUpdate = true;
    // the models are double-sided (Meshy normals point both ways in places): their back faces must land in the
    // blur's depth too, or those parts read as background and get blurred
    const depthMat = (this.bokeh as unknown as { _materialDepth: THREE.Material })._materialDepth;
    depthMat.side = THREE.DoubleSide;
    patchDepthForFoam(depthMat, this.foamDepth);
    // see-through effects (the light shaft, drifting dust, glows) write no depth: keep them out of the blur's
    // depth pass as well, or the background seen through them reads as near and stays sharp
    {
      const render = this.bokeh.render.bind(this.bokeh), hidden: THREE.Object3D[] = [];
      this.bokeh.render = (...a: Parameters<BokehPass['render']>) => {
        this.scene.traverseVisible((o) => {
          const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
          if (m && !Array.isArray(m) && m.transparent && !m.depthWrite && !o.castShadow) hidden.push(o); // solid models cast shadows; effects don't
        });
        for (const o of hidden) o.visible = false;
        render(...a);
        for (const o of hidden) o.visible = true;
        hidden.length = 0;
      };
    }
    this.composer.addPass(this.bokeh);
    // threshold 1.6: only the HDR neon (colours > 1, toneMapped:false) blooms, not the car paint
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1280, 720), 0.35, 0.3, 1.6);
    this.composer.addPass(this.bloom);
    // soft vignette pulls the eye to the subject in the centre
    const vig = new ShaderPass(VignetteShader);
    vig.uniforms.offset.value = 1.0; vig.uniforms.darkness.value = 1.15;
    this.composer.addPass(vig);
    this.composer.addPass(new ShaderPass(GradeShader));
    this.composer.addPass(new OutputPass());
  }

  /** graphics preset from the settings: resolution, glow, floor mirror */
  applyQuality(q: 'high' | 'medium' | 'low') {
    // pixel ratio cap, glow, mirror resolution, MSAA samples, shadow map size (0 = off)
    const P = { high: [1.75, true, 0.35, 4, 2048], medium: [1.25, true, 0.25, 2, 1024], low: [1, false, 0.15, 0, 0] } as const;
    const [cap, bloom, mirror, samples, shadow] = P[q];
    this.quality = q;
    this.settings.pixelRatioCap = cap;
    this.settings.bloom = bloom;
    this.bay.mirrorScale = mirror;
    const spot = this.bay.keySpot;
    spot.castShadow = shadow > 0;
    if (shadow && spot.shadow.mapSize.x !== shadow) {
      spot.shadow.mapSize.set(shadow, shadow);
      spot.shadow.map?.dispose(); spot.shadow.map = null;
    }
    for (const rt of [this.composer.renderTarget1, this.composer.renderTarget2]) {
      if (rt.samples !== samples) { rt.samples = samples; rt.dispose(); }
    }
    this.pr = Math.min(devicePixelRatio || 1, cap);
    this.renderer.setPixelRatio(this.pr);
    if (this.size) this.resize(this.size[0], this.size[1]);
  }

  /** the car / robot reflect the bay (neon in the chrome), not the generic studio */
  useSubjectEnv(root: THREE.Object3D, intensity = 1.1) {
    root.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (!m || !('envMap' in m)) return;
      m.envMap = this.envs.bay;
      m.envMapIntensity = intensity;
      m.needsUpdate = true;
    });
  }

  private size?: [number, number];
  /** studio and bay reflections (kept for tuning) */
  envs!: { room: THREE.Texture; bay: THREE.Texture };

  resize(w: number, h: number) {
    this.size = [w, h];
    this.renderer.setSize(w, h, false);
    this.composer.setPixelRatio(this.pr);
    this.composer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.bay.resize(w, h, this.pr);
  }

  render(dt: number) {
    this.bay.update(dt);
    this.bloom.enabled = this.settings.bloom;
    this.bokeh.enabled = this.dofFocus > 0 && this.quality !== 'low';
    if (this.bokeh.enabled) (this.bokeh.uniforms as Record<string, THREE.IUniform>).focus.value = this.dofFocus;
    this.renderer.info.reset();
    this.composer.render(dt);
  }
}
