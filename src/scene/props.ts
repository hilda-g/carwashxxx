import * as THREE from 'three';

/** Wall equipment of a self-service car wash, built from primitives. Local +z faces into the room. */

const steel = new THREE.MeshStandardMaterial({ color: 0xc9ccd0, metalness: 0.9, roughness: 0.3 });
const darkPlastic = new THREE.MeshStandardMaterial({ color: 0x1b1c1e, roughness: 0.55 });
const rubber = new THREE.MeshStandardMaterial({ color: 0x141414, roughness: 0.7 });
const redPaint = new THREE.MeshStandardMaterial({ color: 0xc8141e, roughness: 0.35, metalness: 0.2 });
const yellow = new THREE.MeshStandardMaterial({ color: 0xf2b705, roughness: 0.45 });

function screenTexture() {
  const c = document.createElement('canvas');
  c.width = 256; c.height = 320;
  const g = c.getContext('2d')!;
  g.fillStyle = '#04121c'; g.fillRect(0, 0, 256, 320);
  g.fillStyle = '#39d0ff'; g.font = 'bold 34px Arial'; g.textAlign = 'center';
  g.fillText('МОЙКА', 128, 50);
  g.font = 'bold 64px Arial'; g.fillStyle = '#ffffff'; g.fillText('05:00', 128, 130);
  const rows = [['ПЕНА', '#ff4fa3'], ['ВОДА', '#39d0ff'], ['ВОСК', '#ffcf3a'], ['СУШКА', '#7dff8a']];
  g.font = 'bold 26px Arial';
  rows.forEach(([t, col], i) => {
    g.fillStyle = col; g.fillRect(24, 160 + i * 38, 22, 22);
    g.fillStyle = '#dfe9ef'; g.textAlign = 'left'; g.fillText(t, 60, 180 + i * 38);
  });
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const screenTex = screenTexture();

/** Stainless control post with a lit screen and coloured program buttons */
export function washStation() {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.75, 1.7, 0.32), steel);
  body.position.y = 0.85;
  const hood = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.12, 0.42), redPaint);
  hood.position.set(0, 1.76, 0.04);
  const screen = new THREE.Mesh(
    new THREE.PlaneGeometry(0.42, 0.52),
    new THREE.MeshStandardMaterial({ map: screenTex, emissive: 0xffffff, emissiveMap: screenTex, emissiveIntensity: 0.9, roughness: 0.2 }),
  );
  screen.position.set(0, 1.28, 0.165);
  g.add(body, hood, screen);
  const colors = [0xff4fa3, 0x39d0ff, 0xffcf3a, 0x7dff8a];
  colors.forEach((c, i) => {
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, 0.03, 20), new THREE.MeshStandardMaterial({ color: c, emissive: c, emissiveIntensity: 0.6 }));
    b.rotation.x = Math.PI / 2;
    b.position.set(-0.24 + i * 0.16, 0.86, 0.17);
    g.add(b);
  });
  const slot = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.05, 0.02), darkPlastic);
  slot.position.set(0, 0.68, 0.17);
  g.add(slot);
  // spray lance hanging in its holster on the side
  const holster = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.24, 0.1), darkPlastic);
  holster.position.set(0.44, 1.05, 0.05);
  const lance = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.9, 10), steel);
  lance.position.set(0.44, 0.62, 0.05);
  const grip = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.18, 0.05), redPaint);
  grip.position.set(0.44, 1.1, 0.1);
  g.add(holster, lance, grip);
  return g;
}

/** Wall-mounted hose reel with a hanging loop of hose */
export function hoseReel() {
  const g = new THREE.Group();
  const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.06), steel);
  const drum = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.16, 28), redPaint);
  drum.rotation.x = Math.PI / 2; drum.position.z = 0.12;
  const coil = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.045, 10, 36), rubber);
  coil.position.z = 0.12;
  const coil2 = coil.clone(); coil2.position.z = 0.17;
  // hose sagging down to a spray gun
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.2, -0.05, 0.15), new THREE.Vector3(0.3, -0.6, 0.2),
    new THREE.Vector3(0.1, -1.1, 0.22), new THREE.Vector3(-0.15, -0.9, 0.2),
  ]);
  const hose = new THREE.Mesh(new THREE.TubeGeometry(curve, 40, 0.025, 8), rubber);
  const gun = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.2, 0.05), yellow);
  gun.position.set(-0.17, -0.82, 0.2); gun.rotation.z = 0.5;
  g.add(bracket, drum, coil, coil2, hose, gun);
  return g;
}

/** Ceiling-height frosted window band, lit from outside; length along local x */
export function windowBand(length: number, height = 0.7) {
  const g = new THREE.Group();
  const frame = new THREE.Mesh(new THREE.BoxGeometry(length, height + 0.12, 0.06), steel);
  g.add(frame);
  const panes = Math.round(length / 1.5);
  const glass = new THREE.MeshStandardMaterial({ color: 0xcfe3ef, emissive: 0xbcd8ea, emissiveIntensity: 0.55, roughness: 0.15, metalness: 0 });
  for (let i = 0; i < panes; i++) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(length / panes - 0.08, height), glass);
    p.position.set(-length / 2 + (i + 0.5) * (length / panes), 0, 0.035);
    g.add(p);
  }
  return g;
}

/** Galvanised water pipe running along a wall at a given height, with a few brackets */
export function wallPipe(length: number, radius = 0.05) {
  const g = new THREE.Group();
  const pipe = new THREE.Mesh(new THREE.CylinderGeometry(radius, radius, length, 14), steel);
  pipe.rotation.z = Math.PI / 2;
  g.add(pipe);
  for (let x = -length / 2 + 1; x < length / 2; x += 2.5) {
    const clamp = new THREE.Mesh(new THREE.BoxGeometry(0.06, radius * 2.6, radius * 2.6), darkPlastic);
    clamp.position.x = x;
    g.add(clamp);
  }
  return g;
}

/** Yellow-black protective column guard in front of a wall pillar */
export function columnGuard() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#f2b705'; ctx.fillRect(0, 0, 64, 256); ctx.fillStyle = '#151515';
  for (let y = -64; y < 256; y += 48) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(64, y + 64); ctx.lineTo(64, y + 88); ctx.lineTo(0, y + 24); ctx.fill(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.BoxGeometry(0.35, 1.1, 0.35), new THREE.MeshStandardMaterial({ map: t, roughness: 0.5 }));
}
