import * as THREE from 'three';
import { computeBoundsTree, acceleratedRaycast } from 'three-mesh-bvh';
import type { Stage } from '../scene/Stage';
import { WashBay } from '../scene/WashBay';
import type { OrbitCamera, PointerClaim } from '../scene/OrbitCamera';
import type { LoadedModel } from '../assets/loadModel';
import type { CarDef } from '../data/cars';
import { PaintMask, type BrushMode } from './PaintMask';
import { applyWashShader, makeWashUniforms, type WashUniforms } from './surfaceShader';
import { markExterior } from './exterior';
import { HoseFX } from './HoseFX';
import { ClothFX } from './ClothFX';
import { SpongeFX } from './SpongeFX';

THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;

type Step = 'arrive' | 'foam' | 'trans' | 'comic' | 'rinse' | 'polish' | 'final' | 'done';
type Tool = BrushMode;

const STEPS: Record<Step, { tool: Tool | null; msg: string }> = {
  arrive: { tool: null, msg: 'Приехала машина!' },
  foam: { tool: 'sponge', msg: 'Возьмите губку и покройте всю машину пеной' },
  trans: { tool: null, msg: 'Ого! Машина что-то задумала…' },
  comic: { tool: null, msg: 'Ого! Машина что-то задумала…' },
  rinse: { tool: 'hose', msg: 'Возьмите шланг и смойте пену' },
  polish: { tool: 'cloth', msg: 'Тряпочкой отполируйте до блеска' },
  final: { tool: null, msg: 'Блестит!' },
  done: { tool: null, msg: 'Готово! Сияет как новенькая' },
};
/** share of the reachable surface needed to finish a step; the rest is done automatically */
const GOAL = { foam: 0.55, rinse: 0.8, polish: 0.8 };
/** brush radius as a share of screen height, from the prototype (72/80/76 px of 1312) */
const BRUSH = { sponge: 0.07, hose: 0.061, cloth: 0.058 };
const CURSOR_COLOR = { sponge: 0xfff3a0, hose: 0x7fd8ff, cloth: 0xa8c8ff };

export interface WashUI {
  msg: HTMLElement;
  fill: HTMLElement;
  pct: HTMLElement;
  say: HTMLElement;
  flash: HTMLElement;
  done: HTMLElement;
  tools: Record<Tool, HTMLButtonElement>;
}

/** Something the player washes: the car, then (after the transformation) the robot. */
interface Subject {
  model: LoadedModel;
  mask: PaintMask;
  uniforms: WashUniforms;
  /** orbit camera target for this subject */
  target: THREE.Vector3;
  /** where the face is (robot only): left free of foam when she appears */
  head?: THREE.Vector3;
}

export class WashGame implements PointerClaim {
  private car: Subject | null = null;
  private robot: Subject | null = null;
  private active: 'car' | 'robot' = 'car';
  private get subject() { return this.active === 'robot' && this.robot ? this.robot : this.car; }
  private get model() { return this.subject?.model ?? null; }
  private get mask() { return this.subject!.mask; }
  private get uniforms() { return this.subject?.uniforms ?? this.spareUniforms; }
  private spareUniforms = makeWashUniforms();
  private def: CarDef | null = null;
  private step: Step = 'foam';
  private tool: Tool | null = null;
  private ray = new THREE.Raycaster();
  private ndc = new THREE.Vector2();
  private painting = false;
  private pending: THREE.Vector3[] = [];
  private lastHit: THREE.Vector3 | null = null;
  private moved = 0;
  private cursor: THREE.Mesh;
  private checkT = 0;
  private stepT = 0;
  private auto: { t0: number } | null = null;
  private hose: HoseFX;
  private cloth: ClothFX;
  private sponge: SpongeFX;
  private sparkleT = 0;
  /** last point/normal under the pointer on the car, for aiming the hose */
  private aimPoint: THREE.Vector3 | null = null;
  private aimNormal = new THREE.Vector3(0, 1, 0);
  private time = 0;
  /** called when the player presses "next car" on the done panel */
  onNext: () => void = () => {};
  /** a comic to show right after the transformation (behind the flash); null = none */
  transformComic: (def: CarDef) => Promise<void> | null = () => null;
  /** the wash is complete; return true if a screen was shown instead of the done panel */
  finished: (def: CarDef, result: { seconds: number }) => boolean = () => false;
  private washStart = 0;

  constructor(private stage: Stage, private orbit: OrbitCamera, private canvas: HTMLCanvasElement, private ui: WashUI) {
    this.ray.firstHitOnly = true;

    this.cursor = new THREE.Mesh(
      new THREE.RingGeometry(0.82, 1, 48),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, depthWrite: false, toneMapped: false, side: THREE.DoubleSide }),
    );
    this.cursor.visible = false;
    this.cursor.renderOrder = 10;
    stage.scene.add(this.cursor);
    this.hose = new HoseFX(stage.camera, stage.scene);
    this.cloth = new ClothFX(stage.scene);
    this.sponge = new SpongeFX(stage.scene);

    for (const [k, b] of Object.entries(ui.tools) as [Tool, HTMLButtonElement][]) {
      b.addEventListener('click', () => { if (!b.disabled) { this.tool = this.tool === k ? null : k; this.updateTools(); } });
    }
    addEventListener('keydown', (e) => {
      const k = ({ '1': 'sponge', '2': 'hose', '3': 'cloth' } as Record<string, Tool>)[e.key];
      if (k && !ui.tools[k].disabled) { this.tool = k; this.updateTools(); }
    });
    ui.done.querySelector<HTMLButtonElement>('[data-act=again]')!.addEventListener('click', () => this.restart());
    ui.done.querySelector<HTMLButtonElement>('[data-act=next]')!.addEventListener('click', () => this.onNext());
  }

  /**
   * Attach a freshly loaded car (and its robot form, if there is one): patch their materials,
   * bake a paint mask for each, start from a dirty car. Both models must already be in the scene.
   */
  setCar(carModel: LoadedModel, def: CarDef, robotModel?: LoadedModel) {
    this.car?.mask.dispose();
    this.robot?.mask.dispose();
    this.def = def;
    const make = (model: LoadedModel, cabin: boolean): Subject => {
      const mesh = model.mesh;
      mesh.geometry.computeBoundsTree();
      mesh.updateMatrixWorld(true);
      if (cabin) {
        const t0 = performance.now();
        markExterior(mesh, model.height);
        console.info(`[wash] exterior pass ${Math.round(performance.now() - t0)} ms`);
      }
      const mask = new PaintMask(this.stage.renderer);
      const uniforms = makeWashUniforms();
      uniforms.uMask.value = mask.texture;
      uniforms.uReach.value = mask.reachTexture;
      uniforms.uCarH.value = model.height;
      uniforms.uFoamH.value = model.height * 0.035;
      applyWashShader(mesh.material as THREE.MeshStandardMaterial, uniforms);
      return { model, mask, uniforms, target: new THREE.Vector3(0, model.height * 0.47, 0) };
    };
    // bake each subject alone in the scene, from its own orbit target
    const bake = (sub: Subject, other?: LoadedModel) => {
      if (other) other.root.visible = false;
      sub.model.root.visible = true;
      this.orbit.target.copy(sub.target);
      sub.mask.bake(sub.model.mesh, this.stage.scene, this.bakeViews(), sub.target);
    };
    this.carRest.copy(carModel.root.position);
    if (robotModel) { this.robotRest.copy(robotModel.root.position); this.robotScale = robotModel.root.scale.x; }
    this.car = make(carModel, true);
    this.robot = robotModel ? make(robotModel, false) : null;
    if (this.robot) {
      bake(this.robot, carModel);
      this.robot.head = headPoint(this.robot.model);
    }
    bake(this.car, robotModel);
    this.restart(true);
  }

  /** camera positions the player can reach, for the visibility bake */
  private bakeViews() {
    const out: THREE.Vector3[] = [], t = this.orbit.target;
    for (let i = 0; i < 24; i++) for (const pitch of [0.04, 0.2, 0.42]) for (const dist of [3, 5]) {
      const yaw = (i / 24) * Math.PI * 2, c = Math.cos(pitch);
      const side = Math.abs(Math.sin(yaw)) * c;
      const d = Math.min(dist, side > 1e-3 ? (this.orbit.maxX - Math.abs(t.x)) / side : dist);
      out.push(new THREE.Vector3(t.x + Math.sin(yaw) * c * d, t.y + Math.sin(pitch) * d, t.z + Math.cos(yaw) * c * d));
    }
    return out;
  }

  /** Cheat: finish the current step at once (triple-click on the step header). */
  skipStep() {
    if (!this.model) return;
    this.auto = null;
    this.painting = false;
    switch (this.step) {
      case 'foam': this.mask.spreadFoam(1); this.setStep('trans'); break;
      case 'comic': break;
      case 'arrive': this.time = this.stepT + 99; break;
      case 'trans':
        if (this.active === 'car') this.swapToRobot();
        if (this.robot) this.robot.model.root.scale.setScalar(this.robotScale);
        this.ui.flash.style.opacity = '0';
        this.setStep('rinse'); break;
      case 'rinse': this.mask.dissolveFoam(1); this.setStep('polish'); break;
      case 'polish': this.mask.polishAll(1); this.setStep('final'); break;
      case 'final': this.uniforms.uSweepOn.value = 0; this.setStep('done'); break;
      case 'done': break;
    }
  }

  /** @param arrive the car drives in through the entrance first (new car); false = wash it again in place */
  restart(arrive = false) {
    this.active = 'car';
    this.car?.mask.reset();
    this.robot?.mask.reset();
    if (this.car) { this.car.model.root.visible = true; this.car.model.root.position.copy(this.carRest); this.orbit.target.copy(this.car.target); }
    if (this.robot) { this.robot.model.root.visible = false; this.robot.model.root.position.copy(this.robotRest); this.robot.model.root.scale.setScalar(this.robotScale); }
    this.auto = null;
    this.tool = null;
    this.ui.done.classList.remove('show');
    this.washStart = performance.now();
    this.stage.bay.setFrontDoor(0);
    this.setStep(arrive ? 'arrive' : 'foam');
  }

  private setStep(s: Step) {
    this.step = s;
    this.stepT = this.time;
    this.ui.msg.textContent = STEPS[s].msg;
    const lines = this.def?.lines ?? {};
    const line = s === 'foam' ? lines.start : s === 'rinse' ? lines.rinse : s === 'polish' ? lines.polish : s === 'done' ? lines.finish : undefined;
    this.say(line);
    this.uniforms.uHint.value = 0;
    this.uniforms.uHintMode.value = s === 'rinse' ? 1 : s === 'polish' ? 2 : 0;
    this.stage.bay.brushesOn = s === 'foam';
    this.orbit.auto = s === 'final' ? 0.6 : 0;
    if (STEPS[s].tool !== this.tool) this.tool = null;
    let handled = false;
    if (s === 'done' && this.def) handled = this.finished(this.def, { seconds: (performance.now() - this.washStart) / 1000 });
    this.ui.done.classList.toggle('show', s === 'done' && !handled);
    this.setProgress(s === 'final' || s === 'done' || s === 'trans' ? 1 : 0);
    this.updateTools();
  }

  private say(text?: string) {
    const el = this.ui.say;
    el.textContent = text ?? '';
    el.classList.toggle('show', !!text);
    if (text) { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); this.placeSay(); }
  }

  /** keep the bubble beside the character: to the right of her head, or to the left near the screen edge */
  private placeSay() {
    const el = this.ui.say, sub = this.subject;
    if (!sub || !el.classList.contains('show')) return;
    const anchor = sub.head ? sub.head.clone() : sub.target.clone().setY(sub.model.height * 0.85);
    if (sub.head) anchor.y += sub.model.height * 0.05;
    anchor.project(this.stage.camera);
    const W = this.canvas.clientWidth, H = this.canvas.clientHeight;
    const ax = (anchor.x * 0.5 + 0.5) * W, ay = (-anchor.y * 0.5 + 0.5) * H;
    const bw = el.offsetWidth, bh = el.offsetHeight, gap = 34;
    const right = ax + gap + bw < W - 12 || ax < W * 0.5;
    el.classList.toggle('right', right);
    el.classList.toggle('left', !right);
    let x = right ? ax + gap : ax - gap - bw;
    let y = ay - bh - 34;
    x = Math.max(8, Math.min(W - bw - 8, x));
    y = Math.max(8, Math.min(H - bh - 40, y));
    el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    el.style.transformOrigin = right ? 'bottom left' : 'bottom right';
  }

  private updateTools() {
    const want = STEPS[this.step].tool;
    for (const [k, b] of Object.entries(this.ui.tools) as [Tool, HTMLButtonElement][]) {
      b.disabled = k !== want;
      b.classList.toggle('on', k === this.tool);
      b.classList.toggle('want', k === want && this.tool !== k);
    }
    this.canvas.style.cursor = this.tool ? 'none' : 'grab';
  }

  private setProgress(p: number) {
    const v = Math.round(Math.min(1, p) * 100);
    this.ui.fill.style.width = v + '%';
    this.ui.pct.textContent = v + '%';
  }

  // ---------- input ----------
  private pick(e: PointerEvent) {
    if (!this.model) return null;
    const r = this.canvas.getBoundingClientRect();
    this.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(this.ndc, this.stage.camera);
    return this.ray.intersectObject(this.model.mesh, false)[0] ?? null;
  }

  private radius(hit: THREE.Vector3, tool: Tool) {
    const cam = this.stage.camera;
    const progress = tool === 'hose' ? this.lastStats.rinse : tool === 'cloth' ? this.lastStats.polish : this.lastStats.foam;
    const boost = tool === 'hose' ? (progress > 0.6 ? 1.5 : 1.15) : tool === 'cloth' ? (progress > 0.6 ? 1.35 : 1) : 1.1;
    return BRUSH[tool] * 2 * cam.position.distanceTo(hit) * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * boost;
  }

  down(e: PointerEvent) {
    const want = STEPS[this.step].tool;
    if (!want || this.auto) return false;
    const hit = this.pick(e);
    if (!hit) return false;
    if (this.tool !== want) { this.tool = want; this.updateTools(); }
    this.painting = true;
    this.lastHit = hit.point.clone();
    this.pending.push(hit.point.clone());
    this.say();
    this.placeCursor(hit);
    return true;
  }

  move(e: PointerEvent) {
    const hit = this.pick(e);
    this.placeCursor(hit);
    if (!this.painting || !hit) { this.lastHit = null; return; }
    const p = hit.point;
    if (this.lastHit) {
      const d = this.lastHit.distanceTo(p);
      const r = this.radius(p, this.tool!);
      this.moved += d;
      const n = Math.min(15, Math.ceil(d / (r / 3)));
      for (let k = 1; k <= n; k++) this.pending.push(this.lastHit.clone().lerp(p, k / n));
    } else this.pending.push(p.clone());
    this.lastHit = p.clone();
  }

  up() { this.painting = false; this.lastHit = null; }

  hover(e: PointerEvent) { this.placeCursor(this.tool ? this.pick(e) : null); }

  private placeCursor(hit: THREE.Intersection | null) {
    const t = this.tool;
    if (hit?.face) {
      this.aimPoint = hit.point.clone();
      this.aimNormal.copy(hit.face.normal).transformDirection(this.model!.mesh.matrixWorld);
    } else if (!this.painting) this.aimPoint = null;
    // every tool now shows itself (sponge, lance + jet, cloth); the ring stays as a fallback only
    if (!hit || !t || !hit.face || t === 'hose' || t === 'cloth' || t === 'sponge') { this.cursor.visible = false; return; }
    const n = this.aimNormal.clone();
    this.cursor.position.copy(hit.point).addScaledVector(n, 0.01);
    this.cursor.lookAt(hit.point.clone().add(n));
    this.cursor.scale.setScalar(this.radius(hit.point, t));
    (this.cursor.material as THREE.MeshBasicMaterial).color.setHex(CURSOR_COLOR[t]);
    this.cursor.visible = true;
  }

  // ---------- frame ----------
  private lastStats = { foam: 0, rinse: 0, polish: 0 };

  update(dt: number) {
    this.time += dt;
    const t = this.time, u = this.uniforms;
    u.uTime.value = t;
    if (!this.subject || !this.model) return; // nothing loaded yet
    this.placeSay();
    u.uMask.value = this.mask.texture; // ping-pong: the current target changes every pass

    // paint what the pointer covered this frame
    const want = STEPS[this.step].tool;
    if (this.painting && this.tool && this.tool === want && !this.auto) {
      if (!this.pending.length && this.lastHit) this.pending.push(this.lastHit.clone()); // holding still still sprays
      if (this.pending.length) {
        const viewDir = this.stage.camera.getWorldDirection(new THREE.Vector3());
        const r = this.radius(this.pending[0], this.tool);
        const amount = this.tool === 'cloth' ? this.moved * 3.2 : dt * (this.tool === 'sponge' ? 4.5 : 3.6);
        this.mask.brush(this.pending, r, this.tool, amount, viewDir);
      }
    }
    const movedNow = this.moved;
    this.pending.length = 0;
    this.moved = 0;
    const spongeInHand = this.tool === 'sponge' && this.step === 'foam' && !this.auto;
    this.sponge.update(dt, t, spongeInHand && !!this.aimPoint, this.aimPoint, this.aimNormal, spongeInHand && this.painting && !!this.lastHit, movedNow);
    const clothInHand = this.tool === 'cloth' && this.step === 'polish' && !this.auto;
    const rubbing = clothInHand && this.painting && !!this.lastHit;
    this.cloth.update(dt, t, this.model.mesh, clothInHand && !!this.aimPoint, this.aimPoint, this.aimNormal, rubbing, movedNow);
    u.uBuffOn.value += ((rubbing ? 1 : 0) - u.uBuffOn.value) * Math.min(1, dt * 8);
    u.uBuffPos.value.copy(this.cloth.position);
    // sparkles on the polished body during the finale (prototype: sparklePoint)
    if (this.step === 'final' || this.step === 'done') {
      this.sparkleT += dt * (this.step === 'final' ? 22 : 6);
      while (this.sparkleT > 1) { this.sparkleT -= 1; const q = this.randomVisiblePoint(); if (q) this.cloth.sparkle(q, 0.08 + Math.random() * 0.12); }
    }
    const hoseInHand = this.tool === 'hose' && this.step === 'rinse';
    this.hose.update(dt, t, hoseInHand, this.aimPoint, hoseInHand && this.painting && !!this.lastHit && !this.auto, this.aimNormal);

    // automatic finish of a step once the player has done most of it
    if (this.auto) {
      const k = t - this.auto.t0;
      if (this.step === 'foam') this.mask.spreadFoam(dt * 1.6);
      else if (this.step === 'rinse') this.mask.dissolveFoam(dt * 1.6);
      else this.mask.polishAll(dt * 1.6);
      if (k > 1) {
        this.auto = null;
        if (this.step === 'foam') this.setStep('trans');
        else if (this.step === 'rinse') this.setStep('polish');
        else this.setStep('final');
      }
    }

    // drive-in (as in the 3D experiment): the door rolls up, the car rolls in from the street with a
    // little bounce and dips its nose as it stops, the camera follows; then the door closes
    if (this.step === 'arrive' && this.car) {
      const k = t - this.stepT, car = this.car.model.root;
      const DOOR = 0.8, START = 0.5, DRIVE = 3.6, PAUSE = 0.35, SWING = 1.4;
      const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
      const smooth = (x: number) => { x = clamp01(x); return x * x * (3 - 2 * x); };
      const stopT = START + DRIVE;
      this.stage.bay.setFrontDoor(k < DOOR ? smooth(k / DOOR) : k < stopT + PAUSE ? 1 : 1 - smooth((k - stopT - PAUSE) / 0.9));
      // the car rolls in already moving and brakes smoothly to a stop (ease-out-quad, no pivot tricks)
      const n = clamp01((k - START) / DRIVE);
      const z0 = WashBay.entranceZ;
      car.position.copy(this.carRest);
      car.position.z += z0 * (1 - n) * (1 - n);
      car.position.y += Math.sin(n * 26) * 0.003 * (1 - n);   // a light suspension wobble that settles
      // camera: faces the entrance while she rolls in, then, after a beat, swings round to the washing angle
      const yawIn = 2.35, yawOut = this.def?.orbit.yaw ?? 0.6;
      this.orbit.yaw = yawIn + (yawOut - yawIn) * smooth((k - stopT - PAUSE) / SWING);
      this.orbit.target.copy(this.car.target);
      this.orbit.target.z = Math.min(car.position.z, 1.4);
      if (k > stopT + PAUSE + SWING) {
        car.position.copy(this.carRest);
        this.orbit.target.copy(this.car.target);
        this.stage.bay.setFrontDoor(0);
        this.setStep('foam');
      }
      return;
    }

    // transformation: the car shakes harder and harder under the foam, a foam burst and a white flash,
    // and in its place she rises in the foam, face free (the swap happens behind the flash)
    if (this.step === 'trans') {
      const k = t - this.stepT;
      const car = this.car!.model.root;
      if (this.active === 'car') {
        const s = k * k * 0.02;
        car.position.copy(this.carRest);
        car.position.x += (Math.random() - 0.5) * s;
        car.position.z += (Math.random() - 0.5) * s;
        car.position.y += Math.abs(Math.sin(k * 40)) * s * 0.4;
        if (Math.random() < dt * 30) this.sponge.burst(this.car!.target, this.car!.model.height * 1.2, 4);
        if (k >= 1.3) {
          car.position.copy(this.carRest);
          this.sponge.burst(this.car!.target, this.car!.model.height * 1.5, 60);
          if (this.robot) this.swapToRobot();
          // first time for this car: the comic page plays over the flash, the rinse starts after it
          const comic = this.def ? this.transformComic(this.def) : null;
          if (comic) {
            if (this.robot) this.robot.model.root.scale.setScalar(this.robotScale);
            this.setStep('comic');
            comic.then(() => { this.ui.flash.style.opacity = '0'; this.setStep('rinse'); });
            return;
          }
        }
      }
      if (this.robot && this.active === 'robot') {
        // rise with a springy overshoot
        const r = Math.min(1, (k - 1.3) / 0.9);
        const e = 1 + 2.70158 * Math.pow(r - 1, 3) + 1.70158 * Math.pow(r - 1, 2); // ease-out-back
        this.robot.model.root.scale.setScalar(this.robotScale * (0.55 + 0.45 * e));
      }
      this.ui.flash.style.opacity = String(k < 1.0 ? Math.max(0, (k - 0.5) * 0.5) : k < 1.3 ? 0.25 + (k - 1.0) * 2.5 : Math.max(0, 1 - (k - 1.3) * 1.4));
      if (k > 2.4) {
        car.position.copy(this.carRest);
        if (this.robot) this.robot.model.root.scale.setScalar(this.robotScale);
        this.ui.flash.style.opacity = '0';
        this.setStep('rinse');
      }
    }

    // robot idles: a slow breath
    if (this.robot && this.active === 'robot' && this.step !== 'trans') {
      const rr = this.robot.model.root;
      rr.position.y = this.robotRestY + Math.sin(t * 1.6) * this.robot.model.height * 0.004;
    }

    if (this.step === 'final') {
      const k = t - this.stepT;
      u.uSweepOn.value = k < 2.3 ? 1 : 0;
      u.uSweep.value = -3 + ((k % 1.15) / 1.15) * 7;
      if (k > 2.6) { u.uSweepOn.value = 0; this.setStep('done'); }
    }

    // progress check a few times a second (GPU readback of a 128² summary)
    this.checkT += dt;
    if (this.checkT < 0.15 || this.auto) return;
    this.checkT = 0;
    if (this.step !== 'foam' && this.step !== 'rinse' && this.step !== 'polish') return;
    const st = this.mask.readStats();
    this.lastStats = st;
    const p = this.step === 'foam' ? st.foam : this.step === 'rinse' ? st.rinse : st.polish;
    const goal = GOAL[this.step];
    this.setProgress(p / goal);
    u.uHint.value = p >= goal * 0.5 ? 1 : 0;
    if (p >= goal && !this.painting) {
      u.uHint.value = 0;
      this.auto = { t0: t };
      this.ui.msg.textContent = this.step === 'foam' ? 'Отлично! Пена расходится по кузову…' : this.step === 'polish' ? 'Отлично! Доводим до блеска…' : 'Почти! Остатки пены стекают…';
    }
  }

  private robotScale = 1;
  private robotRestY = 0;
  /** where loadModel stood each model on the floor; the paint masks are baked for exactly this pose */
  private carRest = new THREE.Vector3();
  private robotRest = new THREE.Vector3();

  /** behind the flash: hide the car, show her covered in foam with the face free, retarget the camera */
  private swapToRobot() {
    const car = this.car!, rb = this.robot;
    if (!rb) return;
    car.model.root.visible = false;
    rb.model.root.visible = true;
    this.robotScale = rb.model.root.scale.x || 1;
    rb.model.root.position.copy(this.robotRest);
    this.robotRestY = this.robotRest.y;
    this.active = 'robot';
    rb.mask.reset();
    rb.mask.spreadFoam(1);
    if (rb.head) rb.mask.clearSphere(rb.head, rb.model.height * 0.16);
    this.orbit.target.copy(rb.target);
    this.orbit.dist = Math.max(this.orbit.dist, 4.6);
  }

  /** a random point on the washable body that the camera can see (for finale sparkles) */
  private randomVisiblePoint() {
    const mesh = this.model!.mesh, g = mesh.geometry, pos = g.attributes.position, ext = g.attributes.exterior;
    const cam = this.stage.camera.position, p = new THREE.Vector3();
    for (let k = 0; k < 6; k++) {
      const i = (Math.random() * pos.count) | 0;
      if (ext && ext.getX(i) < 0.5) continue;
      p.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      this.ray.set(cam, p.clone().sub(cam).normalize());
      const hit = this.ray.intersectObject(mesh, false)[0];
      if (hit && hit.distance > cam.distanceTo(p) - 0.03) return p.addScaledVector(hit.face ? hit.face.normal.clone().transformDirection(mesh.matrixWorld) : new THREE.Vector3(), 0.02);
    }
    return null;
  }

  dispose() { this.car?.mask.dispose(); this.robot?.mask.dispose(); }
}

/**
 * The face: among the vertices in the top quarter of the robot, the ones furthest towards the
 * player's side (+z, where she faces), averaged. Robots face +z after their rotY.
 */
function headPoint(model: LoadedModel) {
  const mesh = model.mesh, pos = mesh.geometry.attributes.position;
  mesh.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(mesh);
  const h = box.max.y - box.min.y, v = new THREE.Vector3();
  const top: THREE.Vector3[] = [];
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
    if (v.y > box.max.y - h * 0.25) top.push(v.clone());
  }
  if (!top.length) return box.getCenter(new THREE.Vector3());
  // the head is the topmost cluster: keep points near the highest x/z column, then take the front ones
  const peak = top.reduce((a, b) => (b.y > a.y ? b : a));
  const head = top.filter((p) => Math.hypot(p.x - peak.x, p.z - peak.z) < h * 0.18);
  head.sort((a, b) => b.z - a.z);
  const front = head.slice(0, Math.max(1, Math.floor(head.length * 0.2)));
  const c = front.reduce((a, b) => a.add(b), new THREE.Vector3()).divideScalar(front.length);
  c.y = Math.min(c.y, peak.y - h * 0.08);
  return c;
}
