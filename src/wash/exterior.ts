import * as THREE from 'three';

/**
 * Per-vertex "is this the outside of the body?" flag, written as a vertex attribute `exterior` (0/1).
 * Only points at seat height and away from the car's sides are tested (assumes the car is aligned
 * with the tunnel, i.e. its width runs along x). Such a point counts as cabin (0) if either:
 *  - something of the car sits above it at roof distance (seats, dashboard under the roof), or
 *  - most rays leaving along its normal hit the car again (inner door panels, seat fronts, dash).
 * Small overhangs (beltline crease, bumper lip) are ignored by the minimum roof distance.
 * Runs once per model on the CPU with the mesh's BVH (computeBoundsTree must have been called).
 */
export function markExterior(mesh: THREE.Mesh, carHeight: number) {
  const g = mesh.geometry;
  const pos = g.attributes.position, nrm = g.attributes.normal;
  const n = pos.count;
  const out = new Float32Array(n);
  const ray = new THREE.Raycaster();
  ray.firstHitOnly = true;
  const m = mesh.matrixWorld, nm = new THREE.Matrix3().getNormalMatrix(m);
  const p = new THREE.Vector3(), nv = new THREE.Vector3(), o = new THREE.Vector3();
  const t1 = new THREE.Vector3(), t2 = new THREE.Vector3(), d = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  // the cabin is the middle of the car by width: never test near the sides (doors, sills, wheels, hubcaps)
  const box = new THREE.Box3().setFromObject(mesh);
  const cx = (box.min.x + box.max.x) / 2, cabinHalfW = (box.max.x - box.min.x) / 2 * 0.8;
  const lift = carHeight * 0.02;          // start rays a little off the surface
  const roofMin = carHeight * 0.2;        // closer than this above = an overhang (beltline, fender lip), not a roof
  const cabinFloor = carHeight * 0.28;   // the roof test only applies at seat height and above (keeps sills and tyres washable)
  const reach = carHeight * 2.5;
  const hits = (from: THREE.Vector3, dir: THREE.Vector3, far: number) => {
    ray.set(from, dir); ray.far = far;
    return ray.intersectObject(mesh, false).length > 0;
  };
  for (let i = 0; i < n; i++) {
    p.fromBufferAttribute(pos, i).applyMatrix4(m);
    nv.fromBufferAttribute(nrm, i).applyMatrix3(nm).normalize();
    o.copy(p).addScaledVector(nv, lift);
    // only points at seat height and inside the body width can be cabin; everything else is body
    const side = p.x - cx;
    const facesInward = nv.x * Math.sign(side) < -0.3;   // inner door panels face the middle of the car
    if (p.y <= cabinFloor || (Math.abs(side) > cabinHalfW && !facesInward)) { out[i] = 1; continue; }
    // 1. under a roof?
    {
    ray.set(o, up); ray.near = roofMin; ray.far = carHeight;
    const roofed = ray.intersectObject(mesh, false).length > 0;
    ray.near = 0;
    if (roofed && nv.y > -0.5) { out[i] = 0; continue; }
    }
    // 2. enclosed along the normal? normal plus two rays tilted 35° to either side
    t1.copy(Math.abs(nv.y) < 0.9 ? up : new THREE.Vector3(1, 0, 0)).cross(nv).normalize();
    t2.copy(nv).cross(t1);
    let blocked = 0;
    if (hits(o, nv, reach)) blocked++;
    d.copy(nv).multiplyScalar(0.82).addScaledVector(t1, 0.57).normalize(); if (hits(o, d, reach)) blocked++;
    d.copy(nv).multiplyScalar(0.82).addScaledVector(t2, -0.57).normalize(); if (blocked < 2 && hits(o, d, reach)) blocked++;
    out[i] = blocked >= 2 ? 0 : 1;
  }
  g.setAttribute('exterior', new THREE.BufferAttribute(out, 1));
  return out;
}
