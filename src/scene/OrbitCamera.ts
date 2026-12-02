import * as THREE from 'three';

/**
 * Orbit around the car with inertia — same feel and limits as the prototype's 3D mode:
 * pitch 0.04..0.42 rad, distance 3.4..7, velocity damping 0.88 per frame.
 */
export class OrbitCamera {
  yaw = 0.6;
  pitch = 0.16;
  dist = 5.2;
  /** auto-rotation speed, rad/s (used on the final screen) */
  auto = 0;
  readonly target = new THREE.Vector3(0, 0.6, 0);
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
    this.dist = THREE.MathUtils.clamp(this.dist * factor, 3.4, 7);
  }

  update(dt: number) {
    this.yaw += dt * this.auto + this.vy;
    this.pitch = THREE.MathUtils.clamp(this.pitch + this.vp, 0.04, 0.42);
    // frame-rate independent version of *= 0.88 at 60 fps
    const k = Math.pow(0.88, dt * 60);
    this.vy *= k;
    this.vp *= k;
    const c = Math.cos(this.pitch), t = this.target;
    this.cam.position.set(
      t.x + Math.sin(this.yaw) * c * this.dist,
      t.y + Math.sin(this.pitch) * this.dist,
      t.z + Math.cos(this.yaw) * c * this.dist,
    );
    this.cam.lookAt(t);
  }
}

/** Mouse, touch (one finger = orbit, two = pinch-zoom) and wheel input for the orbit camera */
export function bindOrbitInput(el: HTMLElement, orbit: OrbitCamera) {
  const touches = new Map<number, [number, number]>();
  let pinch0 = 0;
  el.addEventListener('pointerdown', (e) => {
    el.setPointerCapture(e.pointerId);
    touches.set(e.pointerId, [e.clientX, e.clientY]);
    if (touches.size === 2) {
      const [a, b] = [...touches.values()];
      pinch0 = Math.hypot(a[0] - b[0], a[1] - b[1]);
    }
  });
  el.addEventListener('pointermove', (e) => {
    const prev = touches.get(e.pointerId);
    if (!prev) return;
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
    pinch0 = 0;
  };
  el.addEventListener('pointerup', up);
  el.addEventListener('pointercancel', up);
  el.addEventListener('wheel', (e) => { e.preventDefault(); orbit.zoom(Math.exp(e.deltaY * 0.001)); }, { passive: false });
  el.addEventListener('contextmenu', (e) => e.preventDefault());
}
