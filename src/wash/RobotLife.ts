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
  /** which way the face looks at rest */
  look: V3;
  /** hip pivot and the y band above which the upper body sways */
  hip: V3;
  hipBand: [number, number];
  eyes?: EyeDef[];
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
      this.wBody[i] = ss(def.hipBand[0], def.hipBand[1], y);
    }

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
    this.mHead.setFromMatrix4(this.m4.makeRotationFromQuaternion(qH));
    // --- upper body: a slow sway about the hips
    this.tmpE.set(D(0.6) * Math.sin(t * 0.41 + 0.4), D(0.5) * Math.sin(t * 0.23 + 1.0), D(0.8) * Math.sin(t * 0.53 + 2.0));
    this.mBody.setFromMatrix4(this.m4.makeRotationFromEuler(this.tmpE));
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
    if (this.atRest) return;
    (this.pos.array as Float32Array).set(this.rest);
    (this.nrm.array as Float32Array).set(this.restN);
    this.pos.needsUpdate = this.nrm.needsUpdate = true;
    this.atRest = true;
    this.dirty = true;
  }

  private deform() {
    const P = this.pos.array as Float32Array, N = this.nrm.array as Float32Array, R = this.rest, RN = this.restN;
    const B = this.mBody.elements, H = this.mHead.elements; // column-major
    const hx = this.hip.x, hy = this.hip.y, hz = this.hip.z;
    // where the neck pivot is after the body sway (the neck moves fully with the body)
    const n0x = this.neck.x - hx, n0y = this.neck.y - hy, n0z = this.neck.z - hz;
    const nx = hx + B[0] * n0x + B[3] * n0y + B[6] * n0z, ny = hy + B[1] * n0x + B[4] * n0y + B[7] * n0z, nz = hz + B[2] * n0x + B[5] * n0y + B[8] * n0z;
    this.neckNow.set(nx, ny, nz);
    const wH = this.wHead, wB = this.wBody;
    for (let i = 0, j = 0; i < wH.length; i++, j += 3) {
      let x = R[j], y = R[j + 1], z = R[j + 2], a = RN[j], b = RN[j + 1], c = RN[j + 2];
      const wb = wB[i];
      if (wb > 0) {
        const dx = x - hx, dy = y - hy, dz = z - hz;
        x += wb * (hx + B[0] * dx + B[3] * dy + B[6] * dz - x);
        y += wb * (hy + B[1] * dx + B[4] * dy + B[7] * dz - y);
        z += wb * (hz + B[2] * dx + B[5] * dy + B[8] * dz - z);
        const ra = B[0] * a + B[3] * b + B[6] * c, rb = B[1] * a + B[4] * b + B[7] * c, rc = B[2] * a + B[5] * b + B[8] * c;
        a += wb * (ra - a); b += wb * (rb - b); c += wb * (rc - c);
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
