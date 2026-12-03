import * as THREE from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { ceramicTiles, brushedSteel, wetConcrete } from './materials';
import { washStation, hoseReel, windowBand, wallPipe, columnGuard } from './props';

/**
 * The 3D car-wash tunnel: wet reflective floor, tiled walls, neon arches, neon signs,
 * spinning brushes, ceiling light bars. Everything is primitives + canvas-drawn textures,
 * no image files. Ported from the earlier Robo Wash experiment and widened so the
 * orbit camera (radius up to 7) can circle the car without passing through walls.
 *
 * Bright parts use colours above 1.0 with toneMapped:false, so only they feed the bloom pass.
 */

/**
 * Cars are normalised to ~2.7 m (the prototype's scale), so the bay is modelled at real-world
 * size and then shrunk by SCALE to keep the same proportion to the car as a real wash bay.
 */
export const SCALE = 0.6;
const W = 16;            // tunnel width (x), before SCALE
const H = 10.5;          // ceiling height: room for 6–7 m robots
const Z_FRONT = 14;      // tunnel ends (z); the car stands at the origin
const Z_BACK = -36;
const LEN = Z_FRONT - Z_BACK;
const Z_MID = (Z_FRONT + Z_BACK) / 2;

const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, srgb = true) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!, w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** Rounded-rectangle arch outline (open at the bottom) as a curve for TubeGeometry */
function archCurve(width: number, height: number, r: number) {
  const p: THREE.Vector3[] = [];
  const add = (x: number, y: number) => p.push(new THREE.Vector3(x, y, 0));
  const a = -width / 2, b = width / 2;
  for (let i = 0; i <= 10; i++) add(a, lerp(0, height - r, i / 10));
  for (let i = 1; i <= 16; i++) { const t = Math.PI - (i / 16) * (Math.PI / 2); add(a + r + Math.cos(t) * r, height - r + Math.sin(t) * r); }
  for (let i = 1; i < 10; i++) add(lerp(a + r, b - r, i / 10), height);
  for (let i = 0; i <= 16; i++) { const t = Math.PI / 2 - (i / 16) * (Math.PI / 2); add(b - r + Math.cos(t) * r, height - r + Math.sin(t) * r); }
  for (let i = 1; i <= 10; i++) add(b, lerp(height - r, 0, i / 10));
  return new THREE.CatmullRomCurve3(p, false, 'catmullrom', 0.1);
}

/** Glowing line-art sign drawn on a canvas, additive */
function neonSign(draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, w: number, h: number, color: THREE.Color) {
  const tex = canvasTex(512, Math.round((512 * h) / w), (g, cw, ch) => {
    g.strokeStyle = g.fillStyle = '#fff';
    g.lineCap = g.lineJoin = 'round';
    g.shadowColor = '#fff';
    g.shadowBlur = 18; draw(g, cw, ch);
    g.shadowBlur = 6; draw(g, cw, ch);
  }, false);
  return new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshBasicMaterial({ map: tex, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }),
  );
}

export class WashBay {
  readonly group = new THREE.Group();
  private brushes: { g: THREE.Group; speed: number }[] = [];
  private reflector: Reflector;
  /** floor mirror resolution relative to the screen (graphics quality) */
  mirrorScale = 0.35;
  /** the key light over the subject; its shadow falls on `shadowCatcher` */
  keySpot!: THREE.SpotLight;
  private shadowCatcher!: THREE.Mesh;
  private dust?: THREE.Points;
  private frame = 0;
  private mirrorFrame = -1;
  private frontDoor!: THREE.Mesh;
  private frontDoorH = 5.2;
  /** brushes spin only when switched on (e.g. during washing) */
  brushesOn = false;
  private rain?: THREE.LineSegments;
  private rainSeed?: Float32Array;
  private rainT = 0;

  constructor(scene: THREE.Scene, width: number, height: number, pixelRatio: number) {
    scene.add(this.group);
    this.group.scale.setScalar(SCALE); // everything below is authored in real-world metres
    scene.background = new THREE.Color(0x070204);
    scene.fog = new THREE.FogExp2(0x1c1618, 0.016);

    // --- floor: true mirror under a semi-transparent wet tile layer
    this.reflector = new Reflector(new THREE.PlaneGeometry(W, LEN), {
      textureWidth: width * pixelRatio * 0.35,
      textureHeight: height * pixelRatio * 0.35,
      color: 0x5c5c5c, // dimmer, softer mirror: wet sheen, not a second scene
      clipBias: 0.003,
    });
    this.reflector.rotation.x = -Math.PI / 2;
    this.reflector.position.set(0, 0, Z_MID);
    this.group.add(this.reflector);

    const floor = new THREE.Mesh(new THREE.PlaneGeometry(W, LEN), wetConcrete([W / 4, LEN / 4]));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0.004, Z_MID);
    floor.receiveShadow = true;
    this.group.add(floor);
    // shadows only: the key light's shadow drawn straight onto the floor, whatever the rest of the lighting
    this.shadowCatcher = new THREE.Mesh(new THREE.PlaneGeometry(W, 24), new THREE.ShadowMaterial({ color: 0x050103, opacity: 0.62 }));
    this.shadowCatcher.rotation.x = -Math.PI / 2;
    this.shadowCatcher.position.set(0, 0.012, 0);
    this.shadowCatcher.receiveShadow = true;
    this.shadowCatcher.renderOrder = 1;
    this.group.add(this.shadowCatcher);
    const hideInMirror: THREE.Object3D[] = [floor, this.shadowCatcher];

    // drain grate across the floor in front of the car
    {
      const t = canvasTex(256, 32, (g, w, h) => {
        g.fillStyle = '#111'; g.fillRect(0, 0, w, h); g.fillStyle = '#3a3a3e';
        for (let x = 0; x < w; x += 8) { g.save(); g.translate(x, 0); g.transform(1, 0, -0.5, 1, 0, 0); g.fillRect(0, 2, 3, h - 4); g.restore(); }
      });
      t.wrapS = THREE.RepeatWrapping; t.repeat.set(10, 1);
      const grate = new THREE.Mesh(new THREE.PlaneGeometry(W, 0.35), new THREE.MeshStandardMaterial({ map: t, metalness: 0.8, roughness: 0.4 }));
      grate.rotation.x = -Math.PI / 2;
      grate.position.set(0, 0.008, 2.6);
      this.group.add(grate);
      hideInMirror.push(grate);
    }
    // the mirror must not see the layers lying on top of it
    const before = this.reflector.onBeforeRender;
    this.reflector.onBeforeRender = (...args) => {
      // once per frame: extra passes (ambient occlusion) reuse this frame's reflection
      if (this.mirrorFrame === this.frame) return;
      this.mirrorFrame = this.frame;
      for (const o of hideInMirror) { o.userData.v = o.visible; o.visible = false; }
      before.apply(this.reflector, args);
      for (const o of hideInMirror) o.visible = o.userData.v;
    };

    // --- walls: glossy black ceramic tiles above a brushed-steel splash band, steel pilasters, windows, pipes
    const WAINSCOT = 1.2;
    const tileMat = (len: number, h: number) => ceramicTiles({ color: '#121214', grout: '#34353a', perTex: 4, repeat: [len / 1.2, h / 1.2], roughness: 0.1, streak: '170,170,180' });
    const steelBand = (len: number) => brushedSteel([len / 2.4, 1], 2);
    const wallSection = (len: number) => {
      const g = new THREE.Group();
      const upper = new THREE.Mesh(new THREE.PlaneGeometry(len, H - WAINSCOT), tileMat(len, H - WAINSCOT));
      upper.position.y = WAINSCOT + (H - WAINSCOT) / 2;
      const lower = new THREE.Mesh(new THREE.PlaneGeometry(len, WAINSCOT), steelBand(len));
      lower.position.y = WAINSCOT / 2;
      const rail = new THREE.Mesh(new THREE.BoxGeometry(len, 0.06, 0.05), new THREE.MeshStandardMaterial({ color: 0xc9ccd0, metalness: 0.9, roughness: 0.3 }));
      rail.position.set(0, WAINSCOT, 0.025);
      g.add(upper, lower, rail);
      return g;
    };
    const pilasterMat = brushedSteel([1, 3]);
    for (const s of [-1, 1]) {
      const wall = wallSection(LEN);
      wall.position.set((s * W) / 2, 0, Z_MID);
      wall.rotation.y = (-s * Math.PI) / 2;
      this.group.add(wall);
      // things mounted on this wall: local +z points into the room
      const mount = (o: THREE.Object3D, z: number, y: number) => {
        o.position.set((s * W) / 2 - s * 0.01, y, z);
        o.rotation.y = (-s * Math.PI) / 2;
        this.group.add(o);
      };
      const band = windowBand(LEN - 4);
      mount(band, Z_MID, H - 0.9);
      mount(wallPipe(LEN - 1), Z_MID, 2.5);
      mount(wallPipe(LEN - 1, 0.035), Z_MID, 2.7);
      for (let z = Z_FRONT - 3; z > Z_BACK + 2; z -= 6) {
        const col = new THREE.Mesh(new THREE.BoxGeometry(0.5, H, 0.3), pilasterMat);
        mount(col, z, H / 2);
        const guard = columnGuard();
        mount(guard, z, 0.55);
        guard.translateZ(0.3);
      }
      // a wash post and a hose reel in each bay along the wall
      for (const z of [-3.6, -12.6, -21.6]) {
        const st = washStation(); mount(st, z, 0); st.translateZ(0.17);
        const reel = hoseReel(); mount(reel, z - 1.8, 2.0); reel.translateZ(0.04);
      }
    }
    // human-sized things by the walls: they show how big the giants are
    {
      const alu = new THREE.MeshStandardMaterial({ color: 0xb8bcc2, roughness: 0.35, metalness: 0.9 });
      const orange = new THREE.MeshStandardMaterial({ color: 0xe0571a, roughness: 0.55 });
      const blue = new THREE.MeshStandardMaterial({ color: 0x1e5fb8, roughness: 0.5 });
      // 2 m stepladder leaning on the left wall
      const ladder = new THREE.Group();
      for (const x of [-0.24, 0.24]) {
        const r = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.1, 0.08), alu); r.position.set(x, 1.05, 0); ladder.add(r);
      }
      for (let i = 0; i < 7; i++) {
        const st = new THREE.Mesh(new THREE.BoxGeometry(0.48, 0.03, 0.1), alu); st.position.set(0, 0.25 + i * 0.28, 0); ladder.add(st);
      }
      ladder.position.set(-W / 2 + 0.45, 0, 2.6); ladder.rotation.set(0, Math.PI / 2, -0.18);
      ladder.rotation.order = 'YXZ'; ladder.rotation.x = -0.2;
      // bucket with a sponge
      const bucket = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.14, 0.32, 20, 1, true), blue);
      bucket.position.set(-W / 2 + 1.1, 0.16, 1.2);
      const bottom = new THREE.Mesh(new THREE.CircleGeometry(0.14, 20), blue); bottom.rotation.x = -Math.PI / 2; bottom.position.set(-W / 2 + 1.1, 0.01, 1.2);
      const sp = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.07, 0.1), new THREE.MeshStandardMaterial({ color: 0xffd23a, roughness: 0.9 }));
      sp.position.set(-W / 2 + 1.1, 0.33, 1.2); sp.rotation.y = 0.5;
      // cleaning trolley on the right
      const cart = new THREE.Group();
      for (const y of [0.25, 0.85]) { const sh = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.04, 0.5), orange); sh.position.y = y; cart.add(sh); }
      for (const x of [-0.42, 0.42]) for (const z of [-0.22, 0.22]) {
        const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.9), alu); leg.position.set(x, 0.5, z); cart.add(leg);
        const wh = new THREE.Mesh(new THREE.SphereGeometry(0.04, 10, 8), new THREE.MeshStandardMaterial({ color: 0x111111 })); wh.position.set(x, 0.04, z); cart.add(wh);
      }
      for (const [x, c] of [[-0.25, 0xe8e8e8], [0, 0x2a9d4a], [0.22, 0xd81e2a]] as const) {
        const bt = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.3, 12), new THREE.MeshStandardMaterial({ color: c, roughness: 0.3 }));
        bt.position.set(x, 1.02, 0); cart.add(bt);
      }
      cart.position.set(W / 2 - 0.7, 0, 2.4); cart.rotation.y = -Math.PI / 2 + 0.2;
      this.group.add(ladder, bucket, bottom, sp, cart);
    }
    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(W, LEN), new THREE.MeshStandardMaterial({ color: 0x3a3c40, roughness: 0.45, metalness: 0.7 }));
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(0, H, Z_MID);
    this.group.add(ceiling);

    // ceiling light bars in two rows
    const barMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.35, 1.35, 1.4), toneMapped: false });
    const barGeo = new THREE.BoxGeometry(2.6, 0.05, 0.22);
    for (let z = Z_FRONT - 2; z > Z_BACK; z -= 4.5) for (const x of [-2.6, 2.6]) {
      const bar = new THREE.Mesh(barGeo, barMat);
      bar.position.set(x, H - 0.08, z);
      this.group.add(bar);
    }

    // chrome pipe across the ceiling with red nozzles
    const chrome = new THREE.MeshStandardMaterial({ color: 0xd9d9df, metalness: 1, roughness: 0.12 });
    {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, W - 1, 20), chrome);
      pipe.rotation.z = Math.PI / 2;
      pipe.position.set(0, H - 0.9, 0.3);
      this.group.add(pipe);
      for (const x of [-5.2, 5.2]) {
        const drop = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.9, 16), chrome);
        drop.position.set(x, H - 1.3, 0.3);
        const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.15, 0.1, 0.12, 20), new THREE.MeshBasicMaterial({ color: new THREE.Color(1.7, 0.1, 0.12), toneMapped: false }));
        nozzle.position.set(x, H - 1.78, 0.3);
        this.group.add(drop, nozzle);
      }
    }

    // garage doors with glowing windows at both ends, so the 360° camera never sees an open tunnel
    const doorTex = canvasTex(512, 384, (g, w, h) => {
      g.fillStyle = '#1b1719'; g.fillRect(0, 0, w, h);
      for (let y = 0; y < h; y += 10) { g.fillStyle = y % 20 ? '#252022' : '#141012'; g.fillRect(0, y, w, 5); }
      for (let i = 0; i < 6; i++) {
        const gr = g.createLinearGradient(0, 120, 0, 150);
        gr.addColorStop(0, '#ffb4a8'); gr.addColorStop(1, '#ff6b5e');
        g.fillStyle = gr; g.fillRect(40 + i * 75, 118, 62, 30);
      }
    });
    const doorMat = new THREE.MeshStandardMaterial({ map: doorTex, emissive: 0xffffff, emissiveMap: doorTex, emissiveIntensity: 0.18, roughness: 0.6 });
    const DW = 7, DH = 5.2;
    // back wall: solid, with a closed door
    {
      const end = wallSection(W);
      end.position.set(0, 0, Z_BACK + 0.01);
      const door = new THREE.Mesh(new THREE.PlaneGeometry(DW, DH), doorMat);
      door.position.set(0, DH / 2, Z_BACK + 0.04);
      this.group.add(end, door);
    }
    // front wall: an opening with a roll-up door; cars drive in through it
    {
      const side = (W - DW) / 2;
      for (const sx of [-1, 1]) {
        const piece = wallSection(side);
        piece.position.set(sx * (DW / 2 + side / 2), 0, Z_FRONT - 0.01);
        piece.rotation.y = Math.PI;
        this.group.add(piece);
      }
      const lintel = new THREE.Mesh(new THREE.PlaneGeometry(DW, H - DH), ceramicTiles({ color: '#121214', grout: '#34353a', perTex: 4, repeat: [DW / 1.2, (H - DH) / 1.2], roughness: 0.1, streak: '170,170,180' }));
      lintel.position.set(0, DH + (H - DH) / 2, Z_FRONT - 0.01); lintel.rotation.y = Math.PI;
      this.group.add(lintel);
      this.frontDoor = new THREE.Mesh(new THREE.PlaneGeometry(DW, DH), doorMat);
      this.frontDoor.position.set(0, DH / 2, Z_FRONT - 0.04); this.frontDoor.rotation.y = Math.PI;
      this.frontDoorH = DH;
      this.group.add(this.frontDoor);
      // outside: foggy rainy night — no literal city, just haze, bokeh and rain in the door frame
      const street = new THREE.Mesh(new THREE.PlaneGeometry(DW + 6, 10), new THREE.MeshStandardMaterial({ color: 0x08090c, roughness: 0.15, metalness: 0.5 }));
      street.rotation.x = -Math.PI / 2; street.position.set(0, -0.005, Z_FRONT + 5);
      const haze = canvasTex(64, 256, (g, w, h) => {
        const sky = g.createLinearGradient(0, 0, 0, h);
        sky.addColorStop(0, '#04050a'); sky.addColorStop(0.45, '#0e1220'); sky.addColorStop(0.68, '#2a2836');
        sky.addColorStop(0.78, '#161822'); sky.addColorStop(1, '#07080c');
        g.fillStyle = sky; g.fillRect(0, 0, w, h);
      });
      const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(DW + 14, H + 4), new THREE.MeshBasicMaterial({ map: haze, fog: false }));
      backdrop.position.set(0, (H + 4) / 2 - 1, Z_FRONT + 10); backdrop.rotation.y = Math.PI;
      this.group.add(street, backdrop);
      // out-of-focus lights in the fog
      const dot = canvasTex(64, 64, (g, w) => {
        const gr = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
        gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr; g.fillRect(0, 0, w, w);
      });
      const tints = [0xffb060, 0xffb060, 0x5fd8d0, 0xff3048, 0xffd8a0];
      let seed = 7;
      const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
      for (let i = 0; i < 14; i++) {
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: dot, color: tints[i % tints.length], transparent: true,
          opacity: 0.08 + rnd() * 0.12, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
        const sz = 1.1 + rnd() * 1.4;
        sp.scale.set(sz, sz, 1);
        sp.position.set((rnd() - 0.5) * (DW + 4), 0.6 + rnd() * 2.6, Z_FRONT + 6 + rnd() * 3);
        this.group.add(sp);
      }
      // slanted rain streaks in and beyond the doorway
      const N = 300, pos = new Float32Array(N * 6);
      this.rainSeed = new Float32Array(N * 3);
      for (let i = 0; i < N; i++) {
        this.rainSeed[i * 3] = (rnd() - 0.5) * 7;
        this.rainSeed[i * 3 + 1] = rnd() * 5;
        this.rainSeed[i * 3 + 2] = Z_FRONT + 0.3 + rnd() * 5.7;
      }
      const rg = new THREE.BufferGeometry();
      rg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      this.rain = new THREE.LineSegments(rg, new THREE.LineBasicMaterial({ color: 0x9fb0c8, transparent: true, opacity: 0.35, fog: false }));
      this.rain.frustumCulled = false;
      this.group.add(this.rain);
      this.stepRain(0);
    }

    // --- neon arches
    const neonRed = new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 0.07, 0.12), toneMapped: false });
    const neonWhite = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.7, 1.6, 1.65), toneMapped: false });
    // the arch right behind the camera is often in frame: same shape, much quieter
    const dimRed = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.9, 0.03, 0.05), toneMapped: false });
    const dimWhite = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.6, 0.58, 0.6), toneMapped: false });
    const hazard = canvasTex(64, 256, (g, w, h) => {
      g.fillStyle = '#111'; g.fillRect(0, 0, w, h); g.fillStyle = '#d0121e';
      for (let y = -w; y < h; y += 40) { g.beginPath(); g.moveTo(0, y); g.lineTo(w, y + w); g.lineTo(w, y + w + 20); g.lineTo(0, y + 20); g.fill(); }
    });
    const arch = (z: number, lights: boolean, dim = false) => {
      const red = dim ? dimRed : neonRed, whiteM = dim ? dimWhite : neonWhite;
      const g = new THREE.Group();
      const aw = 11.8, ah = 6.3, ar = 1.3;
      g.add(new THREE.Mesh(new THREE.TubeGeometry(archCurve(aw, ah, ar), 200, 0.22, 12), chrome));
      const inner = new THREE.Mesh(new THREE.TubeGeometry(archCurve(aw - 0.62, ah - 0.31, ar - 0.3), 200, 0.05, 8), red);
      inner.position.z = 0.12;
      const outer = new THREE.Mesh(new THREE.TubeGeometry(archCurve(aw + 0.6, ah + 0.3, ar + 0.3), 200, 0.04, 8), red);
      outer.position.z = 0.05;
      const white = new THREE.Mesh(new THREE.TubeGeometry(archCurve(aw - 1.1, ah - 0.55, ar - 0.5), 200, 0.03, 8), whiteM);
      white.position.z = 0.1;
      g.add(inner, outer, white);
      for (const s of [-1, 1]) {
        const post = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1, 0.55), new THREE.MeshStandardMaterial({ map: hazard, roughness: 0.4 }));
        post.position.set((s * aw) / 2, 0.5, 0);
        g.add(post);
        if (lights) {
          const l = new THREE.PointLight(0xff1430, 1.4, 6, 1.8);
          l.position.set(s * (aw / 2 - 0.6), 3.2, 0.6);
          g.add(l);
        }
      }
      g.position.z = z;
      this.group.add(g);
    };
    // the two arches nearest the car carry lights; the far ones are glow only (cheaper)
    // all arches sit outside the camera's orbit radius
    arch(13, false, true);
    arch(-13, true);
    arch(-22, false);
    arch(-30, false);

    // --- neon signs
    const lips = neonSign((g, w, h) => {
      g.lineWidth = 14;
      const x = w / 2, y = h / 2;
      g.beginPath(); g.moveTo(x - 200, y);
      g.bezierCurveTo(x - 120, y - 90, x - 50, y - 110, x, y - 60);
      g.bezierCurveTo(x + 50, y - 110, x + 120, y - 90, x + 200, y);
      g.bezierCurveTo(x + 120, y + 120, x - 120, y + 120, x - 200, y); g.stroke();
      g.beginPath(); g.moveTo(x - 180, y); g.bezierCurveTo(x - 60, y + 20, x + 60, y + 20, x + 180, y); g.stroke();
    }, 1.9, 1, new THREE.Color(2.0, 0.08, 0.14));
    lips.position.set(-W / 2 + 0.05, 3.6, 2); lips.rotation.y = Math.PI / 2;

    const washSign = neonSign((g) => {
      g.lineWidth = 10;
      g.strokeRect(150, 250, 210, 70);
      g.beginPath(); g.moveTo(180, 250); g.lineTo(215, 195); g.lineTo(300, 195); g.lineTo(335, 250); g.stroke();
      g.beginPath(); g.arc(195, 330, 22, 0, 7); g.stroke();
      g.beginPath(); g.arc(315, 330, 22, 0, 7); g.stroke();
      g.beginPath(); g.moveTo(255, 40); g.lineTo(255, 80); g.stroke();
      g.beginPath(); g.arc(255, 105, 40, Math.PI, 0); g.closePath(); g.stroke();
      for (let i = 0; i < 9; i++) { const x = 205 + i * 12.5; g.fillRect(x, 140 + (i % 3) * 12, 5, 5); g.fillRect(x - 6, 168 + (i % 2) * 10, 5, 5); }
      g.font = 'bold italic 92px Arial Black, Arial'; g.textAlign = 'center'; g.fillText('WASH', 255, 470);
    }, 1.6, 1.6, new THREE.Color(1.5, 1.45, 1.5));
    washSign.position.set(W / 2 - 0.05, 3.7, 2); washSign.rotation.y = -Math.PI / 2;

    const title = neonSign((g, w, h) => {
      g.font = 'italic 900 150px Arial Black, Arial'; g.textAlign = 'center'; g.lineWidth = 9;
      g.strokeText('ROBO WASH', w / 2, h / 2 + 50);
    }, 6.5, 1.3, new THREE.Color(2.2, 0.1, 0.18));
    title.position.set(0, H - 2.2, Z_BACK + 0.1);

    // the same sign over the front doors, mirrored to face inward
    const titleFront = title.clone();
    titleFront.position.set(0, H - 2.2, Z_FRONT - 0.1); titleFront.rotation.y = Math.PI;
    this.group.add(lips, washSign, title, titleFront);

    // --- spinning brushes (instanced red/black bristles around a chrome pole)
    const brush = (len = 5.4, reach = 0.85) => {
      const g = new THREE.Group();
      g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, len + 0.9, 12), chrome));
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.25, 0.25, 20), chrome);
      cap.position.y = len / 2 + 0.3; g.add(cap);
      const rings = 40, per = 26;
      const geo = new THREE.BoxGeometry(0.05, 0.11, reach); geo.translate(0, 0, reach / 2);
      const red = new THREE.MeshStandardMaterial({ color: 0xff1424, emissive: 0x6a0008, roughness: 0.5 });
      const black = new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.55, metalness: 0.2 });
      const cap2 = (rings / 2) * per;
      const meshes = [new THREE.InstancedMesh(geo, red, cap2), new THREE.InstancedMesh(geo, black, cap2)];
      const count = [0, 0];
      const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
      for (let r = 0; r < rings; r++) {
        const band = Math.floor(r / 4) % 2, y = -len / 2 + (r / (rings - 1)) * len;
        for (let k = 0; k < per; k++) {
          e.set((Math.random() - 0.5) * 0.35, (k / per) * Math.PI * 2 + r * 0.37, (Math.random() - 0.5) * 0.4);
          q.setFromEuler(e);
          m.compose(new THREE.Vector3(0, y, 0), q, new THREE.Vector3(1, 1, 0.8 + Math.random() * 0.3));
          if (count[band] < cap2) meshes[band].setMatrixAt(count[band]++, m);
        }
      }
      meshes.forEach((im, i) => { im.count = count[i]; g.add(im); });
      return g;
    };
    // kept out of the camera's orbit (radius ≤ 7 around the car)
    for (const [x, z] of [[-6.4, -17], [6.4, -17], [-6.4, -26], [6.4, -26]]) {
      const b = brush();
      b.position.set(x, 3, z);
      this.group.add(b);
      this.brushes.push({ g: b, speed: 1.2 * Math.sign(x) });
    }

    // --- bay lighting (world-fixed); the car also gets a camera-attached key light from Stage
    this.group.add(new THREE.AmbientLight(0x3a3438, 0.55));
    this.group.add(new THREE.HemisphereLight(0xeef4ff, 0x2a1418, 0.6));
    // daylight from the window bands washing down the walls
    for (const x of [-W / 2 + 1.5, W / 2 - 1.5]) for (const z of [4, -8]) {
      const l = new THREE.PointLight(0xe6f0ff, 1.4, 8, 1.6);
      l.position.set(x, H - 1.2, z);
      this.group.add(l);
    }
    // the subject is the brightest thing in the room: a focused key light on the car / robot
    const spot = new THREE.SpotLight(0xfff2f4, 13, 12, 0.42, 0.55, 1.6);
    spot.position.set(0.5, H - 0.3, 2.6);
    spot.target.position.set(0, 0.6, 0);
    spot.castShadow = true;
    spot.shadow.mapSize.set(2048, 2048);
    spot.shadow.bias = -0.0004;
    spot.shadow.normalBias = 0.03;
    spot.shadow.radius = 4;
    spot.shadow.camera.near = 1;
    spot.shadow.camera.far = 14;
    this.group.add(spot, spot.target);
    this.keySpot = spot;
    // a soft shaft of light under the spot, and dust drifting in it
    {
      const hgt = H - 0.3, rad = Math.tan(0.42) * hgt * 1.05;
      const g = canvasTex(4, 128, (c, w, h) => {
        const gr = c.createLinearGradient(0, 0, 0, h);
        gr.addColorStop(0, 'rgba(255,240,244,0.9)'); gr.addColorStop(0.5, 'rgba(255,230,236,0.35)'); gr.addColorStop(1, 'rgba(255,220,230,0)');
        c.fillStyle = gr; c.fillRect(0, 0, w, h);
      });
      const shaft = new THREE.Mesh(new THREE.ConeGeometry(rad, hgt, 48, 1, true),
        new THREE.MeshBasicMaterial({ map: g, transparent: true, opacity: 0.07, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false }));
      // aim the cone from the spot to its target
      const from = spot.position.clone(), to = spot.target.position.clone().setY(0);
      shaft.position.copy(from).lerp(to, 0.5);
      shaft.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), to.clone().sub(from).normalize());
      shaft.renderOrder = 3;
      this.group.add(shaft);
      hideInMirror.push(shaft);
      const N = 260, pos = new Float32Array(N * 3);
      for (let i = 0; i < N; i++) {
        const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random()) * rad * 0.8, y = Math.random() * hgt;
        pos[i * 3] = to.x + Math.cos(a) * r * (1 - y / hgt * 0.7); pos[i * 3 + 1] = y; pos[i * 3 + 2] = to.z + Math.sin(a) * r * (1 - y / hgt * 0.7);
      }
      const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const dot = canvasTex(32, 32, (c, w) => {
        const gr = c.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
        gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
        c.fillStyle = gr; c.fillRect(0, 0, w, w);
      });
      this.dust = new THREE.Points(dg, new THREE.PointsMaterial({ map: dot, size: 0.035, transparent: true, opacity: 0.45, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffe8ee }));
      this.group.add(this.dust);
      hideInMirror.push(this.dust);
    }
    const back = new THREE.PointLight(0xff2340, 5, 5, 1.6);
    back.position.set(0, 2.6, -2.8);
    const warm = new THREE.PointLight(0xffd4dc, 3, 6, 1.8);
    warm.position.set(-2.5, 2.2, 4.5);
    this.group.add(back, warm);
  }

  /** roll-up door at the entrance: 0 closed .. 1 fully open (rolled into the ceiling) */
  setFrontDoor(open: number) {
    this.frontDoor.position.y = this.frontDoorH / 2 + open * this.frontDoorH;
  }
  /** entrance position (z, scene units) a car starts its drive-in from */
  static readonly entranceZ = (Z_FRONT + 3) * SCALE;

  /** half the inner width of the bay in scene units, for keeping the camera inside */
  static readonly halfWidth = (W / 2) * SCALE;

  resize(width: number, height: number, pixelRatio: number) {
    this.reflector.getRenderTarget().setSize(width * pixelRatio * this.mirrorScale, height * pixelRatio * this.mirrorScale);
  }

  private stepRain(dt: number) {
    if (!this.rain || !this.rainSeed) return;
    this.rainT += dt;
    const a = this.rain.geometry.getAttribute('position') as THREE.BufferAttribute;
    const p = a.array as Float32Array, s = this.rainSeed, n = s.length / 3;
    for (let i = 0; i < n; i++) {
      const y = 5 - ((s[i * 3 + 1] + this.rainT * 9) % 5);
      const x = s[i * 3] + (5 - y) * 0.18;           // slight slant
      const o = i * 6;
      p[o] = x; p[o + 1] = y; p[o + 2] = s[i * 3 + 2];
      p[o + 3] = x + 0.05; p[o + 4] = y - 0.28; p[o + 5] = s[i * 3 + 2];
    }
    a.needsUpdate = true;
  }

  update(dt: number) {
    this.frame++;
    this.stepRain(dt);
    if (this.dust) { this.dust.rotation.y += dt * 0.03; this.dust.position.y = Math.sin(this.frame * 0.004) * 0.15; }
    if (!this.brushesOn) return;
    for (const b of this.brushes) b.g.rotation.y += b.speed * dt * 4;
  }
}
