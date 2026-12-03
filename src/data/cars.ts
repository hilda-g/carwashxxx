// Every car is data: adding a car = a new entry + its GLB files, no code changes.
import type { L } from '../i18n';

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
}

export interface CarDef {
  id: string;
  /** Character name shown to the player (real brands are not used in-game). */
  name: L;
  /** GLB of the car, relative to public/ */
  car: string;
  /** robot form; absent until the asset exists (the transformation then keeps the car) */
  robot?: {
    url: string;
    /** standing/kneeling height in scene units after normalisation */
    height: number;
    /** yaw so she faces the player's starting side (+z) */
    rotY: number;
  };
  /** Yaw applied after import so the car's nose points down the tunnel (-z) */
  rotY: number;
  /** Length of the car in scene units (metres) after normalisation */
  length: number;
  /** Starting orbit camera */
  orbit: { yaw: number; pitch: number; dist: number };
  /** 2D art for the hero card after the wash (transparent PNG/WebP); absent = plain done panel */
  art?: string;
  /** comic page shown once right after this car's first transformation */
  comic?: string;
  /** In the free Web demo */
  demo: boolean;
  lines: { start?: L; rinse?: L; polish?: L; finish?: L };
  /** touch reactions of the robot */
  zones?: Zone[];
}

export const CARS: CarDef[] = [
  {
    id: 'impala',
    name: { ru: 'Импи', en: 'Impy' }, // placeholder name
    car: 'assets/cars/impala/car.glb',
    robot: { url: 'assets/cars/impala/robot.glb', height: 3.6, rotY: 0 },
    zones: [
      { id: 'face', at: 'head', r: 0.09, rude: ['hose'], lines: {
        hose: [{ ru: 'Ай! В лицо-то зачем?!', en: 'Ow! Why my face?!' }],
        cloth: [{ ru: 'Ммм… нежнее.', en: 'Mmm… gentler.' }, { ru: 'Вот так… хорошо.', en: 'Like that… nice.' }, { ru: 'Хватит, я уже сияю, как витрина.', en: "Enough, I'm shining like a shop window." }] } },
      { id: 'lights', at: [0.07, 0.5, 0.26], r: 0.12, lines: {
        any: [{ ru: 'Эй, это мои фары! Аккуратнее.', en: 'Hey, those are my headlights! Careful.' }, { ru: 'Ну… раз начал — протри как следует.', en: 'Well… since you started, do it properly.' }, { ru: 'Всё-всё, они уже сияют!', en: "Okay, okay, they're shining already!" }] } },
      { id: 'thighs', at: [-0.12, 0.33, 0.2], r: 0.13, lines: {
        sponge: [{ ru: 'Хи-хи! Щекотно!', en: 'Hee-hee! That tickles!' }, { ru: 'Я же тороплюсь… ну ладно, ещё чуть-чуть.', en: "I'm in a hurry… oh fine, a little more." }],
        hose: [{ ru: 'Ай! Холодная!', en: "Eek! It's cold!" }, { ru: 'Ну хоть бы подогрел…', en: 'You could at least warm it up…' }],
        cloth: [{ ru: 'Ммм…', en: 'Mmm…' }, { ru: 'Ты специально так медленно?', en: 'Are you going slow on purpose?' }] } },
      { id: 'rear', at: [-0.1, 0.39, -0.3], r: 0.11, secret: true, lines: {
        any: [{ ru: 'Ой… там меня ещё никто не мыл.', en: "Oh… nobody's ever washed me there." }, { ru: 'Ну ты и дотошный…', en: "Aren't you thorough…" }] } },
    ],
    art: 'assets/cars/impala/art.webp',
    comic: 'assets/comics/comic2.webp',
    rotY: -Math.PI / 2,
    length: 2.7,
    orbit: { yaw: 0.6, pitch: 0.16, dist: 4.2 },
    demo: true,
    lines: {
      start: { ru: 'Эй, начинай мыть быстрее! Я тороплюсь.', en: "Hey, start washing already! I'm in a hurry." },
      rinse: { ru: 'Чего открыл рот? Бери шланг — я всё ещё тороплюсь!', en: "What are you gaping at? Grab the hose — I'm still in a hurry!" },
      polish: { ru: 'А теперь скорее протри меня — только очень нежно!', en: 'Now wipe me down, quick — but really gently!' },
    },
  },
  {
    id: 'wendora',
    name: { ru: 'Ванда', en: 'Wanda' }, // placeholder name
    car: 'assets/cars/wendora/car.glb',
    robot: { url: 'assets/cars/wendora/robot.glb', height: 4.1, rotY: 0 },
    zones: [
      { id: 'face', at: 'head', r: 0.08, rude: ['hose'], lines: {
        hose: [{ ru: 'Эй! Я не просила душ для лица!', en: "Hey! I didn't ask for a face shower!" }],
        cloth: [{ ru: 'Ммм, приятно.', en: 'Mmm, nice.' }, { ru: 'Смотри мне в глаза, когда трёшь.', en: 'Look me in the eyes while you wipe.' }] } },
      { id: 'rear', at: [0, 0.48, -0.12], r: 0.12, lines: {
        any: [{ ru: 'Да-да, вот здесь! Не останавливайся.', en: "Yes, right there! Don't stop." }, { ru: 'Мм, хороший мальчик.', en: 'Mmm, good boy.' }, { ru: 'Смотри не засмотрись.', en: "Careful, don't stare." }] } },
      { id: 'thighs', at: [0, 0.35, 0.06], r: 0.12, lines: {
        any: [{ ru: 'Смелый какой.', en: "Aren't you bold." }, { ru: 'Ну-ну, не увлекайся.', en: "Easy now, don't get carried away." }] } },
      { id: 'feet', at: [0, 0.03, 0.05], r: 0.1, secret: true, lines: {
        any: [{ ru: 'О, нашёл моё местечко.', en: 'Oh, you found my spot.' }, { ru: 'Ещё… ну ладно, хватит.', en: "More… okay, that's enough." }] } },
    ],
    art: 'assets/cars/wendora/art.webp',
    rotY: -Math.PI / 2,
    length: 2.55, // a van: shorter than the Impala but taller
    orbit: { yaw: 0.6, pitch: 0.16, dist: 4.4 },
    demo: true,
    lines: {
      rinse: { ru: 'Эй, красавчик! Бери скорее в руки свой длинный шланг!', en: 'Hey, handsome! Grab that long hose of yours!' },
      polish: { ru: 'Ну-ка, отполируй мою корму хорошенько!', en: 'Come on, give my rear a proper polish!' },
    },
  },
];
