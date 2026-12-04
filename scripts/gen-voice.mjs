// Builds docs/voice_lines.csv from src/data/cars.ts, so the voice script always matches the game.
// Run: node scripts/gen-voice.mjs
import { buildSync } from 'esbuild';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const out = join(mkdtempSync(join(tmpdir(), 'voice-')), 'cars.mjs');
buildSync({ entryPoints: ['src/data/cars.ts'], bundle: true, format: 'esm', outfile: out, platform: 'neutral', logLevel: 'error' });
const { CARS } = await import(pathToFileURL(out).href);

// how each girl sounds (for the TTS voice and delivery)
const VOICE = {
  impala: 'bossy, impatient, bratty and playful; mid-pitch, fast',
  wendora: 'low, confident, lazy drawl; teasing, laughs easily',
  pagani: 'Italian diva: capricious, theatrical, savours the Italian words',
  bmw: 'cool business lady: crisp, low, ironic, a purr under the politeness',
  chevrolet: 'cool samurai beauty: low, calm, measured, a dangerous smile in the voice',
  dodge: 'racer: fast, breathless, cocky, adrenaline',
  toyota: 'cheerful sporty girl: bright, bubbly, polite, giggles',
  dmc: 'retro-futurist: dreamy, slightly synthetic, playful about time',
  hammer: 'army sergeant: commanding, clipped, a warm crack under the orders',
  monster: 'huge wild hooligan: loud, raspy, laughs a lot, growls',
};
const WHEN = { start: 'car arrives, foam step', rinse: 'robot appears, hose step', polish: 'dripping wet, cloth step', finish: 'after the wash (hero card)' };
const tx = (l) => (typeof l === 'string' ? { ru: l, en: l } : l);
const q = (s) => `"${String(s).replace(/"/g, '""')}"`;
const rows = [['file', 'character', 'lang', 'when', 'line', 'voice / delivery']];
const add = (file, car, when, l, delivery) => {
  const who = `${tx(car.name).en} (${tx(car.name).ru})`;
  for (const lang of ['ru', 'en']) rows.push([file, who, lang, when, tx(l)[lang], delivery]);
};
for (const car of CARS) {
  const v = VOICE[car.id] ?? 'in character';
  for (const k of ['start', 'rinse', 'polish', 'finish']) if (car.lines[k]) add(`${car.id}_${k}.mp3`, car, WHEN[k], car.lines[k], v);
  for (const z of car.zones ?? []) {
    for (const [tool, list] of Object.entries(z.lines)) {
      const rude = z.rude?.includes(tool);
      list.forEach((l, n) => {
        const key = rude ? `react_${z.id}_${tool}` : tool === 'any' ? `react_${z.id}_${n + 1}` : `react_${z.id}_${tool}_${n + 1}`;
        add(`${car.id}_${key}.mp3`, car, `touch: ${z.id}${z.secret ? ' (secret)' : ''}, ${tool}${rude ? ' (rude, −1 ♥)' : `, visit ${n + 1}`}`, l, `reaction: short, breathy · ${v}`);
      });
    }
  }
  if (car.wishes) {
    add(`${car.id}_wish.mp3`, car, 'hose step, a few seconds after the rinse line: her pressure wishes', car.wishes.text, v);
    car.wishes.soft.forEach((l, n) => add(`${car.id}_react_wish_soft_${n + 1}.mp3`, car, 'hose too weak where she wants more (no ♥)', l, `impatient, demanding · ${v}`));
    car.wishes.hard.forEach((l, n) => add(`${car.id}_react_wish_hard_${n + 1}.mp3`, car, 'hose too strong where she wants it gentle (−1 ♥)', l, `startled, scolding · ${v}`));
  }
  (car.tooMuch ?? []).forEach((l, n) => add(`${car.id}_react_toomuch_${n + 1}.mp3`, car, 'one spot overdone (−1 ♥)', l, `sharp, half-joking · ${v}`));
}
writeFileSync('docs/voice_lines.csv', '﻿' + rows.map((r) => r.map(q).join(',')).join('\r\n') + '\r\n');
console.log(`docs/voice_lines.csv: ${rows.length - 1} lines`);
