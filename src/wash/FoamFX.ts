import * as THREE from 'three';

const CHUNKS = 70;   // foam clumps in flight
const BALLS = 4;     // bubbly balls per clump
const PATCHES = 90;  // foam patches lying on the floor

/** a soft patch of foam seen from above: many small bubbles, dense in the middle, frayed at the edge */
function patchTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d')!;
  for (let i = 0; i < 260; i++) {
    const a = Math.random() * Math.PI * 2, r = Math.pow(Math.random(), 0.7) * 54;
    const x = 64 + Math.cos(a) * r, y = 64 + Math.sin(a) * r, s = 3 + Math.random() * (9 - r / 9);
    const gr = g.createRadialGradient(x - s * 0.3, y - s * 0.3, 0, x, y, s);
    gr.addColorStop(0, 'rgba(255,255,255,0.95)');
    gr.addColorStop(0.7, 'rgba(232,238,248,0.85)');
    gr.addColorStop(1, 'rgba(200,210,228,0)');
    g.fillStyle = gr;
    g.beginPath(); g.arc(x, y, s, 0, Math.PI * 2); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

interface Chunk { p: THREE.Vector3; v: THREE.Vector3; s: number; alive: boolean; spin: number; off: THREE.Vector3[] }
interface Patch { x: number; z: number; s: number; rot: number; age: number; life: number; alive: boolean }

/**
 * Foam that leaves the body: clumps knocked off by the hose (or sliding off by themselves) fall,
 * squash on the floor and stay there as patches that spread a little and melt away.
 */
export class FoamFX {
  private balls: THREE.InstancedMesh;
  private patches: THREE.InstancedMesh;
  private chunks: Chunk[] = [];
  private floor: Patch[] = [];
  private nextChunk = 0;
  private nextPatch = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private sc = new THREE.Vector3();
  private v = new THREE.Vector3();
  /** a clump landed (for a soft sound) */
  onLand: () => void = () => {};

  constructor(scene: THREE.Scene) {
    const foam = new THREE.MeshStandardMaterial({ color: 0xf4f6fb, roughness: 0.35, metalness: 0, emissive: 0x30333a });
    this.balls = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), foam, CHUNKS * BALLS);
    this.balls.frustumCulled = false;
    this.balls.castShadow = true;
    const flat = new THREE.MeshStandardMaterial({
      map: patchTexture(), transparent: true, depthWrite: false, roughness: 0.4, metalness: 0,
      emissive: 0x2a2d33, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    });
    const pg = new THREE.PlaneGeometry(1, 1); pg.rotateX(-Math.PI / 2);
    this.patches = new THREE.InstancedMesh(pg, flat, PATCHES);
    this.patches.frustumCulled = false;
    this.patches.renderOrder = 2;
    for (let i = 0; i < CHUNKS; i++) this.chunks.push({ p: new THREE.Vector3(), v: new THREE.Vector3(), s: 0, alive: false, spin: 0, off: Array.from({ length: BALLS }, () => new THREE.Vector3()) });
    for (let i = 0; i < PATCHES; i++) this.floor.push({ x: 0, z: 0, s: 0, rot: 0, age: 0, life: 1, alive: false });
    this.clear();
    scene.add(this.balls, this.patches);
  }

  /**
   * Throw off a clump of foam at `p`, pushed out along the surface normal `n`.
   * `push` 0 = it just slides off; 1 = blasted by a strong jet. `size` in metres.
   */
  spawn(p: THREE.Vector3, n: THREE.Vector3, push: number, size: number) {
    const c = this.chunks[this.nextChunk];
    this.nextChunk = (this.nextChunk + 1) % CHUNKS;
    c.alive = true;
    c.s = size;
    c.spin = (Math.random() - 0.5) * 4;
    c.p.copy(p).addScaledVector(n, size * 0.6);
    c.v.copy(n).multiplyScalar(0.25 + push * 1.1);
    c.v.x += (Math.random() - 0.5) * 0.5 * (0.3 + push);
    c.v.z += (Math.random() - 0.5) * 0.5 * (0.3 + push);
    c.v.y += (Math.random() - 0.3) * 0.4 * push - 0.1;
    // a lumpy cluster: one big ball and smaller ones stuck to it
    c.off[0].set(0, 0, 0);
    for (let k = 1; k < BALLS; k++) c.off[k].randomDirection().multiplyScalar(0.55 + Math.random() * 0.3);
  }

  private land(x: number, z: number, s: number) {
    const f = this.floor[this.nextPatch];
    this.nextPatch = (this.nextPatch + 1) % PATCHES;
    f.alive = true; f.x = x; f.z = z; f.s = s * (3 + Math.random() * 1.5); f.rot = Math.random() * Math.PI * 2;
    f.age = 0; f.life = 12 + Math.random() * 8;
    this.onLand();
  }

  update(dt: number) {
    dt = Math.min(dt, 0.05);
    for (let i = 0; i < CHUNKS; i++) {
      const c = this.chunks[i];
      if (c.alive) {
        // foam is light: it falls, but the air holds it back
        c.v.y -= 9.8 * dt * 0.75;
        c.v.multiplyScalar(1 - Math.min(0.9, 1.6 * dt));
        c.p.addScaledVector(c.v, dt);
        if (c.p.y <= c.s * 0.4) { c.alive = false; this.land(c.p.x, c.p.z, c.s); }
      }
      for (let k = 0; k < BALLS; k++) {
        if (!c.alive) { this.m.makeScale(0, 0, 0); this.balls.setMatrixAt(i * BALLS + k, this.m); continue; }
        const r = c.s * (k ? 0.55 : 0.8);
        this.e.set(0, c.spin * (performance.now() / 1000), 0);
        this.q.setFromEuler(this.e);
        this.v.copy(c.off[k]).multiplyScalar(c.s).applyQuaternion(this.q).add(c.p);
        // stretched a little along the fall
        this.sc.set(r, r * (1 + Math.min(0.35, Math.abs(c.v.y) * 0.25)), r);
        this.m.compose(this.v, this.q, this.sc);
        this.balls.setMatrixAt(i * BALLS + k, this.m);
      }
    }
    this.balls.instanceMatrix.needsUpdate = true;

    for (let i = 0; i < PATCHES; i++) {
      const f = this.floor[i];
      if (f.alive) { f.age += dt; if (f.age >= f.life) f.alive = false; }
      if (!f.alive) { this.m.makeScale(0, 0, 0); this.patches.setMatrixAt(i, this.m); continue; }
      // spreads out right after landing, then slowly melts away
      const k = f.age / f.life;
      const s = f.s * (0.6 + 0.4 * Math.min(1, f.age / 0.35)) * (1 + 0.25 * k) * (1 - Math.pow(Math.max(0, (k - 0.55) / 0.45), 1.5));
      this.q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, f.rot);
      this.v.set(f.x, 0.006 + i * 0.00002, f.z);
      this.sc.set(s, 1, s);
      this.m.compose(this.v, this.q, this.sc);
      this.patches.setMatrixAt(i, this.m);
    }
    this.patches.instanceMatrix.needsUpdate = true;
  }

  clear() {
    for (const c of this.chunks) c.alive = false;
    for (const f of this.floor) f.alive = false;
    this.update(0);
  }
}
