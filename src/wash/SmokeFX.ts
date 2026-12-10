import * as THREE from 'three';

/**
 * Exhaust smoke: soft grey puffs that shoot out of a tailpipe, slow down, swell, rise and thin away.
 * One pool of particles for the whole scene; `puff` throws a burst from a pipe.
 */
const VERT = /* glsl */ `
  attribute float aSize, aAlpha;
  varying float vAlpha;
  void main() {
    vAlpha = aAlpha;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = aSize * 900.0 / -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;
const FRAG = /* glsl */ `
  uniform vec3 uColor;
  varying float vAlpha;
  void main() {
    vec2 d = gl_PointCoord - 0.5;
    float r = length(d) * 2.0;
    float a = (1.0 - smoothstep(0.35, 1.0, r)) * vAlpha;
    if (a < 0.004) discard;
    gl_FragColor = vec4(uColor * (0.9 + 0.2 * (0.5 - d.y)), a);
  }
`;

export class SmokeFX {
  private pts: THREE.Points;
  private pos: Float32Array; private vel: Float32Array;
  private size: Float32Array; private alpha: Float32Array;
  private life: Float32Array; private max: Float32Array; private grow: Float32Array;
  private next = 0;

  constructor(scene: THREE.Scene, private n = 260) {
    this.pos = new Float32Array(n * 3).fill(-99); this.vel = new Float32Array(n * 3);
    this.size = new Float32Array(n); this.alpha = new Float32Array(n);
    this.life = new Float32Array(n); this.max = new Float32Array(n); this.grow = new Float32Array(n);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('aSize', new THREE.BufferAttribute(this.size, 1));
    g.setAttribute('aAlpha', new THREE.BufferAttribute(this.alpha, 1));
    this.pts = new THREE.Points(g, new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG, uniforms: { uColor: { value: new THREE.Color(0.42, 0.42, 0.45) } },
      transparent: true, depthWrite: false,
    }));
    this.pts.frustumCulled = false;
    this.pts.renderOrder = 5;
    scene.add(this.pts);
  }

  /** a burst out of a pipe at `at` blowing along `dir`; `k` = how hard (1 = a throttle blip) */
  puff(at: THREE.Vector3, dir: THREE.Vector3, k = 1, scale = 1) {
    const count = Math.max(1, Math.round(26 * k));
    for (let c = 0; c < count; c++) {
      const i = this.next; this.next = (this.next + 1) % this.n;
      const s = (0.6 + Math.random() * 0.8) * k;
      this.pos[i * 3] = at.x; this.pos[i * 3 + 1] = at.y; this.pos[i * 3 + 2] = at.z;
      this.vel[i * 3] = (dir.x * 2.2 + (Math.random() - 0.5) * 1.6) * s * scale;
      this.vel[i * 3 + 1] = (dir.y * 1.6 + (Math.random() - 0.3) * 0.4) * s * scale;
      this.vel[i * 3 + 2] = (dir.z * 2.2 + (Math.random() - 0.5) * 1.6) * s * scale;
      this.size[i] = (0.1 + Math.random() * 0.08) * scale;
      this.grow[i] = (0.7 + Math.random() * 0.6) * scale;
      this.max[i] = this.life[i] = 3 + Math.random() * 2.5;
      this.alpha[i] = 0;
    }
  }

  update(dt: number) {
    const P = this.pos, V = this.vel;
    for (let i = 0; i < this.n; i++) {
      if (this.life[i] <= 0) { this.alpha[i] = 0; continue; }
      this.life[i] -= dt;
      const age = 1 - this.life[i] / this.max[i];
      const drag = Math.exp(-dt * 2.4);
      V[i * 3] *= drag; V[i * 3 + 2] *= drag;
      V[i * 3 + 1] = V[i * 3 + 1] * drag + 0.7 * dt;          // warm exhaust rises
      P[i * 3] += V[i * 3] * dt; P[i * 3 + 1] += V[i * 3 + 1] * dt; P[i * 3 + 2] += V[i * 3 + 2] * dt;
      if (P[i * 3 + 1] < 0.02) { P[i * 3 + 1] = 0.02; V[i * 3 + 1] = Math.abs(V[i * 3 + 1]) * 0.3; } // rolls along the floor
      this.size[i] += this.grow[i] * dt;
      this.alpha[i] = Math.min(1, age * 10) * Math.pow(1 - age, 1.3) * 0.6;
    }
    const g = this.pts.geometry;
    (g.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (g.attributes.aSize as THREE.BufferAttribute).needsUpdate = true;
    (g.attributes.aAlpha as THREE.BufferAttribute).needsUpdate = true;
  }

  clear() { this.life.fill(0); this.alpha.fill(0); }
}
