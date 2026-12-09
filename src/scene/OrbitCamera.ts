import * as THREE from 'three';

/**
 * Orbit around the car with inertia — same feel and limits as the prototype's 3D mode:
 * pitch 0.04..0.42 rad, velocity damping 0.88 per frame. Distance 2.8..6, and the camera is
 * pulled in when it would leave the bay through a side wall.
 */
export class OrbitCamera {
  yaw = 0.6;
  pitch = 0.16;
  dist = 5.2;
  /** auto-rotation speed, rad/s (used on the final screen) */
  auto = 0;
  /** held A/D (←/→): −1 walks/drives left round the subject, +1 right */
  spin = 0;
  private spinV = 0;
  readonly target = new THREE.Vector3(0, 0.6, 0);
  /** the camera stays this far (x) from the room centre line */
  maxX = Infinity;
  /**
   * 'orbit' circles the subject from above (the car); 'human' stands on the floor / lift at eye
   * height `eyeY`, `radius` from the subject's axis, and looks up or down by `look` (rad).
   */
  mode: 'orbit' | 'human' = 'orbit';
  eyeY = 0.92;
  radius = 2.8;
  look = 0.3;
  private vy = 0;
  private vp = 0;
  private shakeA = 0;
  private shakeT = 0;

  constructor(private cam: THREE.PerspectiveCamera) {}

  reset(o: { yaw: number; pitch: number; dist: number }) {
    Object.assign(this, o);
    this.vy = this.vp = this.auto = 0;
  }

  /** drag in screen pixels */
  orbit(dx: number, dy: number) {
    this.vy -= dx * 0.0016;
    this.vp += dy * 0.0012;
  }

  zoom(factor: number) {
    if (this.mode === 'human') this.radius = THREE.MathUtils.clamp(this.radius * factor, 1.7, 5.2);
    else this.dist = THREE.MathUtils.clamp(this.dist * factor, 2.8, 6);
  }

  /** a short decaying tremor (lift stops, a giant lands) */
  shake(amount: number) { this.shakeA = Math.max(this.shakeA, amount); }

  /** distance from the axis after keeping clear of the side walls */
  private clampDist(d: number, pitchCos: number) {
    const side = Math.abs(Math.sin(this.yaw)) * pitchCos;
    return Math.min(d, side > 1e-3 ? (this.maxX - Math.abs(this.target.x)) / side : Infinity);
  }

  update(dt: number) {
    // keys walk round the subject at a steady pace with a short ease in and out
    this.spinV += (this.spin * 1.1 - this.spinV) * Math.min(1, dt * 8);
    this.yaw += dt * (this.auto + this.spinV) + this.vy;
    this.shakeT += dt;
    this.shakeA *= Math.pow(0.02, dt);
    const sh = this.shakeA, sx = sh * Math.sin(this.shakeT * 53), sy = sh * Math.sin(this.shakeT * 71 + 1);
    if (this.mode === 'human') {
      this.look = THREE.MathUtils.clamp(this.look + this.vp, -0.6, 1.05);
      const k = Math.pow(0.88, dt * 60);
      this.vy *= k; this.vp *= k;
      const t = this.target, d = this.clampDist(this.radius, 1);
      this.cam.position.set(t.x + Math.sin(this.yaw) * d + sx, this.eyeY + sy, t.z + Math.cos(this.yaw) * d);
      this.cam.lookAt(t.x, this.eyeY + Math.tan(this.look) * d, t.z);
      return;
    }
    this.pitch = THREE.MathUtils.clamp(this.pitch + this.vp, 0.04, 0.42);
    // frame-rate independent version of *= 0.88 at 60 fps
    const k = Math.pow(0.88, dt * 60);
    this.vy *= k;
    this.vp *= k;
    const c = Math.cos(this.pitch), t = this.target;
    const d = this.clampDist(this.dist, c);
    this.cam.position.set(
      t.x + Math.sin(this.yaw) * c * d + sx,
      t.y + Math.sin(this.pitch) * d + sy,
      t.z + Math.cos(this.yaw) * c * d,
    );
    this.cam.lookAt(t);
  }
}

/** A pointer gesture that someone else (painting) may claim before it becomes an orbit drag */
export interface PointerClaim {
  /** return true to take this pointer for painting instead of orbiting */
  down(e: PointerEvent): boolean;
  move(e: PointerEvent): void;
  up(e: PointerEvent): void;
  hover?(e: PointerEvent): void;
}

/**
 * Mouse, touch (one finger = orbit, two = pinch-zoom + orbit) and wheel input.
 * A single left-button / one-finger pointer that `claim.down` accepts paints instead (with a tool in hand it
 * accepts every press, like the 2D prototype); the right button or a second finger always turns the camera.
 */
export function bindOrbitInput(el: HTMLElement, orbit: OrbitCamera, claim?: PointerClaim) {
  const touches = new Map<number, [number, number]>();
  let painter: number | null = null;
  let pinch0 = 0;
  el.addEventListener('pointerdown', (e) => {
    el.setPointerCapture(e.pointerId);
    touches.set(e.pointerId, [e.clientX, e.clientY]);
    if (touches.size === 1 && e.button === 0 && claim?.down(e)) { painter = e.pointerId; return; }
    if (painter !== null) { claim?.up(e); painter = null; }
    if (touches.size === 2) {
      const [a, b] = [...touches.values()];
      pinch0 = Math.hypot(a[0] - b[0], a[1] - b[1]);
    }
  });
  el.addEventListener('pointermove', (e) => {
    if (e.pointerId === painter) { claim?.move(e); return; }
    const prev = touches.get(e.pointerId);
    if (!prev) { claim?.hover?.(e); return; }
    touches.set(e.pointerId, [e.clientX, e.clientY]);
    if (touches.size >= 2) {
      const [a, b] = [...touches.values()];
      const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (pinch0) orbit.zoom(pinch0 / d);
      pinch0 = d;
      orbit.orbit((e.clientX - prev[0]) / 2, (e.clientY - prev[1]) / 2);
    } else {
      orbit.orbit(e.clientX - prev[0], e.clientY - prev[1]);
    }
  });
  const up = (e: PointerEvent) => {
    touches.delete(e.pointerId);
    if (e.pointerId === painter) { claim?.up(e); painter = null; }
    pinch0 = 0;
  };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('wheel', (e) => { e.preventDefault(); orbit.zoom(Math.exp(e.deltaY * 0.001)); }, { passive: false });
  el.addEventListener('contextmenu', (e) => e.preventDefault());
}
