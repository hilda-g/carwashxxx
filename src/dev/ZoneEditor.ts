import * as THREE from 'three';
import type { CarDef, Girl, Zone, Pressure, SlapSet } from '../data/cars';
import type { L } from '../i18n';

/**
 * Dev tool (?dev, the ✎ button in the header): set up a girl's character on her 3D body.
 * Zones are drawn as spheres on her; click her to add one, drag a sphere to move it, edit its lines on the
 * right. Every change is live in the game at once; "Сохранить" writes src/data/girls/<id>.json through the
 * dev server (vite.config.ts), so it only works under `npm run dev`.
 */

export interface EditorHooks {
  def: CarDef | null;
  robot: { mesh: THREE.Mesh; height: number; head: THREE.Vector3 | null } | null;
  scene: THREE.Scene;
  camera: THREE.Camera;
  canvas: HTMLCanvasElement;
  /** re-read zones, wishes and lines from `def` into the running game */
  reapply(): void;
  /** skip ahead to the robot (the editor works on her) */
  toRobot(): void;
}

type Kind = 'normal' | 'secret' | 'face';
type Tab = 'zones' | 'lines' | 'wishes' | 'slaps' | 'help';

const COLORS: Record<Kind, number> = { normal: 0xff3b8a, secret: 0x9b6bff, face: 0xff3b47 };
const PRESS = ['нет', 'мягко', 'средне', 'мощно'];

export class ZoneEditor {
  private root = document.createElement('div');
  private labels = document.createElement('div');
  private group = new THREE.Group();
  private spheres = new Map<Zone, THREE.Mesh>();
  private sel: Zone | null = null;
  private tab: Tab = 'zones';
  private adding = false;
  /** the next click on her body moves the selected zone there */
  private placing = false;
  private drag: Zone | null = null;
  private dirty = false;
  private raf = 0;
  private ray = new THREE.Raycaster();
  private status = '';
  private seen = '';

  constructor(private hooks: () => EditorHooks) {
    this.root.className = 'zed';
    this.labels.className = 'zed-labels';
    document.body.append(this.root, this.labels);
    this.injectStyle();
    const h = hooks();
    h.scene.add(this.group);
    h.canvas.addEventListener('pointerdown', this.onDown, true);
    addEventListener('pointermove', this.onMove, true);
    addEventListener('pointerup', this.onUp, true);
    this.loop();
    this.render();
  }

  close() {
    const h = this.hooks();
    if (this.dirty && !confirm('Есть несохранённые изменения. Закрыть? (в игре они останутся до перезагрузки)')) return;
    cancelAnimationFrame(this.raf);
    h.canvas.removeEventListener('pointerdown', this.onDown, true);
    removeEventListener('pointermove', this.onMove, true);
    removeEventListener('pointerup', this.onUp, true);
    h.scene.remove(this.group);
    this.root.remove(); this.labels.remove();
    this.onClose?.();
  }
  onClose?: () => void;

  // ---------------------------------------------------------------- data helpers

  private get def() { return this.hooks().def; }
  private kindOf(z: Zone): Kind { return z.at === 'head' || z.id === 'face' ? 'face' : z.secret ? 'secret' : 'normal'; }
  private center(z: Zone, h: EditorHooks) {
    const H = h.robot!.height;
    return z.at === 'head' ? (h.robot!.head ?? new THREE.Vector3(0, H * 0.85, 0)).clone() : new THREE.Vector3(z.at[0] * H, z.at[1] * H, z.at[2] * H);
  }
  private changed(rebuild = false) {
    this.dirty = true; this.status = '';
    this.hooks().reapply();
    if (rebuild) this.render(); else this.renderHeader();
  }

  // ---------------------------------------------------------------- 3D: spheres, labels, picking

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    const h = this.hooks(), d = h.def;
    // she appeared (or the car changed): read her file from disk (never edit a stale copy), redraw the panel
    const key = (d?.id ?? '') + (h.robot ? ':robot' : '');
    if (key !== this.seen) { this.seen = key; this.sel = null; this.render(); if (d && d.id !== this.loaded) void this.load(d); }
    if (!h.robot || !d) { this.group.visible = false; this.labels.innerHTML = ''; return; }
    this.group.visible = true;
    const zones = d.zones ?? [];
    for (const [z, m] of this.spheres) if (!zones.includes(z)) { this.group.remove(m); m.geometry.dispose(); this.spheres.delete(z); }
    const H = h.robot.height, rect = h.canvas.getBoundingClientRect();
    let html = '';
    for (const z of zones) {
      let m = this.spheres.get(z);
      if (!m) {
        m = new THREE.Mesh(new THREE.SphereGeometry(1, 24, 16), new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false }));
        m.renderOrder = 10; this.group.add(m); this.spheres.set(z, m);
      }
      const k = this.kindOf(z), mat = m.material as THREE.MeshBasicMaterial;
      mat.color.setHex(COLORS[k]); mat.opacity = z === this.sel ? 0.42 : 0.2;
      m.position.copy(this.center(z, h)); m.scale.setScalar(z.r * H);
      const p = m.position.clone().project(h.camera);
      if (p.z < 1) {
        const x = rect.left + (p.x * 0.5 + 0.5) * rect.width, y = rect.top + (-p.y * 0.5 + 0.5) * rect.height;
        html += `<span class="${z === this.sel ? 'on' : ''}" style="left:${x}px;top:${y}px">${esc(z.id)}${z.want ? ' · ' + PRESS[z.want] : ''}${z.secret ? ' · секрет' : ''}</span>`;
      }
    }
    if (this.labels.innerHTML !== html) this.labels.innerHTML = html;
  };

  private rayAt(e: PointerEvent) {
    const h = this.hooks(), r = h.canvas.getBoundingClientRect();
    this.ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), h.camera);
    return h;
  }
  private bodyHit(h: EditorHooks) { return h.robot ? this.ray.intersectObject(h.robot.mesh, false)[0]?.point ?? null : null; }

  private onDown = (e: PointerEvent) => {
    if (e.button !== 0) return;
    const h = this.rayAt(e), d = h.def;
    if (!h.robot || !d) return;
    // a sphere first (nearest along the ray), then her body
    let best: Zone | null = null, bestT = Infinity;
    const sphere = new THREE.Sphere();
    for (const [z, m] of this.spheres) {
      sphere.set(m.position, m.scale.x);
      const p = this.ray.ray.intersectSphere(sphere, new THREE.Vector3());
      if (p) { const t = p.distanceTo(this.ray.ray.origin); if (t < bestT) { bestT = t; best = z; } }
    }
    const body = this.bodyHit(h);
    if (this.adding && body) {
      const H = h.robot.height, zones = (d.zones ??= []);
      let n = zones.length + 1; while (zones.some((z) => z.id === `zone${n}`)) n++;
      const z: Zone = { id: `zone${n}`, at: [r3(body.x / H), r3(body.y / H), r3(body.z / H)], r: 0.1, lines: {} };
      zones.push(z); this.sel = z; this.adding = false; this.tab = 'zones';
      this.stop(e); this.changed(true); return;
    }
    if (this.placing && body && this.sel && this.sel.at !== 'head') {
      const H = h.robot.height;
      this.sel.at = [r3(body.x / H), r3(body.y / H), r3(body.z / H)];
      this.placing = false; this.stop(e); this.changed(true); return;
    }
    if (best) {
      this.sel = best; this.tab = 'zones';
      if (best.at !== 'head') this.drag = best;
      this.stop(e); this.render(); return;
    }
    if (body) { this.stop(e); return; } // clicks on her never wash while the editor is open
  };
  private onMove = (e: PointerEvent) => {
    if (!this.drag) {
      // a hand over a sphere you can grab
      const h = this.hooks();
      if (e.target === h.canvas && h.robot) {
        this.rayAt(e);
        const over = [...this.spheres].some(([z, m]) => z.at !== 'head' && this.ray.ray.intersectsSphere(new THREE.Sphere(m.position, m.scale.x)));
        h.canvas.style.cursor = this.adding || this.placing ? 'crosshair' : over ? 'grab' : '';
      }
      return;
    }
    this.hooks().canvas.style.cursor = 'grabbing';
    const h = this.rayAt(e), p = this.bodyHit(h);
    if (!p || !h.robot) return;
    const H = h.robot.height;
    this.drag.at = [r3(p.x / H), r3(p.y / H), r3(p.z / H)];
    this.stop(e);
  };
  private onUp = (e: PointerEvent) => { if (this.drag) { this.drag = null; this.stop(e); this.changed(); } };
  private stop(e: Event) { e.stopImmediatePropagation(); e.preventDefault(); }

  // ---------------------------------------------------------------- loading and saving

  private loaded = '';
  /** the girl whose file was read from disk; saving anyone else is refused (it would write a stale copy) */
  private fresh = '';
  /** the file as loaded: fields the editor doesn't show are written back unchanged */
  private extra: Record<string, unknown> = {};
  /** take her character from the file on disk, so the editor always starts from what is saved */
  private async load(d: CarDef) {
    this.loaded = d.id;
    try {
      const r = await fetch(`/__girls/${d.id}`, { cache: 'no-store' });
      if (!r.ok) throw new Error(String(r.status));
      const g = (await r.json()) as Girl;
      this.extra = { ...g }; // keeps what the editor doesn't edit (her `about` brief) for the next save
      d.lines = g.lines ?? {}; d.zones = g.zones; d.wishes = g.wishes; d.tooMuch = g.tooMuch; d.slap = g.slap;
      this.dirty = false; this.fresh = d.id; this.status = `Загружено из src/data/girls/${d.id}.json`;
      this.hooks().reapply(); this.render();
    } catch {
      this.status = 'Не удалось прочитать файл с диска — закрой окно игры и открой ярлык заново (нужен свежий сервер)';
      this.renderHeader();
    }
  }

  private girl(): Girl {
    const d = this.def!;
    const { lines: _l, zones: _z, wishes: _w, tooMuch: _t, slap: _s, ...keep } = this.extra as Girl;
    const g: Girl = { ...keep, lines: clean(d.lines) ?? {} };
    if (d.zones?.length) g.zones = d.zones.map((z) => ({ ...clean(z)!, lines: clean(z.lines) ?? {} }));
    if (d.wishes && (d.zones ?? []).some((z) => z.want)) g.wishes = clean(d.wishes);
    if (d.tooMuch?.length) g.tooMuch = clean(d.tooMuch);
    const s = clean(d.slap); if (s && Object.keys(s).length) g.slap = s;
    return g;
  }
  private async save() {
    const d = this.def; if (!d) return;
    if (this.fresh !== d.id) {
      this.status = 'Не сохраняю: файл не прочитан с диска, могу затереть свежие фразы. Закрой окно игры и открой ярлык заново.';
      this.renderHeader(); return;
    }
    this.status = 'Сохраняю…'; this.renderHeader();
    try {
      const r = await fetch(`/__girls/${d.id}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(this.girl(), null, 2) });
      if (r.status === 404) throw new Error('игра запущена старым сервером — закрой окно игры и открой ярлык заново');
      if (!r.ok) throw new Error(await r.text());
      this.dirty = false; this.status = `Сохранено ✓ src/data/girls/${d.id}.json`;
    } catch (err) {
      this.status = 'Не сохранилось: ' + (err as Error).message;
    }
    this.renderHeader();
  }

  // ---------------------------------------------------------------- panel

  private render() {
    const h = this.hooks(), d = h.def;
    this.root.innerHTML = '';
    const head = el('div', 'zed-head');
    this.root.append(head);
    this.renderHeader(head);
    if (!d) { this.root.append(el('p', 'zed-note', 'Нет машины.')); return; }
    if (!h.robot) {
      const p = el('div', 'zed-note');
      p.append(el('p', '', 'Зоны живут на девушке. Перейди к стадии шланга.'));
      p.append(btn('Перейти к девушке', () => h.toRobot(), 'zed-main'));
      this.root.append(p); return;
    }
    const tabs = el('div', 'zed-tabs');
    for (const [k, t] of [['zones', 'Зоны'], ['lines', 'Реплики'], ['wishes', 'Пожелания'], ['slaps', 'Шлепки'], ['help', 'Справка']] as [Tab, string][]) {
      tabs.append(btn(t, () => { this.tab = k; this.render(); }, this.tab === k ? 'on' : ''));
    }
    this.root.append(tabs);
    const body = el('div', 'zed-body');
    this.root.append(body);
    ({ zones: () => this.zonesTab(body, d), lines: () => this.linesTab(body, d), wishes: () => this.wishesTab(body, d), slaps: () => this.slapsTab(body, d), help: () => this.helpTab(body) })[this.tab]();
  }

  private renderHeader(head = this.root.querySelector<HTMLElement>('.zed-head')) {
    if (!head) return;
    const d = this.def;
    head.innerHTML = '';
    head.append(el('b', '', `Характер: ${d ? (typeof d.name === 'string' ? d.name : d.name.ru) : '—'}${this.dirty ? ' •' : ''}`));
    const row = el('div', 'zed-row');
    row.append(btn('Сохранить', () => this.save(), 'zed-main'), btn('Закрыть', () => this.close()));
    head.append(row);
    if (this.status) head.append(el('small', '', this.status));
  }

  private zonesTab(body: HTMLElement, d: CarDef) {
    const zones = (d.zones ??= []);
    const top = el('div', 'zed-row');
    top.append(btn(this.adding ? 'Кликни по ней…' : '+ Зона', () => { this.adding = !this.adding; this.render(); }, this.adding ? 'on' : 'zed-main'));
    if (!zones.some((z) => this.kindOf(z) === 'face')) {
      top.append(btn('+ Лицо', () => { const z: Zone = { id: 'face', at: 'head', r: 0.08, rude: ['hose'], lines: {} }; zones.push(z); this.sel = z; this.changed(true); }));
    }
    body.append(top);
    const chips = el('div', 'zed-chips');
    for (const z of zones) chips.append(btn(z.id, () => { this.sel = z; this.render(); }, z === this.sel ? 'on' : ''));
    body.append(chips);
    const z = this.sel && zones.includes(this.sel) ? this.sel : null;
    if (!z) { body.append(el('p', 'zed-note', 'Выбери зону (клик по шару на ней или по кнопке выше) или добавь новую.')); return; }

    body.append(field('id (для голоса и файлов)', input(z.id, (v) => { z.id = v.trim() || z.id; this.changed(); })));
    if (z.at !== 'head') {
      // moving: drag the sphere over her, or "Переставить" and click her, or nudge / type the numbers
      const at = z.at;
      body.append(el('p', 'zed-hint', 'Двигать: перетащи шар мышкой по телу, или «Переставить» и клик по ней, или стрелками ниже (шаг 1% роста).'));
      const mv = el('div', 'zed-row');
      mv.append(btn(this.placing ? 'Кликни по ней…' : 'Переставить', () => { this.placing = !this.placing; this.adding = false; this.render(); }, this.placing ? 'on' : ''));
      const nudge = (i: 0 | 1 | 2, d: number) => () => { at[i] = r3(at[i] + d); this.changed(true); };
      for (const [i, lo, hi, name] of [[0, '←', '→', 'X'], [1, '↓', '↑', 'Y'], [2, 'назад', 'вперёд', 'Z']] as const) {
        const g = el('span', 'zed-row');
        const num = input(String(at[i]), (v) => { const n = Number(v); if (Number.isFinite(n)) { at[i] = r3(n); this.changed(); } });
        num.style.width = '64px';
        g.append(el('small', '', name), btn(lo, nudge(i, -0.01)), num, btn(hi, nudge(i, 0.01)));
        mv.append(g);
      }
      body.append(mv);
    }
    body.append(field('Название в заданиях', lpair(z.name, (v) => { z.name = v; this.changed(); })));
    const kind = select(['обычная', 'секрет', 'лицо (позиция — по глазам)'], ['normal', 'secret', 'face'].indexOf(this.kindOf(z)), (i) => {
      const k = (['normal', 'secret', 'face'] as Kind[])[i];
      z.secret = k === 'secret' || undefined;
      if (k === 'face') { z.at = 'head'; z.rude ??= ['hose']; } else if (z.at === 'head') { const h = this.hooks(); const c = this.center(z, h); const H = h.robot!.height; z.at = [r3(c.x / H), r3(c.y / H), r3(c.z / H)]; }
      this.changed(true);
    });
    body.append(field('Тип', kind));
    body.append(field('Хочет напор шланга (задание)', select(PRESS, z.want ?? 0, (i) => {
      z.want = (i || undefined) as Pressure | undefined;
      if (z.want && !d.wishes) d.wishes = { text: { ru: '', en: '' }, soft: [], hard: [] };
      this.changed(true);
    })));
    const r = document.createElement('input'); r.type = 'range'; r.min = '0.03'; r.max = '0.3'; r.step = '0.005'; r.value = String(z.r);
    const rv = el('span', '', z.r.toFixed(3));
    r.oninput = () => { z.r = Number(r.value); rv.textContent = z.r.toFixed(3); this.dirty = true; };
    r.onchange = () => this.changed();
    const rr = el('div', 'zed-row'); rr.append(r, rv);
    body.append(field('Радиус (доля роста)', rr));
    const rude = el('div', 'zed-row');
    for (const [t, name] of [['hose', 'шланг'], ['cloth', 'полировка']] as const) {
      const c = document.createElement('input'); c.type = 'checkbox'; c.checked = !!z.rude?.includes(t);
      c.onchange = () => { const s = new Set(z.rude ?? []); c.checked ? s.add(t) : s.delete(t); z.rude = s.size ? [...s] : undefined; this.changed(); };
      const lab = el('label'); lab.append(c, document.createTextNode(' ' + name)); rude.append(lab);
    }
    body.append(field('Грубо здесь (−♥ первый раз)', rude));
    body.append(el('h4', '', 'Реплики на касание'));
    body.append(el('p', 'zed-hint', 'Каждое касание — следующая фраза по списку (+♥). Когда список кончился — фраза «перебора» без сердечка.'));
    for (const [k, name] of [['hose', 'Шланг'], ['cloth', 'Полировка'], ['any', 'Любой инструмент (если для инструмента нет своих)']] as const) {
      body.append(field(name, list(z.lines[k], (v) => { z.lines[k] = v; this.changed(); })));
    }
    const hate = document.createElement('input'); hate.type = 'checkbox'; hate.checked = !!z.slapHate;
    hate.onchange = () => { z.slapHate = hate.checked || undefined; this.changed(); };
    const hl = el('label'); hl.append(hate, document.createTextNode(' шлепок здесь злит (−♥ вместо +♥)'));
    body.append(el('h4', '', 'Шлепок по этой зоне (первый: +♥, или −♥ если злит)'), hl);
    body.append(field('Не завелась', list(z.slap?.off, (v) => { (z.slap ??= {}).off = v; this.changed(); })));
    body.append(field('Завелась', list(z.slap?.on, (v) => { (z.slap ??= {}).on = v; this.changed(); })));
    body.append(btn('Удалить зону', () => { if (!confirm(`Удалить зону ${z.id}?`)) return; d.zones = zones.filter((q) => q !== z); this.sel = null; this.changed(true); }, 'zed-danger'));
  }

  private linesTab(body: HTMLElement, d: CarDef) {
    body.append(el('p', 'zed-hint', 'Фразы этапов: она говорит их один раз, когда начинается этап.'));
    for (const [k, name] of [['start', 'Начало мойки (губка)'], ['rinse', 'Шланг'], ['polish', 'Полировка'], ['ignite', 'Завелась (10 ♥)'], ['finish', 'Финал (итоговый экран)']] as const) {
      body.append(field(name, lpair(d.lines[k], (v) => { d.lines[k] = v; this.changed(); })));
    }
    body.append(el('h4', '', 'Перебор'));
    body.append(el('p', 'zed-hint', 'Когда в зоне кончились фразы, она по очереди говорит эти (без сердечка).'));
    body.append(list(d.tooMuch, (v) => { d.tooMuch = v; this.changed(); }));
  }

  private wishesTab(body: HTMLElement, d: CarDef) {
    if (!d.wishes) d.wishes = { text: { ru: '', en: '' }, soft: [], hard: [] };
    const w = d.wishes;
    body.append(el('p', 'zed-hint', 'Задание на шланг: какой напор она хочет в какой зоне. Правильный напор = +♥ и ещё +♥ за выполненное пожелание.'));
    body.append(el('h4', '', 'Какой напор где'));
    const zones = (d.zones ?? []).filter((z) => this.kindOf(z) !== 'face');
    if (!zones.length) body.append(el('p', 'zed-hint', 'Сначала добавь зоны во вкладке «Зоны».'));
    for (const z of zones) {
      const row = el('div', 'zed-row');
      const name = btn(z.id, () => { this.sel = z; this.tab = 'zones'; this.render(); }, z === this.sel ? 'on' : '');
      name.style.minWidth = '120px';
      row.append(name, select(PRESS, z.want ?? 0, (i) => { z.want = (i || undefined) as Pressure | undefined; this.sel = z; this.changed(true); }));
      body.append(row);
    }
    body.append(el('h4', '', 'Фразы'));
    body.append(field('Текст пожелания (карточка и её фраза)', lpair(w.text, (v) => { w.text = v ?? { ru: '', en: '' }; this.changed(); })));
    body.append(field('Слишком слабо (без ♥)', list(w.soft, (v) => { w.soft = v ?? []; this.changed(); })));
    body.append(field('Слишком сильно (−♥ первый раз)', list(w.hard, (v) => { w.hard = v ?? []; this.changed(); })));
  }

  private slapsTab(body: HTMLElement, d: CarDef) {
    body.append(el('p', 'zed-hint', 'Пусто = общие фразы игры. После того как она завелась, берутся фразы из колонки «Завелась» (если пусто — из «Не завелась»).'));
    const s = (d.slap ??= {});
    const groups: [keyof SlapSet, string][] = [['face', 'По лицу, первый раз (−♥)'], ['knock', 'По лицу снова — БАМ, отбрасывает (−♥)'], ['like', 'Первый шлепок по зоне (+♥)'], ['again', 'Повторный по той же зоне'], ['miss', 'Мимо зон']];
    for (const [k, name] of groups) {
      body.append(el('h4', '', name));
      body.append(field('Не завелась', list(s[k], (v) => { s[k] = v; this.changed(); })));
      body.append(field('Завелась', list(s.ignited?.[k], (v) => { (s.ignited ??= {})[k] = v; this.changed(); })));
    }
  }

  private helpTab(body: HTMLElement) {
    body.innerHTML = `
<h4>Как привязать фразу</h4>
<ol>
<li><b>Зона</b> — место на ней, которое реагирует. «+ Зона» и клик по телу ставит шар; шар можно перетащить, размер — ползунком.</li>
<li>Выбери зону и в «Реплики на касание» добавь фразы для инструмента: <b>Шланг</b>, <b>Полировка</b> или <b>Любой инструмент</b>.</li>
<li>Фразы идут <b>по порядку</b>: первое касание — первая фраза (+♥), второе — вторая… Список кончился — она говорит фразу «перебора» без сердечка.</li>
<li><b>Секрет</b> — зона не подсвечивается, первый раз даёт бонус ♥ и строку «найден секрет».</li>
<li><b>Лицо</b> — ставится по глазам; инструменты, отмеченные «грубо», стоят −♥ в первый раз.</li>
<li><b>Хочет напор</b> — задание на шланг: правильный напор = +♥, выполненное пожелание ещё +♥. Тексты — во вкладке «Пожелания».</li>
<li><b>Шлепки</b>: у зоны — фраза на первый шлепок; общие — во вкладке «Шлепки», отдельно до и после того, как она завелась.</li>
<li>Всё меняется в игре сразу — просто закрой редактор и попробуй. <b>Сохранить</b> записывает файл <code>src/data/girls/&lt;машина&gt;.json</code> (только при <code>npm run dev</code>).</li>
</ol>
<p class="zed-hint">Каждая фраза — на русском и английском. Если английского нет, русская показывается в обоих языках.</p>`;
  }

  private injectStyle() {
    if (document.getElementById('zed-style')) return;
    const s = document.createElement('style'); s.id = 'zed-style';
    s.textContent = `
.zed{position:fixed;top:60px;right:12px;bottom:12px;width:430px;z-index:50;display:flex;flex-direction:column;background:#0e0e12f2;color:#e6e6ea;border:1px solid #2a2a33;border-radius:12px;font:13px Rubik,sans-serif;box-shadow:0 10px 40px #000a;overflow:hidden}
.zed button{font:13px Rubik,sans-serif;padding:6px 10px;border:0;border-radius:7px;background:#ffffff14;color:#e6e6ea;cursor:pointer}
.zed button.on{background:#ff3b47;color:#fff}.zed button.zed-main{background:#ff3b47;color:#fff}.zed button.zed-danger{background:#5a1218;color:#ffb3b8;margin-top:14px}
.zed-head{display:flex;flex-direction:column;gap:6px;padding:12px;border-bottom:1px solid #2a2a33}.zed-head b{font-size:15px}.zed-head small{color:#9a9aa2}
.zed-row{display:flex;gap:6px;align-items:center;flex-wrap:wrap}
.zed-tabs{display:flex;gap:4px;padding:8px 12px;border-bottom:1px solid #2a2a33;flex-wrap:wrap}
.zed-body{flex:1;overflow:auto;padding:12px;display:flex;flex-direction:column;gap:10px}
.zed-chips{display:flex;gap:4px;flex-wrap:wrap}
.zed label.f{display:flex;flex-direction:column;gap:4px;color:#9a9aa2;font-size:12px}
.zed input[type=text]{width:100%;box-sizing:border-box;padding:6px 8px;border:1px solid #33333d;border-radius:6px;background:#16161c;color:#fff;font:13px Rubik,sans-serif}
.zed select{padding:6px;border-radius:6px;background:#16161c;color:#fff;border:1px solid #33333d}
.zed input[type=range]{flex:1}
.zed h4{margin:8px 0 0;font:600 13px Rubik,sans-serif;color:#fff}
.zed-hint,.zed-note{margin:0;color:#9a9aa2;font-size:12px;line-height:1.4}.zed-note{padding:12px}
.zed-list{display:flex;flex-direction:column;gap:4px}
.zed-line{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) auto;gap:4px}.zed-line input{min-width:0}
.zed ol{margin:0;padding-left:18px;line-height:1.5;color:#c9c9cf}.zed code{color:#ffd24a}
.zed-labels{position:fixed;inset:0;pointer-events:none;z-index:40}
.zed-labels span{position:absolute;transform:translate(-50%,-50%);padding:2px 7px;border-radius:9px;background:#000b;color:#fff;font:11px Rubik,sans-serif;white-space:nowrap}
.zed-labels span.on{background:#ff3b47}`;
    document.head.append(s);
  }
}

// ---------------------------------------------------------------- tiny DOM helpers

function el(tag: string, cls = '', text?: string) { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
function btn(text: string, on: () => void, cls = '') { const b = el('button', cls, text) as HTMLButtonElement; b.type = 'button'; b.onclick = on; return b; }
function esc(s: string) { return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!); }
function field(name: string, control: HTMLElement) { const l = el('label', 'f'); l.append(document.createTextNode(name), control); return l; }
function input(v: string, on: (v: string) => void, ph = '') { const i = document.createElement('input'); i.type = 'text'; i.value = v; i.placeholder = ph; i.onchange = () => on(i.value); return i; }
function select(opts: string[], cur: number, on: (i: number) => void) {
  const s = document.createElement('select');
  opts.forEach((o, i) => { const op = document.createElement('option'); op.value = String(i); op.textContent = o; op.selected = i === cur; s.append(op); });
  s.onchange = () => on(Number(s.value)); return s;
}
const ru = (v: L | undefined) => (v == null ? '' : typeof v === 'string' ? v : v.ru);
const en = (v: L | undefined) => (v == null ? '' : typeof v === 'string' ? '' : v.en);
const mk = (r: string, e: string): L | undefined => (!r.trim() && !e.trim() ? undefined : e.trim() ? { ru: r, en: e } : r);
/** one phrase: Russian and English side by side */
function lpair(v: L | undefined, on: (v: L | undefined) => void) {
  const row = el('div', 'zed-line');
  const a = input(ru(v), () => on(mk(a.value, b.value)), 'по-русски'), b = input(en(v), () => on(mk(a.value, b.value)), 'in English');
  row.style.gridTemplateColumns = '1fr 1fr';
  row.append(a, b); return row;
}
/** a list of phrases, said in this order */
function list(v: L[] | undefined, on: (v: L[] | undefined) => void) {
  const box = el('div', 'zed-list');
  let items = [...(v ?? [])];
  const emit = () => { const out = items.filter((x) => ru(x) || en(x)); on(out.length ? out : undefined); };
  const draw = () => {
    box.innerHTML = '';
    items.forEach((it, i) => {
      const row = el('div', 'zed-line');
      const a = input(ru(it), () => { items[i] = mk(a.value, b.value) ?? ''; emit(); }, `${i + 1}. по-русски`);
      const b = input(en(it), () => { items[i] = mk(a.value, b.value) ?? ''; emit(); }, 'in English');
      row.append(a, b, btn('×', () => { items.splice(i, 1); emit(); draw(); }));
      box.append(row);
    });
    box.append(btn('+ фраза', () => { items.push(''); draw(); (box.querySelectorAll('input')[items.length * 2 - 2] as HTMLInputElement)?.focus(); }));
  };
  draw();
  return box;
}
const r3 = (x: number) => Math.round(x * 1000) / 1000;
/** drop empty arrays/objects/undefined so the saved file stays tidy */
function clean<T>(v: T): T | undefined {
  if (Array.isArray(v)) { const a = v.map(clean).filter((x) => x !== undefined); return (a.length ? a : undefined) as T | undefined; }
  if (v && typeof v === 'object') {
    const o: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v)) { const c = clean(x); if (c !== undefined) o[k] = c; }
    return (Object.keys(o).length ? o : undefined) as T | undefined;
  }
  if (v === undefined || v === null) return undefined;
  return v;
}
