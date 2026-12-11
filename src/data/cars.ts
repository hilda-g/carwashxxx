// Every car is data: adding a car = a new entry + its GLB files, no code changes.
import type { WheelDef } from '../wash/WheelFX';
import type { EngineSound } from '../audio/Audio';
import type { L } from '../i18n';
import type { LifeDef } from '../wash/RobotLife';
import type { GlassDef } from '../wash/glass';

/**
 * A spot on the robot that reacts to touch. Position and radius are fractions of her height, relative to
 * the point on the floor under her centre (x right, y up, z toward her front); 'head' = found automatically.
 */
export interface Zone {
  id: string;
  at: [number, number, number] | 'head';
  r: number;
  /** hidden: not hinted, a bonus heart and a "secret found" note the first time */
  secret?: boolean;
  /** tools that are rude here (−1 ♥), e.g. the hose on her already clean face */
  rude?: ('sponge' | 'hose' | 'cloth')[];
  /** lines per tool, or `any`; repeated touches walk down the list (tease → flustered → "that's enough") */
  lines: { sponge?: L[]; hose?: L[]; cloth?: L[]; any?: L[] };
  /** hose wish: the pressure she wants on this spot (see CarDef.wishes) */
  want?: Pressure;
  /** the spot's name in her wish list (else the i18n key zone.<id>) */
  name?: L;
  /** her line to the first slap on this spot, before (off) and after (on) she has started up */
  slap?: { off?: L[]; on?: L[] };
  /** a slap here makes her angry: −♥ the first time (instead of +♥), a grumble after that */
  slapHate?: boolean;
}

/** slap lines: the face, a spot's first slap, the same spot again, no spot at all */
/** knock: the face slapped again — she throws the player back (BAM) */
export interface SlapSet { face?: L[]; knock?: L[]; like?: L[]; again?: L[]; miss?: L[] }
/** her slap lines; `ignited` takes over once ten hearts have started her up (missing ones fall back) */
export interface SlapLines extends SlapSet { ignited?: SlapSet }

/** hose pressure: 1 soft, 2 medium, 3 strong */
export type Pressure = 1 | 2 | 3;

/** what a robot asks of the hose: shown as a card during the rinse; the spots carry `want` */
export interface Wishes {
  /** the wish in her words (card + the line she says when the hose step starts) */
  text: L;
  /** too weak where she wants more (no heart), taken in turn */
  soft: L[];
  /** too strong where she wants it gentler (−1 ♥), taken in turn */
  hard: L[];
}

export interface CarDef {
  id: string;
  /** Character name shown to the player (real brands are not used in-game). */
  name: L;
  /** GLB of the car, relative to public/ */
  car: string;
  /** an easier sponge step (the first car, so nobody quits before seeing a robot): share of foam needed (default 0.55), sponge size factor */
  soap?: { goal?: number; sponge?: number };
  /** robot form; absent until the asset exists (the transformation then keeps the car) */
  robot?: {
    url: string;
    /** standing/kneeling height in scene units after normalisation */
    height: number;
    /** yaw so she faces the player's starting side (+z) */
    rotY: number;
    /** centre of her face in the GLB mesh's coordinates, a little behind the skin (foam clearing, face zone,
     *  camera); without it (and without life eyes) the face is guessed as the top of the model */
    face?: [number, number, number];
    /** her lamps (headlights, tail lights) in mesh coordinates: they light up when she starts; `lampR` = radius */
    lamps?: [number, number, number][];
    lampR?: number;
    /** a set glow colour for her lamps (e.g. dark tail lights that would barely show) and its strength (default 6) */
    lampColor?: string;
    lampGain?: number;
    /** colour of an electric current that runs over her body once she's started (none if unset) */
    zap?: string;
    /** tailpipes in mesh coordinates: where the smoke comes out and which way it blows */
    exhaust?: { at: [number, number, number]; dir: [number, number, number] }[];
  };
  /** her engine when ten hearts start her up */
  engine?: EngineSound;
  /** Yaw applied after import so the car's nose points down the tunnel (-z) */
  rotY: number;
  /** Length of the car in scene units (metres) after normalisation */
  length: number;
  /** Starting orbit camera */
  orbit: { yaw: number; pitch: number; dist: number };
  /** 2D art for the hero card after the wash (transparent PNG/WebP); absent = plain done panel */
  art?: string;
  /** size of the 2D art in the garage card and the finale (1 = fit the box); for wide art like a girl on all fours */
  artScale?: number;
  /** comic page shown once right after this car's first transformation */
  comic?: string;
  /** In the free Web demo */
  demo: boolean;
  /** arrives leaving two burning tyre tracks (the DeLorean) */
  fireTrails?: boolean;
  lines: { start?: L; rinse?: L; polish?: L; finish?: L; ignite?: L };
  /** touch reactions of the robot */
  zones?: Zone[];
  /** wheel discs for the drive-in (fake spinning wheels); metres in the normalised car */
  wheels?: WheelDef;
  /** what she says when one spot is overdone (−1 ♥), taken in turn */
  tooMuch?: L[];
  /** her own lines for the slap glove, before and after she starts up; generic ones fill the rest */
  slap?: SlapLines;
  /** hose pressure wishes (zones with `want`) */
  wishes?: Wishes;
  /** idle life of the robot: head/body pivots and eyes for blinking, in the robot GLB's own coordinates */
  life?: LifeDef;
  /** tinted window glass for a car model with open window holes (car GLB coordinates) */
  glass?: GlassDef;
}

/**
 * Her character (lines, touch zones, wishes, slaps) lives in src/data/girls/<id>.json, written by the zone
 * editor (?dev, the ✎ button); this file keeps the technical side of each car.
 */
export type Girl = Pick<CarDef, 'lines' | 'zones' | 'wishes' | 'tooMuch' | 'slap'> & {
  /** her character in a few lines (who she is, how she talks, what she likes): the brief the lines are written from */
  about?: string;
};
const GIRLS = import.meta.glob<Girl>('./girls/*.json', { eager: true, import: 'default' });
export const girlOf = (id: string): Girl => GIRLS[`./girls/${id}.json`] ?? { lines: {} };

const SPECS: Omit<CarDef, keyof Girl>[] = [
  {
    id: 'impala',
    name: { ru: 'Импи', en: 'Impy' }, // placeholder name
    car: 'assets/cars/impala/car.glb',
    soap: { goal: 0.42, sponge: 1.3 }, // the starting car: quicker to soap up
    glass: { belt: 0.15, maxZ: 0.29 },
    robot: { url: 'assets/cars/impala/robot.glb', height: 3.6, rotY: 0,
      // the four headlights on her grille-chest and the two pairs on her hair pieces
      lamps: [[-0.091, 0.13, 0.52], [0.001, 0.13, 0.522], [0.461, 0.138, 0.446], [0.545, 0.138, 0.34],
        [-0.175, 0.655, 0.19], [-0.112, 0.655, 0.195], [0.35, 0.794, 0.065], [0.437, 0.805, 0.014]], lampR: 0.05,
      // twin pipes under the tail of her car body (her rear), blowing back and down
      exhaust: [{ at: [0.05, -0.6, -0.68], dir: [-0.7, -0.2, -0.6] }, { at: [0.25, -0.58, -0.56], dir: [0.7, -0.2, -0.6] }] }, // fanned out so the cloud rolls round her sides
    engine: { cyl: 8, idle: 620, rev: 4300, rough: 0.6, drive: 2.2 }, // a lazy, lopey big-block V8
    life: {
      neck: [0.13, 0.47, 0.06], neckBand: [0.43, 0.53], neckR: [0.25, 0.32], headBand: [0.555, 0.62],
      look: [0.25, 0.25, 1], hip: [0, -0.4, 0.05], hipBand: [-0.5, 0.05],
      eyes: [
        { c: [0.0893, 0.6905, 0.215], tilt: 6.5, a: 0.058, up: 0.0185, down: 0.0185 },
        { c: [0.241, 0.724, 0.178], tilt: 14.9, a: 0.035, up: 0.018, down: 0.011 },
      ],
      lidSkin: '#dbc1bc', lidShadow: '#b28c8e',
      hand: { wrist: [0.5, -0.04, 0.46], seed: [0.47, -0.2, 0.52], box: [[0.38, -0.45, 0.38], [0.555, -0.03, 0.62]] },
      bounce: [-0.65, -0.35],
    },
    art: 'assets/cars/impala/art.webp',
    comic: 'assets/comics/comic2.webp',
    rotY: -Math.PI / 2,
    length: 2.7,
    wheels: { x: 0.497, y: 0.245, r: 0.17, z: [0.70, -0.82] },
    orbit: { yaw: 0.6, pitch: 0.16, dist: 4.2 },
    demo: true,
  },
  {
    id: 'chevrolet',
    name: { ru: 'Сакура', en: 'Sakura' }, // placeholder name: a cool samurai beauty, black lacquer and cherry blossoms
    car: 'assets/cars/chevrolet/car.glb',
    robot: { url: 'assets/cars/chevrolet/robot.glb', height: 4.2, rotY: 0,
      lamps: [[0.45, 0.405, 0.31], [0.62, 0.387, 0.035]], lampR: 0.09, lampColor: '#ff2a5c', lampGain: 7 }, // the two pairs of round tail lights on her rear, bright red-pink
    engine: { cyl: 8, idle: 750, rev: 5200, rough: 0.5, drive: 2.6 }, // a muscle-car V8
    // bent over, one hand on her katana, a finger at her lips: head at -x looking at the player, hips up at +x
    life: {
      neck: [-0.42, 0.7, 0.04], neckBand: [5, 6], neckR: [0.1, 0.16], headBand: [0.9, 0.98],
      // the whole face turns as one, and the finger at her lips goes with it (the forearm stays)
      headBall: { c: [-0.44, 0.85, 0.03], r: [0.19, 0.3] },
      look: [-0.2, 0, 1], hip: [0, 0, 0], hipBand: [5, 6], // no upper-body sway: one hand holds the katana
      eyes: [
        { c: [-0.496, 0.834, 0.037], tilt: 22, a: 0.02, up: 0.011, down: 0.008 },
        { c: [-0.396, 0.792, 0.084], tilt: -15, a: 0.027, up: 0.012, down: 0.009 },
      ],
      lidSkin: '#efe0de', lidShadow: '#b89aa0',
      hips: { pivot: [0.05, 0.42, 0.1], axis: [1, 0, 0], band: [0.05, 0.3], floor: [-0.6, -0.1] },
      // the hair hanging behind her raised arm (the box keeps the arm, breast and face out: the mesh is one piece)
      hair: { seed: [-0.509, 0.15, -0.181], box: [[-0.72, -0.2, -0.4], [-0.4, 0.74, -0.05]], root: 0.7, len: 0.6, amp: 0.02 },
    },
    art: 'assets/cars/chevrolet/art.webp',
    rotY: -Math.PI / 2,
    length: 2.7,
    wheels: { x: 0.582, y: 0.264, r: 0.182, z: [0.78, -0.78] }, // measured from the model's tyres
    orbit: { yaw: 0.6, pitch: 0.14, dist: 4.4 },
    demo: false,
  },
  {
    id: 'wendora',
    name: { ru: 'Ванда', en: 'Wanda' }, // placeholder name
    car: 'assets/cars/wendora/car.glb',
    robot: { url: 'assets/cars/wendora/robot.glb', height: 3.2, rotY: 0,
      // the van's tail lights, the red clip in her hair, the amber lights on her arms and shoulders, the red ones on her feet
      lamps: [[-0.618, -0.106, -0.019], [-0.277, -0.106, 0.196], [0.345, 0.466, -0.058], [0.277, -0.34, 0.167],
        [0.251, -0.106, -0.118], [0.589, -0.14, -0.157], [-0.931, -0.529, 0.391], [-0.789, -0.529, 0.517],
        [0.724, -0.363, -0.395], [-0.419, -0.51, 0.304]], lampR: 0.07 }, // both chest lamps, forearms, the shin lamp
    engine: { cyl: 8, idle: 600, rev: 3600, rough: 0.35, drive: 3.2 }, // a big, grumbling van V8
    // on all fours, the van on her back: head at +x looking at the player, hips and knees towards -x
    life: {
      neck: [0.32, 0.15, -0.22], neckBand: [0.6, 0.7], neckR: [0.1, 0.16], headBand: [0.22, 0.3],
      headBall: { c: [0.31, 0.32, -0.18], r: [0.17, 0.34] }, // the bowed head with chin and neck; the shoulder pads follow a touch
      look: [0.15, 0.1, 1], hip: [0, 0, 0], hipBand: [0.7, 0.8], // no upper-body sway: the hands stay planted
      eyes: [
        { c: [0.317, 0.306, -0.067], tilt: -6.6, a: 0.031, up: 0.010, down: 0.008 },
        { c: [0.420, 0.338, -0.070], tilt: 28, a: 0.026, up: 0.012, down: 0.008 },
      ],
      lidSkin: '#cdc3c4', lidShadow: '#9f8c90',
      bounce: [-0.42, -0.25],
      hips: { pivot: [-0.05, -0.1, 0], axis: [-0.8, 0, 0.6], band: [0, 0.35], floor: [-0.45, -0.2] },
    },
    art: 'assets/cars/wendora/art.webp',
    artScale: 1.25,
    rotY: -Math.PI / 2,
    length: 2.55, // a van: shorter than the Impala but taller
    wheels: { x: 0.555, y: 0.268, r: 0.15, z: [0.68, -0.85], w: 0.55 }, // measured from the model's tyres
    orbit: { yaw: 0.6, pitch: 0.16, dist: 4.4 },
    demo: true,
  },
  {
    id: 'bmw',
    name: { ru: 'Бимма', en: 'Bimma' }, // placeholder name: a cool business lady, time is money
    car: 'assets/cars/bmw/car.glb',
    robot: { url: 'assets/cars/bmw/robot.glb', height: 3.6, rotY: 0,
      lamps: [[-0.445, 0.169, 0.38], [0.421, 0.169, 0.427]], lampR: 0.09 }, // the blue headlights beside the grille
    engine: { cyl: 6, idle: 750, rev: 6300, rough: 0.15, drive: 1.6, turbo: 0.8 }, // a smooth turbo straight-six
    // kneeling upright, sitting on her heels, head tilted back, hands on the grille on her chest, hair to the floor
    life: {
      neck: [0.02, 0.58, 0.2], neckBand: [5, 6], neckR: [0.1, 0.16], headBand: [0.6, 0.68],
      headBall: { c: [0.02, 0.72, 0.22], r: [0.18, 0.3] },
      look: [0, 0.35, 1], hip: [0, -0.3, 0.05], hipBand: [-0.45, -0.15],
      eyes: [
        { c: [-0.078, 0.703, 0.348], tilt: -12.5, a: 0.046, up: 0.017, down: 0.015 },
        { c: [0.089, 0.738, 0.343], tilt: 6.5, a: 0.044, up: 0.014, down: 0.012 },
      ],
      lidSkin: '#b9b4ba', lidShadow: '#7d7684',
      bounce: [-0.65, -0.4],
      hips: { pivot: [0, -0.35, 0.05], axis: [0, 0, -1], band: [0, 0.25], floor: [-0.8, -0.6] },
      hair: { attr: '_hair', root: 0.55, len: 0.7, amp: 0.025 }, // marked by colour in the pipeline (it grows into her back)
      chest: { c: [0, 0.22, 0.28], s: [1.6, 1, 1], r: [0.2, 0.4], dir: [0, 1, 0.35], amp: 0.01 }, // the grille and the hands on it breathe together
    },
    art: 'assets/cars/bmw/art.webp',
    rotY: -Math.PI / 2,
    length: 2.7,
    wheels: { x: 0.564, y: 0.282, r: 0.195, z: [0.79, -0.83] }, // measured from the model's tyres
    orbit: { yaw: 0.6, pitch: 0.14, dist: 4.4 },
    demo: false,
  },
  {
    id: 'pagani',
    name: { ru: 'Паола', en: 'Paola' }, // placeholder name: an Italian diva
    car: 'assets/cars/pagani/car.glb',
    robot: { url: 'assets/cars/pagani/robot.glb', height: 3.7, rotY: 0, face: [0.5, 0.57, -0.35], // the helmet fin is her top
      lamps: [[-0.743, -0.213, -0.003], [-0.743, -0.287, 0.008], [-0.183, -0.2, 0.374], [-0.19, -0.28, 0.389]], lampR: 0.05 }, // the hex tail lights
    engine: { cyl: 12, idle: 1000, rev: 8500, rough: 0.1, drive: 1.8 }, // a screaming V12
    // sitting back on her folded legs, the car's tail as her rear towards the player, hands on the floor, looking over her shoulder
    life: {
      neck: [0.45, 0.45, -0.4], neckBand: [5, 6], neckR: [0.1, 0.16], headBand: [0.42, 0.6], // soft: the bob hangs low behind her
      headBall: { c: [0.48, 0.66, -0.47], r: [0.2, 0.32] },
      look: [0.45, -0.1, 0.9], hip: [0, 0, 0], hipBand: [5, 6], // no upper-body sway: the hands stay planted
      eyes: [
        { c: [0.47, 0.627, -0.304], tilt: -17, a: 0.0575, up: 0.028, down: 0.024 },
        { c: [0.63, 0.7, -0.388], tilt: 26.6, a: 0.0335, up: 0.019, down: 0.017 },
      ],
      lidSkin: '#f1dcd8', lidShadow: '#c2a4ae',
      bounce: [-0.7, -0.45],
      hips: { pivot: [0.2, -0.1, 0], axis: [-0.8, -0.3, 0.52], band: [0.05, 0.4], floor: [-0.8, -0.55] },
      chest: { c: [0.53, 0.18, -0.12], r: [0.1, 0.2], dir: [0.6, 1, 0.2], amp: 0.01 },
    },
    art: 'assets/cars/pagani/art.webp',
    rotY: -Math.PI / 2,
    length: 2.6, // a low hypercar
    wheels: { x: 0.591, y: 0.251, r: 0.173, z: [0.79, -0.66] }, // measured from the model's tyres
    orbit: { yaw: 0.6, pitch: 0.14, dist: 4.2 },
    demo: false,
  },
  {
    id: 'dodge',
    name: { ru: 'Вайпер', en: 'Viper' }, // a racer, all adrenaline
    car: 'assets/cars/dodge/car.glb',
    robot: { url: 'assets/cars/dodge/robot.glb', height: 3.6, rotY: 0,
      lamps: [[-0.209, 0.143, 0.199], [0.211, 0.143, 0.198]], lampR: 0.09 }, // the headlights on her hood-chest
    engine: { cyl: 10, idle: 850, rev: 6200, rough: 0.45, drive: 2.8 }, // an angry V10
    // kneeling upright on her heels, hands on the floor between the knees, long neck, the hood as her chest
    life: {
      neck: [-0.06, 0.62, -0.08], neckBand: [0.48, 0.6], neckR: [0.07, 0.13], headBand: [0.56, 0.66],
      look: [0.1, 0, 1], hip: [0, 0, 0], hipBand: [5, 6], // no upper-body sway: the hands stay on the floor
      eyes: [
        { c: [-0.184, 0.735, 0.057], tilt: -12, a: 0.033, up: 0.011, down: 0.012 },
        { c: [-0.045, 0.789, 0.103], tilt: 22.6, a: 0.049, up: 0.012, down: 0.012 },
      ],
      lidSkin: '#d9d2d4', lidShadow: '#a08f95',
      bounce: [-0.65, -0.4],
      hips: { pivot: [0, -0.15, 0], axis: [0, -0.37, -0.93], band: [0.05, 0.3], floor: [-0.8, -0.6] },
      chest: { c: [0, 0.3, 0.1], s: [1.6, 1, 1], r: [0.18, 0.32], dir: [0, 1, 0.35], amp: 0.01 },
    },
    art: 'assets/cars/dodge/art.webp',
    rotY: -Math.PI / 2,
    length: 2.7,
    wheels: { x: 0.595, y: 0.244, r: 0.169, z: [0.83, -0.71] }, // measured from the model's tyres
    orbit: { yaw: 0.6, pitch: 0.14, dist: 4.4 },
    demo: false,
  },
  {
    id: 'toyota',
    name: { ru: 'Тоя', en: 'Toya' }, // placeholder name: a cheerful martial-arts girl
    car: 'assets/cars/toyota/car.glb',
    robot: { url: 'assets/cars/toyota/robot.glb', height: 3.9, rotY: 0,
      lamps: [[-0.051, 0.395, -0.217], [0.537, 0.408, -0.443], [0.51, 0.405, -0.682], [-0.08, 0.398, -0.459]], lampR: 0.1 }, // the headlights on her shoulders, front and back
    engine: { cyl: 6, idle: 900, rev: 7200, rough: 0.2, drive: 1.8, turbo: 1 }, // a turbo six that whistles
    // fighting stance: wide legs, one hand raised by her face, the other low and open, ribbons from the hair buns
    life: {
      neck: [0.15, 0.58, -0.48], neckBand: [0.56, 0.63], neckR: [0.3, 0.38], headBand: [5, 6], // a band would catch the raised hand
      look: [0.15, 0.1, 1], hip: [0.1, -0.15, -0.25], hipBand: [-0.3, 0],
      eyes: [
        { c: [0.11, 0.711, -0.341], tilt: 0, a: 0.0425, up: 0.011, down: 0.012 },
        { c: [0.24, 0.742, -0.387], tilt: 22, a: 0.03, up: 0.012, down: 0.012 },
      ],
      lidSkin: '#efe2e2', lidShadow: '#b59aa4',
      hand: { wrist: [0.65, 0.52, -0.3], seed: [0.62, 0.65, -0.22], box: [[0.52, 0.5, -0.42], [0.8, 0.77, -0.1]] },
      bounce: [-0.55, -0.25],
      chest: { c: [0.2, 0.3, -0.22], s: [1.4, 1, 1], r: [0.12, 0.24], dir: [0, 1, 0.3], amp: 0.01 },
      hair: { boxes: [[[-0.66, 0.36, -0.62], [-0.32, 0.72, -0.15]], [[0.44, 0.5, -0.8], [0.66, 0.8, -0.5]]], root: 0.8, len: 0.3, amp: 0.025 }, // the ribbons
    },
    art: 'assets/cars/toyota/art.webp',
    rotY: -Math.PI / 2,
    length: 2.5,
    wheels: { x: 0.539, y: 0.242, r: 0.167, z: [0.74, -0.72] }, // measured from the model's tyres
    orbit: { yaw: 0.6, pitch: 0.14, dist: 4.4 },
    demo: false,
  },
  {
    id: 'dmc',
    name: { ru: 'Делла', en: 'Della' }, // placeholder name: a retro-futurist from the future
    car: 'assets/cars/dmc/car.glb',
    robot: { url: 'assets/cars/dmc/robot.glb', height: 3.6, rotY: 0,
      // the tail lights on her rear and the lights at the tips of the gull-wing doors
      lamps: [[0.169, -0.311, 0.376], [0.26, -0.31, 0.25], [0.28, -0.31, 0.17], [0.304, -0.31, -0.12], [0.295, -0.31, -0.21], [0.285, -0.31, -0.27],
        [-0.5, 0.277, 0.768], [0.53, 0.39, -0.69]], lampR: 0.08,
      zap: '#4fb8ff' }, // blue current runs over her body once she's started
    engine: { cyl: 6, idle: 800, rev: 5000, rough: 0.3, drive: 1.6 }, // a soft V6
    // kneeling, turned three-quarters, hands on her thighs, the gull-wing doors spread from her back, tail lights on her rear
    life: {
      neck: [-0.35, 0.45, -0.03], neckBand: [5, 6], neckR: [0.1, 0.16], headBand: [0.62, 0.72],
      headBall: { c: [-0.42, 0.7, -0.02], r: [0.26, 0.36] },
      look: [0.2, 0.1, 1], hip: [0, 0, 0], hipBand: [5, 6], // no upper-body sway: the hands rest on her thighs
      eyes: [
        { c: [-0.346, 0.664, 0.152], tilt: 27, a: 0.046, up: 0.016, down: 0.02 },
        { c: [-0.481, 0.604, 0.222], tilt: 0, a: 0.023, up: 0.016, down: 0.018 },
      ],
      lidSkin: '#d9d6dc', lidShadow: '#9d93a6',
      bounce: [-0.65, -0.4],
      hips: { pivot: [0, 0, 0.05], axis: [0.45, -0.6, 0.66], band: [0.05, 0.35], floor: [-0.8, -0.55] },
      chest: { c: [-0.4, 0.27, 0.07], s: [0.8, 0.8, 1.4], r: [0.12, 0.2], dir: [-0.5, 1, 0], amp: 0.012 }, // both breasts (she faces -x)
      wings: [
        { pivot: [-0.165, 0.317, 0.318], seed: [-0.48, 0.35, 0.76], box: [[-0.7, 0.2, 0.3], [0, 0.55, 0.9]] },
        { pivot: [0.053, 0.413, -0.29], seed: [0.527, 0.383, -0.682], box: [[0.05, 0.25, -0.85], [0.75, 0.65, -0.25]] },
      ],
    },
    art: 'assets/cars/dmc/art.webp',
    fireTrails: true,
    rotY: -Math.PI / 2,
    length: 2.5,
    wheels: { x: 0.526, y: 0.22, r: 0.152, z: [0.68, -0.74] }, // measured from the model's tyres
    orbit: { yaw: 0.6, pitch: 0.14, dist: 4.4 },
    demo: false,
  },
  {
    id: 'hammer',
    name: { ru: 'Хэмми', en: 'Hammy' }, // placeholder name: an army sergeant
    car: 'assets/cars/hammer/car.glb',
    robot: { url: 'assets/cars/hammer/robot.glb', height: 3.7, rotY: 0,
      // helmet light bar, grille headlights and small lamps on her chest, shoulder lamps
      lamps: [[-0.075, 0.772, -0.33], [0.085, 0.75, -0.32], [0.25, 0.723, -0.32], [-0.129, 0.452, -0.348], [0.198, 0.386, -0.354],
        [-0.2, -0.07, -0.03], [0.3, -0.075, -0.034], [-0.165, 0.04, -0.072], [0.27, 0.038, -0.083],
        [-0.33, 0.235, -0.238], [-0.245, 0.21, -0.25], [0.32, 0.275, -0.247], [0.345, 0.24, -0.2]], lampR: 0.08,
      lampColor: '#ffcf6a', lampGain: 8 }, // warm white: her lenses are already bright yellow, so they need a real glow
    engine: { cyl: 8, idle: 650, rev: 4600, rough: 0.4, drive: 2.4 }, // a big army V8
    // sitting, one knee up with her hand resting on it, the other hand on the floor, helmet with an antenna
    life: {
      neck: [0.05, 0.38, -0.42], neckBand: [5, 6], neckR: [0.1, 0.16], headBand: [0.66, 0.74],
      headBall: { c: [0.06, 0.6, -0.45], r: [0.17, 0.3] },
      look: [0.1, 0.1, 1], hip: [0, 0, 0], hipBand: [5, 6], // no upper-body sway: one hand is planted
      eyes: [
        { c: [-0.012, 0.556, -0.311], tilt: 14, a: 0.047, up: 0.014, down: 0.0097 },
        { c: [0.14, 0.533, -0.316], tilt: -6, a: 0.037, up: 0.012, down: 0.011 },
      ],
      lidSkin: '#e2b99c', lidShadow: '#a87a66',
      hand: { wrist: [0.621, 0.151, 0.366], seed: [0.681, 0.02, 0.534], box: [[0.55, -0.1, 0.3], [0.85, 0.2, 0.7]] },
      bounce: [-0.75, -0.5],
      chest: { c: [0.05, 0, -0.1], s: [1.5, 1, 1], r: [0.16, 0.3], dir: [0, 1, 0.3], amp: 0.01 },
      hair: { boxes: [[[-0.22, 0.8, -0.8], [-0.05, 1.0, -0.6]]], root: 0.82, len: 0.16, amp: 0.02 }, // the antenna sways
    },
    art: 'assets/cars/hammer/art.webp',
    rotY: -Math.PI / 2,
    length: 2.8,
    wheels: { x: 0.664, y: 0.336, r: 0.165, z: [0.86, -1.04], w: 0.55, model: 'assets/cars/hammer/wheel.glb',
      axles: [{ z: 0.857, y: 0.358, r: 0.354 }, { z: -1.015, y: 0.336, r: 0.335 }] }, // measured from the model's tyres; her own wheel model rolls on the drive-in
    orbit: { yaw: 0.6, pitch: 0.14, dist: 4.4 },
    demo: false,
  },
  {
    id: 'monster',
    name: { ru: 'Монти', en: 'Monty' }, // placeholder name: a huge wild hooligan, the final boss
    car: 'assets/cars/monster/car.glb',
    robot: { url: 'assets/cars/monster/robot.glb', height: 4.6, rotY: 0,
      // the light bar on her head, the lamps on her shoulders and on her thighs
      lamps: [[-0.24, 0.92, -0.25], [-0.122, 0.941, -0.214], [-0.02, 0.959, -0.173], [0.101, 0.97, -0.358],
        [-0.319, 0.5, -0.158], [0.4, 0.5, -0.134], [-0.5, -0.379, -0.068], [0.421, -0.4, 0.112]], lampR: 0.07 },
    engine: { cyl: 8, idle: 550, rev: 4400, rough: 0.8, drive: 3.6 }, // a huge supercharged monster-truck V8
    // kneeling, hugging two giant tyres to her chest, long wild hair, a light bar on her head
    life: {
      neck: [0, 0.5, -0.38], neckBand: [5, 6], neckR: [0.1, 0.16], headBand: [0.82, 0.9],
      headBall: { c: [0, 0.68, -0.38], r: [0.16, 0.28] },
      look: [0.1, 0.1, 1], hip: [0, -0.3, 0], hipBand: [-0.4, -0.1],
      eyes: [
        { c: [0.077, 0.69, -0.207], tilt: 35, a: 0.049, up: 0.009, down: 0.009 },
        { c: [-0.068, 0.625, -0.258], tilt: -8, a: 0.035, up: 0.01, down: 0.012 },
      ],
      lidSkin: '#f3e3ef', lidShadow: '#b89ac4',
      bounce: [-0.8, -0.55],
      chest: { c: [0, 0.15, 0.05], s: [2.2, 1, 1], r: [0.2, 0.36], dir: [0, 1, 0.3], amp: 0.012 }, // the tyres breathe with her
      hair: { attr: '_hair', root: 0.6, len: 0.6, amp: 0.03 }, // marked by colour in the pipeline
    },
    art: 'assets/cars/monster/art.webp',
    rotY: -Math.PI / 2,
    length: 3.0,
    wheels: { x: 0.95, y: 0.504, r: 0.28, z: [0.86, -1.01], w: 0.85, model: 'assets/cars/monster/wheel.glb' }, // measured from the model's tyres; her own wheel model rolls on the drive-in
    orbit: { yaw: 0.6, pitch: 0.14, dist: 4.4 },
    demo: false,
  },
];

export const CARS: CarDef[] = SPECS.map((c) => ({ ...c, ...girlOf(c.id) }));
