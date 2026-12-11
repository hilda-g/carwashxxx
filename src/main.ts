import * as THREE from 'three';
import { Stage } from './scene/Stage';
import { OrbitCamera, bindOrbitInput } from './scene/OrbitCamera';
import { loadModel } from './assets/loadModel';
import { CARS } from './data/cars';
import { platform } from './platform/Platform';
import { WashBay } from './scene/WashBay';
import { WashGame } from './wash/WashGame';
import { ComicPlayer } from './ui/Comic';
import { Packshot } from './ui/Packshot';
import { Garage } from './ui/Garage';
import { SettingsPanel } from './ui/SettingsPanel';
import { setLang, onLang, t, tr } from './i18n';
import { settings, recordWash, fmtTime } from './meta/state';
import { audio } from './audio/Audio';

const canvas = document.getElementById('gl') as HTMLCanvasElement;
const stageEl = document.getElementById('stage')!;
const msg = document.getElementById('msg')!;
const stats = document.getElementById('stats')!;
let info = '';

const stage = new Stage(canvas);
stage.applyQuality(settings.quality);
setLang(settings.lang);
const orbit = new OrbitCamera(stage.camera);
orbit.maxX = WashBay.halfWidth - 0.6; // keep clear of wall posts and pilasters
const $ = (id: string) => document.getElementById(id)!;
const tool = (t: string) => document.querySelector<HTMLButtonElement>(`.tool[data-tool=${t}]`)!;
const game = new WashGame(stage, orbit, canvas, {
  msg, fill: $('fill'), pct: $('pct'), say: $('say'), flash: $('flash'), done: $('done'),
  tools: { sponge: tool('sponge'), hose: tool('hose'), cloth: tool('cloth') },
  hand: tool('hand'),
  toolHint: $('toolHint'),
  lift: $('lift'), reach: $('reach'), toast: $('toast'), pressure: $('pressure'), wish: $('wish'),
});
bindOrbitInput(canvas, orbit, game);
// cheat: triple-click (or triple-tap) the step header to finish the current step
document.querySelector<HTMLElement>('header .step')!.addEventListener('click', (e) => { if (e.detail === 3) game.skipStep(); });
const playable = CARS.filter((c) => !platform.demo || c.demo);
const comic = new ComicPlayer($('comic'));
const pack = new Packshot($('pack'));
const seen = platform.load<Record<string, boolean>>('comics') ?? {};
const markSeen = (k: string) => { seen[k] = true; platform.save('comics', seen); };
const isLast = () => currentIndex === playable.length - 1;
const garage = new Garage($('garage'), playable, platform.demo);
garage.onPick = (i) => { if (i !== currentIndex) showCar(i).catch(console.error); };
const panel = new SettingsPanel($('settings'));
panel.onChange = (k) => {
  if (k === 'lang') setLang(settings.lang);
  if (k === 'quality') stage.applyQuality(settings.quality);
  if (k === 'music' || k === 'sfx' || k === 'voice') audio.applyVolumes();
};
panel.onTutorial = () => { game.replayTutorial(); panel.hide(); };
panel.onReset = () => { for (const k of Object.keys(seen)) delete seen[k]; showCar(0).catch(console.error); };
// sound may start only after a user gesture
addEventListener('pointerdown', () => audio.unlock(), true);
addEventListener('keydown', () => audio.unlock(), true);
$('garageBtn').addEventListener('click', () => garage.show(currentIndex));
$('settingsBtn').addEventListener('click', () => panel.show());
onLang(() => { game.relocalize(); if (garage.open) garage.render(currentIndex); });

/** after the last car: comic 3 plays, the page shakes, a white flash, then the group art */
async function finale() {
  await comic.play('assets/comics/comic3.webp', true);
  const wrap = document.querySelector<HTMLElement>('#comic .cwrap')!;
  $('comic').classList.add('show');
  wrap.classList.remove('shake'); void wrap.offsetWidth; wrap.classList.add('shake');
  const flash = $('flashAll');
  await new Promise((r) => setTimeout(r, 650));
  flash.style.transition = 'none'; flash.style.opacity = '1';
  await new Promise((r) => setTimeout(r, 350));
  $('comic').classList.remove('show'); wrap.classList.remove('shake');
  $('final').querySelector('img')!.setAttribute('src', 'assets/comics/final.webp');
  $('final').classList.add('show');
  flash.style.transition = 'opacity .9s'; flash.style.opacity = '0';
}
/** from the very beginning: title, intro comic, first car, every comic again */
function restartRun() {
  for (const id of ['final', 'pack', 'comic']) $(id).classList.remove('show');
  platform.save('comics', {});
  for (const k of Object.keys(seen)) delete seen[k];
  $('title').classList.add('show');
  showCar(0).catch(console.error);
}
$('restartAll').addEventListener('click', restartRun);
$('restartRun').addEventListener('click', restartRun);

// after a wash: the garage (pick the next car), or the finale after the last one
game.onNext = () => (isLast() ? finale() : garage.show(currentIndex + 1));
game.transformComic = (def) => {
  if (!def.comic || seen['t_' + def.id]) return null;
  markSeen('t_' + def.id);
  return comic.play(def.comic);
};
game.finished = (def, r) => {
  // the plain done panel (cars without 2D art yet) gets the same "next" wording
  recordWash(def.id, r.seconds);
  $('done').querySelector('[data-act=next]')!.textContent = t(isLast() ? 'btn.continue' : 'btn.pick');
  if (!def.art) return false;
  // a short beat on the 3D scene, then the hero card
  setTimeout(() => pack.show({
    art: def.art!,
    artScale: def.artScale,
    name: tr(def.name).toUpperCase(),
    line: tr(def.lines.finish) || t('pack.happy', { name: tr(def.name) }),
    // time, liking and secrets only (cleanliness is always 100%, wishes and the start-up were cut from the card)
    chips: [{ label: t('pack.time'), value: fmtTime(r.seconds) }, { label: t('pack.like'), value: `+${r.hearts} ♥` },
      ...(r.secretsTotal ? [{ label: t('pack.secrets'), value: `${r.secrets}/${r.secretsTotal}` }] : []),
      ],
    next: t(isLast() ? 'btn.continue' : 'btn.pick'),
  }, () => game.restart(), () => game.onNext()), 900);
  return true;
};

// start -> intro comic (every time; double-tap skips) -> the first car; the garage comes after a wash
$('start').addEventListener('click', async () => {
  $('title').classList.remove('show');
  markSeen('intro');
  game.arriveQuiet = true; // the car may still be driving in behind the comic: no engine over it
  audio.stopArrival(); audio.engine(0);
  await comic.play('assets/comics/comic1.webp');
  game.arriveQuiet = false;
  // the car loaded behind the title and the comic and has already driven in: drive in again, now in view
  // (if it is still loading, it drives in by itself once it arrives)
  if (game.loaded) game.restart(true);
});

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
  msg.textContent = t('load.car');
  const t0 = performance.now();
  const [model, robot] = await Promise.all([
    loadModel(def.car, def.length, def.rotY),
    def.robot ? loadModel(def.robot.url, def.robot.height, def.robot.rotY, 'height') : Promise.resolve(undefined),
  ]);
  stage.useSubjectEnv(model.root);
  if (robot) stage.useSubjectEnv(robot.root, 1.3);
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

// dev stats: FPS, triangles, draw calls; hidden until the logo in the header is double-clicked (shown at once with ?dev)
stats.classList.toggle('show', location.search.includes('dev'));
document.querySelector('header h1')!.addEventListener('dblclick', () => stats.classList.toggle('show'));
let frames = 0, acc = 0;
const clock = new THREE.Clock();
function frame() {
  const dt = Math.min(0.05, clock.getDelta());
  game.update(dt);
  orbit.update(dt);
  game.lateUpdate();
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

// dev: ?dev&car=<id> starts at that car
const startId = location.search.includes('dev') ? new URLSearchParams(location.search).get('car') : null;
const startIndex = Math.max(0, playable.findIndex((c) => c.id === startId));
showCar(startIndex).catch((e) => { msg.textContent = t('load.fail'); console.error(e); });
if (import.meta.env.DEV || new URLSearchParams(location.search).has('dev')) Object.assign(window, { game, orbit, stage, __half: THREE.DataUtils.fromHalfFloat });
// dev: the character editor (zones, lines, wishes, slaps) — ✎ in the header; loaded only on demand
if (import.meta.env.DEV || new URLSearchParams(location.search).has('dev')) {
  const b = document.createElement('button');
  b.className = 'hbtn'; b.textContent = '✎'; b.title = 'Редактор характера (зоны, фразы, шлепки)';
  document.querySelector('header')?.insertBefore(b, document.getElementById('garageBtn'));
  let open: { close(): void } | null = null;
  b.addEventListener('click', async () => {
    if (open) { open.close(); return; }
    const { ZoneEditor } = await import('./dev/ZoneEditor');
    const ed = new ZoneEditor(() => game.editorHooks());
    ed.onClose = () => { open = null; };
    open = ed;
  });
  // ?edit (the "Робомойка — редактор" shortcut): open it straight away
  if (new URLSearchParams(location.search).has('edit')) b.click();
}
