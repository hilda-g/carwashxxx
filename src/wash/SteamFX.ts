import * as THREE from 'three';

const N = 48;

function puffTexture() {
  const S = 128, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d')!;
  // a few overlapping soft blobs: a cloud, not a disc
  for (let i = 0; i < 9; i++) {
    const x = S / 2 + (Math.random() - 0.5) * S * 0.35, y = S / 2 + (Math.random() - 0.5) * S * 0.35, r = S * (0.18 + Math.random() * 0.2);
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, 'rgba(255,255,255,0.35)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gr; g.fillRect(0, 0, S, S);
  }
  return new THREE.CanvasTexture(c);
}

/** Soft clouds of water mist: where the hose hits, and drifting low around a wet subject. */
export class SteamFX {
  private puffs: { s: THREE.Sprite; life: number; max: number; v: THREE.Vector3; size: number; spin: number }[] = [];
  private next = 0;
  private accHose = 0;
  private accFloor = 0;

  constructor(scene: THREE.Scene) {
    const tex = puffTexture();
    for (let i = 0; i < N; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: 0xdde6f0, transparent: true, depthWrite: false, opacity: 0 }));
      s.visible = false;
      s.renderOrder = 5;
      scene.add(s);
      this.puffs.push({ s, life: 1, max: 1, v: new THREE.Vector3(), size: 1, spin: 0 });
    }
  }

  private spawn(p: THREE.Vector3, size: number, max: number, rise: number) {
    const q = this.puffs[this.next]; this.next = (this.next + 1) % N;
    q.s.position.copy(p);
    q.v.set((Math.random() - 0.5) * 0.15, rise, (Math.random() - 0.5) * 0.15);
    q.size = size; q.max = max; q.life = 0; q.spin = (Math.random() - 0.5) * 0.4;
    q.s.material.rotation = Math.random() * 6.3;
    q.s.visible = true;
  }

  /**
   * @param hit where the hose jet lands (null = not spraying)
   * @param floor centre and radius of the wet area on the floor (null = dry)
   */
  update(dt: number, hit: THREE.Vector3 | null, floor: { c: THREE.Vector3; r: number } | null) {
    if (hit) {
      this.accHose += dt * 9;
      while (this.accHose > 1) { this.accHose -= 1; this.spawn(hit, 0.35 + Math.random() * 0.35, 1.6 + Math.random(), 0.25); }
    }
    if (floor) {
      this.accFloor += dt * 1.8;
      while (this.accFloor > 1) {
        this.accFloor -= 1;
        const a = Math.random() * Math.PI * 2, r = floor.r * Math.sqrt(Math.random());
        this.spawn(new THREE.Vector3(floor.c.x + Math.cos(a) * r, 0.15, floor.c.z + Math.sin(a) * r), 0.9 + Math.random() * 0.8, 4 + Math.random() * 2, 0.06);
      }
    }
    for (const q of this.puffs) {
      if (!q.s.visible) continue;
      q.life += dt;
      const u = q.life / q.max;
      if (u >= 1) { q.s.visible = false; continue; }
      q.s.position.addScaledVector(q.v, dt);
      q.s.material.rotation += q.spin * dt;
      q.s.scale.setScalar(q.size * (0.6 + u * 1.2));
      q.s.material.opacity = Math.sin(u * Math.PI) * 0.22;
    }
  }

  clear() { for (const q of this.puffs) q.s.visible = false; }
}
