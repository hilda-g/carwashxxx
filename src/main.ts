import * as THREE from 'three';
import { Stage } from './scene/Stage';
import { OrbitCamera, bindOrbitInput } from './scene/OrbitCamera';
import { loadModel } from './assets/loadModel';
import { CARS } from './data/cars';
import { platform } from './platform/Platform';
import { WashBay } from './scene/WashBay';

const canvas = document.getElementById('gl') as HTMLCanvasElement;
const stageEl = document.getElementById('stage')!;
const msg = document.getElementById('msg')!;
const stats = document.getElementById('stats')!;

const stage = new Stage(canvas);
const orbit = new OrbitCamera(stage.camera);
bindOrbitInput(canvas, orbit);
orbit.maxX = WashBay.halfWidth - 0.6; // keep clear of wall posts and pilasters

const resize = () => stage.resize(stageEl.clientWidth, stageEl.clientHeight);
new ResizeObserver(resize).observe(stageEl);
resize();

async function showCar(index: number) {
  const def = CARS[index];
  msg.textContent = 'Загрузка машины…';
  const t0 = performance.now();
  const model = await loadModel(def.car, def.length, def.rotY);
  stage.scene.add(model.root);
  orbit.target.set(0, model.height * 0.47, 0);
  orbit.reset(def.orbit);
  const g = model.mesh.geometry;
  const tris = (g.index ? g.index.count : g.attributes.position.count) / 3;
  msg.textContent = `Приехала машина: ${def.name}`;
  if (def.lines.start) msg.textContent += ` — «${def.lines.start}»`;
  return { tris, ms: performance.now() - t0 };
}

// dev stats: FPS, triangles, draw calls
let frames = 0, acc = 0, info = '';
const clock = new THREE.Clock();
function frame() {
  const dt = Math.min(0.05, clock.getDelta());
  orbit.update(dt);
  stage.render(dt);
  frames++; acc += dt;
  if (acc > 0.5) {
    const r = stage.renderer.info.render;
    stats.textContent = `${Math.round(frames / acc)} fps · ${r.triangles.toLocaleString()} tris · ${r.calls} calls\n${info}`;
    frames = 0; acc = 0;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

showCar(0)
  .then(({ tris, ms }) => { info = `model ${tris.toLocaleString()} tris · loaded ${Math.round(ms)} ms · ${platform.kind}${platform.demo ? ' demo' : ''}`; })
  .catch((e) => { msg.textContent = 'Не удалось загрузить машину'; console.error(e); });
