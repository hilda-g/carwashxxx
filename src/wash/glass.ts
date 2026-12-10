import * as THREE from 'three';
import { ConvexGeometry } from 'three/examples/jsm/geometries/ConvexGeometry.js';

/**
 * Tinted windows for a car whose model has open window holes. All numbers are in the car GLB mesh's own
 * coordinates (y up, the car's width along z).
 */
export interface GlassDef {
  /** the window line: vertices above this height belong to the greenhouse (roof, pillars, window frames) */
  belt: number;
  /** half-width of the cabin: vertices further out (the door mirrors) are left out */
  maxZ: number;
  /** how far the glass sits inside the body, so it never pokes through the pillars and roof (default 0.008) */
  inset?: number;
}

/**
 * The glass is the convex hull of the greenhouse, pulled in a little: inside the roof and pillars it is hidden,
 * across the window openings it is a dark, glossy, see-through pane. Add it as a child of the car mesh.
 */
export function makeGlass(car: THREE.Mesh, def: GlassDef): THREE.Mesh | null {
  const pos = car.geometry.attributes.position;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i), z = pos.getZ(i);
    if (y > def.belt && Math.abs(z) < def.maxZ) pts.push(new THREE.Vector3(pos.getX(i), y, z));
  }
  if (pts.length < 8) return null;
  const g = new ConvexGeometry(pts);
  // pull every point in towards the middle of the cabin by `inset`
  const c = new THREE.Box3().setFromBufferAttribute(g.attributes.position as THREE.BufferAttribute).getCenter(new THREE.Vector3());
  const p = g.attributes.position as THREE.BufferAttribute, v = new THREE.Vector3(), inset = def.inset ?? 0.008;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const d = v.distanceTo(c);
    if (d > inset) v.lerp(c, inset / d);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  p.needsUpdate = true;
  g.computeVertexNormals();
  const mat = new THREE.MeshPhysicalMaterial({
    color: 0x05070a, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.9,
    clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 2.2, depthWrite: false,
  });
  const glass = new THREE.Mesh(g, mat);
  glass.name = 'glass';
  glass.renderOrder = 1;
  glass.castShadow = false;
  glass.receiveShadow = false;
  return glass;
}
