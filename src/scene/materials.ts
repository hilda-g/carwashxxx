import * as THREE from 'three';

/**
 * Procedural PBR-ish materials drawn on canvases (no image files):
 * ceramic wall tiles with recessed grout (normal map), brushed steel, wet concrete.
 */

type Draw = (g: CanvasRenderingContext2D, w: number, h: number) => void;

function canvas(w: number, h: number, draw: Draw) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d')!, w, h);
  return c;
}

function tex(c: HTMLCanvasElement, srgb: boolean, repeat?: [number, number]) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  if (repeat) t.repeat.set(repeat[0], repeat[1]);
  return t;
}

/** Height canvas (white = high) → tangent-space normal map canvas */
function heightToNormal(src: HTMLCanvasElement, strength: number) {
  const w = src.width, h = src.height;
  const hd = src.getContext('2d')!.getImageData(0, 0, w, h).data;
  const out = document.createElement('canvas');
  out.width = w; out.height = h;
  const g = out.getContext('2d')!;
  const img = g.createImageData(w, h);
  const H = (x: number, y: number) => hd[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (H(x + 1, y) - H(x - 1, y)) * strength;
    const dy = (H(x, y + 1) - H(x, y - 1)) * strength;
    const l = Math.hypot(dx, dy, 1);
    const i = (y * w + x) * 4;
    img.data[i] = (-dx / l * 0.5 + 0.5) * 255;
    img.data[i + 1] = (dy / l * 0.5 + 0.5) * 255;
    img.data[i + 2] = (1 / l * 0.5 + 0.5) * 255;
    img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
  return out;
}

/** Square ceramic tiles; `perTex` tiles across one texture, grout recessed via the normal map */
export function ceramicTiles(opts: { color: string; grout: string; perTex: number; repeat: [number, number]; roughness?: number; streak?: string }) {
  const S = 512, n = opts.perTex, s = S / n, gw = 4;
  const jitter: number[] = [];
  const color = canvas(S, S, (g) => {
    g.fillStyle = opts.grout; g.fillRect(0, 0, S, S);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const k = Math.random() * 10 - 5;
      jitter.push(k);
      g.fillStyle = opts.color; g.fillRect(i * s + gw / 2, j * s + gw / 2, s - gw, s - gw);
      g.fillStyle = k > 0 ? `rgba(255,255,255,${k / 120})` : `rgba(0,0,0,${-k / 90})`;
      g.fillRect(i * s + gw / 2, j * s + gw / 2, s - gw, s - gw);
    }
    // limescale and water streaks running down
    for (let i = 0; i < 90; i++) {
      const x = Math.random() * S, y = Math.random() * S, l = 20 + Math.random() * 90;
      const gr = g.createLinearGradient(x, y, x, y + l);
      const st = opts.streak ?? '120,110,100';
      gr.addColorStop(0, `rgba(${st},0.10)`); gr.addColorStop(1, `rgba(${st},0)`);
      g.fillStyle = gr; g.fillRect(x, y, 1 + Math.random() * 2, l);
    }
  });
  const height = canvas(S, S, (g) => {
    g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      // slightly rounded tile edges
      g.fillStyle = '#9a9a9a'; g.fillRect(i * s + gw / 2, j * s + gw / 2, s - gw, s - gw);
      g.fillStyle = '#fff'; g.fillRect(i * s + gw / 2 + 2, j * s + gw / 2 + 2, s - gw - 4, s - gw - 4);
    }
  });
  return new THREE.MeshStandardMaterial({
    map: tex(color, true, opts.repeat),
    normalMap: tex(heightToNormal(height, 2.5), false, opts.repeat),
    normalScale: new THREE.Vector2(0.8, 0.8),
    roughness: opts.roughness ?? 0.18,
    metalness: 0.0,
  });
}

/** Brushed stainless sheet with vertical panel seams every `seams` texture widths */
export function brushedSteel(repeat: [number, number], seams = 1) {
  const S = 512;
  const c = canvas(S, S, (g) => {
    g.fillStyle = '#9ea2a6'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 1400; i++) {
      const y = Math.random() * S, v = 140 + Math.random() * 60;
      g.fillStyle = `rgba(${v},${v + 2},${v + 5},${0.08 + Math.random() * 0.1})`;
      g.fillRect(0, y, S, 1);
    }
    for (let i = 0; i < seams; i++) {
      const x = (i * S) / seams;
      g.fillStyle = 'rgba(20,20,22,0.85)'; g.fillRect(x, 0, 3, S);
      g.fillStyle = 'rgba(255,255,255,0.25)'; g.fillRect(x + 3, 0, 1, S);
    }
    // rivets near the seams
    g.fillStyle = 'rgba(60,62,66,0.9)';
    for (let i = 0; i < seams; i++) for (let y = 24; y < S; y += 64) {
      g.beginPath(); g.arc((i * S) / seams + 12, y, 3, 0, 7); g.fill();
    }
  });
  return new THREE.MeshStandardMaterial({ map: tex(c, true, repeat), metalness: 0.9, roughness: 0.38, color: 0xd8dade });
}

/** Grey wet concrete with expansion joints; meant to sit over the mirror at partial opacity */
export function wetConcrete(repeat: [number, number]) {
  const S = 1024;
  const c = canvas(S, S, (g) => {
    g.fillStyle = '#5b5c5e'; g.fillRect(0, 0, S, S);
    for (let i = 0; i < 2500; i++) {
      const v = 70 + Math.random() * 50, r = Math.random() * 30 + 2;
      g.fillStyle = `rgba(${v},${v},${v + 2},${Math.random() * 0.12})`;
      g.beginPath(); g.arc(Math.random() * S, Math.random() * S, r, 0, 7); g.fill();
    }
    // darker wet patches
    for (let i = 0; i < 40; i++) {
      const x = Math.random() * S, y = Math.random() * S, r = 40 + Math.random() * 140;
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(25,25,28,0.35)'); gr.addColorStop(1, 'rgba(25,25,28,0)');
      g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
    }
    g.fillStyle = 'rgba(25,25,27,0.9)';
    g.fillRect(0, 0, S, 4); g.fillRect(0, 0, 4, S);
  });
  // puddles: where it is wet the concrete layer thins out (the mirror below shows) and turns glossy
  const P = 512;
  const wet = canvas(P, P, (g) => {
    g.fillStyle = '#ececec'; g.fillRect(0, 0, P, P);
    for (let i = 0; i < 28; i++) {
      const x = Math.random() * P, y = Math.random() * P, r = 30 + Math.random() * 110;
      for (const [dx, dy] of [[0, 0], [P, 0], [-P, 0], [0, P], [0, -P]]) {
        const gr = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, r);
        gr.addColorStop(0, 'rgba(70,70,70,0.9)'); gr.addColorStop(0.6, 'rgba(110,110,110,0.5)'); gr.addColorStop(1, 'rgba(236,236,236,0)');
        g.fillStyle = gr; g.fillRect(x + dx - r, y + dy - r, r * 2, r * 2);
      }
    }
  });
  const wetRepeat: [number, number] = [repeat[0] / 2.5, repeat[1] / 2.5];
  const alpha = tex(wet, false, wetRepeat);
  const rough = tex(wet, false, wetRepeat);
  return new THREE.MeshStandardMaterial({
    map: tex(c, true, repeat), roughness: 0.75, roughnessMap: rough, metalness: 0.1,
    transparent: true, opacity: 1, alphaMap: alpha,
  });
}
