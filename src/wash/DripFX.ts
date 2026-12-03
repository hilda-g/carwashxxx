import * as THREE from 'three';

const MAX = 320;      // drops in flight
const SPLASHES = 48;  // rings on the floor

interface Emitter { p: THREE.Vector3; u: number; v: number }

function dotTexture() {
  // a teardrop: narrow on top, round below, with a glint
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.beginPath();
  g.moveTo(32, 4);
  g.bezierCurveTo(36, 22, 48, 34, 48, 44);
  g.arc(32, 44, 16, 0, Math.PI);
  g.bezierCurveTo(16, 34, 28, 22, 32, 4);
  const gr = g.createLinearGradient(16, 10, 48, 60);
  gr.addColorStop(0, 'rgba(255,255,255,0.95)'); gr.addColorStop(0.5, 'rgba(190,215,255,0.55)'); gr.addColorStop(1, 'rgba(255,190,210,0.8)');
  g.fillStyle = gr; g.fill();
  g.fillStyle = 'rgba(255,255,255,1)'; g.beginPath(); g.ellipse(26, 40, 4, 6, -0.4, 0, Math.PI * 2); g.fill();
  return new THREE.CanvasTexture(c);
}

function ringTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.strokeStyle = 'rgba(220,235,255,0.9)'; g.lineWidth = 3;
  g.beginPath(); g.arc(32, 32, 26, 0, Math.PI * 2); g.stroke();
  return new THREE.CanvasTexture(c);
}

/**
 * Water dripping off a wet subject: drops gather on downward-facing edges (chin, arms, panels), hang for
 * a moment, fall and splash on the floor. Only spots that are rinsed and not yet wiped dry drip.
 */
export class DripFX {
  private emitters: Emitter[] = [];
  private pos = new Float32Array(MAX * 3);
  private vel = new Float32Array(MAX);
  private hang = new Float32Array(MAX);
  private alive = new Uint8Array(MAX);
  private size = new Float32Array(MAX);
  private points: THREE.Points;
  private rings: { s: THREE.Mesh; life: number }[] = [];
  private nextRing = 0;
  private acc = 0;
  private height = 1;
  /** a drop hit the floor */
  onSplash: () => void = () => {};

  constructor(scene: THREE.Scene) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    g.setAttribute('dsize', new THREE.BufferAttribute(this.size, 1));
    const mat = new THREE.PointsMaterial({ map: dotTexture(), size: 0.035, transparent: true, depthWrite: false, opacity: 0.9, sizeAttenuation: true });
    // per-drop size (a drop swells while it hangs)
    mat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float dsize;')
        .replace('gl_PointSize = size;', 'gl_PointSize = dsize;'); // world size; three's attenuation scales it by distance
    };
    this.points = new THREE.Points(g, mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
    const rt = ringTexture(), plane = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    for (let i = 0; i < SPLASHES; i++) {
      // rings lie flat on the floor
      const s = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ map: rt, transparent: true, depthWrite: false, opacity: 0 }));
      s.visible = false;
      s.renderOrder = 2;
      scene.add(s);
      this.rings.push({ s, life: 1 });
    }
  }

  /** pick drip points on a model at rest: downward-facing vertices on the outside */
  setSubject(mesh: THREE.Mesh, height: number) {
    this.height = height;
    this.emitters = [];
    this.clear();
    mesh.updateMatrixWorld(true);
    const geo = mesh.geometry, P = geo.attributes.position, N = geo.attributes.normal, UV = geo.attributes.uv;
    if (!N || !UV) return;
    const nm = new THREE.Matrix3().getNormalMatrix(mesh.matrixWorld);
    const p = new THREE.Vector3(), n = new THREE.Vector3();
    const cands: Emitter[] = [];
    for (let i = 0; i < P.count; i++) {
      n.fromBufferAttribute(N, i).applyMatrix3(nm).normalize();
      if (n.y > -0.55) continue;
      p.fromBufferAttribute(P, i).applyMatrix4(mesh.matrixWorld);
      if (p.y < height * 0.04) continue; // already on the floor
      cands.push({ p: p.clone(), u: UV.getX(i), v: UV.getY(i) });
    }
    for (let i = 0; i < 400 && cands.length; i++) this.emitters.push(cands.splice(Math.floor(Math.random() * cands.length), 1)[0]);
  }

  clear() {
    this.alive.fill(0);
    this.size.fill(0);
    for (const r of this.rings) { r.s.visible = false; r.life = 1; }
    (this.points.geometry.attributes.dsize as THREE.BufferAttribute).needsUpdate = true;
  }

  /**
   * @param rate drops per second at full wetness (0 = stop spawning, drops in flight still fall)
   * @param wetAt whether the spot at a UV still drips (rinsed, not yet wiped)
   * @param lift vertical offset of the model since setSubject (breathing)
   */
  update(dt: number, rate: number, wetAt: (u: number, v: number) => boolean, lift = 0) {
    if (this.emitters.length && rate > 0) {
      this.acc += dt * rate;
      let tries = 0;
      while (this.acc >= 1 && tries++ < 40) {
        const e = this.emitters[Math.floor(Math.random() * this.emitters.length)];
        if (!wetAt(e.u, e.v)) { this.acc -= 0.35; continue; } // dry here: try another spot soon
        this.acc -= 1;
        const i = this.alive.indexOf(0);
        if (i < 0) break;
        this.alive[i] = 1;
        this.pos[i * 3] = e.p.x; this.pos[i * 3 + 1] = e.p.y + lift; this.pos[i * 3 + 2] = e.p.z;
        this.vel[i] = 0;
        this.hang[i] = 0.6 + Math.random() * 0.9; // a drop swells on the edge for a while before it lets go
        this.size[i] = 0;
      }
    }
    const s0 = 0.02 + this.height * 0.007; // a giant's drops are big
    for (let i = 0; i < MAX; i++) {
      if (!this.alive[i]) continue;
      if (this.hang[i] > 0) { // swelling on the edge
        this.hang[i] -= dt;
        this.size[i] = Math.min(s0, this.size[i] + dt * s0 * 2.5);
        continue;
      }
      this.vel[i] += 9.8 * 0.6 * dt;
      this.pos[i * 3 + 1] -= this.vel[i] * dt;
      if (this.pos[i * 3 + 1] <= 0.01) { this.splash(this.pos[i * 3], this.pos[i * 3 + 2]); this.alive[i] = 0; this.size[i] = 0; }
    }
    for (const r of this.rings) {
      if (!r.s.visible) continue;
      r.life += dt * 2.2;
      if (r.life >= 1) { r.s.visible = false; continue; }
      r.s.scale.setScalar(0.06 + r.life * 0.28);
      (r.s.material as THREE.MeshBasicMaterial).opacity = (1 - r.life) * 0.7;
    }
    const g = this.points.geometry;
    (g.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    (g.attributes.dsize as THREE.BufferAttribute).needsUpdate = true;
  }

  private splash(x: number, z: number) {
    this.onSplash();
    const r = this.rings[this.nextRing]; this.nextRing = (this.nextRing + 1) % SPLASHES;
    r.s.position.set(x, 0.02, z);
    r.life = 0; r.s.visible = true;
  }
}
