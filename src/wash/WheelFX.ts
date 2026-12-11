import * as THREE from 'three';
import { loadModel } from '../assets/loadModel';

/** wheels of a car in the normalised model: metres, relative to the car's rest position (floor = 0) */
export interface WheelDef {
  /** half-track: the outer face of the tyre, ±x */
  x: number;
  /** axle height = wheel radius on the floor */
  y: number;
  /** radius of the disc: the rim only, the black tyre around it stays real (so nothing pokes out of the arches) */
  r: number;
  /** axle positions along the car */
  z: number[];
  /** tyre width as a share of the radius (measured; for a later spin of the real wheel) */
  w?: number;
  /**
   * a real wheel model (one wheel, axle along its z, hub face at -z) instead of the blurred disc: four copies
   * sit over the car's own wheels, a touch bigger so they cover them, and roll for the whole drive-in
   */
  model?: string;
  /** for the model wheels: each axle's own centre (z, y) and tyre radius, measured off the car's tyres */
  axles?: { z: number; y: number; r: number }[];
}

/**
 * Fake spinning wheels for the short drive-in: a disc with a dark tyre ring and motion-blurred
 * spokes sits on the outer face of each wheel and spins with the car's speed. It fades in with
 * speed and is gone when the car stands still, so up close the real wheel is what you see.
 * A flat disc seen from the side floats off the round tyre, so each disc also fades out the more
 * edge-on the camera sees it: full up to ~65° off the axle, gone only when nearly edge-on.
 */
export class WheelFX {
  /** follows the car's root (position + body pitch); `inner` puts the discs back in rest coordinates */
  private group = new THREE.Group();
  private inner = new THREE.Group();
  private discs: THREE.Mesh[] = [];
  private mat: THREE.MeshStandardMaterial;
  private mats: THREE.MeshStandardMaterial[] = [];
  private tmpN = new THREE.Vector3();
  private tmpP = new THREE.Vector3();
  private tmpQ = new THREE.Quaternion();
  private def: WheelDef | null = null;
  private angle = 0;
  private lastZ: number | null = null;
  private speed = 0;
  /** model wheels: a holder per wheel (turned so the hub faces out) with the spinning wheel inside */
  private spinners: THREE.Object3D[] = [];
  private loadId = 0;

  constructor(scene: THREE.Scene, private camera?: THREE.Camera) {
    this.mat = new THREE.MeshStandardMaterial({
      map: makeTexture(), transparent: true, depthWrite: false, metalness: 0.55, roughness: 0.45,
      opacity: 0,
    });
    this.group.visible = false;
    this.group.add(this.inner);
    scene.add(this.group);
  }

  setup(def: WheelDef | undefined) {
    for (const d of this.discs) { this.inner.remove(d); d.geometry.dispose(); }
    for (const m of this.mats) m.dispose();
    for (const s of this.spinners) this.inner.remove(s.parent!);
    this.discs = []; this.mats = []; this.spinners = [];
    this.def = def ?? null;
    this.lastZ = null;
    const id = ++this.loadId;
    if (!def) return;
    if (def.model) {
      const axles = def.axles ?? def.z.map((z) => ({ z, y: def.y, r: def.y }));
      const D = 2; // loaded at 2 m across, scaled per axle below
      loadModel(def.model, D, 0, 'height').then((m) => {
        if (id !== this.loadId) return;
        const size = new THREE.Box3().setFromObject(m.root).getSize(new THREE.Vector3());
        m.root.position.y -= D / 2; // centred on the axle (loadModel stood it on the floor)
        for (const a of axles) for (const side of [1, -1]) {
          const holder = new THREE.Group(), spin = new THREE.Group();
          const k = (a.r * 1.03) / (D / 2); // a little over the car's own tyre so it covers it
          holder.scale.setScalar(k);
          holder.position.set(side * (def.x - (size.z * k) / 2), a.y, a.z);
          holder.rotation.y = -side * Math.PI / 2; // hub (-z) outwards
          spin.add(this.spinners.length ? m.root.clone() : m.root); // one original, three copies (re-adding the original would steal it)
          spin.userData.side = side;
          holder.add(spin);
          this.inner.add(holder);
          this.spinners.push(spin);
        }
      }).catch((e) => console.warn('[wheels]', e));
      return;
    }
    const geo = new THREE.CircleGeometry(def.r, 48);
    for (const z of def.z) for (const side of [1, -1]) {
      const mat = this.mat.clone(); this.mats.push(mat);
      const m = new THREE.Mesh(geo, mat);
      m.position.set(side * (def.x + 0.004), def.y, z);
      m.rotation.y = side * Math.PI / 2;  // faces outwards
      m.userData.side = side;
      m.renderOrder = 3;
      this.inner.add(m);
      this.discs.push(m);
    }
  }

  /** @param root the car's root (moving, pitching) @param rest its position at rest */
  update(dt: number, root: THREE.Object3D, rest: THREE.Vector3) {
    if (!this.def || dt <= 0) { this.group.visible = false; return; }
    const z = root.position.z - rest.z;
    const v = this.lastZ === null ? 0 : (z - this.lastZ) / dt;
    this.lastZ = z;
    this.speed += (v - this.speed) * Math.min(1, dt * 12);
    this.group.position.copy(root.position);
    this.group.quaternion.copy(root.quaternion);
    this.inner.position.copy(rest).negate();
    // rolling without slip: ω = v / r; the disc on the left side spins the other way in its own frame
    this.angle += (this.speed / this.def.y) * dt;
    for (const d of this.discs) d.rotation.z = this.angle * d.userData.side;
    if (this.def.model) {
      // the model wheels roll the whole drive-in (no fade: they look like the car's own wheels)
      for (const w of this.spinners) w.rotation.z = -this.angle * w.userData.side;
      this.group.visible = this.spinners.length > 0;
      return;
    }
    const a = Math.min(1, Math.abs(this.speed) / 0.6);
    this.group.visible = a > 0.01;
    if (!this.group.visible) return;
    this.group.updateMatrixWorld(true);
    const cam = this.camera?.position;
    for (const d of this.discs) {
      let face = 1;
      if (cam) {
        d.getWorldQuaternion(this.tmpQ); d.getWorldPosition(this.tmpP);
        this.tmpN.set(0, 0, 1).applyQuaternion(this.tmpQ);
        const f = this.tmpN.dot(this.tmpP.sub(cam).negate().normalize());   // 1 = facing the camera
        face = THREE.MathUtils.smoothstep(f, 0.12, 0.4);   // full up to ~65° off the axle, gone only near edge-on
      }
      (d.material as THREE.MeshStandardMaterial).opacity = a * 0.5 * face;   // half see-through: the real wheel shows under the blur
      d.visible = face > 0.01;
    }
  }

  hide() { this.group.visible = false; this.lastZ = null; this.speed = 0; }

  /** model wheels stay on the parked car (no swap back to the car's own wheels): follow its body, no spin */
  park(root: THREE.Object3D, rest: THREE.Vector3) {
    if (!this.def?.model) return;
    this.group.position.copy(root.position);
    this.group.quaternion.copy(root.quaternion);
    this.inner.position.copy(rest).negate();
    this.group.visible = this.spinners.length > 0 && root.visible;
    this.lastZ = null; this.speed = 0;
  }

  /**
   * While model wheels with measured axles are shown: the world -> wheel-frame matrix and the tyres to cut out
   * of the car (null otherwise). The cut is a hair smaller than the tyre, the model wheel a bit bigger.
   */
  cutout(): { m: THREE.Matrix4; a: THREE.Vector3; b: THREE.Vector3; x: THREE.Vector2 } | null {
    const d = this.def;
    if (!d?.model || !d.axles || d.axles.length < 2 || !this.group.visible) return null;
    this.inner.updateMatrixWorld(true);
    const [f, r] = d.axles, w = d.w ?? 0.55;
    return {
      m: this.inner.matrixWorld.clone().invert(),
      a: new THREE.Vector3(f.y, f.z, f.r * 1.01),
      b: new THREE.Vector3(r.y, r.z, r.r * 1.01),
      x: new THREE.Vector2(d.x + 0.02, d.x - Math.max(f.r, r.r) * w * 1.3),
    };
  }
}

/** rim with spokes smeared along the rotation (a blurred wheel, readable as spinning) */
function makeTexture() {
  const S = 256, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d')!, C = S / 2;
  // rim base
  const rim = g.createRadialGradient(C, C, 0, C, C, C * 0.98);
  rim.addColorStop(0, '#9a9ca2'); rim.addColorStop(0.75, '#5d6066'); rim.addColorStop(0.92, '#c9ccd2'); rim.addColorStop(1, '#3a3b3f');
  g.fillStyle = rim; g.beginPath(); g.arc(C, C, C * 0.98, 0, Math.PI * 2); g.fill();
  // 5 spokes, each smeared over an arc (several faint copies) = motion blur
  const N = 5, SMEAR = 9, spread = 0.42;
  for (let i = 0; i < N; i++) for (let s = 0; s < SMEAR; s++) {
    const a = (i / N) * Math.PI * 2 + (s / (SMEAR - 1) - 0.5) * spread;
    const w = 1 - Math.abs(s / (SMEAR - 1) - 0.5) * 1.6;
    g.save(); g.translate(C, C); g.rotate(a);
    g.fillStyle = `rgba(230,232,238,${0.16 * w})`;
    g.beginPath(); g.moveTo(-C * 0.07, C * 0.2); g.lineTo(C * 0.07, C * 0.2); g.lineTo(C * 0.045, C * 0.92); g.lineTo(-C * 0.045, C * 0.92); g.fill();
    g.fillStyle = `rgba(20,20,24,${0.12 * w})`;   // dark gap between spokes, smeared too
    g.rotate(Math.PI / N);
    g.beginPath(); g.moveTo(-C * 0.05, C * 0.24); g.lineTo(C * 0.05, C * 0.24); g.lineTo(C * 0.09, C * 0.9); g.lineTo(-C * 0.09, C * 0.9); g.fill();
    g.restore();
  }
  // hub cap
  const hub = g.createRadialGradient(C - 4, C - 4, 0, C, C, C * 0.22);
  hub.addColorStop(0, '#f2f3f6'); hub.addColorStop(1, '#6b6e74');
  g.fillStyle = hub; g.beginPath(); g.arc(C, C, C * 0.22, 0, Math.PI * 2); g.fill();
  // soft outer edge: fades into the real tyre instead of a hard sticker rim
  g.globalCompositeOperation = 'destination-in';
  const edge = g.createRadialGradient(C, C, C * 0.8, C, C, C);
  edge.addColorStop(0, 'rgba(0,0,0,1)'); edge.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = edge; g.fillRect(0, 0, S, S);
  g.globalCompositeOperation = 'source-over';
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
