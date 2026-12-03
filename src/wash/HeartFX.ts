import * as THREE from 'three';

function heartTexture(broken: boolean) {
  const S = 64, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.translate(S / 2, S / 2 + 4);
  g.beginPath();
  g.moveTo(0, 18);
  g.bezierCurveTo(-30, -2, -18, -26, 0, -12);
  g.bezierCurveTo(18, -26, 30, -2, 0, 18);
  const gr = g.createLinearGradient(0, -24, 0, 18);
  if (broken) { gr.addColorStop(0, '#9a9aa4'); gr.addColorStop(1, '#55555e'); } else { gr.addColorStop(0, '#ff8fb4'); gr.addColorStop(1, '#ff1f5a'); }
  g.fillStyle = gr; g.fill();
  g.fillStyle = 'rgba(255,255,255,0.7)'; g.beginPath(); g.ellipse(-9, -10, 4, 6, -0.6, 0, Math.PI * 2); g.fill();
  if (broken) { g.strokeStyle = '#222'; g.lineWidth = 3; g.beginPath(); g.moveTo(1, -12); g.lineTo(-4, -2); g.lineTo(4, 5); g.lineTo(-1, 16); g.stroke(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

/** Hearts float up from where she was touched; a grey broken heart sinks when you were rude. */
export class HeartFX {
  private pool: { s: THREE.Sprite; v: THREE.Vector3; life: number; size: number }[] = [];
  private next = 0;
  private good: THREE.Texture;
  private bad: THREE.Texture;

  constructor(scene: THREE.Scene) {
    this.good = heartTexture(false);
    this.bad = heartTexture(true);
    for (let i = 0; i < 24; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.good, transparent: true, depthTest: false, depthWrite: false }));
      s.visible = false; s.renderOrder = 20;
      scene.add(s);
      this.pool.push({ s, v: new THREE.Vector3(), life: 1, size: 0.1 });
    }
  }

  burst(at: THREE.Vector3, toward: THREE.Vector3, good: boolean, count: number, scale: number) {
    for (let i = 0; i < count; i++) {
      const p = this.pool[this.next]; this.next = (this.next + 1) % this.pool.length;
      p.s.material.map = good ? this.good : this.bad;
      p.s.position.copy(at).lerp(toward, 0.08);
      p.v.set((Math.random() - 0.5) * 0.5, good ? 0.5 + Math.random() * 0.4 : -0.25, (Math.random() - 0.5) * 0.5).multiplyScalar(scale);
      p.size = (0.09 + Math.random() * 0.06) * scale;
      p.life = -i * 0.06;
      p.s.visible = true;
    }
  }

  update(dt: number) {
    for (const p of this.pool) {
      if (!p.s.visible) continue;
      p.life += dt / 1.3;
      if (p.life < 0) { p.s.material.opacity = 0; continue; }
      if (p.life >= 1) { p.s.visible = false; continue; }
      p.s.position.addScaledVector(p.v, dt);
      const pop = Math.min(1, p.life * 6);
      p.s.scale.setScalar(p.size * (0.4 + 0.6 * pop) * (1 + Math.sin(p.life * 18) * 0.06));
      p.s.material.opacity = 1 - Math.pow(p.life, 3);
    }
  }
}
