import * as THREE from 'three';

/**
 * Burning tyre tracks for a car that arrives in style (the DeLorean): two strips of fire grow on the floor
 * behind the rear wheels as she rolls in, with flame sheets licking up from them, sparks drifting off, and a
 * warm flickering light. Once she stops the fire keeps burning a moment, then dies down.
 * Everything is additive and HDR (bloom picks the brightest flames up).
 */
const NOISE = /* glsl */ `
  float fH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float fN(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(fH(i), fH(i + vec2(1, 0)), f.x), mix(fH(i + vec2(0, 1)), fH(i + vec2(1, 1)), f.x), f.y);
  }
  float fF(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { s += a * fN(p); p = p * 2.03 + 1.7; a *= 0.5; } return s; }
  // black -> deep red -> orange -> yellow -> white-hot, in HDR
  vec3 fRamp(float k) {
    k = clamp(k, 0.0, 1.0);
    vec3 c = mix(vec3(0.0), vec3(0.9, 0.06, 0.01), smoothstep(0.0, 0.35, k));
    c = mix(c, vec3(2.4, 0.55, 0.06), smoothstep(0.3, 0.7, k));
    c = mix(c, vec3(3.2, 1.6, 0.35), smoothstep(0.72, 1.0, k));
    return c;
  }
`;

const VERT = /* glsl */ `
  varying vec2 vUv; varying vec3 vW;
  void main() {
    vUv = uv;
    vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;

/** the glowing strip on the floor */
const FLOOR_FRAG = /* glsl */ `
  uniform float uTime, uFade, uHead;
  varying vec2 vUv; varying vec3 vW;
  ${NOISE}
  void main() {
    float across = 1.0 - abs(vUv.x - 0.5) * 2.0;
    float n = fF(vec2(vW.z * 3.0 + uTime * 0.6, vW.x * 9.0 - uTime * 1.3));
    float k = smoothstep(0.0, 0.6, across) * (0.3 + 0.6 * n);
    // freshly laid fire right behind the wheel burns hottest
    float behind = abs(vW.z - uHead);
    k *= mix(1.0, 0.75, smoothstep(0.0, 4.0, behind));
    k *= smoothstep(0.0, 0.25, behind + 0.05);
    vec3 c = fRamp(k) * uFade;
    gl_FragColor = vec4(c, 1.0);
  }
`;

/** an upright sheet of flames standing on the strip */
const SHEET_FRAG = /* glsl */ `
  uniform float uTime, uFade, uHead, uSeed;
  varying vec2 vUv; varying vec3 vW;
  ${NOISE}
  void main() {
    float y = vUv.y;
    // tongues rise and flicker; tall right behind the wheel, lower further back
    float behind = abs(vW.z - uHead);
    float tall = mix(1.0, 0.55, smoothstep(0.0, 5.0, behind)) * smoothstep(0.0, 0.3, behind + 0.02) * uFade;
    float n = fF(vec2(vW.z * 4.5 + uSeed, y * 2.6 - uTime * 3.2));
    float tongue = n * 1.4 - 0.15 - y / max(tall, 0.05);
    float k = smoothstep(0.0, 0.5, tongue);
    k *= smoothstep(0.0, 0.08, y);            // no hard line at the floor
    vec3 c = fRamp(k * (1.0 - y * 0.55));
    gl_FragColor = vec4(c * k * 0.8, 1.0);
  }
`;

const add = (frag: string, u: Record<string, THREE.IUniform>) => new THREE.ShaderMaterial({
  vertexShader: VERT, fragmentShader: frag, uniforms: u,
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, toneMapped: false,
});

export class FireTrailFX {
  private group = new THREE.Group();
  private trails: { floor: THREE.Mesh; sheets: THREE.Mesh[]; x: number }[] = [];
  private uniforms = { uTime: { value: 0 }, uFade: { value: 0 }, uHead: { value: 0 } };
  private light = new THREE.PointLight(0xff7a30, 0, 6, 2);
  private sparks: THREE.Points;
  private sparkPos: Float32Array;
  private sparkVel: Float32Array;
  private sparkLife: Float32Array;
  private startZ = 0;
  private headZ = 0;
  private burning = false;
  private fade = 0;
  private y0 = 0.01;

  constructor(scene: THREE.Scene) {
    const strip = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5); // z: 0..1
    const sheet = new THREE.PlaneGeometry(1, 1).rotateY(Math.PI / 2).translate(0, 0.5, 0.5); // y: 0..1, z: 0..1
    for (let k = 0; k < 2; k++) {
      const floor = new THREE.Mesh(strip, add(FLOOR_FRAG, this.uniforms));
      const sheets = [0, 1].map((j) => {
        const m = new THREE.Mesh(sheet, add(SHEET_FRAG, { ...this.uniforms, uSeed: { value: k * 7.3 + j * 3.1 } }));
        m.rotation.z = (j ? 1 : -1) * 0.3;    // two sheets leaning apart (about the track) read as a volume of fire
        m.renderOrder = 4;
        return m;
      });
      floor.renderOrder = 3;
      this.group.add(floor, ...sheets);
      this.trails.push({ floor, sheets, x: 0 });
    }
    // sparks
    const N = 160;
    this.sparkPos = new Float32Array(N * 3); this.sparkVel = new Float32Array(N * 3); this.sparkLife = new Float32Array(N);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.sparkPos, 3));
    this.sparks = new THREE.Points(g, new THREE.PointsMaterial({
      color: new THREE.Color(3.5, 1.3, 0.3), size: 0.035, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, toneMapped: false,
    }));
    this.sparks.frustumCulled = false;
    this.group.add(this.sparks, this.light);
    this.group.visible = false;
    scene.add(this.group);
  }

  /** the car starts rolling: tracks begin under the rear wheels at `z`, wheels at ±`x` */
  start(z: number, x: number, floorY = 0.01) {
    this.startZ = this.headZ = z;
    this.y0 = floorY;
    this.trails.forEach((tr, k) => { tr.x = (k ? 1 : -1) * x; });
    this.sparkLife.fill(0);
    this.burning = true; this.fade = 0;
    this.group.visible = true;
  }

  /** the rear wheels are now at `z` */
  drive(z: number) { if (this.burning) this.headZ = z; }

  /** she has stopped: the fire burns on a moment, then dies down */
  stop() { this.burning = false; }

  hide() { this.burning = false; this.fade = 0; this.group.visible = false; }

  update(dt: number, t: number) {
    if (!this.group.visible) return;
    this.fade = this.burning ? Math.min(1, this.fade + dt * 3) : Math.max(0, this.fade - dt * 0.35);
    if (this.fade <= 0 && !this.burning) { this.group.visible = false; return; }
    const u = this.uniforms;
    u.uTime.value = t; u.uFade.value = this.fade; u.uHead.value = this.headZ;
    const z0 = Math.min(this.startZ, this.headZ), len = Math.max(0.01, Math.abs(this.startZ - this.headZ));
    for (const tr of this.trails) {
      tr.floor.position.set(tr.x, this.y0, z0); tr.floor.scale.set(0.11, 1, len);
      for (const s of tr.sheets) { s.position.set(tr.x, this.y0, z0); s.scale.set(1, 0.42, len); }
    }
    // a warm light that follows the fresh fire and flickers
    this.light.position.set(0, 0.35, this.headZ + 0.4 * Math.sign(this.startZ - this.headZ || 1));
    this.light.intensity = this.fade * (2.2 + Math.sin(t * 23) * 0.4 + Math.sin(t * 37 + 1) * 0.3);
    // sparks: born on the tracks (more near the wheels), rise, drift and fade
    const P = this.sparkPos, V = this.sparkVel, L = this.sparkLife, n = L.length;
    for (let i = 0; i < n; i++) {
      if (L[i] <= 0) {
        if (this.fade < 0.2 || Math.random() > dt * 10) { P[i * 3 + 1] = -10; continue; }
        const tr = this.trails[i & 1], back = Math.pow(Math.random(), 2.2) * len;
        P[i * 3] = tr.x + (Math.random() - 0.5) * 0.08;
        P[i * 3 + 1] = this.y0 + 0.05 + Math.random() * 0.15;
        P[i * 3 + 2] = this.headZ + Math.sign(this.startZ - this.headZ || 1) * back;
        V[i * 3] = (Math.random() - 0.5) * 0.4; V[i * 3 + 1] = 0.5 + Math.random() * 0.9; V[i * 3 + 2] = (Math.random() - 0.5) * 0.4;
        L[i] = 0.6 + Math.random() * 0.9;
        continue;
      }
      L[i] -= dt;
      V[i * 3] += (Math.sin(t * 3 + i) * 0.3) * dt; V[i * 3 + 1] -= 0.25 * dt;
      P[i * 3] += V[i * 3] * dt; P[i * 3 + 1] += V[i * 3 + 1] * dt; P[i * 3 + 2] += V[i * 3 + 2] * dt;
      if (L[i] <= 0) P[i * 3 + 1] = -10;
    }
    (this.sparks.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (this.sparks.material as THREE.PointsMaterial).opacity = Math.min(1, this.fade * 1.5);
  }
}
