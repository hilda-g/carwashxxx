import * as THREE from 'three';
import { computeBoundsTree, acceleratedRaycast } from 'three-mesh-bvh';
import type { Stage } from '../scene/Stage';
import type { OrbitCamera, PointerClaim } from '../scene/OrbitCamera';
import type { LoadedModel } from '../assets/loadModel';
import type { CarDef } from '../data/cars';
import { PaintMask, type BrushMode } from './PaintMask';
import { applyWashShader, makeWashUniforms } from './surfaceShader';
import { markExterior } from './exterior';
import { HoseFX } from './HoseFX';
import { ClothFX } from './ClothFX';
import { SpongeFX } from './SpongeFX';

THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;

type Step = 'foam' | 'trans' | 'rinse' | 'polish' | 'final' | 'done';
type Tool = BrushMode;

const STEPS: Record<Step, { tool: Tool | null; msg: string }> = {
  foam: { tool: 'sponge', msg: 'Возьмите губку и покройте всю машину пеной' },
  trans: { tool: null, msg: 'Ого! Машина что-то задумала…' },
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

export class WashGame implements PointerClaim {
  private mask: PaintMask;
  private uniforms = makeWashUniforms();
  private model: LoadedModel | null = null;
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

  constructor(private stage: Stage, private orbit: OrbitCamera, private canvas: HTMLCanvasElement, private ui: WashUI) {
    this.mask = new PaintMask(stage.renderer);
    this.uniforms.uMask.value = this.mask.texture;
    this.uniforms.uReach.value = this.mask.reachTexture;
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

  /** Attach a freshly loaded car: patch its material, bake the paint mask, start from dirty. */
  setCar(model: LoadedModel, def: CarDef) {
    this.model = model;
    this.def = def;
    const mesh = model.mesh;
    mesh.geometry.computeBoundsTree();
    mesh.updateMatrixWorld(true);
    const t0 = performance.now();
    markExterior(mesh, model.height);
    console.info(`[wash] exterior pass ${Math.round(performance.now() - t0)} ms`);
    applyWashShader(mesh.material as THREE.MeshStandardMaterial, this.uniforms);
    this.uniforms.uCarH.value = model.height;
    this.uniforms.uFoamH.value = model.height * 0.035;
    this.mask.bake(mesh, this.stage.scene, this.bakeViews(), this.orbit.target);
    this.restart();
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
      case 'trans':
        this.model.root.position.x = this.model.root.position.z = 0;
        this.ui.flash.style.opacity = '0';
        this.setStep('rinse'); break;
      case 'rinse': this.mask.dissolveFoam(1); this.setStep('polish'); break;
      case 'polish': this.mask.polishAll(1); this.setStep('final'); break;
      case 'final': this.uniforms.uSweepOn.value = 0; this.setStep('done'); break;
      case 'done': break;
    }
  }

  restart() {
    this.mask.reset();
    this.auto = null;
    this.tool = null;
    this.ui.done.classList.remove('show');
    this.setStep('foam');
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
    this.ui.done.classList.toggle('show', s === 'done');
    this.setProgress(s === 'final' || s === 'done' || s === 'trans' ? 1 : 0);
    this.updateTools();
  }

  private say(text?: string) {
    this.ui.say.textContent = text ?? '';
    this.ui.say.classList.toggle('show', !!text);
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
    u.uMask.value = this.mask.texture; // ping-pong: the current target changes every pass
    if (!this.model) return;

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

    // transformation placeholder: the car shakes, a flash, then the rinse (robot swap comes in stage 3)
    if (this.step === 'trans') {
      const k = t - this.stepT;
      const s = k < 1.3 ? k * 0.012 : 0;
      this.model.root.position.x = (Math.random() - 0.5) * s;
      this.model.root.position.z = (Math.random() - 0.5) * s;
      this.ui.flash.style.opacity = String(k < 1.1 ? Math.max(0, (k - 0.6) * 0.6) : k < 1.3 ? (k - 1.1) * 5 : Math.max(0, 1 - (k - 1.3) * 1.2));
      if (k > 2.2) { this.model.root.position.x = this.model.root.position.z = 0; this.ui.flash.style.opacity = '0'; this.setStep('rinse'); }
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

  dispose() { this.mask.dispose(); }
}
