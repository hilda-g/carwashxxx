import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { VignetteShader } from 'three/examples/jsm/shaders/VignetteShader.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { WashBay } from './WashBay';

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
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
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

    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    // threshold 1.6: only the HDR neon (colours > 1, toneMapped:false) blooms, not the car paint
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1280, 720), 0.35, 0.3, 1.6);
    this.composer.addPass(this.bloom);
    // soft vignette pulls the eye to the subject in the centre
    const vig = new ShaderPass(VignetteShader);
    vig.uniforms.offset.value = 1.0; vig.uniforms.darkness.value = 1.15;
    this.composer.addPass(vig);
    this.composer.addPass(new OutputPass());
  }

  /** graphics preset from the settings: resolution, glow, floor mirror */
  applyQuality(q: 'high' | 'medium' | 'low') {
    const P = { high: [1.75, true, 0.35], medium: [1.25, true, 0.25], low: [1, false, 0.15] } as const;
    const [cap, bloom, mirror] = P[q];
    this.settings.pixelRatioCap = cap;
    this.settings.bloom = bloom;
    this.bay.mirrorScale = mirror;
    this.pr = Math.min(devicePixelRatio || 1, cap);
    this.renderer.setPixelRatio(this.pr);
    if (this.size) this.resize(this.size[0], this.size[1]);
  }

  private size?: [number, number];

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
    this.renderer.info.reset();
    this.composer.render(dt);
  }
}
