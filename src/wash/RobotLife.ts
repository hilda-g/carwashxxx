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
  /** also moves with the head: everything within r[0] of this centre, fading out by r[1] (a head bowed forward: chin, jaw, neck) */
  headBall?: { c: V3; r: [number, number] };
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
  /**
   * hips of a crawling pose: whatever lies past `pivot` along `axis` (fading in over `band`)
   * sways and rolls slowly about the pivot; below the `floor` y band (knees, shins) stays put
   */
  hips?: { pivot: V3; axis: V3; band: [number, number]; floor: [number, number] };
  /**
   * loose hair: the mesh piece connected to `seed` inside `box` drifts in a slow breeze, nothing at `root`
   * (a y) and fully `len` below it, so the tips move most; `amp` = the tips' swing in mesh units.
   * Hair grown into the body (one connected mesh) is marked in the GLB instead: `attr` names a per-vertex
   * 0..1 attribute baked by the pipeline (e.g. '_hair'), used in place of seed/box.
   * Or `boxes`: everything inside any of these boxes (loose ribbons in thin pieces that a flood can't gather).
   */
  hair?: { seed?: V3; box?: [V3, V3]; attr?: string; boxes?: [V3, V3][]; root: number; len: number; amp?: number };
  /**
   * breathing chest: inside the ellipsoid (centre `c`, radii scaled by `s`, full within r[0], none past r[1])
   * the chest rises along `dir` with each breath (`amp` mesh units) and wobbles a little after the hip bob
   */
  chest?: { c: V3; s?: V3; r: [number, number]; dir?: V3; amp?: number };
  /**
   * wings (gull-wing doors): the piece connected to `seed` inside `box` flaps slowly up and down about
   * `pivot` (its inner end), `deg` degrees; it eases in over the first few cm so it bends off the body
   */
  wings?: { pivot: V3; seed: V3; box: [V3, V3]; deg?: number; phase?: number }[];
  /** closed eyelid colours (sRGB hex): skin and the eyeshadow near the lashes */
  lidSkin?: string;
  lidShadow?: string;
}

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
  private wHips: Float32Array | null = null;
  private wHair: Float32Array | null = null;
  private wChest: Float32Array | null = null;
  private wings: { w: Float32Array; pivot: THREE.Vector3; axis: THREE.Vector3; deg: number; phase: number; m: THREE.Matrix3 }[] = [];
  private chestDir = new THREE.Vector3(0, 1, 0.3).normalize();
  private chestAmp = 0.008;
  /** the chest's own spring: follows the hip bob a beat late, so it overshoots a little */
  private jig = { y: 0, v: 0 };
  private chestNow = 0;
  private hairAmp = 0.02;
  private tNow = 0;
  private hipsPivot = new THREE.Vector3();
  private mHips = new THREE.Matrix3();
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
  };
  private nextBlink = 1.5;
  private blinkT = -1;
  private double = false;
  /** a held squint (pleased) until this time */
  private squintUntil = 0;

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
      if (def.headBall) {
        const b = def.headBall, d = Math.hypot(x - b.c[0], y - b.c[1], z - b.c[2]);
        this.wHead[i] = Math.max(this.wHead[i], 1 - ss(b.r[0], b.r[1], d));
      }
      this.wBody[i] = ss(def.hipBand[0], def.hipBand[1], y);
    }

    if (def.bounce) {
      this.bounceBand = def.bounce;
      this.wBounce = new Float32Array(n);
      for (let i = 0; i < n; i++) this.wBounce[i] = ss(def.bounce[0], def.bounce[1], this.rest[i * 3 + 1]);
    }
    if (def.hips) {
      const h = def.hips, ax = new THREE.Vector3(...h.axis).normalize();
      this.hipsPivot.set(...h.pivot);
      this.wHips = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const x = this.rest[i * 3] - h.pivot[0], y = this.rest[i * 3 + 1], z = this.rest[i * 3 + 2] - h.pivot[2];
        const along = x * ax.x + (y - h.pivot[1]) * ax.y + z * ax.z;
        this.wHips[i] = ss(h.band[0], h.band[1], along) * ss(h.floor[0], h.floor[1], y);
      }
    }
    if (def.hair) {
      const h = def.hair, baked = h.attr ? g.attributes[h.attr] : undefined;
      let mask: Uint8Array | null = null;
      if (!baked) {
        mask = h.seed && h.box ? this.floodMask(h.seed, h.box, g.index) : new Uint8Array(n);
        for (const [lo, hi] of h.boxes ?? []) for (let i = 0; i < n; i++) {
          const x = this.rest[i * 3], y = this.rest[i * 3 + 1], z = this.rest[i * 3 + 2];
          if (x >= lo[0] && x <= hi[0] && y >= lo[1] && y <= hi[1] && z >= lo[2] && z <= hi[2]) mask[i] = 1;
        }
      }
      this.hairAmp = h.amp ?? 0.02;
      this.wHair = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const m = baked ? baked.getX(i) : mask![i];
        if (m > 0) this.wHair[i] = m * ss(0, h.len, h.root - this.rest[i * 3 + 1]);
      }
    }
    if (def.chest) {
      const ch = def.chest, s = ch.s ?? [1, 1, 1];
      if (ch.dir) this.chestDir.set(...ch.dir).normalize();
      this.chestAmp = ch.amp ?? 0.008;
      this.wChest = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const d = Math.hypot((this.rest[i * 3] - ch.c[0]) / s[0], (this.rest[i * 3 + 1] - ch.c[1]) / s[1], (this.rest[i * 3 + 2] - ch.c[2]) / s[2]);
        this.wChest[i] = 1 - ss(ch.r[0], ch.r[1], d);
      }
    }
    for (const wd of def.wings ?? []) {
      const mask = this.floodMask(wd.seed, wd.box, g.index);
      const pivot = new THREE.Vector3(...wd.pivot), dir = new THREE.Vector3(...wd.seed).sub(pivot).normalize();
      const axis = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
      const w = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        if (!mask[i]) continue;
        const along = (this.rest[i * 3] - pivot.x) * dir.x + (this.rest[i * 3 + 1] - pivot.y) * dir.y + (this.rest[i * 3 + 2] - pivot.z) * dir.z;
        w[i] = ss(0, 0.12, along);
      }
      this.wings.push({ w, pivot, axis, deg: wd.deg ?? 4, phase: wd.phase ?? 0, m: new THREE.Matrix3() });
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

  /** the mesh piece connected to `seed` through triangles inside `box` (vertices welded by position) */
  private floodMask(seedP: V3, box: [V3, V3], index: THREE.BufferAttribute | null) {
    const R = this.rest, n = R.length / 3, [lo, hi] = box;
    const inBox = new Uint8Array(n), weld = new Int32Array(n).fill(-1), ids = new Map<string, number>();
    for (let i = 0; i < n; i++) {
      const x = R[i * 3], y = R[i * 3 + 1], z = R[i * 3 + 2];
      if (x < lo[0] || x > hi[0] || y < lo[1] || y > hi[1] || z < lo[2] || z > hi[2]) continue;
      inBox[i] = 1;
      const k = `${Math.round(x * 1e4)},${Math.round(y * 1e4)},${Math.round(z * 1e4)}`;
      let id = ids.get(k);
      if (id === undefined) { id = ids.size; ids.set(k, id); }
      weld[i] = id;
    }
    const parent = Array.from({ length: ids.size }, (_, i) => i);
    const find = (x: number): number => { while (parent[x] !== x) { parent[x] = parent[parent[x]]; x = parent[x]; } return x; };
    const tris = index ? index.count / 3 : n / 3;
    for (let t = 0; t < tris; t++) {
      const a = index ? index.getX(t * 3) : t * 3, b = index ? index.getX(t * 3 + 1) : t * 3 + 1, c = index ? index.getX(t * 3 + 2) : t * 3 + 2;
      if (!inBox[a] || !inBox[b] || !inBox[c]) continue;
      parent[find(weld[b])] = find(weld[a]); parent[find(weld[c])] = find(weld[a]);
    }
    let seed = -1, best = Infinity;
    for (let i = 0; i < n; i++) {
      if (!inBox[i]) continue;
      const d = (R[i * 3] - seedP[0]) ** 2 + (R[i * 3 + 1] - seedP[1]) ** 2 + (R[i * 3 + 2] - seedP[2]) ** 2;
      if (d < best) { best = d; seed = i; }
    }
    const mask = new Uint8Array(n);
    if (seed < 0) return mask;
    const root = find(weld[seed]);
    for (let i = 0; i < n; i++) if (inBox[i] && find(weld[i]) === root) mask[i] = 1;
    return mask;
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
          uniform vec3 uLidSkin, uLidShadow;`)
        .replace('#include <map_fragment>', `#include <map_fragment>
          if (uBlink > 0.001) for (int i = 0; i < ${MAX_EYES}; i++) {
            if (i >= uEyeN) break;
            vec3 d = vLifeRest - uEyeC[i];
            float ex = dot(d, uEyeX[i]), ey = dot(d, uEyeY[i]);
            if (abs(ex) >= 1.0 || abs(d.z) > 0.04) continue;
            float s = sqrt(1.0 - ex * ex);
            float top = uEyeUD[i].x * s, bot = -uEyeUD[i].y * s;
            // the lid edge slides from the top of the eye down to just above the lower lashes, bowed like a smile
            float edge = mix(top, bot * 0.75, uBlink);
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
    mat.customProgramCacheKey = () => prevKey() + '|life-v1';
    mat.needsUpdate = true;
  }

  /** engine running: a fine shudder of everything above the knees (mesh units), set by the game */
  shake = 0;
  private sh = { x: 0, y: 0, z: 0 };

  /** a blip of the throttle: her hips jolt */
  rev(strength = 1) { this.bob.v -= 0.07 * strength; this.bob.next = Math.max(this.bob.next, this.tNow + 1.5); }

  /** the player touched her: pleased (head tilts, eyes half close) or not (she jerks back, blinks) */
  reactTo(pleased: boolean, t: number) {
    if (pleased) { this.react.vRoll += 0.9; this.react.vPitch += 0.25; this.squintUntil = t + 0.7; }
    else { this.react.vPitch -= 1.4; this.blinkT = t; }
  }

  private tmpQ = new THREE.Quaternion();
  private tmpE = new THREE.Euler();
  private mBody = new THREE.Matrix3();
  private mHead = new THREE.Matrix3();
  private m4 = new THREE.Matrix4();
  private camL = new THREE.Vector3();
  private neckNow = new THREE.Vector3();
  private wristNow = new THREE.Vector3();
  private bounceBand: [number, number] = [0, 1];

  /** one frame of life; `cam` = camera world position */
  update(dt: number, t: number, cam: THREE.Vector3) {
    dt = Math.min(dt, 0.05);
    this.tNow = t;
    const a = this.shake;
    // a smooth low hum (well under the frame rate, so it never aliases into a jitter)
    this.sh.x = a * (Math.sin(t * 47) * 0.6 + Math.sin(t * 29 + 1) * 0.4);
    this.sh.y = a * (Math.sin(t * 41 + 2) * 0.6 + Math.sin(t * 23) * 0.4);
    this.sh.z = a * 0.5 * Math.sin(t * 37 + 3);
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
    this.mHead.setFromMatrix4(this.m4.makeRotationFromQuaternion(qH));
    // --- upper body: a slow sway about the hips
    this.tmpE.set(D(0.6) * Math.sin(t * 0.41 + 0.4), D(0.5) * Math.sin(t * 0.23 + 1.0), D(0.8) * Math.sin(t * 0.53 + 2.0));
    this.mBody.setFromMatrix4(this.m4.makeRotationFromEuler(this.tmpE));
    // --- hips: a soft springy bob, kicked every 2–4 s
    const bob = this.bob;
    if (this.wBounce && t >= bob.next) { bob.v -= 0.055 + Math.random() * 0.025; bob.next = t + 2 + Math.random() * 2; }
    bob.v += (-bob.y * 60 - bob.v * 4) * dt; bob.y += bob.v * dt;
    // --- crawling hips: a slow side-to-side sway with a little roll, like a lazy figure of eight
    if (this.wHips) {
      this.tmpE.set(D(1.2) * Math.sin(t * 0.31 + 0.5) + bob.y * 2, D(3.2) * Math.sin(t * 0.62), D(2.0) * Math.sin(t * 0.62 + 1.2));
      this.mHips.setFromMatrix4(this.m4.makeRotationFromEuler(this.tmpE));
    }
    // --- chest: a slow breath (about 15 a minute) plus a soft wobble trailing the hip bob
    if (this.wChest) {
      const j = this.jig;
      j.v += ((bob.y - j.y) * 70 - j.v * 5) * dt; j.y += j.v * dt;
      const breath = 0.5 - 0.5 * Math.cos(t * 1.6);
      this.chestNow = this.chestAmp * breath + (j.y - bob.y) * 1.6;
    }
    // --- wings: a slow, uneven flap (a lift with each breath of the hips)
    for (const wg of this.wings) {
      const a = D(wg.deg) * (0.65 * Math.sin(t * 0.75 + wg.phase) + 0.35 * Math.sin(t * 1.4 + wg.phase * 2 + 1)) - bob.y * 3;
      wg.m.setFromMatrix4(this.m4.makeRotationAxis(wg.axis, a));
    }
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
    if (t < this.squintUntil) b = Math.max(b, 0.7);
    this.uniforms.uBlink.value = b;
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
    const wH = this.wHead, wB = this.wBody, wK = this.wHand, wY = this.wBounce, wP = this.wHips;
    const S = this.mHips.elements, px = this.hipsPivot.x, py = this.hipsPivot.y, pz = this.hipsPivot.z;
    const wR = this.wHair, hA = this.hairAmp, tt = this.tNow;
    const sx = this.sh.x, sy = this.sh.y, sz = this.sh.z;
    const wC = this.wChest, cd = this.chestDir, ca = this.chestNow, wgs = this.wings;
    for (let i = 0, j = 0; i < wH.length; i++, j += 3) {
      let x = R[j], y = R[j + 1], z = R[j + 2], a = RN[j], b = RN[j + 1], c = RN[j + 2];
      if (wY) { const k = wY[i]; y += (dy + sy) * k; x += sx * k; z += sz * k; }
      const wp = wP ? wP[i] : 0;
      if (wp > 0) {
        const dx = x - px, dy2 = y - py, dz = z - pz;
        x += wp * (px + S[0] * dx + S[3] * dy2 + S[6] * dz - x);
        y += wp * (py + S[1] * dx + S[4] * dy2 + S[7] * dz - y);
        z += wp * (pz + S[2] * dx + S[5] * dy2 + S[8] * dz - z);
        const ra = S[0] * a + S[3] * b + S[6] * c, rb = S[1] * a + S[4] * b + S[7] * c, rc = S[2] * a + S[5] * b + S[8] * c;
        a += wp * (ra - a); b += wp * (rb - b); c += wp * (rc - c);
      }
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
      for (const wg of wgs) {
        const ww = wg.w[i];
        if (ww <= 0) continue;
        const e = wg.m.elements, p = wg.pivot, dx = x - p.x, dy3 = y - p.y, dz = z - p.z;
        x += ww * (p.x + e[0] * dx + e[3] * dy3 + e[6] * dz - x);
        y += ww * (p.y + e[1] * dx + e[4] * dy3 + e[7] * dz - y);
        z += ww * (p.z + e[2] * dx + e[5] * dy3 + e[8] * dz - z);
        const ra = e[0] * a + e[3] * b + e[6] * c, rb = e[1] * a + e[4] * b + e[7] * c, rc = e[2] * a + e[5] * b + e[8] * c;
        a += ww * (ra - a); b += ww * (rb - b); c += ww * (rc - c);
      }
      const wc = wC ? wC[i] : 0;
      if (wc > 0) { x += wc * cd.x * ca; y += wc * cd.y * ca; z += wc * cd.z * ca; }
      const wr = wR ? wR[i] : 0;
      if (wr > 0) {
        // a slow breeze: a wave runs down the strands, the tips swing most
        const ry = R[j + 1];
        x += wr * hA * (0.6 * Math.sin(tt * 1.1 + ry * 6) + 0.4 * Math.sin(tt * 0.53 + 1.7 + ry * 3));
        z += wr * hA * 0.7 * (0.6 * Math.sin(tt * 0.9 + 1 + ry * 5) + 0.4 * Math.sin(tt * 0.41 + ry * 2));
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
