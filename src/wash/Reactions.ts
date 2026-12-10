import * as THREE from 'three';
import type { Zone, Pressure, Wishes } from '../data/cars';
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
  /** her hose wish for this spot met for the first time */
  wish: boolean;
  tool: Tool;
}

const DWELL = 0.6;      // seconds of contact before she reacts
const ZONE_CD = 8;      // seconds before the same spot reacts again
const GLOBAL_CD = 3;    // seconds between any two reactions
const RUDE_CD = 4;
const HARD_SCOLD = 0.5; // chance that strong pressure on a spot gets a complaint instead of a reaction
const WISH_CD = 3.5;  // seconds between two "wrong pressure" complaints

/**
 * Touch reactions: each zone counts how long a tool rests on it; past DWELL she says something. Repeat visits
 * walk down the zone's lines for that tool (hose and cloth each have their own run), +1 ♥ each; past the last
 * one she tells you off once (no heart lost: rinsing and polishing go over every spot anyway) and then keeps
 * quiet there. Hearts and secrets found are counted per wash.
 *
 * Hose wishes: a zone with `want` asks for one pressure. The right one counts as a normal touch (and the first
 * time also as a wish met, +1 ♥); too weak gets a grumble (no heart), too strong a telling-off: −1 ♥ the first
 * time at that spot, a grumble after. The hose in a `rude` spot (her face) costs a heart the first time, then only a complaint.
 */
export class Reactions {
  private zones: { z: Zone; c: THREE.Vector3; r: number; dwell: number; last: number; n: Record<string, number>; scolded: Set<string>; hardHit: boolean }[] = [];
  private lastAny = -99;
  private lastRude = -99;
  hearts = 0;
  secretsFound = new Set<string>();
  secretsTotal = 0;
  /** lines for an overdone spot, taken in turn (set per robot) */
  tooMuch: L[] = [{ ru: 'Эй, не наглей!', en: "Hey, don't push your luck!" }];
  private tooMuchN = 0;
  /** hose wishes of the current robot (null = none) */
  wishes: Wishes | null = null;
  wishesMet = new Set<string>();
  wishesTotal = 0;
  private lastWish = -99;
  private softN = 0;
  private hardN = 0;

  /** zones in world space for a robot standing at her rest pose */
  setup(zones: Zone[] | undefined, height: number, base: THREE.Vector3, head: THREE.Vector3 | null, tooMuch?: L[], wishes?: Wishes) {
    if (tooMuch?.length) this.tooMuch = tooMuch;
    this.wishes = wishes ?? null;
    this.zones = (zones ?? []).map((z) => {
      const c = z.at === 'head' ? (head ?? base.clone().setY(height * 0.85)).clone()
        : new THREE.Vector3(base.x + z.at[0] * height, z.at[1] * height, base.z + z.at[2] * height);
      return { z, c, r: z.r * height, dwell: 0, last: -99, n: {}, scolded: new Set<string>(), hardHit: false };
    });
    this.secretsTotal = this.zones.filter((q) => q.z.secret).length;
    this.wishesTotal = this.wishes ? this.zones.filter((q) => q.z.want).length : 0;
    this.reset();
  }

  /** a new wash */
  reset() {
    this.hearts = 0;
    this.secretsFound.clear();
    this.wishesMet.clear();
    this.lastAny = this.lastRude = this.lastWish = -99;
    this.tooMuchN = this.softN = this.hardN = 0;
    for (const q of this.zones) { q.dwell = 0; q.last = -99; q.n = {}; q.scolded.clear(); q.hardHit = false; }
  }

  /** her wishes and secrets as quests: wishes first (zone, pressure, done), then the secret spots */
  quests() {
    const wishes = this.wishes ? this.zones.filter((q) => q.z.want).map((q) => ({ id: q.z.id, want: q.z.want!, secret: false, done: this.wishesMet.has(q.z.id) })) : [];
    const secrets = this.zones.filter((q) => q.z.secret).map((q) => ({ id: q.z.id, want: 0, secret: true, done: this.secretsFound.has(q.z.id) }));
    return [...wishes, ...secrets];
  }

  /** zone centres and radii (dev view) */
  debugZones() { return this.zones.map((q) => ({ id: q.z.id, c: q.c, r: q.r, secret: !!q.z.secret })); }

  /** the pressure she wants where `hit` is (0 = no wish there) */
  wantAt(hit: THREE.Vector3) {
    if (!this.wishes) return 0;
    for (const q of this.zones) if (q.z.want && q.c.distanceTo(hit) < q.r) return q.z.want;
    return 0;
  }

  /** call every frame; `hit` = where the working tool touches her, or null; `pressure` = hose setting */
  update(dt: number, time: number, hit: THREE.Vector3 | null, tool: Tool | null, pressure: Pressure = 2): ReactionOut | null {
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
    // a hose wish here and the wrong pressure: she says so instead of reacting
    const want = tool === 'hose' && !rude && this.wishes ? z.want : undefined;
    if (want && pressure !== want) {
      if (time - this.lastWish < WISH_CD) return null;
      q.dwell = 0;
      this.lastWish = this.lastAny = time;
      const weak = pressure < want, list = weak ? this.wishes!.soft : this.wishes!.hard;
      const k = (weak ? this.softN++ : this.hardN++) % Math.max(1, list.length);
      const hearts = weak || q.hardHit ? 0 : -1;
      if (!weak) q.hardHit = true;
      this.hearts = Math.max(0, this.hearts + hearts);
      return { line: tr(list[k] ?? this.tooMuch[0]), voice: `react_wish_${weak ? 'soft' : 'hard'}_${k + 1}`, at: hit!.clone(), hearts, secret: false, wish: false, tool };
    }
    if (rude) {
      if (time - this.lastRude < RUDE_CD) return null;
    } else if (time - q.last < ZONE_CD || time - this.lastAny < GLOBAL_CD) return null;
    q.dwell = 0;
    const list = z.lines[tool] ?? z.lines.any ?? [];
    const level = q.n[tool] ?? 0;
    // this spot has said all it has for this tool and has told you so: it stays quiet now
    if (!rude && level >= list.length && q.scolded.has(tool)) { q.last = time; return null; }
    // strong hose where she asked for nothing: half the time she complains instead (no heart either way)
    if (tool === 'hose' && pressure === 3 && !want && !rude && Math.random() < HARD_SCOLD) {
      q.last = this.lastAny = time;
      const hard = this.wishes?.hard?.length ? this.wishes.hard : null;
      const k = hard ? this.hardN++ % hard.length : this.tooMuchN++ % this.tooMuch.length;
      const line = hard ? hard[k] : this.tooMuch[k];
      return { line: tr(line), voice: hard ? `react_wish_hard_${k + 1}` : `react_toomuch_${k + 1}`, at: hit!.clone(), hearts: 0, secret: false, wish: false, tool };
    }
    q.n[tool] = level + 1;
    q.last = this.lastAny = time;
    let line: L, hearts: number, voice: string;
    if (rude) {
      this.lastRude = time;
      line = list[Math.min(level, list.length - 1)] ?? this.tooMuch[0];
      hearts = q.hardHit ? 0 : -1; // the first time costs a heart; after that she only complains
      q.hardHit = true;
      voice = `react_${z.id}_${tool}`;
    } else if (level < list.length) {
      line = list[level];
      hearts = 1;
      voice = `react_${z.id}_${z.lines[tool] ? tool + '_' : ''}${level + 1}`;
    } else {
      // overdone: she tells you off, once per spot and tool, without taking a heart
      const k = this.tooMuchN++ % this.tooMuch.length;
      line = this.tooMuch[k];
      hearts = 0;
      q.scolded.add(tool);
      voice = `react_toomuch_${k + 1}`;
    }
    let secret = false, wish = false;
    if (z.secret && !this.secretsFound.has(z.id)) { this.secretsFound.add(z.id); secret = true; hearts += 1; }
    if (want && hearts > 0 && !this.wishesMet.has(z.id)) { this.wishesMet.add(z.id); wish = true; hearts += 1; }
    this.hearts = Math.max(0, this.hearts + hearts);
    return { line: tr(line), voice, at: hit!.clone(), hearts, secret, wish, tool };
  }
}
