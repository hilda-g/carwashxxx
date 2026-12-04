import * as THREE from 'three';

/** deck heights of the three lift levels (scene units): floor, waist, shoulders/head; see Lift.fit */
export const LIFT_LEVELS = [0.12, 1.3, 2.5];
/** camera height above the deck (a standing worker; the rail shows when looking down) */
export const LIFT_EYE = 0.92;

const yellow = new THREE.MeshStandardMaterial({ color: 0xe8ac06, roughness: 0.5, metalness: 0.35 });
const steel = new THREE.MeshStandardMaterial({ color: 0x6e7278, roughness: 0.35, metalness: 0.85 });
const dark = new THREE.MeshStandardMaterial({ color: 0x18191b, roughness: 0.7, metalness: 0.2 });

function hazardTex() {
  const c = document.createElement('canvas'); c.width = 256; c.height = 32;
  const g = c.getContext('2d')!;
  g.fillStyle = '#111'; g.fillRect(0, 0, 256, 32); g.fillStyle = '#f2b705';
  for (let x = -32; x < 256; x += 32) { g.beginPath(); g.moveTo(x, 32); g.lineTo(x + 16, 0); g.lineTo(x + 32, 0); g.lineTo(x + 16, 32); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping;
  return t;
}

/**
 * Scissor lift the player stands on while washing a giant robot. Local +z points at the robot;
 * the camera sits at the local origin, LIFT_EYE above the deck.
 */
export class Lift {
  readonly group = new THREE.Group();
  /** nearest level stop to the deck (0 floor, 1 chest, 2 face) */
  level = 0;
  /** deck heights for the current giant */
  levels = [...LIFT_LEVELS];
  /** current deck height */
  h = LIFT_LEVELS[0];
  private v = 0;
  private deck = new THREE.Group();
  private bars: THREE.Mesh[] = [];
  private lamp: THREE.MeshBasicMaterial;
  /** called once when the deck stops at a level (for a camera bump) */
  onArrive: () => void = () => {};
  moving = false;

  constructor(scene: THREE.Scene) {
    const Z0 = -0.35, Z1 = 0.62, HW = 0.56, CZ = (Z0 + Z1) / 2, D = Z1 - Z0;
    // base with wheels
    const base = new THREE.Mesh(new THREE.BoxGeometry(HW * 2, 0.1, D), yellow);
    base.position.set(0, 0.07, CZ);
    const toe = new THREE.Mesh(new THREE.BoxGeometry(HW * 2 + 0.01, 0.04, D + 0.01), new THREE.MeshStandardMaterial({ map: hazardTex(), roughness: 0.5 }));
    toe.position.set(0, 0.04, CZ);
    this.group.add(base, toe);
    const wheelGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.05, 16); wheelGeo.rotateZ(Math.PI / 2);
    for (const x of [-HW + 0.06, HW - 0.06]) for (const z of [Z0 + 0.08, Z1 - 0.08]) {
      const w = new THREE.Mesh(wheelGeo, dark); w.position.set(x * 1.02, 0.06, z); this.group.add(w);
    }
    // scissor arms: 3 stages × 2 crossing bars × 2 sides, rebuilt each frame
    const barGeo = new THREE.BoxGeometry(0.05, 0.05, 1);
    for (let i = 0; i < 12; i++) { const b = new THREE.Mesh(barGeo, i % 2 ? yellow : steel); this.bars.push(b); this.group.add(b); }
    // deck
    const plate = new THREE.Mesh(new THREE.BoxGeometry(HW * 2, 0.06, D), steel);
    plate.position.set(0, -0.03, CZ);
    const kick = new THREE.Mesh(new THREE.BoxGeometry(HW * 2 + 0.02, 0.1, D + 0.02), new THREE.MeshStandardMaterial({ map: hazardTex(), roughness: 0.5, side: THREE.DoubleSide }));
    kick.position.set(0, 0.05, CZ);
    (kick.material as THREE.MeshStandardMaterial).map!.repeat.set(4, 1);
    this.deck.add(plate, kick);
    // guard rails (top at 0.66, mid at 0.36)
    const post = new THREE.CylinderGeometry(0.014, 0.014, 0.66, 8);
    for (const x of [-HW, HW]) for (const z of [Z0, CZ, Z1]) {
      const p = new THREE.Mesh(post, yellow); p.position.set(x, 0.33, z); this.deck.add(p);
    }
    const rail = (len: number, x: number, y: number, z: number, alongX: boolean) => {
      const r = new THREE.Mesh(new THREE.CylinderGeometry(0.016, 0.016, len, 8), yellow);
      if (alongX) r.rotation.z = Math.PI / 2; else r.rotation.x = Math.PI / 2;
      r.position.set(x, y, z); this.deck.add(r);
    };
    for (const y of [0.66, 0.36]) {
      rail(HW * 2, 0, y, Z1, true);
      rail(HW * 2, 0, y, Z0, true);
      rail(D, -HW, y, CZ, false);
      rail(D, HW, y, CZ, false);
    }
    // control box on the front rail with a glowing button
    const box = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.08, 0.05), dark);
    box.position.set(-0.48, 0.62, Z1 - 0.04);
    this.lamp = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 1.4, 0.4), toneMapped: false });
    const btn = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.015, 12), this.lamp);
    btn.rotation.x = Math.PI / 2; btn.position.set(-0.46, 0.64, Z1 - 0.07);
    const red = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.015, 12), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.6, 0.08, 0.1), toneMapped: false }));
    red.rotation.x = Math.PI / 2; red.position.set(-0.5, 0.64, Z1 - 0.07);
    this.deck.add(box, btn, red);
    this.group.add(this.deck);
    this.layout(Z0, Z1, HW);
    scene.add(this.group);
    this.park();
  }

  private z0 = 0; private z1 = 0; private hw = 0;
  private layout(z0: number, z1: number, hw: number) { this.z0 = z0 + 0.06; this.z1 = z1 - 0.06; this.hw = hw - 0.08; this.build(); }

  /** place the scissor bars for the current deck height */
  private build() {
    this.deck.position.y = this.h;
    const bottom = 0.12, top = this.h - 0.06, n = 3, s = Math.max(0.02, (top - bottom) / n);
    const dz = this.z1 - this.z0, len = Math.hypot(dz, s), ang = Math.atan2(s, dz);
    let i = 0;
    for (const x of [-this.hw, this.hw]) for (let k = 0; k < n; k++) for (const dir of [1, -1]) {
      const b = this.bars[i++];
      b.position.set(x, bottom + s * (k + 0.5), (this.z0 + this.z1) / 2);
      b.rotation.set(dir * ang, 0, 0);
      b.scale.set(1, 1, len);
    }
  }

  /** standing by the wall while a car is washed (a scale cue, not in use) */
  park() {
    this.level = 0; this.h = LIFT_LEVELS[0]; this.v = 0; this.hold = 0; this.target = null; this.moving = false;
    this.group.position.set(-3.5, 0, 1.6);
    this.group.rotation.y = Math.PI / 2 + 0.25;
    this.build();
  }

  /** levels for a giant of height h: eye at the floor, at ~55% (chest) and ~85% (face) of her height */
  fit(h: number) {
    this.levels = [LIFT_LEVELS[0], Math.max(0.6, h * 0.55 - LIFT_EYE), Math.max(1.4, h * 0.86 - LIFT_EYE)];
  }

  /** lowest / highest deck height for this giant */
  get bottom() { return this.levels[0]; }
  get top() { return this.levels[this.levels.length - 1]; }
  get atBottom() { return this.h <= this.bottom + 0.01; }
  get atTop() { return this.h >= this.top - 0.01; }

  /**
   * Held control (W/S, ↑/↓): +1 rises, −1 lowers, 0 = released. The deck moves freely between the bottom
   * and the top while held and eases to a stop where it is let go; the levels are only stops for ▲/▼.
   */
  hold = 0;
  /** where the deck is easing to (a level from ▲/▼, or the stopping point after a release); null = parked */
  private target: number | null = null;

  /** ▲/▼: ride to the next level stop above (+1) or below (−1); returns false at the end stops */
  go(dir: number) {
    const lv = this.levels;
    const to = dir > 0 ? lv.find((v) => v > this.h + 0.05) : [...lv].reverse().find((v) => v < this.h - 0.05);
    if (to === undefined) return false;
    this.hold = 0;
    this.target = to;
    return true;
  }

  setLevel(l: number) { this.level = l; this.h = this.levels[l]; this.v = 0; this.hold = 0; this.target = null; this.moving = false; this.build(); }

  get eye() { return this.h + LIFT_EYE; }

  /** hydraulic motion: accelerate, cruise, ease in (towards a stop, or for as long as the control is held) */
  update(dt: number, time: number) {
    const ACC = 1.6, MAX = 0.85, lo = this.bottom, hi = this.top;
    const was = this.moving;
    if (this.hold) {
      this.target = null;
      const want = this.hold * MAX;
      this.v += THREE.MathUtils.clamp(want - this.v, -ACC * dt * 2, ACC * dt * 2);
      this.h += this.v * dt;
      if (this.h <= lo || this.h >= hi) { this.h = THREE.MathUtils.clamp(this.h, lo, hi); this.v = 0; }
    } else if (this.target === null && Math.abs(this.v) > 0.01) {
      // just released: glide to where the current speed brakes to zero
      this.target = THREE.MathUtils.clamp(this.h + Math.sign(this.v) * (this.v * this.v) / (2 * ACC), lo, hi);
    }
    if (!this.hold && this.target !== null) {
      const d = this.target - this.h;
      if (Math.abs(d) < 0.002 && Math.abs(this.v) < 0.01) { this.h = this.target; this.v = 0; this.target = null; }
      else {
        const want = Math.sign(d) * Math.min(MAX, Math.sqrt(2 * ACC * Math.abs(d)));
        this.v += THREE.MathUtils.clamp(want - this.v, -ACC * dt * 2, ACC * dt * 2);
        this.h += this.v * dt;
        if (Math.sign(this.target - this.h) !== Math.sign(d)) { this.h = this.target; this.v = 0; this.target = null; }
      }
    }
    if (!this.hold && this.target === null) this.v = 0;
    this.moving = this.hold !== 0 ? Math.abs(this.v) > 0.01 : this.target !== null;
    if (was && !this.moving) this.onArrive();
    // nearest stop (for the level dots and the sway on the platform)
    let best = 0;
    this.levels.forEach((v, i) => { if (Math.abs(v - this.h) < Math.abs(this.levels[best] - this.h)) best = i; });
    this.level = best;
    this.lamp.color.setRGB(this.moving && Math.sin(time * 14) > 0 ? 1.6 : 0.2, this.moving ? 0.9 : 1.4, 0.2);
    this.build();
  }

  /** follow the camera: stand under it, facing the robot axis */
  place(camX: number, camZ: number) {
    this.group.position.set(camX, 0, camZ);
    this.group.rotation.y = Math.atan2(-camX, -camZ);
  }
}
