import * as THREE from 'three';

/**
 * Makes a static robot look alive without a rig: she keeps her Meshy pose, and on top of it
 * the head turns a little towards the player, the upper body sways, the eyes blink, and she
 * flinches or melts when a touch reaction fires.
 *
 * How: every vertex gets two weights once (head, upper body) from simple shapes in the model's
 * own coordinates. Each frame the positions and normals are rotated on the CPU by those weights,
 * so ray picking hits what is drawn. The paint mask stays baked for the rest pose: a hit on the
 * moving mesh is mapped back to the same spot of the rest pose with `restPoint`.
 * Blinking is drawn by the material: an eyelid closes over each eye's ellipse (in rest coordinates).
 */

type V3 = [number, number, number];

/** An eye, in the GLB mesh's own coordinates (as exported by the pipeline, before any scaling). */
export interface EyeDef {
  /** centre of the eye opening */
  c: V3;
  /** tilt of the corner-to-corner line in the front view, degrees (positive: the outer end is higher) */
  tilt: number;
  /** half the corner-to-corner width */
  a: number;
  /** from the centre line up to the top of the upper lash line, and down to the lower lash line */
  up: number;
  down: number;
  /** the opening between the lids where the eyeball shows: up/down from the centre line */
  open?: [number, number];
  /** iris radius; `squeeze` < 1 narrows it sideways for an eye seen at an angle */
  iris?: number;
  squeeze?: number;
}

/** All coordinates are in the GLB mesh's own space (the numbers of the pipeline's output model). */
export interface LifeDef {
  /** neck pivot: the head turns around it */
  neck: V3;
  /** the neck and chin: y band fading into the head weight, within this radius of the neck axis */
  neckBand: [number, number];
  neckR: [number, number];
  /** everything above this y band moves with the head, whatever its distance (hair, headlights) */
  headBand: [number, number];
  /** which way the face looks at rest */
  look: V3;
  /** hip pivot and the y band above which the upper body sways */
  hip: V3;
  hipBand: [number, number];
  eyes?: EyeDef[];
  /**
   * a hand that hangs free: the mesh piece connected to `seed` inside `box` turns about `wrist`
   * (fading in over the first few cm past the wrist), gently flexing and now and then flicking
   */
  hand?: { wrist: V3; seed: V3; box: [V3, V3] };
  /** springy hips: everything above this y band bobs up and down (knees and feet stay put) */
  bounce?: [number, number];
  /** closed eyelid colours (sRGB hex): skin and the eyeshadow near the lashes */
  lidSkin?: string;
  lidShadow?: string;
  /** iris colour (sRGB hex); with `open` + `iris` on the eyes the pupils follow the player */
  irisColor?: string;
}

/** what her eyes say for a moment after a touch reaction */
export type Mood = 'pleased' | 'angry' | 'surprised';

const MAX_EYES = 2;
const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export class RobotLife {
  private pos: THREE.BufferAttribute;
  private nrm: THREE.BufferAttribute;
  private rest: Float32Array;
  private restN: Float32Array;
  private wHead: Float32Array;
  private wBody: Float32Array;
  private wHand: Float32Array | null = null;
  private wBounce: Float32Array | null = null;
  private wrist = new THREE.Vector3();
  private mHand = new THREE.Matrix3();
  /** hip spring: offset (mesh units) and velocity; kicked every few seconds */
  private bob = { y: 0, v: 0, next: 1 };
  /** hand: a quick flick now and then */
  private flick = { a: 0, v: 0, next: 3 };
  private neck: THREE.Vector3;
  private hip: THREE.Vector3;
  private look: THREE.Vector3;
  private dirty = false;
  private atRest = true;

  // head: current and target rotation (local space), plus a springy reaction offset
  private qHead = new THREE.Quaternion();
  private qGoal = new THREE.Quaternion();
  private react = { pitch: 0, roll: 0, vPitch: 0, vRoll: 0 };

  // blink
  readonly uniforms = {
    uBlink: { value: 0 },
    uEyeN: { value: 0 },
    uEyeC: { value: Array.from({ length: MAX_EYES }, () => new THREE.Vector3()) },
    uEyeX: { value: Array.from({ length: MAX_EYES }, () => new THREE.Vector3()) },
    uEyeY: { value: Array.from({ length: MAX_EYES }, () => new THREE.Vector3()) },
    uEyeUD: { value: Array.from({ length: MAX_EYES }, () => new THREE.Vector2()) },
    uLidSkin: { value: new THREE.Color('#dbc1bc') },
    uLidShadow: { value: new THREE.Color('#b28c8e') },
    // eyeballs: opening (up, down, half-width), iris (radius, squeeze, inner-corner side), gaze, mood
    uEyeOpen: { value: Array.from({ length: MAX_EYES }, () => new THREE.Vector3()) },
    uEyeIris: { value: Array.from({ length: MAX_EYES }, () => new THREE.Vector3()) },
    uGaze: { value: new THREE.Vector2() },
    uPupil: { value: 0.42 },
    uIrisCol: { value: new THREE.Color('#4f5753') },
    uEyeball: { value: 0 },
    /** lids slanted down towards the nose (angry), 0..1 */
    uLidTilt: { value: 0 },
  };
  private gaze = new THREE.Vector2();
  private gazeGoal = new THREE.Vector2();
  private saccade = { x: 0, y: 0, next: 0.8 };
  /** look at a touched spot until this time */
  private glance = { until: 0, p: new THREE.Vector3() };
  private mood: { kind: Mood | null; until: number } = { kind: null, until: 0 };
  private eyeX: THREE.Vector3[] = [];
  private eyeY: THREE.Vector3[] = [];
  private eyeMid = new THREE.Vector3();
  private nextBlink = 1.5;
  private blinkT = -1;
  private double = false;

  constructor(private mesh: THREE.Mesh, def: LifeDef) {
    const g = mesh.geometry;
    this.pos = g.attributes.position as THREE.BufferAttribute;
    this.nrm = g.attributes.normal as THREE.BufferAttribute;
    const n = this.pos.count;
    this.rest = new Float32Array(n * 3);
    this.restN = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      this.rest[i * 3] = this.pos.getX(i); this.rest[i * 3 + 1] = this.pos.getY(i); this.rest[i * 3 + 2] = this.pos.getZ(i);
      this.restN[i * 3] = this.nrm.getX(i); this.restN[i * 3 + 1] = this.nrm.getY(i); this.restN[i * 3 + 2] = this.nrm.getZ(i);
    }
    // plain float arrays from here on (the pipeline's GLB may be quantised / interleaved)
    this.pos = new THREE.BufferAttribute(this.rest.slice(), 3);
    this.nrm = new THREE.BufferAttribute(this.restN.slice(), 3);
    this.pos.setUsage(THREE.DynamicDrawUsage); this.nrm.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.pos);
    g.setAttribute('normal', this.nrm);
    g.setAttribute('lifeRest', new THREE.BufferAttribute(this.rest, 3));
    // the moving head may poke out of the rest bounds: pad them so picking never culls it
    g.computeBoundingSphere();
    g.boundingSphere!.radius *= 1.08;

    this.neck = new THREE.Vector3(...def.neck);
    this.hip = new THREE.Vector3(...def.hip);
    this.look = new THREE.Vector3(...def.look).normalize();
    this.wHead = new Float32Array(n);
    this.wBody = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const x = this.rest[i * 3], y = this.rest[i * 3 + 1], z = this.rest[i * 3 + 2];
      const r = Math.hypot(x - this.neck.x, z - this.neck.z);
      this.wHead[i] = Math.max(ss(def.neckBand[0], def.neckBand[1], y) * (1 - ss(def.neckR[0], def.neckR[1], r)), ss(def.headBand[0], def.headBand[1], y));
      this.wBody[i] = ss(def.hipBand[0], def.hipBand[1], y);
    }

    if (def.bounce) {
      this.bounceBand = def.bounce;
      this.wBounce = new Float32Array(n);
      for (let i = 0; i < n; i++) this.wBounce[i] = ss(def.bounce[0], def.bounce[1], this.rest[i * 3 + 1]);
    }
    if (def.hand) this.wHand = this.handWeights(def.hand, g.index);

    const u = this.uniforms;
    if (def.lidSkin) u.uLidSkin.value.set(def.lidSkin);
    if (def.lidShadow) u.uLidShadow.value.set(def.lidShadow);
    (def.eyes ?? []).slice(0, MAX_EYES).forEach((e, k) => {
      const t = THREE.MathUtils.degToRad(e.tilt);
      u.uEyeC.value[k].set(...e.c);
      u.uEyeX.value[k].set(Math.cos(t) / e.a, Math.sin(t) / e.a, 0);
      u.uEyeY.value[k].set(-Math.sin(t), Math.cos(t), 0);
      u.uEyeUD.value[k].set(e.up, e.down);
    });
    u.uEyeN.value = Math.min(MAX_EYES, def.eyes?.length ?? 0);
    const eyes = (def.eyes ?? []).slice(0, MAX_EYES);
    eyes.forEach((e, k) => {
      const t = THREE.MathUtils.degToRad(e.tilt);
      this.eyeX[k] = new THREE.Vector3(Math.cos(t), Math.sin(t), 0);
      this.eyeY[k] = new THREE.Vector3(-Math.sin(t), Math.cos(t), 0);
      this.eyeMid.add(new THREE.Vector3(...e.c).multiplyScalar(1 / eyes.length));
      // the inner corner points towards the other eye
      const other = eyes[1 - k];
      const inner = other ? Math.sign((other.c[0] - e.c[0]) * this.eyeX[k].x + (other.c[1] - e.c[1]) * this.eyeX[k].y) || 1 : 1;
      if (e.open && e.iris) {
        u.uEyeOpen.value[k].set(e.open[0], e.open[1], e.a * 0.92);
        u.uEyeIris.value[k].set(e.iris, e.squeeze ?? 1, inner);
      }
    });
    u.uEyeball.value = eyes.length && eyes.every((e) => e.open && e.iris) ? 1 : 0;
    if (def.irisColor) u.uIrisCol.value.set(def.irisColor);
    this.patchMaterial(mesh.material as THREE.MeshStandardMaterial);
  }

  /**
   * The hand: flood-fill from the seed over triangles that lie inside the box (vertices welded by
   * position, so UV seams don't cut it), then fade in past the wrist along the wrist→seed direction.
   */
  private handWeights(h: NonNullable<LifeDef['hand']>, index: THREE.BufferAttribute | null) {
    const R = this.rest, n = R.length / 3, [lo, hi] = h.box;
    const inBox = new Uint8Array(n);
    for (let i = 0; i < n; i++) {
      const x = R[i * 3], y = R[i * 3 + 1], z = R[i * 3 + 2];
      inBox[i] = +(x >= lo[0] && x <= hi[0] && y >= lo[1] && y <= hi[1] && z >= lo[2] && z <= hi[2]);
    }
    // weld: same position -> same id
    const weld = new Int32Array(n), ids = new Map<string, number>();
    for (let i = 0; i < n; i++) {
      if (!inBox[i]) { weld[i] = -1; continue; }
      const k = `${Math.round(R[i * 3] * 1e4)},${Math.round(R[i * 3 + 1] * 1e4)},${Math.round(R[i * 3 + 2] * 1e4)}`;
      let id = ids.get(k);
      if (id === undefined) { id = ids.size; ids.set(k, id); }
      weld[i] = id;
    }
    const parent = Array.from({ length: ids.size }, (_, i) => i);
    const find = (x: number): number => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
    const join = (a: number, b: number) => { parent[find(b)] = find(a); };
    const tris = index ? index.count / 3 : n / 3;
    for (let t = 0; t < tris; t++) {
      const a = index ? index.getX(t * 3) : t * 3, b = index ? index.getX(t * 3 + 1) : t * 3 + 1, c = index ? index.getX(t * 3 + 2) : t * 3 + 2;
      if (!inBox[a] || !inBox[b] || !inBox[c]) continue;
      join(weld[a], weld[b]); join(weld[a], weld[c]);
    }
    // the seed: the nearest vertex in the box
    let seed = -1, best = Infinity;
    for (let i = 0; i < n; i++) {
      if (!inBox[i]) continue;
      const d = (R[i * 3] - h.seed[0]) ** 2 + (R[i * 3 + 1] - h.seed[1]) ** 2 + (R[i * 3 + 2] - h.seed[2]) ** 2;
      if (d < best) { best = d; seed = i; }
    }
    const w = new Float32Array(n);
    if (seed < 0) return w;
    const root = find(weld[seed]);
    this.wrist.set(...h.wrist);
    const dir = new THREE.Vector3(...h.seed).sub(this.wrist).normalize();
    for (let i = 0; i < n; i++) {
      if (!inBox[i] || find(weld[i]) !== root) continue;
      const along = (R[i * 3] - this.wrist.x) * dir.x + (R[i * 3 + 1] - this.wrist.y) * dir.y + (R[i * 3 + 2] - this.wrist.z) * dir.z;
      w[i] = ss(0, 0.035, along);
    }
    return w;
  }

  /** eyelids drawn over the map colour, before the wash layers (foam still covers them) */
  private patchMaterial(mat: THREE.MeshStandardMaterial) {
    const prev = mat.onBeforeCompile.bind(mat);
    const prevKey = mat.customProgramCacheKey.bind(mat);
    const u = this.uniforms;
    mat.onBeforeCompile = (sh, r) => {
      prev(sh, r);
      Object.assign(sh.uniforms, u);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', `#include <common>
          attribute vec3 lifeRest; varying vec3 vLifeRest;`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vLifeRest = lifeRest;`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          varying vec3 vLifeRest;
          uniform float uBlink; uniform int uEyeN;
          uniform vec3 uEyeC[${MAX_EYES}], uEyeX[${MAX_EYES}], uEyeY[${MAX_EYES}]; uniform vec2 uEyeUD[${MAX_EYES}];
          uniform vec3 uLidSkin, uLidShadow;
          uniform vec3 uEyeOpen[${MAX_EYES}], uEyeIris[${MAX_EYES}]; uniform vec2 uGaze; uniform float uPupil, uEyeball, uLidTilt; uniform vec3 uIrisCol;`)
        .replace('#include <map_fragment>', `#include <map_fragment>
          // eyeballs: white with the lid's shadow on top, an iris that looks where she looks, pupil, glints
          if (uEyeball > 0.5) for (int i = 0; i < ${MAX_EYES}; i++) {
            if (i >= uEyeN) break;
            vec3 d = vLifeRest - uEyeC[i];
            float ey = dot(d, uEyeY[i]), exm = dot(d, uEyeX[i]) / max(length(uEyeX[i]), 1e-6) ; // metres along the eye
            vec3 op = uEyeOpen[i];
            float ex = exm / op.z;
            if (abs(ex) >= 1.0 || abs(d.z) > 0.04) continue;
            float s = sqrt(1.0 - ex * ex);
            float top = op.x * s, bot = -op.y * s;
            float aa = max(fwidth(ey), 1e-5);
            float inside = smoothstep(bot - aa, bot + aa, ey) * (1.0 - smoothstep(top - aa, top + aa, ey));
            if (inside <= 0.0) continue;
            float hgt = op.x + op.y;
            vec3 white = vec3(0.93, 0.92, 0.94);
            // iris centre: gaze moves it along the eye (x) and a little up/down
            vec3 ir = uEyeIris[i];
            vec2 ic = vec2(uGaze.x * op.z * 0.45, uGaze.y * hgt * 0.3 + (op.x - op.y) * 0.5);
            vec2 q = vec2((exm - ic.x) / ir.y, ey - ic.y);
            float r = length(q) / ir.x;
            float raa = max(fwidth(r), 1e-4);
            float irisA = 1.0 - smoothstep(1.0 - raa, 1.0 + raa, r);
            vec3 iris = mix(uIrisCol * 1.35, uIrisCol * 0.45, smoothstep(0.35, 1.0, r));        // lighter inside, dark rim
            iris = mix(iris, vec3(0.02), 1.0 - smoothstep(uPupil - raa, uPupil + raa, r));   // pupil
            // glints: a big one up and to the side, a small one below
            float g1 = 1.0 - smoothstep(0.16 - raa, 0.16 + raa, length(q / ir.x - vec2(-0.3, 0.34)));
            float g2 = 1.0 - smoothstep(0.07 - raa, 0.07 + raa, length(q / ir.x - vec2(0.28, -0.3)));
            iris = mix(iris, vec3(1.0), max(g1, g2 * 0.8));
            vec3 eye = mix(white, iris, irisA);
            // shadow of the upper lid and lashes across the top of the eyeball
            eye *= 1.0 - 0.45 * smoothstep(top - hgt * 0.4, top, ey);
            diffuseColor.rgb = mix(diffuseColor.rgb, eye, inside);
          }
          if (uBlink > 0.001) for (int i = 0; i < ${MAX_EYES}; i++) {
            if (i >= uEyeN) break;
            vec3 d = vLifeRest - uEyeC[i];
            float ex = dot(d, uEyeX[i]), ey = dot(d, uEyeY[i]);
            if (abs(ex) >= 1.0 || abs(d.z) > 0.04) continue;
            float s = sqrt(1.0 - ex * ex);
            float top = uEyeUD[i].x * s, bot = -uEyeUD[i].y * s;
            // the lid edge slides from the top of the eye down to just above the lower lashes, bowed like a smile
            float edge = mix(top, bot * 0.75, uBlink);
            // angry: the lid comes down slanted, lower towards the nose
            edge -= uLidTilt * uBlink * (uEyeUD[i].x + uEyeUD[i].y) * 0.45 * max(0.0, ex * uEyeIris[i].z);
            float fade = 1.0 - smoothstep(0.85, 1.0, abs(ex));
            float span = max(top - edge, 1e-5);
            float lid = step(edge, ey) * (1.0 - smoothstep(top, top + 0.0015, ey));
            vec3 lidCol = mix(uLidShadow, uLidSkin, 0.3 * smoothstep(0.0, 1.0, (ey - edge) / span));
            float lashW = 0.0035 * (0.4 + 0.6 * s);
            float lash = step(edge - lashW, ey) * step(ey, edge) * step(0.05, uBlink);
            diffuseColor.rgb = mix(diffuseColor.rgb, lidCol, lid * fade);
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012), lash * fade);
          }`);
    };
    mat.customProgramCacheKey = () => prevKey() + '|life-v2';
    mat.needsUpdate = true;
  }

  /**
   * A touch reaction: pleased (head tilts, eyes squint, pupils widen), angry (she jerks back, lids come down
   * slanted, pupils narrow) or surprised (pupils small, a quick double blink). Her eyes dart to `at` for a moment.
   */
  reactTo(kind: Mood, t: number, at?: THREE.Vector3) {
    if (kind === 'pleased') { this.react.vRoll += 0.9; this.react.vPitch += 0.25; }
    else if (kind === 'angry') { this.react.vPitch -= 1.4; this.blinkT = t; }
    else { this.react.vPitch -= 0.5; this.blinkT = t; this.double = true; }
    this.mood = { kind, until: t + (kind === 'pleased' ? 1.3 : 1.1) };
    if (at) { this.glance.p.copy(at); this.glance.until = t + 0.7; }
  }

  private tmpQ = new THREE.Quaternion();
  private tmpE = new THREE.Euler();
  private mBody = new THREE.Matrix3();
  private mHead = new THREE.Matrix3();
  private m4 = new THREE.Matrix4();
  private camL = new THREE.Vector3();
  private neckNow = new THREE.Vector3();
  private qNow = new THREE.Quaternion();
  private gv = new THREE.Vector3();
  private wristNow = new THREE.Vector3();
  private bounceBand: [number, number] = [0, 1];

  /** one frame of life; `cam` = camera world position */
  update(dt: number, t: number, cam: THREE.Vector3) {
    dt = Math.min(dt, 0.05);
    // --- head: look towards the player (clamped), drifting a little on its own
    this.mesh.updateWorldMatrix(true, false);
    this.camL.copy(cam);
    this.mesh.worldToLocal(this.camL);
    const want = this.camL.sub(this.neck).normalize();
    const ang = this.look.angleTo(want), MAX = THREE.MathUtils.degToRad(13);
    this.qGoal.setFromUnitVectors(this.look, want);
    if (ang > MAX) this.qGoal.slerp(this.tmpQ.identity(), 1 - MAX / ang).normalize(); // keep only MAX of the turn
    this.qHead.slerp(this.qGoal, 1 - Math.exp(-dt * 2.2));
    // reaction spring (critically damped-ish)
    const r = this.react;
    r.vPitch += (-r.pitch * 40 - r.vPitch * 9) * dt; r.pitch += r.vPitch * dt;
    r.vRoll += (-r.roll * 40 - r.vRoll * 9) * dt; r.roll += r.vRoll * dt;
    const D = THREE.MathUtils.degToRad;
    this.tmpE.set(
      D(1.6) * Math.sin(t * 0.43 + 0.7) + D(0.8) * Math.sin(t * 1.6) + r.pitch, // drift + a nod with the breath
      D(2.4) * Math.sin(t * 0.29) + D(1.0) * Math.sin(t * 0.71 + 2.1),
      D(1.4) * Math.sin(t * 0.37 + 1.3) + r.roll,
    );
    const qH = this.tmpQ.setFromEuler(this.tmpE).premultiply(this.qHead);
    this.qNow.copy(qH);
    this.mHead.setFromMatrix4(this.m4.makeRotationFromQuaternion(qH));
    // --- upper body: a slow sway about the hips
    this.tmpE.set(D(0.6) * Math.sin(t * 0.41 + 0.4), D(0.5) * Math.sin(t * 0.23 + 1.0), D(0.8) * Math.sin(t * 0.53 + 2.0));
    this.mBody.setFromMatrix4(this.m4.makeRotationFromEuler(this.tmpE));
    // --- hips: a soft springy bob, kicked every 2–4 s
    const bob = this.bob;
    if (this.wBounce && t >= bob.next) { bob.v -= 0.055 + Math.random() * 0.025; bob.next = t + 2 + Math.random() * 2; }
    bob.v += (-bob.y * 60 - bob.v * 4) * dt; bob.y += bob.v * dt;
    // --- hand: a slow flex of the wrist, now and then a little flick of the fingers
    const f = this.flick;
    if (this.wHand && t >= f.next) { f.v += 2.2; f.next = t + 3 + Math.random() * 4; }
    f.v += (-f.a * 90 - f.v * 8) * dt; f.a += f.v * dt;
    this.tmpE.set(D(5) * Math.sin(t * 0.8) + D(2.5) * Math.sin(t * 1.9 + 1) + f.a, D(3) * Math.sin(t * 0.55 + 2), D(4) * Math.sin(t * 0.67 + 0.5));
    this.mHand.setFromMatrix4(this.m4.makeRotationFromEuler(this.tmpE));
    this.deform();

    // --- blinks: every 2–5.5 s, now and then a double one; a pleased squint holds them half shut
    if (t >= this.nextBlink && this.blinkT < 0) { this.blinkT = t; this.double = Math.random() < 0.2; }
    let b = 0;
    if (this.blinkT >= 0) {
      const k = t - this.blinkT, cl = 0.06, hold = 0.04, op = 0.1, len = cl + hold + op;
      b = k < 0 ? 0 : k < cl ? k / cl : k < cl + hold ? 1 : k < len ? 1 - (k - cl - hold) / op : 0;
      if (k >= len) {
        if (this.double) { this.double = false; this.blinkT = t + 0.08; }
        else { this.blinkT = -1; this.nextBlink = t + 2 + Math.random() * 3.5; }
      }
    }
    const u = this.uniforms, mood = t < this.mood.until ? this.mood.kind : null;
    if (mood === 'pleased') b = Math.max(b, 0.62);
    if (mood === 'angry') b = Math.max(b, 0.45);
    u.uBlink.value = b;
    const ease = 1 - Math.exp(-dt * 10);
    u.uLidTilt.value += ((mood === 'angry' ? 1 : 0) - u.uLidTilt.value) * ease;
    const pupil = (mood === 'pleased' ? 0.52 : mood === 'angry' ? 0.3 : mood === 'surprised' ? 0.24 : 0.42) + 0.02 * Math.sin(t * 0.7);
    u.uPupil.value += (pupil - u.uPupil.value) * (1 - Math.exp(-dt * 6));
    if (u.uEyeball.value > 0.5) this.updateGaze(dt, t, cam);
  }

  /** pupils: towards the player (or a touched spot), quick darting saccades, now and then a glance away */
  private updateGaze(dt: number, t: number, cam: THREE.Vector3) {
    const target = t < this.glance.until ? this.glance.p : cam;
    const dir = this.mesh.worldToLocal(this.gv.copy(target)).sub(this.eyeMid).normalize();
    dir.applyQuaternion(this.tmpQ.copy(this.qNow).invert()).sub(this.look); // in the head's own frame, relative to straight ahead
    const X = this.eyeX[0], Y = this.eyeY[0];
    const sc = this.saccade;
    if (t >= sc.next) {
      const away = Math.random() < 0.1;
      sc.x = (Math.random() - 0.5) * (away ? 1.3 : 0.14);
      sc.y = (Math.random() - 0.5) * (away ? 0.6 : 0.1);
      sc.next = t + (away ? 0.6 : 0.4 + Math.random() * 1.4);
    }
    this.gazeGoal.set(
      THREE.MathUtils.clamp(dir.dot(X) * 2.4 + sc.x, -1, 1),
      THREE.MathUtils.clamp(dir.dot(Y) * 2.4 + sc.y, -1, 1),
    );
    this.gaze.lerp(this.gazeGoal, 1 - Math.exp(-dt * 22)); // eyes jump, they don't drift
    this.uniforms.uGaze.value.copy(this.gaze);
  }

  /** back to the Meshy pose, eyes open (transformation, restart) */
  reset() {
    this.uniforms.uBlink.value = 0;
    this.qHead.identity();
    this.react.pitch = this.react.roll = this.react.vPitch = this.react.vRoll = 0;
    this.bob.y = this.bob.v = 0; this.flick.a = this.flick.v = 0;
    if (this.atRest) return;
    (this.pos.array as Float32Array).set(this.rest);
    (this.nrm.array as Float32Array).set(this.restN);
    this.pos.needsUpdate = this.nrm.needsUpdate = true;
    this.atRest = true;
    this.dirty = true;
  }

  private deform() {
    const P = this.pos.array as Float32Array, N = this.nrm.array as Float32Array, R = this.rest, RN = this.restN;
    const B = this.mBody.elements, H = this.mHead.elements, K = this.mHand.elements; // column-major
    // pivots ride along: the hip bob lifts what is above the knees, then the body sway turns it
    const dy = this.bob.y, bw = (y: number) => (this.wBounce ? 1 : 0) * ss(this.bounceBand[0], this.bounceBand[1], y);
    const hx = this.hip.x, hy = this.hip.y + dy * bw(this.hip.y), hz = this.hip.z;
    const sway = (v: THREE.Vector3, out: THREE.Vector3) => {
      const x0 = v.x - hx, y0 = v.y + dy * bw(v.y) - hy, z0 = v.z - hz;
      return out.set(hx + B[0] * x0 + B[3] * y0 + B[6] * z0, hy + B[1] * x0 + B[4] * y0 + B[7] * z0, hz + B[2] * x0 + B[5] * y0 + B[8] * z0);
    };
    const { x: nx, y: ny, z: nz } = sway(this.neck, this.neckNow);
    const { x: kx, y: ky, z: kz } = sway(this.wrist, this.wristNow);
    const wH = this.wHead, wB = this.wBody, wK = this.wHand, wY = this.wBounce;
    for (let i = 0, j = 0; i < wH.length; i++, j += 3) {
      let x = R[j], y = R[j + 1], z = R[j + 2], a = RN[j], b = RN[j + 1], c = RN[j + 2];
      if (wY) y += dy * wY[i];
      const wb = wB[i];
      if (wb > 0) {
        const dx = x - hx, dy = y - hy, dz = z - hz;
        x += wb * (hx + B[0] * dx + B[3] * dy + B[6] * dz - x);
        y += wb * (hy + B[1] * dx + B[4] * dy + B[7] * dz - y);
        z += wb * (hz + B[2] * dx + B[5] * dy + B[8] * dz - z);
        const ra = B[0] * a + B[3] * b + B[6] * c, rb = B[1] * a + B[4] * b + B[7] * c, rc = B[2] * a + B[5] * b + B[8] * c;
        a += wb * (ra - a); b += wb * (rb - b); c += wb * (rc - c);
      }
      const wk = wK ? wK[i] : 0;
      if (wk > 0) {
        const dx = x - kx, dy2 = y - ky, dz = z - kz;
        x += wk * (kx + K[0] * dx + K[3] * dy2 + K[6] * dz - x);
        y += wk * (ky + K[1] * dx + K[4] * dy2 + K[7] * dz - y);
        z += wk * (kz + K[2] * dx + K[5] * dy2 + K[8] * dz - z);
        const ra = K[0] * a + K[3] * b + K[6] * c, rb = K[1] * a + K[4] * b + K[7] * c, rc = K[2] * a + K[5] * b + K[8] * c;
        a += wk * (ra - a); b += wk * (rb - b); c += wk * (rc - c);
      }
      const wh = wH[i];
      if (wh > 0) {
        const dx = x - nx, dy = y - ny, dz = z - nz;
        x += wh * (nx + H[0] * dx + H[3] * dy + H[6] * dz - x);
        y += wh * (ny + H[1] * dx + H[4] * dy + H[7] * dz - y);
        z += wh * (nz + H[2] * dx + H[5] * dy + H[8] * dz - z);
        const ra = H[0] * a + H[3] * b + H[6] * c, rb = H[1] * a + H[4] * b + H[7] * c, rc = H[2] * a + H[5] * b + H[8] * c;
        a += wh * (ra - a); b += wh * (rb - b); c += wh * (rc - c);
      }
      P[j] = x; P[j + 1] = y; P[j + 2] = z; N[j] = a; N[j + 1] = b; N[j + 2] = c;
    }
    this.pos.needsUpdate = this.nrm.needsUpdate = true;
    this.atRest = false;
    this.dirty = true;
  }

  /** before picking: the BVH follows the moved vertices (once per frame at most) */
  sync() {
    if (!this.dirty) return;
    this.dirty = false;
    const bt = (this.mesh.geometry as unknown as { boundsTree?: { refit(): void } }).boundsTree;
    bt?.refit();
  }

  private tri = new THREE.Triangle();
  private bary = new THREE.Vector3();
  private va = new THREE.Vector3(); private vb = new THREE.Vector3(); private vc = new THREE.Vector3();

  /** the spot of the rest pose (world space) under a hit on the moving mesh: what the paint mask is baked for */
  restPoint(hit: THREE.Intersection): THREE.Vector3 {
    const f = hit.face;
    if (!f) return hit.point.clone();
    const P = this.pos.array as Float32Array, R = this.rest;
    const local = this.mesh.worldToLocal(hit.point.clone());
    this.va.fromArray(P, f.a * 3); this.vb.fromArray(P, f.b * 3); this.vc.fromArray(P, f.c * 3);
    this.tri.set(this.va, this.vb, this.vc).getBarycoord(local, this.bary);
    const b = this.bary, out = new THREE.Vector3();
    out.x = R[f.a * 3] * b.x + R[f.b * 3] * b.y + R[f.c * 3] * b.z;
    out.y = R[f.a * 3 + 1] * b.x + R[f.b * 3 + 1] * b.y + R[f.c * 3 + 1] * b.z;
    out.z = R[f.a * 3 + 2] * b.x + R[f.b * 3 + 2] * b.y + R[f.c * 3 + 2] * b.z;
    return out.applyMatrix4(this.mesh.matrixWorld);
  }
}
