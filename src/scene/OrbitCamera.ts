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
  readonly target = new THREE.Vector3(0, 0.6, 0);
  /** the camera stays this far (x) from the room centre line */
  maxX = Infinity;
  private vy = 0;
  private vp = 0;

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
    this.dist = THREE.MathUtils.clamp(this.dist * factor, 2.8, 6);
  }

  update(dt: number) {
    this.yaw += dt * this.auto + this.vy;
    this.pitch = THREE.MathUtils.clamp(this.pitch + this.vp, 0.04, 0.42);
    // frame-rate independent version of *= 0.88 at 60 fps
    const k = Math.pow(0.88, dt * 60);
    this.vy *= k;
    this.vp *= k;
    const c = Math.cos(this.pitch), t = this.target;
    const side = Math.abs(Math.sin(this.yaw)) * c;
    const d = Math.min(this.dist, side > 1e-3 ? (this.maxX - Math.abs(t.x)) / side : Infinity);
    this.cam.position.set(
      t.x + Math.sin(this.yaw) * c * d,
      t.y + Math.sin(this.pitch) * d,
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
 * A single pointer that `claim.down` accepts paints instead; a second finger always cancels painting.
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
