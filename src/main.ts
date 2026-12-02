import * as THREE from 'three';
import { Stage } from './scene/Stage';
import { OrbitCamera, bindOrbitInput } from './scene/OrbitCamera';
import { loadModel } from './assets/loadModel';
import { CARS } from './data/cars';
import { platform } from './platform/Platform';
import { WashBay } from './scene/WashBay';
import { WashGame } from './wash/WashGame';

const canvas = document.getElementById('gl') as HTMLCanvasElement;
const stageEl = document.getElementById('stage')!;
const msg = document.getElementById('msg')!;
const stats = document.getElementById('stats')!;
let info = '';

const stage = new Stage(canvas);
const orbit = new OrbitCamera(stage.camera);
orbit.maxX = WashBay.halfWidth - 0.6; // keep clear of wall posts and pilasters
const $ = (id: string) => document.getElementById(id)!;
const tool = (t: string) => document.querySelector<HTMLButtonElement>(`.tool[data-tool=${t}]`)!;
const game = new WashGame(stage, orbit, canvas, {
  msg, fill: $('fill'), pct: $('pct'), say: $('say'), flash: $('flash'), done: $('done'),
  tools: { sponge: tool('sponge'), hose: tool('hose'), cloth: tool('cloth') },
});
bindOrbitInput(canvas, orbit, game);
// cheat: triple-click (or triple-tap) the step header to finish the current step
document.querySelector<HTMLElement>('header .step')!.addEventListener('click', (e) => { if (e.detail === 3) game.skipStep(); });
const playable = CARS.filter((c) => !platform.demo || c.demo);
game.onNext = () => { showCar((currentIndex + 1) % playable.length).catch(console.error); };

const resize = () => stage.resize(stageEl.clientWidth, stageEl.clientHeight);
new ResizeObserver(resize).observe(stageEl);
resize();

let current: THREE.Object3D[] = [];
let currentIndex = 0;

function disposeModel(root: THREE.Object3D) {
  stage.scene.remove(root);
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.geometry.dispose();
    for (const mat of ([] as THREE.Material[]).concat(m.material)) {
      for (const v of Object.values(mat)) if (v instanceof THREE.Texture) v.dispose();
      mat.dispose();
    }
  });
}

async function showCar(index: number) {
  const def = playable[index];
  msg.textContent = 'Загрузка машины…';
  const t0 = performance.now();
  const [model, robot] = await Promise.all([
    loadModel(def.car, def.length, def.rotY),
    def.robot ? loadModel(def.robot.url, def.robot.height, def.robot.rotY, 'height') : Promise.resolve(undefined),
  ]);
  current.forEach(disposeModel);
  current = robot ? [model.root, robot.root] : [model.root];
  currentIndex = index;
  for (const r of current) stage.scene.add(r);
  orbit.reset(def.orbit);
  const g = model.mesh.geometry;
  const tris = (g.index ? g.index.count : g.attributes.position.count) / 3;
  game.setCar(model, def, robot);
  info = `model ${tris.toLocaleString()} tris${robot ? ' + robot' : ''} · loaded ${Math.round(performance.now() - t0)} ms · ${platform.kind}${platform.demo ? ' demo' : ''}`;
}

// dev cheat: N (or Russian Т on the same key) — next car
if (import.meta.env.DEV || new URLSearchParams(location.search).has('dev')) {
  addEventListener('keydown', (e) => {
    if (e.repeat || !['n', 'N', 'т', 'Т'].includes(e.key)) return;
    showCar((currentIndex + 1) % playable.length).catch(console.error);
  });
}

// dev stats: FPS, triangles, draw calls
let frames = 0, acc = 0;
const clock = new THREE.Clock();
function frame() {
  const dt = Math.min(0.05, clock.getDelta());
  game.update(dt);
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

showCar(0).catch((e) => { msg.textContent = 'Не удалось загрузить машину'; console.error(e); });
if (import.meta.env.DEV || new URLSearchParams(location.search).has('dev')) Object.assign(window, { game, orbit, __half: THREE.DataUtils.fromHalfFloat });
