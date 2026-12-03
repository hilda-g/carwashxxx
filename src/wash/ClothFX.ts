import * as THREE from 'three';

/**
 * Polishing cloth + sparkles, after the 2D prototype.
 *
 * Cloth: a 13×13 microfibre sheet that drapes over the body under the pointer. Every frame each
 * vertex is projected onto the surface with a BVH raycast along the surface normal, then lifted a
 * little (more at the edges, with wrinkles), so it folds over curves. It turns to follow the stroke
 * and swirls slightly while rubbing; when not pressed it hovers just above the paint.
 *
 * Sparkles: four-point stars with a glow (HDR colour, so they bloom), popping near the cloth while
 * rubbing and on random visible points of the polished body on the final screen.
 */

const GRID = 12;
const STARS = 48;

function clothTexture() {
  const S = 256, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.fillStyle = '#3f86dc'; g.fillRect(0, 0, S, S);
  // microfibre noise
  for (let i = 0; i < 9000; i++) {
    const v = Math.random();
    g.fillStyle = v > 0.5 ? `rgba(140,190,255,${Math.random() * 0.25})` : `rgba(20,60,130,${Math.random() * 0.25})`;
    g.fillRect(Math.random() * S, Math.random() * S, 1.5, 1.5);
  }
  // quilted diagonal stitching
  g.strokeStyle = 'rgba(30,80,160,0.55)'; g.lineWidth = 2;
  for (let k = -S; k < S * 2; k += 32) {
    g.beginPath(); g.moveTo(k, 0); g.lineTo(k - S, S); g.stroke();
    g.beginPath(); g.moveTo(k - S, 0); g.lineTo(k, S); g.stroke();
  }
  // hem
  g.strokeStyle = '#2a63ad'; g.lineWidth = 10; g.strokeRect(5, 5, S - 10, S - 10);
  g.strokeStyle = 'rgba(200,225,255,0.6)'; g.lineWidth = 1.5; g.setLineDash([5, 4]); g.strokeRect(13, 13, S - 26, S - 26);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function starTexture() {
  const S = 128, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const m = S / 2;
  // faint halo
  const gr = g.createRadialGradient(m, m, 0, m, m, m * 0.5);
  gr.addColorStop(0, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  // long thin rays: horizontal/vertical, shorter diagonals
  const ray = (len: number, w: number, a: number) => {
    g.save(); g.translate(m, m); g.rotate(a);
    const lg = g.createLinearGradient(-len, 0, len, 0);
    lg.addColorStop(0, 'rgba(255,255,255,0)'); lg.addColorStop(0.5, 'rgba(255,255,255,1)'); lg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = lg;
    g.beginPath(); g.moveTo(-len, 0); g.lineTo(0, -w); g.lineTo(len, 0); g.lineTo(0, w); g.closePath(); g.fill();
    g.restore();
  };
  ray(m, 3, 0); ray(m, 3, Math.PI / 2); ray(m * 0.45, 2, Math.PI / 4); ray(m * 0.45, 2, -Math.PI / 4);
  g.fillStyle = '#fff'; g.beginPath(); g.arc(m, m, 3, 0, 7); g.fill();
  return new THREE.CanvasTexture(c);
}

export class ClothFX {
  private cloth: THREE.Mesh;
  private geo: THREE.PlaneGeometry;
  private ray = new THREE.Raycaster();
  private center = new THREE.Vector3();
  private normal = new THREE.Vector3(0, 1, 0);
  private heading = new THREE.Vector3(1, 0, 0);
  private lift = 0.03;
  private swirl = 0;
  private hasPos = false;
  private stars: { s: THREE.Sprite; life: number; max: number; size: number; rot: number }[] = [];
  private nextStar = 0;
  private sparkleAcc = 0;

  constructor(scene: THREE.Scene, private size = 0.26) {
    this.geo = new THREE.PlaneGeometry(1, 1, GRID, GRID);
    this.cloth = new THREE.Mesh(this.geo, new THREE.MeshStandardMaterial({ map: clothTexture(), roughness: 0.95, metalness: 0, side: THREE.DoubleSide }));
    this.cloth.frustumCulled = false;
    this.cloth.visible = false;
    this.cloth.castShadow = true;
    scene.add(this.cloth);
    this.ray.firstHitOnly = true;

    const tex = starTexture();
    for (let i = 0; i < STARS; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: new THREE.Color(1.5, 1.45, 1.35), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
      s.visible = false; s.renderOrder = 7;
      scene.add(s);
      this.stars.push({ s, life: 0, max: 1, size: 0.1, rot: 0 });
    }
  }

  sparkle(at: THREE.Vector3, size: number) {
    const st = this.stars[this.nextStar];
    this.nextStar = (this.nextStar + 1) % STARS;
    st.s.position.copy(at);
    st.life = 0; st.max = 0.45 + Math.random() * 0.35; st.size = size; st.rot = Math.random() * 1.5;
    st.s.visible = true;
  }

  /**
   * @param visible  cloth in hand and over the car
   * @param target   point under the pointer on the car (or null)
   * @param normal   surface normal there
   * @param rubbing  pressed and moving over the surface
   */
  /** out of reach: the tool is shown see-through */
  ghost(on: boolean) {
    this.cloth.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (!m || (o as THREE.Sprite).isSprite) return;
      m.transparent = on; m.opacity = on ? 0.4 : 1; m.depthWrite = !on;
    });
  }

  update(dt: number, time: number, mesh: THREE.Mesh | null, visible: boolean, target: THREE.Vector3 | null, normal: THREE.Vector3 | null, rubbing: boolean, moved: number) {
    // sparkles age regardless
    for (const st of this.stars) {
      if (!st.s.visible) continue;
      st.life += dt;
      const u = st.life / st.max;
      if (u >= 1) { st.s.visible = false; continue; }
      const k = u < 0.3 ? u / 0.3 : 1 - (u - 0.3) / 0.7;
      st.s.scale.setScalar(st.size * (0.4 + 0.8 * k));
      (st.s.material as THREE.SpriteMaterial).rotation = st.rot + u * 1.2;
      (st.s.material as THREE.SpriteMaterial).opacity = Math.min(1, k * 1.4);
    }

    this.cloth.visible = visible && !!mesh && (this.hasPos || !!target);
    if (!this.cloth.visible || !mesh) { if (!visible) this.hasPos = false; return; }

    if (target && normal) {
      if (!this.hasPos) { this.center.copy(target); this.normal.copy(normal); this.hasPos = true; }
      const prev = this.center.clone();
      const k = 1 - Math.pow(0.0005, dt); // follow the pointer with a little lag
      this.center.lerp(target, k);
      this.normal.lerp(normal, k).normalize();
      const step = this.center.clone().sub(prev);
      if (step.lengthSq() > 1e-8) this.heading.lerp(step.normalize(), 0.25).normalize();
    }
    // pressed: flat on the paint; hovering: a few cm above
    this.lift += ((rubbing ? 0.004 : 0.03) - this.lift) * (1 - Math.pow(0.001, dt));
    if (rubbing) this.swirl += moved * 18 + dt * 2;

    // tangent frame: x along the stroke, y across, n out of the surface
    const n = this.normal;
    const tx = this.heading.clone().addScaledVector(n, -this.heading.dot(n));
    if (tx.lengthSq() < 1e-6) tx.set(1, 0, 0).addScaledVector(n, -n.x);
    tx.normalize();
    const ang = Math.sin(this.swirl * 0.7) * 0.35;
    const ty = n.clone().cross(tx);
    const tx2 = tx.clone().multiplyScalar(Math.cos(ang)).addScaledVector(ty, Math.sin(ang));
    const ty2 = n.clone().cross(tx2);

    const pos = this.geo.attributes.position as THREE.BufferAttribute;
    const uv = this.geo.attributes.uv as THREE.BufferAttribute;
    const p = new THREE.Vector3(), from = new THREE.Vector3(), down = n.clone().negate();
    const s = this.size;
    for (let i = 0; i < pos.count; i++) {
      const u = uv.getX(i) - 0.5, v = uv.getY(i) - 0.5;
      // bunch the cloth up a little while rubbing, as if held in a hand
      const squeeze = rubbing ? 0.85 + 0.05 * Math.sin(time * 9 + u * 6) : 1;
      p.copy(this.center).addScaledVector(tx2, u * s * squeeze).addScaledVector(ty2, v * s);
      from.copy(p).addScaledVector(n, s * 0.6);
      this.ray.set(from, down); this.ray.far = s * 1.4;
      const hit = this.ray.intersectObject(mesh, false)[0];
      const edge = Math.max(Math.abs(u), Math.abs(v)) * 2;            // 0 centre .. 1 edge
      const wrinkle = Math.sin(u * 23 + v * 7 + this.swirl) * Math.sin(v * 19 - u * 5) * 0.006;
      const h = this.lift + edge * edge * 0.025 + wrinkle + (rubbing ? 0 : Math.sin(time * 2 + u * 4) * 0.004);
      if (hit) p.copy(hit.point).addScaledVector(n, h);
      else p.addScaledVector(n, h - s * 0.15 * edge);                   // past the edge of a panel it hangs down
      pos.setXYZ(i, p.x, p.y, p.z);
    }
    pos.needsUpdate = true;
    this.geo.computeVertexNormals();

    // sparkles off the cloth while rubbing (prototype: 25% of strokes)
    if (rubbing && moved > 0) {
      this.sparkleAcc += moved * 40;
      while (this.sparkleAcc > 1) {
        this.sparkleAcc -= 1;
        const q = this.center.clone()
          .addScaledVector(tx2, (Math.random() - 0.5) * s * 1.6)
          .addScaledVector(ty2, (Math.random() - 0.5) * s * 1.6)
          .addScaledVector(n, 0.03);
        this.sparkle(q, 0.06 + Math.random() * 0.08);
      }
    }
  }

  get position() { return this.center; }
  get active() { return this.cloth.visible; }
}
