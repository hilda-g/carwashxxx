import * as THREE from 'three';
import { loadModel } from '../assets/loadModel';

/**
 * The slap tool: a yellow rubber glove that hovers over the body under the pointer, palm to the paint,
 * fingertips tilted up a little, and on a click swings in, lands flat (the callback fires on contact)
 * and springs back.
 *
 * The glove model lies flat in its own XY plane, fingers +y, palm +z.
 */
const LENGTH = 0.26;     // metres, wrist to fingertip, as modelled
// on screen it keeps a readable size: about 8% of the distance to the camera (a giant is washed from metres away)
const SIZE = { perM: 0.08, min: 0.3, max: 0.6 };
const HOVER = 0.5;       // how far above the paint it waits, in hand lengths
const TILT = 0.45;       // radians the fingertips lift while waiting
const DOWN = 0.07;       // seconds from the click to contact
const BACK = 0.28;       // seconds to spring back

export class SlapFX {
  private group = new THREE.Group();
  private pivot = new THREE.Group();   // tilts about the wrist
  private ready = false;
  private t = -1;                      // time since the click (-1 = idle)
  private hit = false;
  private onHit: (() => void) | null = null;
  private pos = new THREE.Vector3();
  private quat = new THREE.Quaternion();
  private m = new THREE.Matrix4();
  private placed = false;
  private half = 0.04;

  constructor(scene: THREE.Scene) {
    this.group.visible = false;
    this.group.add(this.pivot);
    scene.add(this.group);
    loadModel('assets/tools/hand.glb', LENGTH, 0, 'height').then((m) => {
      // loadModel stood it on its wrist (y = 0, at the pivot) and centred it: the palm is half its thickness out
      this.half = new THREE.Box3().setFromObject(m.root).max.z;
      this.pivot.add(m.root);
      m.root.traverse((o) => { const mesh = o as THREE.Mesh; if (mesh.isMesh) { mesh.castShadow = false; mesh.renderOrder = 2; } });
      this.ready = true;
    }).catch((e) => console.warn('[slap] glove', e));
  }

  /** swing in now; `onHit` fires when the palm lands */
  strike(onHit: () => void) {
    if (this.t >= 0 && this.t < DOWN) return; // already on its way down
    this.t = 0; this.hit = false; this.onHit = onHit;
  }

  get busy() { return this.t >= 0 && this.t < DOWN; }

  update(dt: number, visible: boolean, point: THREE.Vector3 | null, normal: THREE.Vector3, camera: THREE.Camera) {
    const show = visible && this.ready && !!point;
    this.group.visible = show;
    if (this.t >= 0) {
      this.t += dt;
      if (!this.hit && this.t >= DOWN) { this.hit = true; this.onHit?.(); this.onHit = null; }
      if (this.t > DOWN + BACK) this.t = -1;
    }
    if (!show) { this.placed = false; return; }
    // 0 = waiting above the paint, 1 = flat on it
    let k = 0;
    if (this.t >= 0) k = this.t < DOWN ? Math.pow(this.t / DOWN, 2) : Math.max(0, 1 - (this.t - DOWN) / BACK) ** 2;
    // palm (+z) onto the surface, fingers (+y) towards the screen's up, wrist towards the player
    const len = Math.min(SIZE.max, Math.max(SIZE.min, camera.position.distanceTo(point!) * SIZE.perM)), sc = len / LENGTH;
    const n = normal.clone().normalize();
    const up = new THREE.Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
    const fy = up.addScaledVector(n, -up.dot(n));
    if (fy.lengthSq() < 1e-6) fy.set(0, 0, 1).addScaledVector(n, -n.z);
    fy.normalize();
    const fz = n.clone().negate();
    const fx = new THREE.Vector3().crossVectors(fy, fz).normalize();
    this.m.makeBasis(fx, fy, fz);
    const q = new THREE.Quaternion().setFromRotationMatrix(this.m);
    // the wrist sits a bit below the spot so the palm, not the fingertips, lands on it
    const p = point!.clone().addScaledVector(n, (this.half + 0.004) * sc + HOVER * len * (1 - k)).addScaledVector(fy, -len * 0.42);
    if (!this.placed) { this.pos.copy(p); this.quat.copy(q); this.placed = true; }
    const f = this.t >= 0 ? 1 : 1 - Math.pow(0.0005, dt); // snappy follow; locked on during the swing
    this.pos.lerp(p, f); this.quat.slerp(q, f);
    this.group.position.copy(this.pos);
    this.group.quaternion.copy(this.quat);
    this.pivot.rotation.x = -TILT * (1 - k);              // fingertips up while waiting, flat at contact
    const squash = this.t >= DOWN && this.t < DOWN + 0.08 ? 1 - 0.12 * (1 - (this.t - DOWN) / 0.08) : 1;
    this.pivot.scale.set(sc, sc, sc * squash);
  }
}
