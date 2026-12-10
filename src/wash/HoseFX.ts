import * as THREE from 'three';

/**
 * The hose as in the 2D prototype: the player sees the tip of a spray lance at the bottom-right of
 * the screen, aiming where the pointer is, and a jet of water arcing onto the surface with splashes.
 *
 * - The lance is a child of the camera (always in the same spot on screen) and turns towards the target.
 * - The jet is one pre-built tube bent on the GPU along a quadratic curve tip → sag point → hit.
 * - Splashes are CPU particles thrown off the hit point; a soft mist sprite pulses where the water lands.
 */

const SPLASH = 420;

function softDot(size = 64) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(c);
}

export class HoseFX {
  private gun = new THREE.Group();
  private tip = new THREE.Object3D();
  private jet: THREE.Mesh;
  private jetMat: THREE.ShaderMaterial;
  private mist: THREE.Sprite;
  private points: THREE.Points;
  private pPos = new Float32Array(SPLASH * 3);
  private pVel = new Float32Array(SPLASH * 3);
  private pLife = new Float32Array(SPLASH);
  private next = 0;
  private aim = new THREE.Vector3();
  private aimSmooth = new THREE.Vector3();
  private on = 0; // jet strength 0..1, eased
  /** nozzle setting 1 soft (wide, lazy fan) · 2 medium · 3 strong (tight, hard, fast jet); eased in `pw` */
  pressure = 2;
  private pw = 2;

  constructor(camera: THREE.Camera, scene: THREE.Scene) {
    // --- spray lance: grip, trigger guard, long steel lance, brass nozzle; built along +z
    const red = new THREE.MeshStandardMaterial({ color: 0xc8141e, roughness: 0.35, metalness: 0.2 });
    const steel = new THREE.MeshStandardMaterial({ color: 0xd0d3d8, roughness: 0.25, metalness: 1 });
    const black = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.6 });
    const brass = new THREE.MeshStandardMaterial({ color: 0xc9a227, roughness: 0.3, metalness: 1 });
    const grip = new THREE.Mesh(new THREE.CapsuleGeometry(0.018, 0.09, 6, 12), black);
    grip.position.set(0, -0.06, -0.02); grip.rotation.x = 0.35;
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.022, 0.12, 6, 14), red);
    body.rotation.x = Math.PI / 2; body.position.set(0, 0, 0.04);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.023, 0.005, 8, 20), steel);
    ring.position.z = 0.115;
    const guard = new THREE.Mesh(new THREE.TorusGeometry(0.03, 0.006, 6, 16, Math.PI), black);
    guard.position.set(0, -0.035, 0.06); guard.rotation.set(0, Math.PI / 2, Math.PI);
    const lance = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 0.32, 12), steel);
    lance.rotation.x = Math.PI / 2; lance.position.z = 0.27;
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.011, 0.05, 14), brass);
    nozzle.rotation.x = Math.PI / 2; nozzle.position.z = 0.45;
    const hose = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, -0.12, -0.04), new THREE.Vector3(0.02, -0.25, -0.02), new THREE.Vector3(0.05, -0.45, 0.05),
      ]), 16, 0.012, 8), black);
    this.tip.position.z = 0.48;
    this.gun.add(grip, body, ring, guard, lance, nozzle, hose, this.tip);
    this.gun.position.set(0.21, -0.19, -0.5); // bottom-right of the view, grip in frame
    this.gun.scale.setScalar(0.7);
    this.gun.visible = false;
    this.gun.traverse((o) => { o.renderOrder = 5; });
    camera.add(this.gun);

    // --- jet: unit tube along t ∈ [0,1], bent in the vertex shader
    const tube = new THREE.CylinderGeometry(1, 1, 1, 10, 48, true);
    tube.translate(0, 0.5, 0); // y in 0..1 becomes t
    this.jetMat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
      uniforms: {
        uP0: { value: new THREE.Vector3() }, uP1: { value: new THREE.Vector3() }, uP2: { value: new THREE.Vector3() },
        uR0: { value: 0.01 }, uR1: { value: 0.05 }, uTime: { value: 0 }, uOn: { value: 0 }, uFlow: { value: 1 },
      },
      vertexShader: /* glsl */ `
        uniform vec3 uP0, uP1, uP2; uniform float uR0, uR1, uTime;
        varying float vT; varying vec2 vRing; varying float vFacing;
        vec3 bez(float t){ return mix(mix(uP0, uP1, t), mix(uP1, uP2, t), t); }
        void main(){
          float t = position.y; vT = t;
          vec3 c = bez(t);
          vec3 tan = normalize(bez(min(t + 0.01, 1.0)) - bez(max(t - 0.01, 0.0)));
          vec3 ref = abs(tan.y) < 0.95 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
          vec3 bx = normalize(cross(tan, ref)), by = cross(bx, tan);
          // the stream fans out slightly and wobbles
          float r = mix(uR0, uR1, t * t) * (1.0 + 0.15 * sin(t * 40.0 - uTime * 30.0));
          vec3 p = c + (bx * position.x + by * position.z) * r;
          vRing = position.xz;
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          vFacing = abs(dot(normalize((modelViewMatrix * vec4(bx * position.x + by * position.z, 0.0)).xyz), normalize(-mv.xyz)));
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime, uOn, uFlow; varying float vT; varying vec2 vRing; varying float vFacing;
        float h(float n){ return fract(sin(n) * 43758.5453); }
        void main(){
          // streaks running down the jet
          float ang = atan(vRing.y, vRing.x);
          float streak = 0.55 + 0.45 * sin(ang * 7.0 + vT * 18.0 - uTime * 42.0 * uFlow) * sin(ang * 3.0 - uTime * 11.0);
          // a soft fan breaks up early, a strong jet stays solid almost to the hit
          float breakup = smoothstep(0.75 - 0.35 / uFlow, 1.0, vT) * (0.5 + 0.5 * sin(vT * 90.0 - uTime * 55.0 * uFlow + ang * 4.0));
          float a = (0.45 + 0.7 * vFacing) * (0.6 + 0.4 * streak) * (1.0 - breakup * 0.6) * uOn;
          a *= smoothstep(0.0, 0.03, vT) * (1.0 - smoothstep(0.92, 1.0, vT));
          gl_FragColor = vec4(vec3(0.85, 0.94, 1.0) * a * 1.3, a);
        }`,
    });
    this.jet = new THREE.Mesh(tube, this.jetMat);
    this.jet.frustumCulled = false;
    this.jet.visible = false;
    this.jet.renderOrder = 6;
    scene.add(this.jet);

    // --- splash particles and mist
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(this.pPos, 3));
    this.points = new THREE.Points(geo, new THREE.PointsMaterial({
      size: 0.04, map: softDot(), color: 0xe4f3ff, transparent: true, depthWrite: false,
      blending: THREE.AdditiveBlending, opacity: 0.9, toneMapped: false,
    }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 6;
    scene.add(this.points);
    this.mist = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(), color: 0xdff0ff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    this.mist.renderOrder = 6;
    scene.add(this.mist);
    for (let i = 0; i < SPLASH; i++) this.pLife[i] = 0;
  }

  /**
   * @param visible  hose tool in hand
   * @param target   world point to aim at (hit under the pointer), or null
   * @param spraying water is running and hits `target`
   * @param normal   surface normal at the hit (for splashes)
   */
  update(dt: number, time: number, visible: boolean, target: THREE.Vector3 | null, spraying: boolean, normal: THREE.Vector3 | null) {
    this.gun.visible = visible;
    if (target) this.aim.copy(target);
    if (visible) {
      if (this.aimSmooth.lengthSq() === 0) this.aimSmooth.copy(this.aim);
      this.aimSmooth.lerp(this.aim, 1 - Math.pow(0.001, dt));
      this.gun.lookAt(this.aimSmooth);
      // kick back a little while spraying
      this.gun.position.z = -0.5 + (spraying ? Math.sin(time * 60) * 0.002 + 0.01 : 0);
    }
    this.on += ((visible && spraying && target ? 1 : 0) - this.on) * (1 - Math.pow(0.0005, dt));
    const show = this.on > 0.02;
    this.jet.visible = show;
    this.jetMat.uniforms.uOn.value = this.on;
    this.jetMat.uniforms.uTime.value = time;
    this.pw += (this.pressure - this.pw) * (1 - Math.pow(0.002, dt));
    const flow = 0.35 + 0.55 * (this.pw - 1); // 0.35 · 0.9 · 1.45
    this.jetMat.uniforms.uFlow.value = flow;

    if (show) {
      const p0 = this.tip.getWorldPosition(new THREE.Vector3());
      const p2 = this.aimSmooth;
      // the arc sags a little under gravity, more for longer throws
      const p1 = p0.clone().lerp(p2, 0.5);
      p1.y += p0.distanceTo(p2) * (0.12 - 0.035 * this.pw); // a weak stream arcs more
      const u = this.jetMat.uniforms;
      u.uP0.value.copy(p0); u.uP1.value.copy(p1); u.uP2.value.copy(p2);
      u.uR0.value = 0.008 + 0.002 * (3 - this.pw);
      u.uR1.value = (0.03 + p0.distanceTo(p2) * 0.02) * (1.6 - 0.3 * this.pw); // soft = wide fan, strong = tight jet
    }

    // splashes: spawn at the hit, thrown out along the normal and sideways, fall under gravity
    if (show && this.on > 0.5 && target && normal) {
      const spawn = Math.min(80, Math.floor(dt * 1500 * flow));
      for (let k = 0; k < spawn; k++) {
        const i = this.next; this.next = (this.next + 1) % SPLASH;
        this.pPos[i * 3] = this.aimSmooth.x; this.pPos[i * 3 + 1] = this.aimSmooth.y; this.pPos[i * 3 + 2] = this.aimSmooth.z;
        const sp = (0.6 + Math.random() * 1.6) * (0.5 + 0.55 * flow);
        const rx = Math.random() - 0.5, ry = Math.random() - 0.3, rz = Math.random() - 0.5;
        this.pVel[i * 3] = (normal.x * 0.8 + rx) * sp;
        this.pVel[i * 3 + 1] = (normal.y * 0.8 + ry + 0.3) * sp;
        this.pVel[i * 3 + 2] = (normal.z * 0.8 + rz) * sp;
        this.pLife[i] = 0.35 + Math.random() * 0.4;
      }
      this.mist.position.copy(this.aimSmooth).addScaledVector(normal, 0.04);
      const s = (0.32 + 0.06 * Math.sin(time * 25)) * (1.35 - 0.3 * flow);
      this.mist.scale.set(s, s, s);
    }
    (this.mist.material as THREE.SpriteMaterial).opacity = this.on * 0.55;
    this.mist.visible = this.on > 0.02;

    let alive = 0;
    for (let i = 0; i < SPLASH; i++) {
      if (this.pLife[i] <= 0) { this.pPos[i * 3 + 1] = -100; continue; }
      alive++;
      this.pLife[i] -= dt;
      this.pVel[i * 3 + 1] -= 9.8 * dt * 0.6;
      this.pPos[i * 3] += this.pVel[i * 3] * dt;
      this.pPos[i * 3 + 1] = Math.max(0.005, this.pPos[i * 3 + 1] + this.pVel[i * 3 + 1] * dt);
      this.pPos[i * 3 + 2] += this.pVel[i * 3 + 2] * dt;
    }
    this.points.visible = alive > 0;
    this.points.geometry.attributes.position.needsUpdate = true;
  }
}
