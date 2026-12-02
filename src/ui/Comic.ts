/**
 * Comic pages from the 2D prototype: one 1086×1448 image with three panels (two at the top split by
 * a slanted line, one at the bottom). Panels are revealed one after another: each starts covered by
 * a grid of irregular black tiles that fade out at random moments. Double-click / double-tap shows
 * everything at once. Resolves when the player presses "Продолжить" (or right after the reveal for
 * auto pages such as the finale).
 */

const CW = 1086, CH = 1448;
const DUR = 1.5, GAP = 0.5;
type Pt = [number, number];
const PANELS: Pt[][] = [
  [[0, 0], [599, 0], [500, 603], [0, 603]],
  [[590, 0], [CW, 0], [CW, 603], [490, 603]],
  [[0, 600], [CW, 600], [CW, CH], [0, CH]],
];
const rnd = (a: number, b: number) => a + Math.random() * (b - a);
const toPath = (p: Pt[]) => { const P = new Path2D(); p.forEach(([x, y], i) => (i ? P.lineTo(x, y) : P.moveTo(x, y))); P.closePath(); return P; };

interface Panel { path: Path2D; tiles: { q: Pt[]; d: number }[]; start: number }

function buildPanels(): Panel[] {
  return PANELS.map((poly, k) => {
    const xs = poly.map((p) => p[0]), ys = poly.map((p) => p[1]);
    const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    const S = k === 2 ? 78 : 66, nx = Math.ceil((x1 - x0) / S), ny = Math.ceil((y1 - y0) / S);
    const pt: Pt[][] = [];
    for (let j = 0; j <= ny; j++) {
      pt.push([]);
      for (let i = 0; i <= nx; i++) {
        const ex = i === 0 || i === nx, ey = j === 0 || j === ny;
        pt[j].push([x0 + ((x1 - x0) * i) / nx + (ex ? 0 : rnd(-S * 0.35, S * 0.35)), y0 + ((y1 - y0) * j) / ny + (ey ? 0 : rnd(-S * 0.35, S * 0.35))]);
      }
    }
    const tiles: Panel['tiles'] = [];
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) tiles.push({ q: [pt[j][i], pt[j][i + 1], pt[j + 1][i + 1], pt[j + 1][i]], d: rnd(0, DUR - 0.55) });
    return { path: toPath(poly), tiles, start: k * (DUR + GAP) };
  });
}

export class ComicPlayer {
  private el: HTMLElement;
  private canvas: HTMLCanvasElement;
  private g: CanvasRenderingContext2D;
  private wrap: HTMLElement;
  private cont: HTMLButtonElement;
  private hint: HTMLElement;
  private img = new Image();
  private panels: Panel[] = [];
  private t0 = 0;
  private all = false;
  private on = false;
  private auto = false;
  private resolve: (() => void) | null = null;
  private lastTap = 0;

  constructor(root: HTMLElement) {
    this.el = root;
    this.wrap = root.querySelector('.cwrap')!;
    this.canvas = root.querySelector('canvas')!;
    this.canvas.width = CW; this.canvas.height = CH;
    this.g = this.canvas.getContext('2d')!;
    this.cont = root.querySelector('.cont')!;
    this.hint = root.querySelector('.skiphint')!;
    addEventListener('resize', () => this.fit());
    this.cont.addEventListener('click', () => this.close());
    root.addEventListener('pointerup', (e) => {
      if (e.target === this.cont) return;
      const n = performance.now();
      if (n - this.lastTap < 350) this.showAll();
      this.lastTap = n;
    });
    root.addEventListener('dblclick', (e) => { e.preventDefault(); this.showAll(); });
  }

  private fit() {
    const s = Math.min((innerWidth - 8) / CW, (innerHeight - 8) / CH);
    this.wrap.style.width = ((CW * s) | 0) + 'px';
    this.wrap.style.height = ((CH * s) | 0) + 'px';
  }

  /** show a page; resolves when the player continues (auto pages resolve when fully revealed) */
  play(src: string, auto = false): Promise<void> {
    return new Promise((res) => {
      this.resolve = res;
      this.auto = auto;
      this.all = false;
      this.panels = buildPanels();
      this.cont.style.display = 'none';
      this.hint.style.display = '';
      this.img = new Image();
      this.img.src = src;
      // never let the previous page flash: start from a black canvas
      this.g.fillStyle = '#000'; this.g.fillRect(0, 0, CW, CH);
      this.el.classList.add('show');
      this.fit();
      const start = () => { this.t0 = performance.now() / 1000; if (!this.on) { this.on = true; requestAnimationFrame((n) => this.draw(n)); } };
      if (this.img.complete) start(); else this.img.onload = start;
    });
  }

  private showAll() {
    if (!this.on) return;
    this.all = true;
  }

  private finished() {
    this.hint.style.display = 'none';
    if (this.auto) this.close();
    else this.cont.style.display = 'block';
  }

  private close() {
    if (!this.resolve) return;
    this.on = false;
    this.el.classList.remove('show');
    const r = this.resolve; this.resolve = null; r();
  }

  private draw(now: number) {
    if (!this.on) return;
    const g = this.g, t = this.all ? 99 : now / 1000 - this.t0;
    g.fillStyle = '#000'; g.fillRect(0, 0, CW, CH);
    if (this.img.complete && this.img.naturalWidth) g.drawImage(this.img, 0, 0, CW, CH);
    for (const p of this.panels) {
      const lt = t - p.start;
      if (lt >= DUR + 0.05) continue;
      g.save(); g.clip(p.path);
      for (const tl of p.tiles) {
        const a = lt <= tl.d ? 1 : Math.max(0, 1 - (lt - tl.d) / 0.55);
        if (a <= 0) continue;
        g.globalAlpha = a; g.fillStyle = '#000';
        g.beginPath(); tl.q.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); g.fill();
        g.lineWidth = 1.5; g.strokeStyle = '#000'; g.stroke();
      }
      g.restore();
    }
    g.globalAlpha = 1;
    if (t >= this.panels[2].start + DUR && this.cont.style.display !== 'block' && this.hint.style.display !== 'none') this.finished();
    requestAnimationFrame((n) => this.draw(n));
  }
}
