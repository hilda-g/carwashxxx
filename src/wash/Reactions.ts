import * as THREE from 'three';
import type { Zone, Pressure, Wishes, SlapLines } from '../data/cars';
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
  tool: Tool | 'hand';
  /** she throws the player back (the face slapped again) */
  knock?: boolean;
}

const DWELL = 0.6;      // seconds of contact before she reacts
const ZONE_CD = 8;      // seconds before the same spot reacts again
const GLOBAL_CD = 3;    // seconds between any two reactions
const RUDE_CD = 4;
const HARD_SCOLD = 0.5; // chance that strong pressure on a spot gets a complaint instead of a reaction
const WISH_CD = 3.5;
const SLAP_CD = 4;      // seconds between two slap lines that cost or give nothing

/** what she says to a slap (generic; a car can bring her own with `slap` in cars.ts) */
const SLAP: { face: L[]; knock: L[]; like: L[]; again: L[]; miss: L[] } = {
  face: [
    { ru: 'Ай! По лицу — нельзя!', en: 'Ow! Not the face!' },
    { ru: 'Ты с ума сошёл?! Ещё раз — и перееду.', en: "Are you mad?! Once more and I'll run you over." },
    { ru: 'Это было грубо. Очень грубо.', en: 'That was rude. Very rude.' },
  ],
  knock: [
    { ru: 'Я же сказала — НЕ по лицу!', en: 'I said NOT the face!' },
    { ru: 'Пошёл вон!', en: 'Back off!' },
  ],
  like: [
    { ru: 'Ох! Какой смелый…', en: 'Oh! Aren\'t you bold…' },
    { ru: 'Звонко! Я вся задрожала.', en: 'What a smack! I\'m all a-tremble.' },
    { ru: 'Ах ты наглец… мне нравится.', en: 'You cheeky thing… I like it.' },
    { ru: 'Ммм… ещё разок?', en: 'Mmm… once more?' },
  ],
  again: [
    { ru: 'Хватит, а то войдёшь во вкус.', en: "Enough, or you'll get a taste for it." },
    { ru: 'Ну всё, всё… я уже вся горю.', en: "Alright, alright… I'm burning up already." },
    { ru: 'Опять сюда? Ты постоянный.', en: 'Here again? You\'re a creature of habit.' },
  ],
  miss: [
    { ru: 'Это что, был массаж?', en: 'Was that meant to be a massage?' },
    { ru: 'Ой! Предупреждать надо.', en: 'Oh! A warning would be nice.' },
  ],
};  // seconds between two "wrong pressure" complaints

/** which spot of hers a zone belongs to: zones sharing a name (or an id that differs only by a trailing number) are one spot */
const spotOf = (z: Zone) => (typeof z.name === 'string' ? z.name : z.name?.ru) ?? z.id.replace(/[\s\d]+$/, '');

/**
 * Touch reactions: each zone counts how long a tool rests on it; past DWELL she says something. Repeat visits
 * walk down the zone's lines for that tool (hose and cloth each have their own run), +1 ♥ each; past the last
 * one she tells you off once (no heart lost: rinsing and polishing go over every spot anyway) and then keeps
 * quiet there. Hearts and secrets found are counted per wash.
 *
 * Wishes: a zone with `want` asks the hose for one pressure. The right one counts as a normal touch (and the first
 * time also as a wish met, +1 ♥; the cloth there in the polish step meets it too); too weak gets a grumble (no heart), too strong a telling-off: −1 ♥ the first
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
  /** slaps: spots that already gave their heart, whether the face has been slapped, line counters */
  private slapped = new Set<string>();
  private slapFace = false;
  private slapN = 0;
  private lastSlap = -99;
  private lastKnock = -99;
  private slapLines: SlapLines = SLAP;

  /** zones in world space for a robot standing at her rest pose */
  setup(zones: Zone[] | undefined, height: number, base: THREE.Vector3, head: THREE.Vector3 | null, tooMuch?: L[], wishes?: Wishes, slap?: SlapLines) {
    this.tooMuch = tooMuch?.length ? tooMuch : [{ ru: 'Эй, не наглей!', en: "Hey, don't push your luck!" }];
    this.slapLines = slap ?? {};
    this.wishes = wishes ?? null;
    this.zones = (zones ?? []).map((z) => {
      const c = z.at === 'head' ? (head ?? base.clone().setY(height * 0.85)).clone()
        : new THREE.Vector3(base.x + z.at[0] * height, z.at[1] * height, base.z + z.at[2] * height);
      return { z, c, r: z.r * height, dwell: 0, last: -99, n: {}, scolded: new Set<string>(), hardHit: false };
    });
    // zones with the same name (her two thighs, both halves of her rear) are one spot: one secret, one wish, one slap heart
    this.secretsTotal = new Set(this.zones.filter((q) => q.z.secret).map((q) => spotOf(q.z))).size;
    // a secret spot may want a pressure too, but it stays hidden: no wish card row, no wish bonus
    this.wishesTotal = this.wishes ? new Set(this.zones.filter((q) => q.z.want && !q.z.secret).map((q) => spotOf(q.z))).size : 0;
    this.reset();
  }

  /** a new wash */
  reset() {
    this.hearts = 0;
    this.secretsFound.clear();
    this.wishesMet.clear();
    this.lastAny = this.lastRude = this.lastWish = -99;
    this.tooMuchN = this.softN = this.hardN = 0;
    this.slapped.clear(); this.slapFace = false; this.slapN = 0; this.lastSlap = -99;
    for (const q of this.zones) { q.dwell = 0; q.last = -99; q.n = {}; q.scolded.clear(); q.hardHit = false; }
  }

  /** her wishes and secrets as quests: wishes first (zone, pressure, done), then the secret spots */
  quests() {
    const once = <T extends { z: Zone }>(list: T[]) => list.filter((q, i) => list.findIndex((o) => spotOf(o.z) === spotOf(q.z)) === i);
    const wishes = this.wishes ? once(this.zones.filter((q) => q.z.want && !q.z.secret)).map((q) => ({ id: q.z.id, name: q.z.name, want: q.z.want!, secret: false, done: this.wishesMet.has(spotOf(q.z)) })) : [];
    const secrets = once(this.zones.filter((q) => q.z.secret)).map((q) => ({ id: q.z.id, name: q.z.name, want: 0, secret: true, done: this.secretsFound.has(spotOf(q.z)) }));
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

  /**
   * A slap with the glove at `hit`. Each spot of hers gives one heart the first time it's slapped; the face
   * costs a heart the first time and only gets a telling-off after that; elsewhere she now and then remarks.
   */
  slap(hit: THREE.Vector3, time: number, ignited = false): ReactionOut | null {
    let inside: (typeof this.zones)[number] | null = null, best = Infinity;
    for (const q of this.zones) {
      const d = q.c.distanceTo(hit) / q.r;
      if (d < 1 && d < best) { best = d; inside = q; }
    }
    // her own lines for this state (started up or not), then her general ones, then the generic ones
    const own = this.slapLines, on = ignited ? own.ignited ?? {} : {};
    const set = (k: keyof typeof SLAP) => (on[k]?.length ? on[k]! : own[k]?.length ? own[k]! : SLAP[k]);
    const L = { face: set('face'), knock: set('knock'), like: set('like'), again: set('again'), miss: set('miss') };
    const pick = (list: L[]) => list[this.slapN++ % list.length];
    const face = !!inside && (inside.z.id === 'face' || inside.z.at === 'head');
    let line: L, hearts = 0, voice: string, knock = false;
    if (face) {
      if (!this.slapFace) {
        // the first time: a warning that costs a heart
        hearts = -1; line = pick(L.face); voice = 'react_slap_face';
      } else {
        // again: BAM, she throws you back (a heart each time, at most every few seconds)
        hearts = time - this.lastKnock > 3 ? -1 : 0;
        this.lastKnock = time; knock = true;
        line = pick(L.knock); voice = 'react_slap_knock';
      }
      this.slapFace = true;
    } else if (inside && !this.slapped.has(spotOf(inside.z))) {
      this.slapped.add(spotOf(inside.z));
      hearts = inside.z.slapHate ? -1 : 1; // a spot she doesn't want slapped costs a heart
      const mine = inside.z.slap?.[ignited ? 'on' : 'off'] ?? (ignited ? inside.z.slap?.off : undefined);
      line = mine?.length ? pick(mine) : pick(inside.z.slapHate ? L.face : L.like); voice = inside.z.slapHate ? 'react_slap_hate' : 'react_slap_like';
    } else if (inside?.z.slapHate) {
      // slapped there again: she's still cross, no heart either way
      if (time - this.lastSlap < SLAP_CD) return null;
      const mine = inside.z.slap?.[ignited ? 'on' : 'off'] ?? inside.z.slap?.off;
      line = mine?.length ? pick(mine) : pick(L.face); voice = 'react_slap_hate';
    } else {
      if (time - this.lastSlap < SLAP_CD || Math.random() < 0.5) return null; // most slaps just smack
      line = pick(inside ? L.again : L.miss); voice = inside ? 'react_slap_again' : 'react_slap_miss';
    }
    this.lastSlap = this.lastAny = time;
    this.hearts = Math.max(0, this.hearts + hearts);
    return { line: tr(line), voice, at: hit.clone(), hearts, secret: false, wish: false, tool: 'hand', knock };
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
    const spot = spotOf(z);
    if (z.secret && !this.secretsFound.has(spot)) { this.secretsFound.add(spot); secret = true; hearts += 1; }
    // a wish is met by the hose at the pressure she asked for, or by the cloth there (polish has no pressure)
    if (z.want && this.wishes && !z.secret && !rude && hearts > 0 && !this.wishesMet.has(spot)) { this.wishesMet.add(spot); wish = true; hearts += 1; }
    this.hearts = Math.max(0, this.hearts + hearts);
    return { line: tr(line), voice, at: hit!.clone(), hearts, secret, wish, tool };
  }
}
