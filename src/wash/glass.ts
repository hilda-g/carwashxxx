import * as THREE from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/**
 * Tinted windows for a car whose model has open window holes. All numbers are in the car GLB mesh's own
 * coordinates (y up, the car's length along x, its width along z).
 */
export interface GlassDef {
  /** the window line: vertices above this height belong to the greenhouse (roof, pillars, window frames) */
  belt: number;
  /** half-width of the cabin: vertices further out (the door mirrors) are left out */
  maxZ: number;
  /** how far the glass sits inside the body, so it never pokes through the pillars and roof (default 0.008) */
  inset?: number;
  /** the side glass reaches this much below `belt`, down inside the doors, so no gap opens under it (default 0.05) */
  drop?: number;
}

const MW = 256, MH = 128; // foam mask: u along the car, v round its long axis

/**
 * The glass is the convex hull of the greenhouse, pulled in a little: inside the roof and pillars it is hidden,
 * across the window openings it is a dark, glossy, see-through pane. It can be soaped too: a small mask of its
 * own (u = along the car, v = angle round the car's long axis) that the sponge paints and the shader turns to foam.
 */
export class CarGlass {
  readonly mesh: THREE.Mesh;
  private ctx: CanvasRenderingContext2D;
  private tex: THREE.CanvasTexture;
  private minX: number;
  private lenX: number;
  private cy: number;
  private loc = new THREE.Vector3();

  private constructor(car: THREE.Mesh, g: THREE.BufferGeometry, box: THREE.Box3) {
    this.minX = box.min.x; this.lenX = Math.max(1e-4, box.max.x - box.min.x);
    this.cy = (box.min.y + box.max.y) / 2;
    // uv: along the car and round it
    const p = g.attributes.position as THREE.BufferAttribute, uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) {
      uv[i * 2] = (p.getX(i) - this.minX) / this.lenX;
      uv[i * 2 + 1] = (Math.atan2(p.getZ(i), p.getY(i) - this.cy) + Math.PI) / (Math.PI * 2);
    }
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    const c = document.createElement('canvas'); c.width = MW; c.height = MH;
    this.ctx = c.getContext('2d')!;
    this.tex = new THREE.CanvasTexture(c);
    this.tex.colorSpace = THREE.NoColorSpace;
    this.clear();
    const mat = new THREE.MeshPhysicalMaterial({
      color: 0x05070a, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.9,
      clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.3, depthWrite: false,
    });
    const tex = this.tex;
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.uGlassFoam = { value: tex };
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vGUv; varying vec3 vGPos;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGUv = uv; vGPos = position * 60.0;');
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
          uniform sampler2D uGlassFoam; varying vec2 vGUv; varying vec3 vGPos; float gFoam;
          float gHash(vec3 p){ p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yxz + 33.33); return fract((p.x + p.y) * p.z); }
          float gCell(vec3 x){ vec3 i = floor(x), f = fract(x); float d = 1.0;
            for (int z = -1; z <= 1; z++) for (int y = -1; y <= 1; y++) for (int k = -1; k <= 1; k++) {
              vec3 g = vec3(float(k), float(y), float(z)); vec3 o = vec3(gHash(i + g), gHash(i + g + 17.31), gHash(i + g + 41.77));
              d = min(d, length(g + o - f)); }
            return d; }`)
        .replace('#include <color_fragment>', `#include <color_fragment>
          {
            float m = texture2D(uGlassFoam, vGUv).r;
            float edge = gHash(floor(vGPos * 0.5));
            gFoam = smoothstep(0.12 + 0.15 * edge, 0.45 + 0.15 * edge, m);
            float b = 1.0 - smoothstep(0.0, 0.9, gCell(vGPos));
            vec3 foam = (vec3(0.5, 0.53, 0.58) + 0.22 * b) * (0.85 + 0.15 * gHash(floor(vGPos * 2.0))); // bubbly, not a glowing sheet
            diffuseColor.rgb = mix(diffuseColor.rgb, foam, gFoam);
            diffuseColor.a = mix(diffuseColor.a, 1.0, gFoam);
          }`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.6, gFoam);')
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat *= 1.0 - gFoam;\n#endif');
    };
    mat.customProgramCacheKey = () => 'car-glass-v4';
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.name = 'glass';
    this.mesh.renderOrder = 1;
    this.mesh.castShadow = false;
    this.mesh.receiveShadow = false;
    car.add(this.mesh);
  }

  /** build the glass for `car` (added as its child); null if the model has no greenhouse above `belt` */
  static make(car: THREE.Mesh, def: GlassDef): CarGlass | null {
    const pos = car.geometry.attributes.position;
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i), z = pos.getZ(i);
      if (y > def.belt && Math.abs(z) < def.maxZ) pts.push(new THREE.Vector3(pos.getX(i), y, z));
    }
    // carry the sides down into the doors: copies of the lowest side points, lower by `drop`
    // (front and back stay put, or the glass would spread over the bonnet and the boot)
    const drop = def.drop ?? 0.05, n0 = pts.length;
    for (let i = 0; i < n0; i++) {
      const q = pts[i];
      if (q.y < def.belt + 0.03 && Math.abs(q.z) > def.maxZ * 0.6) pts.push(new THREE.Vector3(q.x, def.belt - drop, q.z));
    }
    if (pts.length < 8) return null;
    // welded, so the normals come out smooth: no hard facets catching the lights
    const g = mergeVertices(new ConvexGeometry(pts).deleteAttribute('normal').deleteAttribute('uv'), 1e-5);
    // pull every point in towards the middle of the cabin by `inset`
    const p = g.attributes.position as THREE.BufferAttribute;
    const c = new THREE.Box3().setFromBufferAttribute(p).getCenter(new THREE.Vector3());
    const v = new THREE.Vector3(), inset = def.inset ?? 0.008;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const d = v.distanceTo(c);
      if (d > inset) v.lerp(c, inset / d);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    p.needsUpdate = true;
    g.computeVertexNormals();
    return new CarGlass(car, g, new THREE.Box3().setFromBufferAttribute(p));
  }

  /** soap the glass at these world points (the sponge on a window); radius in world metres */
  paint(points: THREE.Vector3[], radius: number, amount: number) {
    if (!points.length) return;
    const g = this.ctx, s = this.mesh.matrixWorld.getMaxScaleOnAxis() || 1, r = radius / s;
    g.save();
    g.globalCompositeOperation = 'lighter';
    for (const w of points) {
      const l = this.mesh.worldToLocal(this.loc.copy(w));
      const u = (l.x - this.minX) / this.lenX, ang = Math.atan2(l.z, l.y - this.cy);
      const v = (ang + Math.PI) / (Math.PI * 2), rad = Math.max(0.05, Math.hypot(l.z, l.y - this.cy));
      const ru = (r / this.lenX) * MW, rv = (r / (Math.PI * 2 * rad)) * MH;
      const x = u * MW, y = (1 - v) * MH; // canvas rows run down, texture v runs up (flipY)
      g.setTransform(1, 0, 0, rv / Math.max(ru, 1e-3), x, y);
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, ru);
      const a = Math.min(1, amount);
      gr.addColorStop(0, `rgba(255,255,255,${a})`); gr.addColorStop(0.6, `rgba(255,255,255,${a * 0.7})`); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr;
      g.beginPath(); g.arc(0, 0, ru, 0, Math.PI * 2); g.fill();
    }
    g.restore();
    this.tex.needsUpdate = true;
  }

  /** foam spreads over all of the glass (auto-finish of the foam step) */
  fill(amount: number) {
    const g = this.ctx;
    g.save(); g.globalCompositeOperation = 'lighter';
    g.fillStyle = `rgba(255,255,255,${Math.min(1, amount)})`; g.fillRect(0, 0, MW, MH);
    g.restore();
    this.tex.needsUpdate = true;
  }

  clear() {
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.fillStyle = '#000'; this.ctx.fillRect(0, 0, MW, MH);
    this.tex.needsUpdate = true;
  }
}
