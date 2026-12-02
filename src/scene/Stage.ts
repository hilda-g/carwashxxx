import * as THREE from 'three';

/**
 * The car-wash bay: renderer, painted backdrop, lights, floor with shadow.
 * Lighting follows the prototype: warm key light, pink and blue rims.
 */
export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(35, 1, 0.05, 100);
  private bg?: THREE.Texture;

  constructor(canvas: HTMLCanvasElement, bgUrl: string) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.0;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;

    this.scene.add(this.camera);
    this.addLights();
    this.addFloor();

    new THREE.TextureLoader().load(bgUrl, (t) => {
      t.colorSpace = THREE.SRGBColorSpace;
      this.bg = t;
      this.scene.background = t;
      this.fitBackground();
    });

    // small synthetic neon environment for reflections on paint and chrome
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    const env = new THREE.Scene();
    env.background = new THREE.Color(0x2a0d10);
    const strip = (color: number, x: number, y: number, z: number, w: number, h: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }));
      m.position.set(x, y, z);
      m.lookAt(0, 0, 0);
      env.add(m);
    };
    strip(0xff2030, -4, 2, 0, 1, 6);
    strip(0xff2030, 4, 2, 0, 1, 6);
    strip(0xffffff, 0, 5, 0, 6, 1);
    strip(0xffe0e0, 0, 2, -5, 4, 0.6);
    this.scene.environment = pmrem.fromScene(env, 0.04).texture;
    this.scene.environmentIntensity = 0.6;
  }

  private addLights() {
    this.camera.add(new THREE.HemisphereLight(0xc4d0ff, 0x3a2a22, 0.8));
    const key = new THREE.DirectionalLight(0xfff0e0, 2.4);
    key.position.set(-2.5, 4, 2);
    key.castShadow = true;
    key.shadow.mapSize.set(1024, 1024);
    Object.assign(key.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 0.5, far: 20 });
    key.shadow.bias = -0.0008;
    key.shadow.normalBias = 0.02;
    const pink = new THREE.DirectionalLight(0xff9ca8, 0.9);
    pink.position.set(3, 3, -6);
    const blue = new THREE.DirectionalLight(0x9fc0ff, 0.9);
    blue.position.set(4, 1, 1);
    // lights ride with the camera so the car is always lit the same from the player's view;
    // their target sits at the car's centre in world space
    const target = new THREE.Object3D();
    target.position.set(0, 0.5, 0);
    this.scene.add(target);
    for (const l of [key, pink, blue]) { l.target = target; this.camera.add(l); }
  }

  private addFloor() {
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), new THREE.ShadowMaterial({ opacity: 0.5 }));
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0.002;
    floor.receiveShadow = true;
    this.scene.add(floor);
  }

  /** Cover-fit the square backdrop to the viewport, horizon kept a bit low like in the prototype */
  private fitBackground() {
    const t = this.bg;
    if (!t?.image) return;
    const img = t.image as HTMLImageElement;
    const g = img.width / img.height, a = this.camera.aspect;
    if (a > g) { t.repeat.set(1, g / a); t.offset.set(0, (1 - g / a) * 0.08); }
    else { t.repeat.set(a / g, 1); t.offset.set((1 - a / g) / 2, 0); }
  }

  resize(w: number, h: number) {
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.fitBackground();
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }
}
