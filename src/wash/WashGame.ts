import * as THREE from 'three';
import { computeBoundsTree, acceleratedRaycast } from 'three-mesh-bvh';
import type { Stage } from '../scene/Stage';
import { WashBay } from '../scene/WashBay';
import type { OrbitCamera, PointerClaim } from '../scene/OrbitCamera';
import type { LoadedModel } from '../assets/loadModel';
import type { CarDef, Pressure } from '../data/cars';
import { PaintMask, type BrushMode } from './PaintMask';
import { RobotLife } from './RobotLife';
import { FoamFX } from './FoamFX';
import { CarGlass } from './glass';
import { Tutorial } from '../ui/Tutorial';
import { addFoamNormals, addLampWeights, applyWashShader, makeWashUniforms, type WashUniforms } from './surfaceShader';
import { markExterior } from './exterior';
import { HoseFX } from './HoseFX';
import { SlapFX } from './SlapFX';
import { ClothFX } from './ClothFX';
import { SpongeFX } from './SpongeFX';
import { DripFX } from './DripFX';
import { SteamFX } from './SteamFX';
import { HeroLights } from './HeroLights';
import { Reactions, type ReactionOut } from './Reactions';
import { HeartFX } from './HeartFX';
import { WheelFX } from './WheelFX';
import { FireTrailFX } from './FireTrailFX';
import { audio, IGNITE, type EngineSound } from '../audio/Audio';
import { t as tx, tr, type Key, type L } from '../i18n';
import { Lift, LIFT_EYE } from '../scene/Lift';

THREE.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree;
THREE.Mesh.prototype.raycast = acceleratedRaycast;

/** a plain V8 for robots without their own engine sound */
const DEFAULT_ENGINE: EngineSound = { cyl: 8, idle: 700, rev: 4500, rough: 0.4, drive: 2 };
const IGNITE_LINE = { ru: 'Ох… ты меня завёл.', en: 'Oh… you got me going.' };

type Step = 'arrive' | 'foam' | 'trans' | 'comic' | 'rinse' | 'polish' | 'final' | 'done';
type Tool = BrushMode;

const STEPS: Record<Step, { tool: Tool | null; msg: Key }> = {
  arrive: { tool: null, msg: 'step.arrive' },
  foam: { tool: 'sponge', msg: 'step.foam' },
  trans: { tool: null, msg: 'step.trans' },
  comic: { tool: null, msg: 'step.trans' },
  rinse: { tool: 'hose', msg: 'step.rinse' },
  polish: { tool: 'cloth', msg: 'step.polish' },
  final: { tool: null, msg: 'step.final' },
  done: { tool: null, msg: 'step.done' },
};
/** share of the reachable surface needed to finish a step; the rest is done automatically */
const GOAL = { foam: 0.55, rinse: 0.8, polish: 0.8 };
/** the camera's distance from the robot after the transformation: two wheel notches in from the far end of the zoom (8 m) */
const FAR = 8 * Math.exp(-0.2);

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
  /** the slap glove (rinse and cloth steps) */
  hand?: HTMLButtonElement;
  /** the line over the tool switch ("switch any time" / "glove on, back to the hose") */
  toolHint?: HTMLElement;
  /** lift controls (▲/▼ buttons with data-dir, level dots) */
  lift: HTMLElement;
  /** "can't reach" hint */
  reach: HTMLElement;
  /** short notes (secret found) */
  toast: HTMLElement;
  /** hose pressure selector (buttons with data-p="1|2|3") */
  pressure: HTMLElement;
  /** her hose wishes during the rinse (a <p> for the text, .cnt for the count) */
  wish: HTMLElement;
}

/**
 * How far the player reaches on the lift while washing a giant: up/down from the eye and straight-line
 * distance. Hand tools need the lift at the right level; the hose throws farther.
 */
// band = how far above/below eye level a tool reaches, as a share of her height (Impy 3.6 m: sponge ±0.72 m,
// hose ±0.9 m). From the floor that is up to her waist; shoulders need the middle stop, the face the top one.
const REACH = { band: { sponge: 0.2, cloth: 0.2, hose: 0.25 }, dist: { sponge: 99, cloth: 99, hose: 99 } }; // distance never blocks
/**
 * Hose pressure 1 soft · 2 medium · 3 strong: how fast it rinses, how wide the spot is, how far it throws.
 * Medium is the old hose; soft is a wide gentle fan, strong a tight hard jet.
 */
// pressure = how hard it strips foam (rate) and how wide the jet is (spot); the hose reaches her from anywhere
const PRESSURE = { rate: [0.6, 1, 1.5], spot: [0.82, 1, 1.25], dist: [99, 99, 99] };
/** movement keys by physical position (works on any layout, e.g. ЦФЫВ on a Russian keyboard) */
// W/S lift, ←/→ round her (A/D pick the tool: A the step's tool, D the glove)
const MOVE_KEYS = new Set(['KeyW', 'KeyS', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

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
  /** idle head/body motion and blinking of the robot (robots with `life` data) */
  private life: RobotLife | null = null;
  private active: 'car' | 'robot' = 'car';
  /** a car is attached (its drive-in can be replayed) */
  get loaded() { return !!this.car; }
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
  private slapFx: SlapFX;
  /** the glove is in hand instead of the step's tool (rinse and cloth steps): a click slaps, nothing is washed */
  private slapMode = false;
  private sponge: SpongeFX;
  private sparkleT = 0;
  /** last point/normal under the pointer on the car, for aiming the hose */
  private aimPoint: THREE.Vector3 | null = null;
  private aimNormal = new THREE.Vector3(0, 1, 0);
  private time = 0;
  /** this arrival plays her recorded engine/brakes/shutdown (else the synthesised rumble) */
  private arriveFile = false;
  /** no arrival sound (the car drives in behind the title and the start comic) */
  arriveQuiet = false;
  /** called when the player presses "next car" on the done panel */
  onNext: () => void = () => {};
  /** a comic to show right after the transformation (behind the flash); null = none */
  transformComic: (def: CarDef) => Promise<void> | null = () => null;
  /** the wash is complete; return true if a screen was shown instead of the done panel */
  finished: (def: CarDef, result: { seconds: number; hearts: number; ignited: boolean; secrets: number; secretsTotal: number; wishes: number; wishesTotal: number }) => boolean = () => false;
  private washStart = 0;
  private lift: Lift;
  private drips: DripFX;
  /** foam clumps falling off the robot and patches of it on the floor */
  private foam: FoamFX;
  private foamAcc = 0;
  private slideAcc = 0;
  /** UV of the body spot under the tool (to ask the mask whether there is foam there) */
  private aimUv: THREE.Vector2 | null = null;
  /** the car's tinted windows (if it has them): soaped by the sponge like the body */
  private glass: CarGlass | null = null;
  /** points on the glass the sponge covered this frame; whether the pointer is on the glass */
  private pendingGlass: THREE.Vector3[] = [];
  private onGlass = false;
  /** first-time tutorial for the robot part (the hose, the lift, her wishes) */
  private tut: Tutorial;
  private wheels: WheelFX;
  private fire: FireTrailFX;
  private pitch = 0;
  private pitchV = 0;
  private steam: SteamFX;
  private hero: HeroLights;
  private reactions = new Reactions();
  private heartFx: HeartFX;
  private sayUntil = 0;
  private toastUntil = 0;
  private zoneMarks?: THREE.Group;
  private blob: THREE.Mesh;
  private blobRef = { c: new THREE.Vector3(), rest: new THREE.Vector3() };
  private reachT = -9;
  private landed = false;
  private outOfReach = false;
  private msgKey: Key = 'step.foam';
  private line: L | undefined;
  /** hose pressure */
  private pressure: Pressure = 2;
  /** movement keys held right now (KeyboardEvent.code) */
  private keys = new Set<string>();
  /** when she says her wish aloud after the rinse line (game time; 0 = not pending) */
  private wishSayAt = 0;
  private liftUIKey = '';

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
    this.slapFx = new SlapFX(stage.scene);
    this.sponge = new SpongeFX(stage.scene);
    this.lift = new Lift(stage.scene);
    this.drips = new DripFX(stage.scene);
    this.foam = new FoamFX(stage.scene);
    this.tut = new Tutorial(document.body); // over the whole screen: it also points at the tool bar and the progress bar
    // her wish card and the wish line come with the tutorial's last step (or right away if it is skipped)
    this.tut.onStep = () => {
      this.updateWishUI();
      const k = this.tut.sayKey;
      if (k) { this.say(tx(k)); this.sayUntil = this.time + 3.5; }
      if (this.tut.wishStep) this.sayWishSoon(k ? 3.2 : 0.6); // her comment first, then the wish
    };
    this.tut.onEnd = () => { this.updateWishUI(); this.sayWishSoon(); };
    this.wheels = new WheelFX(stage.scene, stage.camera);
    this.fire = new FireTrailFX(stage.scene);
    this.steam = new SteamFX(stage.scene);
    this.hero = new HeroLights(stage.scene);
    this.heartFx = new HeartFX(stage.scene);
    this.drips.onSplash = () => audio.plink();
    this.lift.onArrive = () => { this.orbit.shake(0.012); audio.clunk(); };
    // soft contact shadow under the subject (the bay has no real shadow maps)
    const sc = document.createElement('canvas'); sc.width = sc.height = 128;
    const sg = sc.getContext('2d')!, gr = sg.createRadialGradient(64, 64, 0, 64, 64, 64);
    gr.addColorStop(0, 'rgba(0,0,0,0.85)'); gr.addColorStop(0.55, 'rgba(0,0,0,0.45)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
    sg.fillStyle = gr; sg.fillRect(0, 0, 128, 128);
    this.blob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, depthWrite: false, opacity: 0.75 }));
    this.blob.rotation.x = -Math.PI / 2;
    this.blob.position.y = 0.006;
    this.blob.renderOrder = 2;
    this.blob.visible = false;
    stage.scene.add(this.blob);
    for (const b of ui.lift.querySelectorAll<HTMLButtonElement>('[data-dir]')) {
      b.addEventListener('click', () => { audio.click(); this.liftGo(Number(b.dataset.dir)); });
    }

    for (const [k, b] of Object.entries(ui.tools) as [Tool, HTMLButtonElement][]) {
      b.addEventListener('click', () => { if (!b.disabled) { audio.click(); this.tool = k; this.slapMode = false; this.updateTools(); } });
    }
    ui.hand?.addEventListener('click', () => { if (!ui.hand!.disabled) { audio.click(); this.slapMode = true; this.updateTools(); } });
    for (const b of ui.pressure.querySelectorAll<HTMLButtonElement>('[data-p]')) {
      b.addEventListener('click', () => this.setPressure(Number(b.dataset.p) as Pressure));
    }
    // W/S (↑/↓) hold to raise/lower the lift, ←/→ hold to walk/drive round her; A/D tool; Q/E hose pressure
    addEventListener('keydown', (e) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.ctrlKey || e.metaKey || e.altKey) return;
      // A (or 1): the step's tool · D (or 2): the glove (hose and cloth steps) · F flips between them
      const stageTool = STEPS[this.step].tool;
      if ((e.code === 'KeyA' || e.code === 'Digit1' || e.code === 'Numpad1') && stageTool) { this.tool = stageTool; this.slapMode = false; this.updateTools(); }
      if ((e.code === 'KeyD' || e.code === 'Digit2' || e.code === 'Numpad2') && ui.hand && !ui.hand.disabled) { this.slapMode = true; this.updateTools(); }
      if (e.code === 'KeyF' && ui.hand && !ui.hand.disabled) { this.slapMode = !this.slapMode; this.updateTools(); }
      if (MOVE_KEYS.has(e.code)) { e.preventDefault(); this.keys.add(e.code); }
      if (e.repeat) return;
      if (e.code === 'PageUp') { e.preventDefault(); this.liftGo(1); }
      if (e.code === 'PageDown') { e.preventDefault(); this.liftGo(-1); }
      if (e.code === 'KeyQ') this.setPressure(Math.max(1, this.pressure - 1) as Pressure);
      if (e.code === 'KeyE') this.setPressure(Math.min(3, this.pressure + 1) as Pressure);
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.keys.clear());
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
    this.life = null;
    this.def = def;
    audio.prepareArrival(def.id);
    const make = (model: LoadedModel, cabin: boolean): Subject => {
      const mesh = model.mesh;
      addFoamNormals(mesh.geometry);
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
      uniforms.uFoamH.value = Math.min(model.height * 0.035, 0.04);
      // paint with a lacquer layer on top (clearcoat), driven by the wash state in the shader
      const std = mesh.material as THREE.MeshStandardMaterial;
      const phys = new THREE.MeshPhysicalMaterial();
      THREE.MeshStandardMaterial.prototype.copy.call(phys, std);
      (phys as unknown as { defines: Record<string, string> }).defines = { STANDARD: '', PHYSICAL: '' }; // Standard.copy overwrote them
      phys.clearcoat = 1;
      phys.clearcoatRoughness = 0.12;
      mesh.material = phys;
      std.dispose();
      applyWashShader(phys, uniforms);
      return { model, mask, uniforms, target: new THREE.Vector3(0, model.height * 0.47, 0) };
    };
    // bake each subject alone in the scene, from its own orbit target
    const bake = (sub: Subject, other?: LoadedModel, human = false) => {
      if (other) other.root.visible = false;
      sub.model.root.visible = true;
      this.orbit.target.copy(sub.target);
      sub.mask.bake(sub.model.mesh, this.stage.scene, this.bakeViews(human), sub.target);
    };
    this.carRest.copy(carModel.root.position);
    if (robotModel) { this.robotRest.copy(robotModel.root.position); this.robotScale = robotModel.root.scale.x; }
    this.car = make(carModel, true);
    this.wheels.setup(def.wheels);
    this.robot = robotModel ? make(robotModel, false) : null;
    this.unignite();
    if (this.robot && def.robot?.lamps) addLampWeights(this.robot.model.mesh.geometry, def.robot.lamps, def.robot.lampR ?? 0.05);
    if (this.robot) {
      const c = new THREE.Color(def.robot?.lampColor ?? '#000');
      this.robot.uniforms.uLampTint.value.set(c.r, c.g, c.b, def.robot?.lampColor ? def.robot.lampGain ?? 6 : 0);
      const z = new THREE.Color(def.robot?.zap ?? '#000');
      this.robot.uniforms.uZap.value.set(z.r, z.g, z.b, def.robot?.zap ? 6 : 0);
    }
    if (this.robot) {
      this.lift.fit(this.robot.model.height);
      bake(this.robot, carModel, true);
      this.robot.head = def.robot?.face ? meshPoint(this.robot.model, def.robot.face)
        : def.life?.eyes?.length ? eyesPoint(this.robot.model, def.life) : headPoint(this.robot.model);
    }
    bake(this.car, robotModel);
    // tinted windows (added after the bake: the glass is not washed)
    const old = carModel.mesh.getObjectByName('glass'); if (old) carModel.mesh.remove(old);
    this.glass = def.glass ? CarGlass.make(carModel.mesh, def.glass) : null;
    this.restart(true);
    // drip points on the robot at rest (restart put her back to full size at her spot)
    if (this.robot) {
      this.drips.setSubject(this.robot.model.mesh, this.robot.model.height);
      this.reactions.setup(def.zones, this.robot.model.height, new THREE.Vector3(0, 0, 0), this.robot.head ?? null, def.tooMuch, def.wishes, def.slap);
    } else this.reactions.setup(undefined, 1, new THREE.Vector3(), null);
    // last: everything above was measured on the rest pose
    if (this.robot && def.life) this.life = new RobotLife(this.robot.model.mesh, def.life);
    this.warmRobot();
  }

  /**
   * Compile her shaders now, while the car is still on, so the transformation frame doesn't stall on them
   * (her material differs from the car's, and on Windows/ANGLE a physical shader takes a second or more).
   * compileAsync builds the programs off the main thread; then one hidden frame (drawn and overdrawn in the
   * same task, so never shown) catches the rest: the depth and DOF variants for her geometry.
   */
  private async warmRobot() {
    const rb = this.robot, st = this.stage;
    if (!rb) return;
    const root = rb.model.root, was = root.visible;
    root.visible = true;
    const done = st.renderer.compileAsync(st.scene, st.camera).catch(() => undefined);
    root.visible = was;
    await done;
    if (this.robot !== rb || this.active !== 'car') return;
    const dof = st.dofFocus;
    root.visible = true;
    st.dofFocus = dof || 6;
    st.render(0);
    root.visible = was; st.dofFocus = dof;
    st.render(0);
  }

  /** camera positions the player can reach, for the visibility bake */
  private bakeViews(human = false) {
    const out: THREE.Vector3[] = [], t = this.orbit.target;
    if (human) {
      // standing on the lift: every level, near and far, all the way round
      for (let i = 0; i < 24; i++) for (const lv of this.lift.levels) for (const r of [2.2, 3.6]) {
        const yaw = (i / 24) * Math.PI * 2, side = Math.abs(Math.sin(yaw));
        const d = Math.min(r, side > 1e-3 ? (this.orbit.maxX - Math.abs(t.x)) / side : r);
        out.push(new THREE.Vector3(t.x + Math.sin(yaw) * d, lv + LIFT_EYE, t.z + Math.cos(yaw) * d));
      }
      return out;
    }
    for (let i = 0; i < 24; i++) for (const pitch of [0.04, 0.2, 0.42]) for (const dist of [3, 5]) {
      const yaw = (i / 24) * Math.PI * 2, c = Math.cos(pitch);
      const side = Math.abs(Math.sin(yaw)) * c;
      const d = Math.min(dist, side > 1e-3 ? (this.orbit.maxX - Math.abs(t.x)) / side : dist);
      out.push(new THREE.Vector3(t.x + Math.sin(yaw) * c * d, t.y + Math.sin(pitch) * d, t.z + Math.cos(yaw) * c * d));
    }
    return out;
  }

  /** Cheat: finish the current step at once (triple-click on the step header). */
  /** the zone editor's handle (dev only): what it needs to see and change her character live */
  editorHooks() {
    const r = this.robot && this.active === 'robot' ? this.robot : null;
    return {
      def: this.def,
      robot: r ? { mesh: r.model.mesh, height: r.model.height, head: r.head ?? null } : null,
      scene: this.stage.scene,
      camera: this.stage.camera,
      canvas: this.canvas,
      reapply: () => {
        const d = this.def, rb = this.robot;
        if (!d || !rb) return;
        this.reactions.setup(d.zones, rb.model.height, new THREE.Vector3(0, 0, 0), rb.head ?? null, d.tooMuch, d.wishes, d.slap);
        this.updateWishUI();
      },
      toRobot: () => {
        let n = 0;
        const go = () => { if (this.active === 'robot' || n++ > 12) return; this.skipStep(); setTimeout(go, 400); };
        go();
      },
    };
  }

  skipStep() {
    if (!this.model) return;
    this.auto = null;
    this.painting = false;
    switch (this.step) {
      case 'foam': this.mask.spreadFoam(1); this.glass?.fill(1); this.setStep('trans'); break;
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
    this.unignite();
    this.active = 'car';
    this.car?.mask.reset();
    this.robot?.mask.reset();
    this.glass?.clear();
    if (this.car) { this.car.model.root.visible = true; this.car.model.root.position.copy(this.carRest); this.car.model.root.rotation.x = this.pitch = this.pitchV = 0; this.orbit.target.copy(this.car.target); }
    if (this.robot) { this.robot.model.root.visible = false; this.robot.model.root.position.copy(this.robotRest); this.robot.model.root.scale.setScalar(this.robotScale); }
    this.auto = null;
    this.tool = null;
    this.orbit.mode = 'orbit';
    this.lift.park();
    if (this.car) this.setBlob(this.car.model);
    this.drips.clear();
    this.foam.clear();
    this.steam.clear();
    this.reactions.reset();
    this.life?.reset();
    audio.stopLoops();
    this.ui.done.classList.remove('show');
    this.washStart = performance.now();
    this.stage.bay.setFrontDoor(0);
    this.setStep(arrive ? 'arrive' : 'foam');
  }

  private setStep(s: Step) {
    this.step = s;
    this.stepT = this.time;
    this.msgKey = STEPS[s].msg;
    this.ui.msg.textContent = tx(this.msgKey);
    const lines = this.def?.lines ?? {};
    this.line = s === 'foam' ? lines.start : s === 'rinse' ? lines.rinse : s === 'polish' ? lines.polish : s === 'done' ? lines.finish : undefined;
    this.say(this.line ? tr(this.line) : undefined);
    const lineKey = s === 'foam' ? 'start' : s === 'rinse' ? 'rinse' : s === 'polish' ? 'polish' : s === 'done' ? 'finish' : '';
    if (this.line && this.def) audio.say(this.def.id, lineKey);
    if (s === 'trans') audio.transformStart();
    // music through the wash: full while washing, softer under the transformation and the final shine, none on the comic
    audio.washMusic(s === 'foam' || s === 'rinse' || s === 'polish' ? 1 : s === 'trans' ? 0.35 : s === 'final' ? 0.6 : 0);
    if (s === 'final') audio.shine();
    if (s === 'done') audio.stopEngine(1.5);
    if (s === 'arrive') { audio.door(); this.arriveFile = this.arriveQuiet || (!!this.def && audio.arrival(this.def.id)); } else audio.stopArrival();
    // model wheels (Hammy, Monty) stay on the car until she transforms, so the wheels don't jump at the end of the drive-in
    const keepWheels = !!this.def?.wheels?.model && (s === 'foam' || s === 'trans') && this.active === 'car';
    if (s !== 'arrive' && !keepWheels) { this.wheels.hide(); if (this.car) this.car.uniforms.uWheelOn.value = 0; }
    if (s !== 'arrive') { audio.engine(0); if (this.fireOn) { this.fire.stop(); this.fireOn = false; } }
    this.uniforms.uHint.value = 0;
    this.uniforms.uHintMode.value = s === 'rinse' ? 1 : s === 'polish' ? 2 : 0;
    this.stage.bay.brushesOn = s === 'foam';
    this.orbit.auto = s === 'final' ? 0.6 : 0;
    this.tool = STEPS[s].tool; // the step's tool is in hand right away
    this.slapMode = false;
    let handled = false;
    if (s === 'done' && this.def) handled = this.finished(this.def, { seconds: (performance.now() - this.washStart) / 1000, hearts: this.reactions.hearts, ignited: this.ignitedAt > 0, secrets: this.reactions.secretsFound.size, secretsTotal: this.reactions.secretsTotal, wishes: this.reactions.wishesMet.size, wishesTotal: this.reactions.wishesTotal });
    // her wish comes a beat after the rinse line; the first time, the tutorial comes first and brings it
    this.wishSaid = false;
    if (this.tut.active && s !== (this.tut.which === 'car' ? 'foam' : 'rinse')) this.tut.end(); // its phase is over
    const teach = s === 'rinse' && this.active === 'robot' && !Tutorial.seen('robot');
    this.wishSayAt = s === 'rinse' && this.def?.wishes && !teach ? this.time + 4.5 : 0;
    if (teach) this.tut.begin('robot', this.probe());
    // the very first car: how the sponge works
    else if (s === 'foam' && this.active === 'car' && !Tutorial.seen('car')) this.tut.begin('car', this.probe());
    this.ui.done.classList.toggle('show', s === 'done' && !handled);
    this.setProgress(s === 'final' || s === 'done' || s === 'trans' ? 1 : 0);
    this.updateTools();
    this.updateLiftUI();
    this.updateWishUI();
  }

  // ---------- hose pressure and her wishes ----------
  private setPressure(p: Pressure) {
    if (p === this.pressure) return;
    this.pressure = p;
    audio.click();
    this.updateTools();
  }

  private pressureUsable() { return this.tool === 'hose' && this.step === 'rinse'; }

  private updatePressureUI(want = 0) {
    const el = this.ui.pressure;
    el.classList.toggle('show', this.pressureUsable());
    el.querySelectorAll<HTMLButtonElement>('[data-p]').forEach((b) => {
      const p = Number(b.dataset.p);
      b.classList.toggle('on', p === this.pressure);
      b.classList.toggle('want', p === want && p !== this.pressure);
    });
  }

  /** what the tutorial checks: has the player zoomed, turned, switched pressure, ridden the lift */
  private probe() { return { radius: this.orbit.radius, dist: this.orbit.dist, foam: this.lastStats.foam, yaw: this.orbit.yaw, pressure: this.pressure, liftLevel: this.lift.level }; }
  private wishSaid = false;
  /** settings: show the tutorial again — right away during the rinse, otherwise at the next one */
  replayTutorial() {
    Tutorial.forget();
    if (this.tut.active) return;
    if (this.step === 'rinse' && this.active === 'robot') { this.tut.begin('robot', this.probe()); this.updateWishUI(); }
    else if (this.step === 'foam' && this.active === 'car') this.tut.begin('car', this.probe());
  }
  private sayWishSoon(delay = 0.6) {
    if (this.wishSaid || this.step !== 'rinse' || !this.def?.wishes) return;
    this.wishSaid = true;
    this.wishSayAt = this.time + delay;
  }

  /** her wishes and secrets as compact quest rows: done ones ticked, the secret ones locked until found */
  private updateWishUI() {
    const el = this.ui.wish;
    const on = this.active === 'robot' && (this.step === 'rinse' || this.step === 'polish') && (!this.tut.active || this.tut.wishStep);
    const qs = this.reactions.quests();
    el.classList.toggle('show', on && qs.length > 0);
    const pw: Key[] = ['press.2', 'press.1', 'press.2', 'press.3'];
    el.replaceChildren(...qs.map((q) => {
      const row = document.createElement('div');
      row.className = 'q' + (q.done ? ' done' : '') + (q.secret ? ' secret' : '');
      const icon = document.createElement('i');
      const name = document.createElement('span');
      name.textContent = q.secret ? tx(q.done ? 'quest.secretFound' : 'quest.secret') : q.name ? tr(q.name) : tx(('zone.' + q.id) as Key);
      // the pressure only means something to the hose (rinse); in the polish step the row is just the spot
      if (!q.secret && this.step === 'rinse') { const m = document.createElement('em'); m.textContent = ' · ' + tx(pw[q.want]); name.appendChild(m); }
      const r = document.createElement('b'); r.textContent = '+2 ♥';
      row.append(icon, name, r);
      return row;
    }));
    this.updateHearts();
  }

  /** her name and a row of ten hearts: how much she likes you this wash */
  private updateHearts() {
    const box = this.canvas.parentElement!.querySelector<HTMLElement>('#heartsBox');
    if (!box) return;
    // TEMP CHEAT (testing): a double click on the hearts fills them all and starts her up
    if (!box.dataset.cheat) {
      box.dataset.cheat = '1';
      box.style.pointerEvents = 'auto';
      box.addEventListener('pointerdown', (e) => e.stopPropagation());
      box.addEventListener('dblclick', (e) => {
        e.stopPropagation();
        if (this.active !== 'robot') return;
        this.reactions.hearts = Math.max(10, this.reactions.hearts);
        this.updateHearts();
        if (!this.ignitedAt) this.ignite(this.time);
      });
    }
    const on = this.active === 'robot' && !!this.def && this.step !== 'trans';
    box.classList.toggle('show', on);
    if (!on || !this.def) return;
    box.querySelector('.nm')!.textContent = tr(this.def.name);
    const n = this.reactions.hearts, row = box.querySelector('.hearts')!;
    const key = `${n}`;
    if (row.getAttribute('data-n') === key) return;
    row.setAttribute('data-n', key);
    row.setAttribute('aria-label', `${Math.min(n, 10)} / 10`);
    row.replaceChildren(...Array.from({ length: 10 }, (_, i) => { const h = document.createElement('i'); if (i < n) h.className = 'on'; return h; }));
    if (n > 10) { const x = document.createElement('b'); x.textContent = `+${n - 10}`; row.appendChild(x); }
    box.classList.remove('beat'); void box.offsetWidth; if (n > 0) box.classList.add('beat');
  }

  /** she reacts to where the working tool rests on her */
  private touchReactions(dt: number, t: number) {
    this.heartFx.update(dt);
    if (this.sayUntil && t > this.sayUntil) { this.sayUntil = 0; this.say(); }
    if (this.toastUntil && t > this.toastUntil) { this.toastUntil = 0; this.ui.toast.classList.remove('show'); }
    const touching = this.active === 'robot' && this.painting && this.tool && this.lastHit && (this.step === 'rinse' || this.step === 'polish');
    const out = this.reactions.update(dt, t, touching ? this.lastHit : null, touching ? this.tool : null, this.pressure);
    if (out) this.showReaction(out, t);
  }

  /** her reaction on screen: the line, hearts flying, a blush or a shake, quests and the start-up */
  private showReaction(out: ReactionOut, t: number) {
    if (!this.robot || !this.def) return;
    this.say(out.line);
    this.sayUntil = t + 3;
    audio.say(this.def.id, out.voice);
    if (out.hearts !== 0) this.life?.reactTo(out.hearts > 0, t);
    if (out.hearts === 0) return; // a grumble (pressure too weak): no hearts either way
    audio.react(out.hearts > 0, out.tool);
    const H = this.robot.model.height, cam = this.stage.camera.position;
    this.heartFx.burst(out.at, cam, out.hearts > 0, out.hearts > 0 ? 4 + out.hearts * 2 : 2, H / 3.6);
    if (out.hearts > 0) {
      const u = this.robot.uniforms;
      u.uBlushPos.value.copy(out.at); u.uBlushR.value = H * 0.14; u.uBlushT.value = t;
    } else this.orbit.shake(0.008);
    if (out.secret || out.wish) {
      audio.secret();
      this.ui.toast.textContent = out.secret
        ? tx('react.secret', { n: this.reactions.secretsFound.size, m: this.reactions.secretsTotal })
        : tx('react.wish', { n: this.reactions.wishesMet.size, m: this.reactions.wishesTotal });
      this.ui.toast.classList.add('show');
      this.toastUntil = t + 2.5;
    }
    this.updateWishUI(); // a quest may be done, the hearts changed
    if (!this.ignitedAt && this.reactions.hearts >= 10) this.ignite(t);
  }

  // ---------- full heart scale: she starts up ----------
  /** when the key turned (0 = not this wash) and which rev blips have fired */
  private ignitedAt = 0;
  private revsDone = 0;
  private igniteSaid = false;
  /** after the start-up: the next lone blip, and when the current one ends */
  private nextBlip = 0;
  private blipUntil = 0;

  /** ten hearts: the engine starts, her lamps light up, she shudders and revs; it stays on until the end */
  private ignite(t: number) {
    if (!this.def) return;
    this.ignitedAt = t; this.revsDone = 0; this.igniteSaid = false;
    this.nextBlip = t + IGNITE.revs[IGNITE.revs.length - 1] + 9 + Math.random() * 6; this.blipUntil = 0;
    audio.ignite(this.def.engine ?? DEFAULT_ENGINE);
  }

  private unignite() {
    this.ignitedAt = 0;
    audio.stopEngine(0.3);
    if (this.robot) this.robot.uniforms.uLampOn.value = 0;
    if (this.life) this.life.shake = 0;
    this.canvas.parentElement?.querySelector('#heartsBox')?.classList.remove('fire', 'almost');
  }

  /** every frame while she runs: lamps, shudder, rev jolts, the fiery hearts */
  private igniteFrame(t: number) {
    const box = this.canvas.parentElement?.querySelector<HTMLElement>('#heartsBox');
    box?.classList.toggle('almost', !this.ignitedAt && this.reactions.hearts >= 8);
    if (!this.ignitedAt || !this.robot) return;
    const k = t - this.ignitedAt, C = IGNITE.catch;
    // the starter: tiny jolts; then she catches with a big one
    // a fine shudder only while the engine runs: the start-up, then each lone blip
    const lastRev = IGNITE.revs[IGNITE.revs.length - 1];
    const running = k < C ? 0.0006 * (Math.sin(k * 30) > 0 ? 1 : 0) : k < lastRev + 1.8 ? 0.0014 : t < this.blipUntil ? 0.001 : 0.0004; // a light hum of a running engine stays
    if (this.life) this.life.shake = running;
    while (this.revsDone < IGNITE.revs.length && k >= IGNITE.revs[this.revsDone]) {
      this.revsDone++; this.life?.rev(0.6);
    }
    if (k >= C && box && !box.classList.contains('fire')) {
      box.classList.add('fire'); this.life?.rev(0.9); this.life?.reactTo(true, t);
    }
    // now and then she blips the throttle on her own: a short roar, a jolt, a puff
    if (k > lastRev + 2 && t >= this.nextBlip && this.def && this.step !== 'done' && this.step !== 'final') {
      this.nextBlip = t + 12 + Math.random() * 10; this.blipUntil = t + 1.1;
      audio.blip(this.def.engine ?? DEFAULT_ENGINE);
      setTimeout(() => this.life?.rev(0.5), 280);
    }
    // lamps: fade up as she catches and stay on, steady (any flicker with the bloom reads as a strobe)
    this.robot.uniforms.uLampOn.value = THREE.MathUtils.smoothstep(k, C, C + 0.6);
    if (!this.igniteSaid && k > C + 0.5 && this.def) {
      this.igniteSaid = true;
      const line = this.def.lines.ignite ?? IGNITE_LINE;
      this.say(tr(line)); this.sayUntil = t + 4;
      audio.say(this.def.id, 'ignite');
    }
  }

  /** dev: show the touch zones as wire spheres */
  showZones(on = true) {
    if (this.zoneMarks) { this.stage.scene.remove(this.zoneMarks); this.zoneMarks = undefined; }
    if (!on) return;
    this.zoneMarks = new THREE.Group();
    for (const z of this.reactions.debugZones()) {
      const m = new THREE.Mesh(new THREE.SphereGeometry(z.r, 16, 10), new THREE.MeshBasicMaterial({ color: z.secret ? 0x44ffcc : 0xff3a8a, wireframe: true, depthTest: false }));
      m.position.copy(z.c); m.renderOrder = 30; this.zoneMarks.add(m);
    }
    this.stage.scene.add(this.zoneMarks);
  }

  /** language switched: rewrite the step text and the speech bubble in place */
  relocalize() {
    this.ui.msg.textContent = tx(this.msgKey);
    this.updateWishUI();
    if (this.ui.say.classList.contains('show') && this.line) this.ui.say.textContent = tr(this.line);
  }

  // ---------- lift ----------
  private liftGo(dir: number) {
    if (!this.liftUsable()) return;
    if (this.lift.go(dir)) this.orbit.shake(0.006);
    this.updateLiftUI();
  }

  private liftUsable() { return this.active === 'robot' && (this.step === 'rinse' || this.step === 'polish'); }

  private updateLiftUI() {
    const el = this.ui.lift, L = this.lift;
    const key = `${this.liftUsable()}|${L.level}|${L.atTop}|${L.atBottom}`;
    if (key === this.liftUIKey) return;
    this.liftUIKey = key;
    el.classList.toggle('show', this.liftUsable());
    el.querySelectorAll('.dot').forEach((d, i) => d.classList.toggle('on', i === L.level));
    this.liftGauge();
    el.querySelector<HTMLButtonElement>('[data-dir="1"]')!.disabled = L.atTop;
    el.querySelector<HTMLButtonElement>('[data-dir="-1"]')!.disabled = L.atBottom;
  }

  /** the lift column's gauge: deck height as a filled track, a knob and a readout */
  private liftGaugeH = -1;
  private liftGauge() {
    const L = this.lift, h = L.eye - LIFT_EYE;
    if (Math.abs(h - this.liftGaugeH) < 0.005) return;
    this.liftGaugeH = h;
    const k = Math.max(0, Math.min(1, (h - L.bottom) / Math.max(0.01, L.top - L.bottom)));
    const el = this.ui.lift;
    el.style.setProperty('--k', String(k));
    const t = el.querySelector('.h'); if (t) t.textContent = `${h.toFixed(1)} м`;
  }

  /** held keys: the lift (only while it is in use) and walking round the subject (while washing) */
  private applyKeys() {
    const k = this.keys, has = (a: string, b: string) => k.has(a) || k.has(b);
    this.lift.hold = this.liftUsable() ? (has('KeyW', 'ArrowUp') ? 1 : 0) - (has('KeyS', 'ArrowDown') ? 1 : 0) : 0;
    const washing = this.step === 'foam' || this.step === 'rinse' || this.step === 'polish';
    this.orbit.spin = washing ? (has('ArrowRight', 'ArrowRight') ? 1 : 0) - (has('ArrowLeft', 'ArrowLeft') ? 1 : 0) : 0;
  }

  /** 0 = reachable; 1 too high, -1 too low (move the lift), 2 too far (step closer) */
  private reachOf(p: THREE.Vector3) {
    const tool = this.tool;
    if (this.active !== 'robot' || !tool) return 0;
    const dy = p.y - this.orbit.eyeY, band = REACH.band[tool] * (this.robot?.model.height ?? 3.6);
    if (dy > band) return 1;
    if (dy < -band) return -1;
    const dist = tool === 'hose' ? PRESSURE.dist[this.pressure - 1] : REACH.dist[tool];
    if (this.stage.camera.position.distanceTo(p) > dist) return 2;
    return 0;
  }

  private reachHint(r: number) {
    if (!r) return;
    const el = this.ui.reach;
    el.textContent = tx(r === 1 ? 'reach.up' : r === -1 ? 'reach.down' : 'reach.far');
    el.classList.add('show');
    this.ui.lift.dataset.want = r === 1 ? 'up' : r === -1 ? 'down' : '';
    this.reachT = this.time;
  }

  /** contact shadow sized to the model's footprint */
  private setBlob(model: LoadedModel) {
    const box = new THREE.Box3().setFromObject(model.root), size = box.getSize(new THREE.Vector3());
    this.blobRef.c.copy(box.getCenter(new THREE.Vector3()));
    this.blobRef.rest.copy(model.root.position);
    this.blob.scale.set(size.x * 1.25, size.z * 1.25, 1);
    this.blob.userData.model = model;
    this.blob.userData.scale0 = model.root.scale.x;
    this.blob.visible = true;
  }

  /** after the camera has moved this frame: the lift follows the player, the shadow follows the subject */
  lateUpdate() {
    if (this.orbit.mode === 'human') { const c = this.stage.camera.position; this.lift.place(c.x, c.z); }
    // framing lights follow the camera; background blur when standing next to the giant
    const sub = this.subject, cam = this.stage.camera.position;
    if (sub) {
      const robot = this.active === 'robot' && this.robot ? this.robot : null;
      this.hero.update(1 / 60, cam, sub.target, sub.model.height, robot?.head ?? null, this.step === 'arrive' ? 0 : 1);
    }
    // focus at her far side: she stays sharp, the bay behind her softens
    this.stage.dofFocus = this.orbit.mode === 'human' && sub ? Math.hypot(cam.x - sub.target.x, cam.z - sub.target.z) + sub.model.height * 0.4 : 0;
    if (sub) {
      const fd = this.stage.foamDepth, u = sub.uniforms;
      fd.uMask.value = u.uMask.value; fd.uFoamH.value = u.uFoamH.value; fd.uTime.value = u.uTime.value;
    }
    const m = this.blob.userData.model as LoadedModel | undefined;
    if (m) {
      const s = m.root.scale.x / (this.blob.userData.scale0 ?? m.root.scale.x);
      this.blob.position.x = this.blobRef.c.x + m.root.position.x - this.blobRef.rest.x;
      this.blob.position.z = this.blobRef.c.z + m.root.position.z - this.blobRef.rest.z;
      (this.blob.material as THREE.MeshBasicMaterial).opacity = 0.75 * Math.min(1, s);
    }
  }

  private say(text?: string) {
    const el = this.ui.say;
    el.textContent = text ?? '';
    el.classList.toggle('show', !!text);
    if (text) { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); this.placeSay(); }
  }

  /**
   * Keep the bubble beside the character's face, never over it: the face's size on screen is measured
   * (it is huge up close to a giant), the bubble goes to the side that has room, its bottom level with
   * the upper half of the face so the tail points at her.
   */
  private placeSay() {
    const el = this.ui.say, sub = this.subject;
    if (!sub || !el.classList.contains('show')) return;
    const cam = this.stage.camera, Hm = sub.model.height;
    const head = sub.head ? sub.head.clone() : sub.target.clone().setY(Hm * 0.85);
    // face radius on screen: project a point one head-radius to the camera's right
    const side = new THREE.Vector3().setFromMatrixColumn(cam.matrixWorld, 0).multiplyScalar(Hm * 0.1);
    const a = head.clone().project(cam), b = head.clone().add(side).project(cam);
    const W = this.canvas.clientWidth, H = this.canvas.clientHeight;
    const ax = (a.x * 0.5 + 0.5) * W, ay = (-a.y * 0.5 + 0.5) * H;
    const r = Math.min(W * 0.4, Math.max(24, Math.abs(b.x - a.x) * 0.5 * W));
    // clear of the whole face, nose and cheek included
    const bw = el.offsetWidth, bh = el.offsetHeight, gap = r * 2.2 + 18;
    const roomR = W - 8 - (ax + gap), roomL = ax - gap - 8;
    const right = roomR >= bw || (roomL < bw && roomR >= roomL);
    el.classList.toggle('right', right);
    el.classList.toggle('left', !right);
    let x = right ? ax + gap : ax - gap - bw;
    let y = ay - r * 0.25 - bh;
    x = Math.max(8, Math.min(W - bw - 8, x));
    y = Math.max(8, Math.min(H - bh - 40, y));
    el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`;
    el.style.transformOrigin = right ? 'bottom left' : 'bottom right';
  }

  /** the glove is offered while she stands there wet: the hose and the cloth steps */
  private slapAllowed() { return this.active === 'robot' && (this.step === 'rinse' || this.step === 'polish'); }

  /** the glove lands: the slap sound, she gives a little jolt that ripples through her */
  private slapAt(at: THREE.Vector3) {
    const p = at.clone();
    this.slapFx.strike(() => {
      audio.slap();
      this.life?.rev(0.45);
      this.orbit.shake(0.004);
      const out = this.active === 'robot' ? this.reactions.slap(p, this.time, this.ignitedAt > 0) : null;
      if (out) this.showReaction(out, this.time);
      if (out?.knock) this.knockBack();
    });
  }

  /** BAM: she shoves the player away — a hard shake, a red flash, the camera thrown back, the glove dropped */
  private knockBack() {
    audio.land();
    this.orbit.shake(0.08);
    this.orbit.radius = Math.min(8, this.orbit.radius + 2.2);
    const f = this.ui.flash;
    f.style.background = '#ff1f2f'; f.style.opacity = '0.45';
    setTimeout(() => { f.style.opacity = '0'; setTimeout(() => { f.style.background = ''; }, 400); }, 140);
    this.life?.reactTo(false, this.time);
    this.slapMode = false; this.updateTools();
  }

  private updateTools() {
    const want = STEPS[this.step].tool;
    const slapOk = this.slapAllowed();
    if (!slapOk) this.slapMode = false;
    // what can be pressed: the step's tool and, on the hose and cloth steps, the glove; tools still to come
    // are shown locked (no key, a padlock), tools already used are gone
    const order: Tool[] = ['sponge', 'hose', 'cloth'], s = this.step;
    const cur = s === 'arrive' || s === 'foam' ? 0 : s === 'trans' || s === 'comic' || s === 'rinse' ? 1 : s === 'polish' ? 2 : 3;
    for (const [k, b] of Object.entries(this.ui.tools) as [Tool, HTMLButtonElement][]) {
      const i = order.indexOf(k), locked = i > cur || (i === cur && k !== want);
      b.disabled = k !== want;
      b.classList.toggle('locked', locked);
      b.classList.toggle('off', i < cur);
      b.classList.toggle('on', k === this.tool && !this.slapMode);
      b.classList.toggle('want', false);
    }
    if (this.ui.hand) {
      const h = this.ui.hand;
      h.disabled = !slapOk;
      h.classList.toggle('locked', !slapOk && cur === 1);   // waiting for the hose (transformation)
      h.classList.toggle('off', !slapOk && cur !== 1);      // not offered on the sponge, gone after the wash
      h.classList.toggle('on', this.slapMode);
    }
    const hint = this.ui.toolHint;
    if (hint) {
      hint.innerHTML = ''; // no hint line: the two buttons (A / D) say it all
      hint.classList.toggle('back', this.slapMode);
    }
    this.ui.pressure.classList.toggle('dim', this.slapMode);
    this.canvas.style.cursor = this.tool ? 'none' : 'grab';
    this.updatePressureUI();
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
    if (this.life && this.active === 'robot') this.life.sync();
    const hit = this.ray.intersectObject(this.model.mesh, false)[0] ?? null;
    // the car's windows: the glass counts when it is nearer than the body behind it (the cabin through the opening)
    this.onGlass = false;
    if (this.glass && this.active === 'car') {
      const g = this.ray.intersectObject(this.glass.mesh, false)[0];
      if (g && (!hit || g.distance < hit.distance - 0.01)) { this.onGlass = true; return g; }
    }
    return hit;
  }

  /** where a hit lands on the paint mask: the same spot of the rest pose (she moves, the mask is baked still) */
  private paintAt(hit: THREE.Intersection) {
    return this.life && this.active === 'robot' ? this.life.restPoint(hit) : hit.point.clone();
  }

  private radius(hit: THREE.Vector3, tool: Tool) {
    const cam = this.stage.camera;
    const progress = tool === 'hose' ? this.lastStats.rinse : tool === 'cloth' ? this.lastStats.polish : this.lastStats.foam;
    const boost = tool === 'hose' ? (progress > 0.6 ? 1.5 : 1.15) : tool === 'cloth' ? (progress > 0.6 ? 1.35 : 1) : 1.1;
    const spot = tool === 'hose' ? PRESSURE.spot[this.pressure - 1] : tool === 'sponge' ? this.def?.soap?.sponge ?? 1 : 1;
    return BRUSH[tool] * 2 * cam.position.distanceTo(hit) * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * boost * spot;
  }

  down(e: PointerEvent) {
    if (e.altKey && location.search.includes('dev') && this.active === 'robot' && this.robot) {
      const hit = this.pick(e);
      if (hit) {
        const H = this.robot.model.height, p = this.paintAt(hit);
        const s = `[${(p.x / H).toFixed(2)}, ${(p.y / H).toFixed(2)}, ${(p.z / H).toFixed(2)}]`;
        console.info('[zone] at:', s);
        this.ui.toast.textContent = `at: ${s}`; this.ui.toast.classList.add('show'); this.toastUntil = this.time + 4;
      }
      return true;
    }
    const want = STEPS[this.step].tool;
    if (!want) return false;
    if (this.slapMode) {
      const hit = this.pick(e);
      this.placeCursor(hit, e);
      if (hit) this.slapAt(hit.point);
      return true; // the pointer is ours (no camera drag), but nothing gets washed
    }
    if (this.tool !== want) { this.tool = want; this.updateTools(); }
    this.painting = true;
    this.say();
    const hit = this.pick(e);
    this.placeCursor(hit, e);
    if (!hit) { this.lastHit = null; return true; }
    const r = this.reachOf(hit.point);
    this.reachHint(r);
    const pp = this.paintAt(hit);
    this.lastHit = r ? null : pp;
    if (!r) { this.pending.push(pp.clone()); if (this.onGlass) this.pendingGlass.push(pp.clone()); }
    return true;
  }

  move(e: PointerEvent) {
    const hit = this.pick(e);
    this.placeCursor(hit, e);
    if (!this.painting || !hit) { this.lastHit = null; return; }
    const p = this.paintAt(hit);
    const r = this.reachOf(p);
    if (r) { this.reachHint(r); this.lastHit = null; return; }
    if (this.lastHit) {
      const d = this.lastHit.distanceTo(p);
      const r = this.radius(p, this.tool!);
      this.moved += d;
      const n = Math.min(15, Math.ceil(d / (r / 3)));
      for (let k = 1; k <= n; k++) { const q = this.lastHit.clone().lerp(p, k / n); this.pending.push(q); if (this.onGlass) this.pendingGlass.push(q.clone()); }
    } else { this.pending.push(p.clone()); if (this.onGlass) this.pendingGlass.push(p.clone()); }
    this.lastHit = p.clone();
  }

  up() { this.painting = false; this.lastHit = null; }

  hover(e: PointerEvent) { if (this.tool) this.placeCursor(this.pick(e), e); }

  /**
   * Where the tool is. On the body: the hit. Off the body: the hose hits the floor / walls; sponge and
   * cloth hang in the air under the pointer. Out of reach: the tool is see-through and the jet falls short.
   */
  private placeCursor(hit: THREE.Intersection | null, e?: PointerEvent) {
    const t = this.tool;
    const cam = this.stage.camera.position;
    this.outOfReach = false;
    this.aimUv = hit?.uv ? hit.uv.clone() : null;
    if (hit?.face) {
      this.aimNormal.copy(hit.face.normal).transformDirection(this.model!.mesh.matrixWorld);
      const r = this.slapMode ? 0 : this.reachOf(hit.point); // a slap lands anywhere
      if (r) {
        this.reachHint(r);
        this.outOfReach = true;
        if (t === 'hose') {
          // the water arcs down and lands short of the spot
          this.aimPoint = hit.point.clone().lerp(cam, 0.4);
          this.aimPoint.y = Math.max(0.02, Math.min(this.aimPoint.y, hit.point.y) - 0.9);
          this.aimNormal.set(0, 1, 0);
        } else this.aimPoint = hit.point.clone();
      } else this.aimPoint = hit.point.clone();
    } else if (e) {
      const r = this.canvas.getBoundingClientRect();
      this.ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
      this.ray.setFromCamera(this.ndc, this.stage.camera);
      const dir = this.ray.ray.direction;
      if (t === 'hose') {
        // the bay: floor, ceiling, side walls (the jet ends on the first one), else far down the tunnel
        let d = 12;
        const H = 6.3, X = this.orbit.maxX + 0.4;
        if (dir.y < -1e-3) d = Math.min(d, -cam.y / dir.y);
        if (dir.y > 1e-3) d = Math.min(d, (H - cam.y) / dir.y);
        if (Math.abs(dir.x) > 1e-3) d = Math.min(d, ((dir.x > 0 ? X : -X) - cam.x) / dir.x);
        this.aimPoint = cam.clone().addScaledVector(dir, d);
        this.aimNormal.copy(dir).negate();
        if (Math.abs(this.aimPoint.y) < 0.01) this.aimNormal.set(0, 1, 0);
      } else {
        const d = Math.max(0.8, cam.distanceTo(this.subject?.target ?? this.orbit.target) * 0.75);
        this.aimPoint = cam.clone().addScaledVector(dir, d);
        this.aimNormal.copy(dir).negate();
      }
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
    this.fire.update(dt, t);
    if (!this.subject || !this.model) return; // nothing loaded yet
    this.placeSay();
    if (this.tut.active) this.tut.update(this.probe(), t);
    u.uMask.value = this.mask.texture;
    this.applyKeys();
    if (this.active === 'robot') {
      this.lift.update(dt, t);
      this.updateLiftUI();
      this.liftGauge();
      // up on the platform it sways a little
      const lv = this.lift.level;
      this.orbit.eyeY = this.lift.eye + (lv > 0 && !this.lift.moving ? Math.sin(t * 0.9) * 0.006 * lv + Math.sin(t * 2.3 + 1) * 0.002 * lv : 0);
    }
    // water drips off the wet robot until it is wiped dry
    const dripping = this.active === 'robot' && (this.step === 'rinse' || this.step === 'polish');
    audio.drips(dripping ? 1 : 0);
    const m = this.mask;
    this.drips.update(dt, dripping ? 40 : 0, (du, dv) => { const st = m.stateAt(du, dv); return (st & 5) === 5 && !(st & 2); });
    if (t - this.reachT > 1.2 && this.ui.reach.classList.contains('show')) { this.ui.reach.classList.remove('show'); this.ui.lift.dataset.want = ''; } // ping-pong: the current target changes every pass

    // paint what the pointer covered this frame
    const want = STEPS[this.step].tool;
    if (this.painting && this.tool && this.tool === want) {
      if (!this.pending.length && this.lastHit) { this.pending.push(this.lastHit.clone()); if (this.onGlass) this.pendingGlass.push(this.lastHit.clone()); } // holding still still sprays
      if (this.pending.length) {
        const viewDir = this.stage.camera.getWorldDirection(new THREE.Vector3());
        const r = this.radius(this.pending[0], this.tool);
        const amount = this.tool === 'cloth' ? this.moved * 3.2 : dt * (this.tool === 'sponge' ? 4.5 : 3.6 * PRESSURE.rate[this.pressure - 1]);
        this.mask.brush(this.pending, r, this.tool, amount, viewDir);
        if (this.glass && this.tool === 'sponge' && this.pendingGlass.length) this.glass.paint(this.pendingGlass, r, amount);
      }
    }
    const movedNow = this.moved;
    this.pending.length = 0;
    this.pendingGlass.length = 0;
    this.moved = 0;
    const spongeInHand = this.tool === 'sponge' && this.step === 'foam';
    this.sponge.ghost(this.outOfReach);
    this.cloth.ghost(this.outOfReach);
    this.sponge.update(dt, t, spongeInHand && !!this.aimPoint, this.aimPoint, this.aimNormal, spongeInHand && this.painting && !!this.lastHit, movedNow);
    const clothInHand = this.tool === 'cloth' && this.step === 'polish' && !this.slapMode;
    this.slapFx.update(dt, this.slapMode && this.slapAllowed(), this.aimPoint, this.aimNormal, this.stage.camera);
    const rubbing = clothInHand && this.painting && !!this.lastHit;
    this.cloth.update(dt, t, this.model.mesh, clothInHand && !!this.aimPoint, this.aimPoint, this.aimNormal, rubbing, movedNow);
    u.uBuffOn.value += ((rubbing ? 1 : 0) - u.uBuffOn.value) * Math.min(1, dt * 8);
    u.uBuffPos.value.copy(this.cloth.position);
    // sparkles on the polished body during the finale (prototype: sparklePoint)
    if (this.step === 'final' || this.step === 'done') {
      this.sparkleT += dt * (this.step === 'final' ? 22 : 6);
      while (this.sparkleT > 1) { this.sparkleT -= 1; const q = this.randomVisiblePoint(); if (q) this.cloth.sparkle(q, 0.08 + Math.random() * 0.12); if (Math.random() < 0.15) audio.twinkle(); }
    }
    const hoseInHand = this.tool === 'hose' && this.step === 'rinse' && !this.slapMode;
    this.hose.pressure = this.pressure;
    // the jet on her body: foamy water runs down below it, and where there is still foam it knocks clumps off
    const spraying = hoseInHand && this.painting && this.active === 'robot' && !!this.aimPoint && !!this.lastHit && !this.outOfReach;
    u.uHoseOn.value += ((spraying ? 1 : 0) - u.uHoseOn.value) * Math.min(1, dt * 5);
    if (spraying) u.uHosePos.value.copy(this.aimPoint!);
    if (this.active === 'robot' && this.robot && this.step === 'rinse') {
      const sz = this.robot.model.height / 3.6;
      if (spraying && this.aimUv && !(this.mask.stateAt(this.aimUv.x, this.aimUv.y) & 1)) {
        this.foamAcc += dt * (2 + 3 * this.pressure);
        while (this.foamAcc > 1) { this.foamAcc -= 1; this.foam.spawn(this.aimPoint!, this.aimNormal, 0.2 + 0.3 * this.pressure, (0.025 + Math.random() * 0.045) * sz); }
      }
      // and now and then a clump slides off by itself while there is foam left
      this.slideAcc += dt * 0.9 * Math.max(0, 1 - this.lastStats.rinse * 1.3);
      while (this.slideAcc > 1) { this.slideAcc -= 1; this.slideOff(sz); }
    }
    this.foam.update(dt);
    if (hoseInHand) this.updatePressureUI(this.aimPoint && this.active === 'robot' ? this.reactions.wantAt(this.aimPoint) : 0);
    if (this.wishSayAt && t > this.wishSayAt) {
      this.wishSayAt = 0;
      if (this.step === 'rinse' && this.def?.wishes) {
        audio.say(this.def.id, 'wish');
        if (!this.painting) { this.say(tr(this.def.wishes.text)); this.sayUntil = t + 4; }
      }
    }
    this.hose.update(dt, t, hoseInHand, this.aimPoint, hoseInHand && this.painting, this.aimNormal);
    this.touchReactions(dt, t);
    // mist where the jet lands, and low over the floor around a wet robot
    const wetFloor = this.active === 'robot' && (this.step === 'rinse' || this.step === 'polish');
    this.steam.update(dt, hoseInHand && this.painting ? this.aimPoint : null,
      wetFloor && this.robot ? { c: this.robot.target, r: this.robot.model.height * 0.45 } : null);
    // tool sounds follow the hand
    const speed = Math.min(1.5, movedNow / Math.max(dt, 1e-3) / 1.2);
    audio.hose(hoseInHand && this.painting ? 1 : 0, !!this.lastHit, this.pressure);
    audio.scrub(spongeInHand && this.painting && this.lastHit ? Math.max(0.15, speed) : 0);
    audio.rub(rubbing ? Math.max(0.1, speed) : 0);
    audio.lift(this.active === 'robot' && this.lift.moving);

    // automatic finish of a step once the player has done most of it
    if (this.auto) {
      const k = t - this.auto.t0;
      if (this.step === 'foam') { this.mask.spreadFoam(dt * 1.6); this.glass?.fill(dt * 1.6); }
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
      // the car rolls in at a steady speed, then brakes hard to a stop: the nose dips while braking and
      // springs back with a little rebound once she stands (the body motion also draws the eye off the wheels)
      const n = clamp01((k - START) / DRIVE);
      const B = 0.42;                                   // last part of the run spent braking
      const travel = Math.min(1, n < 1 - B ? n / (1 - B / 2) : (1 - B + (B * B - (1 - n) * (1 - n)) / (2 * B)) / (1 - B / 2));
      const z0 = WashBay.entranceZ;
      car.position.copy(this.carRest);
      car.position.z += z0 * (1 - travel);
      const braking = k > START && n > 1 - B && n < 1;
      const aim = braking ? -0.024 * Math.min(1, (n - (1 - B)) / 0.08) : 0;   // ~1.4° nose-down
      this.pitchV += ((aim - this.pitch) * 90 - this.pitchV * 7) * Math.min(dt, 1 / 30);
      this.pitch += this.pitchV * Math.min(dt, 1 / 30);
      car.rotation.x = this.pitch;
      car.position.y += Math.sin(k * 23) * 0.0025 * (n < 1 ? 1 : 0);   // a light road shimmer while rolling
      this.wheels.update(dt, car, this.carRest);
      const cut = this.wheels.cutout(), cu = this.car.uniforms;
      cu.uWheelOn.value = cut ? 1 : 0;
      if (cut) { cu.uWheelM.value.copy(cut.m); cu.uWheelA.value.copy(cut.a); cu.uWheelB.value.copy(cut.b); cu.uWheelX.value.copy(cut.x); }
      // burning tyre tracks behind the rear wheels (rear = the axle towards the entrance)
      const wd = this.def?.wheels;
      if (this.def?.fireTrails && wd) {
        const rear = Math.max(...wd.z), rearZ = car.position.z - this.carRest.z + rear, rolling = k > START && n < 1;
        if (rolling && !this.fireOn) { this.fire.start(rearZ, wd.x - 0.08); this.fireOn = true; }
        if (this.fireOn) this.fire.drive(rearZ);
        if (this.fireOn && n >= 1) { this.fire.stop(); this.fireOn = false; }
      }
      // her recorded arrival plays from setStep; the synthesised rumble only if it couldn't load
      if (!this.arriveFile && !this.arriveQuiet) audio.engine(k < START ? k / START : k < stopT ? 1 - n * 0.6 : Math.max(0, 0.4 - (k - stopT) * 0.8));
      // camera: faces the entrance while she rolls in, then, after a beat, swings round to the washing angle
      const yawIn = 2.35, yawOut = this.def?.orbit.yaw ?? 0.6;
      this.orbit.yaw = yawIn + (yawOut - yawIn) * smooth((k - stopT - PAUSE) / SWING);
      this.orbit.target.copy(this.car.target);
      this.orbit.target.z = Math.min(car.position.z, 1.4);
      if (k > stopT + PAUSE + SWING) {
        car.position.copy(this.carRest);
        car.rotation.x = this.pitch = this.pitchV = 0;
        this.orbit.target.copy(this.car.target);
        this.stage.bay.setFrontDoor(0);
        if (!this.def?.wheels?.model) this.wheels.hide(); // model wheels stay on (see below)
        this.setStep('foam');
      }
      return;
    }

    // the parked car keeps her model wheels (and the cut-out of her own tyres) until the transformation swap
    if (this.step !== 'arrive' && this.car && this.def?.wheels?.model) {
      const on = this.active === 'car';
      if (on) this.wheels.park(this.car.model.root, this.carRest); else this.wheels.hide();
      const cut = on ? this.wheels.cutout() : null, cu = this.car.uniforms;
      cu.uWheelOn.value = cut ? 1 : 0;
      if (cut) { cu.uWheelM.value.copy(cut.m); cu.uWheelA.value.copy(cut.a); cu.uWheelB.value.copy(cut.b); cu.uWheelX.value.copy(cut.x); }
    }

    // transformation: the car shakes harder and harder under the foam, a foam burst and a white flash,
    // and in its place she rises in the foam, face free (the swap happens behind the flash)
    if (this.step === 'trans') {
      const k = t - this.stepT;
      const car = this.car!.model.root;
      if (this.active === 'car') {
        this.orbit.yaw += dt * 0.45;
        this.orbit.dist += (3.3 - this.orbit.dist) * Math.min(1, dt * 1.5);
        this.orbit.pitch += (0.06 - this.orbit.pitch) * Math.min(1, dt * 1.5);
        const s = k * k * 0.02;
        car.position.copy(this.carRest);
        car.position.x += (Math.random() - 0.5) * s;
        car.position.z += (Math.random() - 0.5) * s;
        car.position.y += Math.abs(Math.sin(k * 40)) * s * 0.4;
        if (Math.random() < dt * 30) this.sponge.burst(this.car!.target, this.car!.model.height * 1.2, 4);
        if (k >= 1.3) {
          car.position.copy(this.carRest);
          this.sponge.burst(this.car!.target, this.car!.model.height * 1.5, 60);
          audio.flash();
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
        // she grows out of the foam with a springy overshoot, and the floor shakes when she's up
        const r = Math.min(1, (k - 1.3) / 1.3);
        const e = 1 + 2.70158 * Math.pow(r - 1, 3) + 1.70158 * Math.pow(r - 1, 2); // ease-out-back
        this.setRobotScale(0.25 + 0.75 * e);
        if (r > 0.55 && !this.landed) { this.landed = true; this.orbit.shake(0.05); audio.land(); }
        // the camera starts low and close, looking up, and pulls back as she unfolds
        const c = 1 - Math.pow(1 - Math.min(1, (k - 1.3) / 1.6), 3);
        this.orbit.radius = 2.3 + (FAR - 2.3) * c;   // pulls back so she is seen whole
        this.orbit.look = 0.78 - 0.6 * c;
        this.orbit.yaw = 0.25 - 0.7 * (1 - c);
      }
      this.ui.flash.style.opacity = String(k < 1.0 ? Math.max(0, (k - 0.5) * 0.5) : k < 1.3 ? 0.25 + (k - 1.0) * 2.5 : Math.max(0, 1 - (k - 1.3) * 1.4));
      if (k > 2.9) {
        car.position.copy(this.carRest);
        if (this.robot) this.robot.model.root.scale.setScalar(this.robotScale);
        this.ui.flash.style.opacity = '0';
        this.setStep('rinse');
      }
    }

    // robot idles: a slow breath — the chest rises, the feet stay on the floor
    if (this.robot && this.active === 'robot' && this.step !== 'trans') {
      this.setRobotScale(1, 1 + Math.sin(t * 1.6) * 0.004);
    }
    this.igniteFrame(t);
    // she looks at the player, sways, blinks (never during the transformation)
    if (this.life) {
      if (this.robot && this.active === 'robot' && this.step !== 'trans') this.life.update(dt, t, this.stage.camera.position);
      else this.life.reset();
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
    const goal = this.step === 'foam' ? this.def?.soap?.goal ?? GOAL.foam : GOAL[this.step];
    this.setProgress(p / goal);
    u.uHint.value = p >= goal * 0.9 ? 1 : 0;
    if (p >= goal && !this.painting) {
      u.uHint.value = 0;
      this.auto = { t0: t };
      audio.stepDone();
      this.msgKey = this.step === 'foam' ? 'auto.foam' : this.step === 'polish' ? 'auto.polish' : 'auto.rinse';
      this.ui.msg.textContent = tx(this.msgKey);
    }
  }

  private robotScale = 1;
  private robotRestY = 0;

  /**
   * Scale the robot about her feet (the lowest point stays on the floor), so growing out of the foam and
   * breathing never lift her into the air. `k` = share of her full size, `ky` = extra vertical stretch.
   */
  private setRobotScale(k: number, ky = 1) {
    const rr = this.robot!.model.root, s = this.robotScale * k;
    rr.scale.set(s, s * ky, s);
    // root.y = -(lowest local y) × scale; at rest that is robotRestY; sink 4 mm so the soles touch the mirror
    rr.position.y = this.robotRestY * k * ky - 0.004;
  }
  /** where loadModel stood each model on the floor; the paint masks are baked for exactly this pose */
  private carRest = new THREE.Vector3();
  private fireOn = false;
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
    // from here on the player is a person on the floor next to a giant: eye height, looking up at her
    this.orbit.mode = 'human';
    this.orbit.yaw = 0.25;
    this.orbit.radius = FAR;
    this.orbit.look = 0.18;
    this.lift.setLevel(0);
    this.orbit.eyeY = this.lift.eye;
    this.landed = false;
    this.setBlob(rb.model);
  }

  private tmpN = new THREE.Vector3();
  /** a clump of foam slides off a steep or overhanging foamy spot */
  private slideOff(sz: number) {
    const mesh = this.robot!.model.mesh, g = mesh.geometry, pos = g.attributes.position, nrm = g.attributes.normal, uv = g.attributes.uv;
    for (let k = 0; k < 8; k++) {
      const i = (Math.random() * pos.count) | 0;
      if (this.mask.stateAt(uv.getX(i), uv.getY(i)) & 1) continue;      // already rinsed
      this.tmpN.fromBufferAttribute(nrm, i).transformDirection(mesh.matrixWorld);
      if (this.tmpN.y > 0.15) continue;                                   // foam stays put on top
      const p = new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
      if (p.y < 0.35 * sz) continue;
      this.foam.spawn(p, this.tmpN, 0, (0.03 + Math.random() * 0.04) * sz);
      return;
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

  dispose() { this.car?.mask.dispose(); this.robot?.mask.dispose(); }
}

/**
 * The face: among the vertices in the top quarter of the robot, the ones furthest towards the
 * player's side (+z, where she faces), averaged. Robots face +z after their rotY.
 */
/** the face from the life data: between the eyes, a little behind the surface (for foam clearing, the face zone, the camera) */
function eyesPoint(model: LoadedModel, life: NonNullable<CarDef['life']>) {
  const eyes = life.eyes!, c = new THREE.Vector3();
  for (const e of eyes) c.add(new THREE.Vector3(...e.c));
  c.divideScalar(eyes.length).addScaledVector(new THREE.Vector3(...life.look).normalize(), -0.05);
  model.mesh.updateMatrixWorld(true);
  return c.applyMatrix4(model.mesh.matrixWorld);
}

/** a point given in the GLB mesh's own coordinates, in world space */
function meshPoint(model: LoadedModel, p: [number, number, number]) {
  model.mesh.updateMatrixWorld(true);
  return new THREE.Vector3(...p).applyMatrix4(model.mesh.matrixWorld);
}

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
