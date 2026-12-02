import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);

export interface LoadedModel {
  root: THREE.Group;
  /** the mesh the player paints on (largest mesh in the file) */
  mesh: THREE.Mesh;
  animations: THREE.AnimationClip[];
  /** height after normalisation */
  height: number;
}

/**
 * Load a pipeline GLB, scale it so its longest horizontal side (or its height) equals `size`,
 * stand it on the floor and centre it at the origin.
 */
export async function loadModel(url: string, size: number, rotY = 0, fit: 'length' | 'height' = 'length'): Promise<LoadedModel> {
  const gltf = await loader.loadAsync(url);
  const scene = gltf.scene;
  let mesh: THREE.Mesh | null = null;
  let best = -1;
  scene.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.castShadow = true;
    m.receiveShadow = true;
    const n = m.geometry.attributes.position.count;
    if (n > best) { best = n; mesh = m; }
  });
  if (!mesh) throw new Error(`no mesh in ${url}`);

  const root = new THREE.Group();
  root.add(scene);
  scene.rotation.y = rotY;
  root.updateMatrixWorld(true);
  const dims = new THREE.Box3().setFromObject(root).getSize(new THREE.Vector3());
  root.scale.setScalar(fit === 'height' ? size / dims.y : size / Math.max(dims.x, dims.z));
  root.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(root);
  const c = box.getCenter(new THREE.Vector3());
  root.position.set(-c.x, -box.min.y, -c.z);
  root.updateMatrixWorld(true);

  return { root, mesh, animations: gltf.animations, height: box.max.y - box.min.y };
}
