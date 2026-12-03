import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';

/**
 * Sponge as in the prototype's icon: a yellow porous block with a cap of white foam on top.
 * It sits on the surface under the pointer (aligned to the normal, turned along the stroke),
 * squashes and wobbles while scrubbing, hovers above the paint otherwise, and gives off soap bubbles
 * that float up and pop.
 */

const BUBBLES = 70;

function spongeTexture() {
  const S = 256, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f2c230'; g.fillRect(0, 0, S, S);
  // pores: darker holes with a light rim
  for (let i = 0; i < 700; i++) {
    const x = Math.random() * S, y = Math.random() * S, r = 1 + Math.random() * 4.5;
    g.fillStyle = 'rgba(150,100,10,0.55)'; g.beginPath(); g.ellipse(x, y, r, r * (0.6 + Math.random() * 0.4), Math.random() * 3, 0, 7); g.fill();
    g.fillStyle = 'rgba(255,235,150,0.5)'; g.beginPath(); g.arc(x - r * 0.3, y - r * 0.3, r * 0.35, 0, 7); g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function bubbleTexture() {
  const S = 64, c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const m = S / 2;
  const gr = g.createRadialGradient(m, m, m * 0.55, m, m, m * 0.95);
  gr.addColorStop(0, 'rgba(255,255,255,0.05)'); gr.addColorStop(0.75, 'rgba(210,235,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.beginPath(); g.arc(m, m, m, 0, 7); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.9)'; g.beginPath(); g.ellipse(m - 9, m - 10, 6, 4, -0.6, 0, 7); g.fill();
  return new THREE.CanvasTexture(c);
}

export class SpongeFX {
  private group = new THREE.Group();
  private body: THREE.Mesh;
  private cap = new THREE.Group();
  private capBalls: THREE.Mesh[] = [];
  private center = new THREE.Vector3();
  private normal = new THREE.Vector3(0, 1, 0);
  private heading = new THREE.Vector3(1, 0, 0);
  private hasPos = false;
  private press = 0;   // 0 hovering .. 1 pressed
  private wob = 0;
  private bubbles: { s: THREE.Sprite; v: THREE.Vector3; life: number; max: number; size: number }[] = [];
  private nextBubble = 0;
  private bubbleAcc = 0;
  private readonly W = 0.17; private readonly H = 0.07; private readonly D = 0.11;

  constructor(scene: THREE.Scene) {
    const tex = spongeTexture();
    this.body = new THREE.Mesh(
      new RoundedBoxGeometry(this.W, this.H, this.D, 4, 0.02),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.95, metalness: 0, bumpMap: tex, bumpScale: 1.5 }),
    );
    this.body.castShadow = true;
    this.group.add(this.body);

    // foam cap: clustered white balls on top
    const foam = new THREE.MeshStandardMaterial({ color: 0xf7f9fc, roughness: 0.45, metalness: 0 });
    for (let i = 0; i < 14; i++) {
      const r = 0.014 + Math.random() * 0.016;
      const b = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), foam);
      b.position.set((Math.random() - 0.5) * this.W * 0.75, this.H / 2 + r * 0.6, (Math.random() - 0.5) * this.D * 0.7);
      b.userData.base = b.position.clone();
      b.userData.ph = Math.random() * 7;
      this.cap.add(b);
      this.capBalls.push(b);
    }
    this.group.add(this.cap);
    this.group.visible = false;
    scene.add(this.group);

    const btex = bubbleTexture();
    for (let i = 0; i < BUBBLES; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: btex, transparent: true, depthWrite: false, opacity: 0.9 }));
      s.visible = false; s.renderOrder = 7;
      scene.add(s);
      this.bubbles.push({ s, v: new THREE.Vector3(), life: 0, max: 1, size: 0.02 });
    }
  }

  private bubble(at: THREE.Vector3, n: THREE.Vector3) {
    const b = this.bubbles[this.nextBubble];
    this.nextBubble = (this.nextBubble + 1) % BUBBLES;
    b.s.position.copy(at);
    b.v.set((Math.random() - 0.5) * 0.25, 0.12 + Math.random() * 0.25, (Math.random() - 0.5) * 0.25).addScaledVector(n, 0.15);
    b.life = 0; b.max = 0.6 + Math.random() * 0.9; b.size = 0.012 + Math.random() * 0.03;
    b.s.scale.setScalar(0.001); // grows from nothing on the next update
    b.s.visible = true;
  }

  /** a puff of bubbles around a point (used by the transformation) */
  burst(center: THREE.Vector3, radius: number, count: number) {
    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < count; i++) {
      const at = center.clone().add(new THREE.Vector3((Math.random() - 0.5) * 2, (Math.random() - 0.3), (Math.random() - 0.5) * 2).multiplyScalar(radius * 0.6));
      this.bubble(at, up);
    }
  }

  /** out of reach: the tool is shown see-through */
  ghost(on: boolean) {
    this.group.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
      if (!m || (o as THREE.Sprite).isSprite) return;
      m.transparent = on; m.opacity = on ? 0.4 : 1; m.depthWrite = !on;
    });
  }

  update(dt: number, time: number, visible: boolean, target: THREE.Vector3 | null, normal: THREE.Vector3 | null, scrubbing: boolean, moved: number) {
    // bubbles drift up, wobble, pop at the end
    for (const b of this.bubbles) {
      if (!b.s.visible) continue;
      b.life += dt;
      const u = b.life / b.max;
      if (u >= 1) { b.s.visible = false; continue; }
      b.v.y -= dt * 0.05;
      b.s.position.addScaledVector(b.v, dt);
      b.s.position.x += Math.sin(time * 6 + b.max * 10) * dt * 0.03;
      const pop = u > 0.9 ? 1 + (u - 0.9) * 6 : 1;
      b.s.scale.setScalar(b.size * Math.min(1, u * 6) * pop);
      (b.s.material as THREE.SpriteMaterial).opacity = u > 0.9 ? (1 - u) * 9 : 0.9;
    }

    this.group.visible = visible && (this.hasPos || !!target);
    if (!this.group.visible) { if (!visible) this.hasPos = false; return; }

    if (target && normal) {
      if (!this.hasPos) { this.center.copy(target); this.normal.copy(normal); this.hasPos = true; }
      const prev = this.center.clone();
      const k = 1 - Math.pow(0.0003, dt);
      this.center.lerp(target, k);
      this.normal.lerp(normal, k).normalize();
      const step = this.center.clone().sub(prev);
      if (step.lengthSq() > 1e-8) this.heading.lerp(step.normalize(), 0.2).normalize();
    }
    this.press += ((scrubbing ? 1 : 0) - this.press) * (1 - Math.pow(0.0005, dt));
    if (scrubbing) this.wob += moved * 40 + dt * 6;

    // orientation: local y = surface normal, local x = stroke direction
    const n = this.normal;
    const x = this.heading.clone().addScaledVector(n, -this.heading.dot(n));
    if (x.lengthSq() < 1e-6) x.set(1, 0, 0).addScaledVector(n, -n.x);
    x.normalize();
    const z = x.clone().cross(n);
    const basis = new THREE.Matrix4().makeBasis(x, n, z);
    this.group.quaternion.setFromRotationMatrix(basis);
    // a little rocking while scrubbing
    const rock = Math.sin(this.wob) * 0.12 * this.press;
    this.group.rotateZ(rock);

    // squash against the paint when pressed, spring back when lifted
    const squash = 1 - 0.28 * this.press + Math.sin(this.wob * 1.7) * 0.04 * this.press;
    this.body.scale.set(1 + (1 - squash) * 0.5, squash, 1 + (1 - squash) * 0.4);
    const hover = (1 - this.press) * 0.035 + Math.sin(time * 2.2) * 0.004 * (1 - this.press);
    this.group.position.copy(this.center).addScaledVector(n, this.H * squash / 2 + hover + 0.003);
    this.cap.position.y = this.H * (squash - 1) / 2;
    for (const b of this.capBalls) {
      const base = b.userData.base as THREE.Vector3;
      b.position.copy(base);
      b.position.y += Math.sin(time * 8 + b.userData.ph) * 0.003 * (0.3 + this.press);
    }

    // soap bubbles squeezed out while scrubbing
    if (scrubbing) {
      this.bubbleAcc += dt * 18 + moved * 60;
      while (this.bubbleAcc > 1) {
        this.bubbleAcc -= 1;
        const at = this.center.clone()
          .addScaledVector(x, (Math.random() - 0.5) * this.W * 1.3)
          .addScaledVector(z, (Math.random() - 0.5) * this.D * 1.3)
          .addScaledVector(n, 0.02);
        this.bubble(at, n);
      }
    }
  }
}
