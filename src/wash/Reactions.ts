import * as THREE from 'three';
import type { Zone } from '../data/cars';
import { tr, type L } from '../i18n';

type Tool = 'sponge' | 'hose' | 'cloth';

/** what the game shows when she reacts */
export interface ReactionOut {
  /** speech bubble text */
  line: string;
  /** voice file key: react_<zone>_<n> */
  voice: string;
  /** where on her body (for the blush and the hearts) */
  at: THREE.Vector3;
  /** +hearts (or −1 when rude) */
  hearts: number;
  /** a secret found for the first time */
  secret: boolean;
  tool: Tool;
}

const DWELL = 0.6;      // seconds of contact before she reacts
const ZONE_CD = 8;      // seconds before the same spot reacts again
const GLOBAL_CD = 3;    // seconds between any two reactions
const RUDE_CD = 4;

/**
 * Touch reactions: each zone counts how long a tool rests on it; past DWELL she says something. Repeat visits
 * walk down the zone's lines; past the last one she tells you off and it costs a heart. Hearts and secrets
 * found are counted per wash.
 */
export class Reactions {
  private zones: { z: Zone; c: THREE.Vector3; r: number; dwell: number; last: number; n: number }[] = [];
  private lastAny = -99;
  private lastRude = -99;
  hearts = 0;
  secretsFound = new Set<string>();
  secretsTotal = 0;
  /** lines for an overdone spot, taken in turn (set per robot) */
  tooMuch: L[] = [{ ru: 'Эй, не наглей!', en: "Hey, don't push your luck!" }];
  private tooMuchN = 0;

  /** zones in world space for a robot standing at her rest pose */
  setup(zones: Zone[] | undefined, height: number, base: THREE.Vector3, head: THREE.Vector3 | null, tooMuch?: L[]) {
    if (tooMuch?.length) this.tooMuch = tooMuch;
    this.zones = (zones ?? []).map((z) => {
      const c = z.at === 'head' ? (head ?? base.clone().setY(height * 0.85)).clone()
        : new THREE.Vector3(base.x + z.at[0] * height, z.at[1] * height, base.z + z.at[2] * height);
      return { z, c, r: z.r * height, dwell: 0, last: -99, n: 0 };
    });
    this.secretsTotal = this.zones.filter((q) => q.z.secret).length;
    this.reset();
  }

  /** a new wash */
  reset() {
    this.hearts = 0;
    this.secretsFound.clear();
    this.lastAny = this.lastRude = -99;
    this.tooMuchN = 0;
    for (const q of this.zones) { q.dwell = 0; q.last = -99; q.n = 0; }
  }

  /** zone centres and radii (dev view) */
  debugZones() { return this.zones.map((q) => ({ id: q.z.id, c: q.c, r: q.r, secret: !!q.z.secret })); }

  /** call every frame; `hit` = where the working tool touches her, or null */
  update(dt: number, time: number, hit: THREE.Vector3 | null, tool: Tool | null): ReactionOut | null {
    let inside: (typeof this.zones)[number] | null = null;
    if (hit && tool) {
      let best = Infinity;
      for (const q of this.zones) {
        const d = q.c.distanceTo(hit) / q.r;
        if (d < 1 && d < best) { best = d; inside = q; }
      }
    }
    for (const q of this.zones) if (q !== inside) q.dwell = Math.max(0, q.dwell - dt * 2);
    if (!inside || !tool) return null;
    const q = inside, z = q.z;
    q.dwell += dt;
    const rude = !!z.rude?.includes(tool);
    if (q.dwell < (rude ? 0.35 : DWELL)) return null;
    if (rude) {
      if (time - this.lastRude < RUDE_CD) return null;
    } else if (time - q.last < ZONE_CD || time - this.lastAny < GLOBAL_CD) return null;
    q.dwell = 0;
    const list = z.lines[tool] ?? z.lines.any ?? [];
    const level = q.n++;
    q.last = this.lastAny = time;
    let line: L, hearts: number, voice: string;
    if (rude) {
      this.lastRude = time;
      line = list[Math.min(level, list.length - 1)] ?? this.tooMuch[0];
      hearts = -1;
      voice = `react_${z.id}_${tool}`;
    } else if (level < list.length) {
      line = list[level];
      hearts = 1;
      voice = `react_${z.id}_${z.lines[tool] ? tool + '_' : ''}${level + 1}`;
    } else {
      // overdone: she tells you off
      const k = this.tooMuchN++ % this.tooMuch.length;
      line = this.tooMuch[k];
      hearts = -1;
      voice = `react_toomuch_${k + 1}`;
    }
    let secret = false;
    if (z.secret && !this.secretsFound.has(z.id)) { this.secretsFound.add(z.id); secret = true; hearts += 1; }
    this.hearts = Math.max(0, this.hearts + hearts);
    return { line: tr(line), voice, at: hit!.clone(), hearts, secret, tool };
  }
}
