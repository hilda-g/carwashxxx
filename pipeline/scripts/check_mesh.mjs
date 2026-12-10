// Mesh health: vertex count vs unique positions, and how many copies of a vertex disagree on the normal.
// Usage: node check_mesh.mjs robot.glb [...]. Good (Impy): verts ~1.7x unique positions, 'normal diff' near 0.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
for (const f of process.argv.slice(2)) {
const doc = await io.read(f);
const prim = doc.getRoot().listMeshes()[0].listPrimitives()[0];
const P = prim.getAttribute('POSITION'), N = prim.getAttribute('NORMAL');
const n = P.getCount(), map = new Map(); let p=[0,0,0], q=[0,0,0];
let dev=0, cnt=0;
for (let i=0;i<n;i++){ P.getElement(i,p); N.getElement(i,q); const k=p.map(v=>Math.round(v*2000)).join(','); const L=Math.hypot(...q); const u=q.map(v=>v/L);
  if(map.has(k)){ const o=map.get(k); const d=o[0]*u[0]+o[1]*u[1]+o[2]*u[2]; cnt++; if(d<0.9) dev++; } else map.set(k,u); }
console.log(f, 'verts',n,'unique pos',map.size,'dup',cnt,'dup with normal diff>25deg',dev, 'tris', prim.getIndices().getCount()/3);
console.log(dev > cnt * 0.05 ? '  BAD: split normals, re-bake with smooth shading (bake_car.py smooth_angle 180)' : '  OK');
}
