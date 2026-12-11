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
}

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
  /** her own lines for the slap glove (face / a spot's first slap / again / no spot); generic ones fill the rest */
  slap?: { face?: L[]; like?: L[]; again?: L[]; miss?: L[] };
  /** hose pressure wishes (zones with `want`) */
  wishes?: Wishes;
  /** idle life of the robot: head/body pivots and eyes for blinking, in the robot GLB's own coordinates */
  life?: LifeDef;
  /** tinted window glass for a car model with open window holes (car GLB coordinates) */
  glass?: GlassDef;
}

export const CARS: CarDef[] = [
  {
    id: 'impala',
    name: { ru: 'Импи', en: 'Impy' }, // placeholder name
    car: 'assets/cars/impala/car.glb',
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
    zones: [
      { id: 'face', at: 'head', r: 0.09, rude: ['hose'], lines: {
        hose: [{ ru: 'Ай! Не в лицо, нахал! Целься ниже.', en: 'Ow! Not in the face, cheeky! Aim lower.' }],
        cloth: [{ ru: 'Ммм… нежнее, сладкий.', en: 'Mmm… gentler, sweetie.' }, { ru: 'Вот так… не останавливайся.', en: "Like that… don't stop." }, { ru: 'Хватит, а то растаю прямо тут.', en: "Stop, or I'll melt right here." }] } },
      { id: 'lights', want: 3, at: [0.07, 0.5, 0.26], r: 0.12, lines: {
        any: [{ ru: 'Нравятся мои фары, да?', en: 'Like my headlights, huh?' }, { ru: 'Раз уж положил на них руку — протри как следует.', en: "Since you've got your hand on them — polish them properly." }, { ru: 'Всё, сияют… а ты покраснел.', en: "There, they're shining… and you're blushing." }] } },
      { id: 'thighs', want: 1, at: [-0.12, 0.33, 0.2], r: 0.13, lines: {
        sponge: [{ ru: 'Хи-хи! Щекотно… ещё!', en: 'Hee-hee! That tickles… more!' }, { ru: 'Ладно… ещё чуть-чуть выше.', en: 'Okay… a little higher.' }],
        hose: [{ ru: 'Ах! Холодная!.. А теперь горячо.', en: "Ah! Cold!.. and now it's hot." }, { ru: 'Мурашки по всему кузову…', en: 'Goosebumps all over my body…' }],
        cloth: [{ ru: 'Ммм…', en: 'Mmm…' }, { ru: 'Ты специально так медленно? Мне нравится.', en: 'Going slow on purpose? I like it.' }] } },
      { id: 'rear', at: [-0.1, 0.39, -0.3], r: 0.11, secret: true, lines: {
        any: [{ ru: 'Ой… туда меня ещё никто не мыл.', en: "Oh… nobody's ever washed me there." }, { ru: 'Ну ты и дотошный… продолжай.', en: "Aren't you thorough… keep going." }] } },
    ],
    wishes: {
      text: { ru: 'Фары — на полную мощность! А бёдра нежненько — я боюсь щекотки.', en: "Headlights — full blast! Thighs gently — I'm ticklish." },
      soft: [{ ru: 'Это что, лейка? Сильнее давай!', en: 'What is this, a watering can? Harder!' }, { ru: 'Слабо… я же сказала — на полную!', en: 'Weak… I said full blast!' }],
      hard: [{ ru: 'Ай! Я же просила нежнее!', en: 'Ow! I asked you to be gentle!' }, { ru: 'Полегче, это не фары!', en: "Easy, those aren't my headlights!" }],
    },
    tooMuch: [{ ru: 'Эй, не наглей! Я ещё не решила, нравишься ли ты мне.', en: "Hey, slow down! I haven't decided if I like you yet." }, { ru: 'Хватит тереть одно место — у меня ещё целый кузов!', en: "Stop rubbing one spot — I've got a whole body here!" }, { ru: 'Ну всё, нахал, остынь.', en: "That's it, cheeky, cool off." }],
    art: 'assets/cars/impala/art.webp',
    comic: 'assets/comics/comic2.webp',
    rotY: -Math.PI / 2,
    length: 2.7,
    wheels: { x: 0.497, y: 0.245, r: 0.17, z: [0.70, -0.82] },
    orbit: { yaw: 0.6, pitch: 0.16, dist: 4.2 },
    demo: true,
    lines: {
      start: { ru: 'Давай быстрее, я тороплюсь.', en: "Come on, hurry up, I'm in a rush." },
      ignite: { ru: 'Ммм… ты меня завёл, красавчик. Слышишь, как урчу?', en: 'Mmm… you got me going, handsome. Hear me purr?' }, // nothing yet gives away that the car is a girl
      rinse: { ru: 'Что, язык проглотил? Бери шланг и окати меня как следует.', en: "Cat got your tongue? Grab the hose and drench me properly." },
      polish: { ru: 'А теперь протри меня насухо… медленно. Да, я передумала торопиться.', en: "Now wipe me dry… slowly. Yes, I've changed my mind about hurrying." },
      finish: { ru: 'Ммм, блестяще. Я опаздываю… но ради тебя заеду ещё. И не раз.', en: "Mmm, brilliant. I'm late… but I'll come back for you. More than once." },
    },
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
    zones: [
      { id: 'face', at: 'head', r: 0.08, rude: ['hose'], lines: {
        hose: [{ ru: 'Вода в лицо? Ты смелый. Или глупый.', en: "Water in my face? You're brave. Or foolish." }],
        cloth: [{ ru: 'Мм… у тебя лёгкая рука.', en: 'Mm… you have a light hand.' }, { ru: 'Не останавливайся, ученик.', en: "Don't stop, apprentice." }] } },
      { id: 'rear', want: 2, at: [0.24, 0.63, 0.05], r: 0.14, lines: {
        any: [{ ru: 'Нравится вид, да? Я знаю.', en: 'Like the view, huh? I know.' }, { ru: 'Тщательнее. Самурай не спешит.', en: 'More thoroughly. A samurai never hurries.' }, { ru: 'Довольно. Ты уже весь красный.', en: "Enough. You've gone all red." }] } },
      { id: 'blossoms', want: 1, at: [0.12, 0.4, 0.11], r: 0.12, lines: {
        any: [{ ru: 'Сакура на моих бёдрах цветёт от твоих прикосновений.', en: 'The blossoms on my thighs bloom at your touch.' }, { ru: 'Ещё… пусть лепестки опадут.', en: 'More… let the petals fall.' }] } },
      { id: 'heels', at: [0.05, 0.03, 0.1], r: 0.1, secret: true, lines: {
        any: [{ ru: 'Мои каблуки?.. Как дерзко. Мне нравится.', en: 'My heels?.. How bold. I like it.' }, { ru: 'Никто не смел касаться их раньше.', en: 'No one has dared touch them before.' }] } },
    ],
    wishes: {
      text: { ru: 'Сакуру на мне — только мягко, лепестки облетят. Спину — ровным средним напором.', en: 'The blossoms on me — only soft, or the petals fall. My back — steady medium pressure.' },
      soft: [{ ru: 'Слишком робко. Самурай не колеблется.', en: 'Too timid. A samurai does not hesitate.' }, { ru: 'Чуть твёрже. Вода, как и меч, должна быть уверенной.', en: 'A little firmer. Water, like a blade, must be sure.' }],
      hard: [{ ru: 'Стой. Ты сбиваешь лепестки.', en: "Stop. You're knocking off the petals." }, { ru: 'Сила без меры — это грубость.', en: 'Strength without measure is rudeness.' }],
    },
    tooMuch: [{ ru: 'Остановись, пока я не достала катану.', en: 'Stop before I draw my katana.' }, { ru: 'Ты забываешься, смертный.', en: 'You forget yourself, mortal.' }, { ru: 'Терпение — добродетель. Твоё кончилось.', en: 'Patience is a virtue. Yours ran out.' }],
    art: 'assets/cars/chevrolet/art.webp',
    rotY: -Math.PI / 2,
    length: 2.7,
    wheels: { x: 0.582, y: 0.264, r: 0.182, z: [0.78, -0.78] }, // measured from the model's tyres
    orbit: { yaw: 0.6, pitch: 0.14, dist: 4.4 },
    demo: false,
    lines: {
      start: { ru: 'Пыль на моём лаке — это бесчестье. Смой её… и не торопись.', en: 'Dust on my lacquer is a dishonour. Wash it away… and take your time.' },
      ignite: { ru: 'Мой мотор поёт, как сталь клинка. Ты заслужил это слышать.', en: 'My engine sings like a blade\'s steel. You\'ve earned the right to hear it.' },
      rinse: { ru: 'Ты смотришь на меня снизу вверх. Правильно. Теперь — шланг.', en: 'You look up at me. As you should. Now — the hose.' },
      polish: { ru: 'Протирай медленно, как точат клинок. Я почувствую каждую ошибку.', en: "Wipe slowly, the way a blade is sharpened. I'll feel every mistake." },
      finish: { ru: 'Безупречно. Можешь поцеловать рукоять моей катаны… шучу. Почти.', en: "Flawless. You may kiss my katana's hilt… kidding. Almost." },
    },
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
    zones: [
      { id: 'face', at: 'head', r: 0.08, rude: ['hose'], lines: {
        hose: [{ ru: 'Душ для лица я не заказывала!', en: "I didn't order a face shower!" }],
        cloth: [{ ru: 'Ммм, приятно.', en: 'Mmm, nice.' }, { ru: 'Смотри мне в глаза, когда трёшь.', en: 'Look me in the eyes while you wipe.' }] } },
      { id: 'rear', want: 3, at: [-0.43, 0.5, 0], r: 0.14, lines: {
        any: [{ ru: 'Да-да, вот здесь! Не останавливайся.', en: "Yes, right there! Don't stop." }, { ru: 'Мм, хороший мальчик… сильнее.', en: 'Mmm, good boy… harder.' }, { ru: 'Ещё чуть-чуть — и я вся твоя. Шучу. Наверное.', en: "A little more and I'm all yours. Kidding. Probably." }] } },
      { id: 'thighs', want: 2, at: [-0.26, 0.24, 0.15], r: 0.12, lines: {
        any: [{ ru: 'Смелый какой. Мне нравится.', en: "Aren't you bold. I like it." }, { ru: 'Руки выше не задирай… пока.', en: 'Keep those hands low… for now.' }] } },
      { id: 'feet', at: [-0.68, 0.07, 0.33], r: 0.1, secret: true, lines: {
        any: [{ ru: 'О, нашёл моё местечко…', en: 'Oh, you found my spot…' }, { ru: 'Ах… хватит, а то влюблюсь.', en: "Ah… stop, or I'll fall in love." }] } },
    ],
    wishes: {
      text: { ru: 'Корму — со всей дури. Бёдра — средненько, не увлекайся.', en: "Rear — give it everything. Thighs — medium, don't get carried away." },
      soft: [{ ru: 'Ты меня щекочешь или моешь? Добавь напора.', en: 'Are you tickling me or washing me? More pressure.' }, { ru: 'Скучно, красавчик. Покажи, на что способен.', en: "Boring, handsome. Show me what you've got." }],
      hard: [{ ru: 'Эй, полегче, жеребец! Здесь — средненько.', en: 'Hey, easy, stallion! Medium here.' }, { ru: 'Ты мне так всю краску снимешь.', en: "You'll strip all my paint like that." }],
    },
    tooMuch: [{ ru: 'Полегче, жеребец. Я не железная… хотя да, железная.', en: "Easy, stallion. I'm not made of steel… oh wait, I am." }, { ru: 'Эй, ты меня так до дыр протрёшь.', en: "Hey, you'll rub a hole in me." }, { ru: 'Не наглей — я тебе не бесплатная мойка.', en: "Don't push it — I'm not a free car wash." }],
    art: 'assets/cars/wendora/art.webp',
    artScale: 1.25,
    rotY: -Math.PI / 2,
    length: 2.55, // a van: shorter than the Impala but taller
    wheels: { x: 0.555, y: 0.268, r: 0.15, z: [0.68, -0.85], w: 0.55 }, // measured from the model's tyres
    orbit: { yaw: 0.6, pitch: 0.16, dist: 4.4 },
    demo: true,
    lines: {
      start: { ru: 'Наконец-то. Я вся пыльная и очень соскучилась по крепким рукам.', en: "Finally. I'm all dusty and I've missed strong hands." },
      ignite: { ru: 'О да, детка… Слышишь, как я рычу? Это всё ты.', en: 'Oh yeah, baby… hear me growl? That\'s all you.' },
      rinse: { ru: 'Эй, красавчик! Бери свой длинный шланг — и не жалей напора.', en: "Hey, handsome! Grab that long hose of yours — and don't spare the pressure." },
      polish: { ru: 'Отполируй мою корму хорошенько. Я люблю, когда стараются.', en: 'Polish my rear nice and good. I like it when someone tries hard.' },
      finish: { ru: 'Вот это сервис… Я снова сияю, а ты весь мокрый. Мило.', en: "Now that's service… I'm shining again and you're soaking wet. Cute." },
    },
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
    zones: [
      { id: 'face', at: 'head', r: 0.08, rude: ['hose'], lines: {
        hose: [{ ru: 'Вода в лицо? Это расторжение контракта!', en: "Water in my face? That's breach of contract!" }],
        cloth: [{ ru: 'Ммм… вы приняты на работу.', en: "Mmm… you're hired." }, { ru: 'Продолжайте, у вас испытательный срок.', en: "Carry on, you're on probation." }] } },
      { id: 'grille', want: 3, at: [0, 0.6, 0.2], r: 0.13, lines: {
        any: [{ ru: 'Моя решётка. Нравится дизайн?', en: 'My grille. Like the design?' }, { ru: 'Протри каждую ламель. Я замечу каждую пылинку.', en: "Wipe every slat. I'll notice every speck." }, { ru: 'Хватит. Это уже сверхурочные.', en: "Enough. That's overtime now." }] } },
      { id: 'thighs', want: 1, at: [0, 0.3, 0.12], r: 0.13, lines: {
        any: [{ ru: 'Смело. Обсудим это на совещании.', en: "Bold. We'll discuss it at the meeting." }, { ru: 'Ладно… можно без протокола.', en: 'Fine… off the record.' }] } },
      { id: 'hair', at: [0, 0.6, -0.15], r: 0.1, secret: true, lines: {
        any: [{ ru: 'Мои волосы?.. Ну ты и романтик.', en: "My hair?.. Aren't you a romantic." }, { ru: 'Только в офисе никому ни слова.', en: 'Not a word to anyone at the office.' }] } },
    ],
    wishes: {
      text: { ru: 'Решётку — максимальным напором, я плачу за премиум. Бёдра — деликатно.', en: "Grille — maximum pressure, I'm paying for premium. Thighs — delicately." },
      soft: [{ ru: 'Это эконом-тариф? Я заказывала премиум.', en: 'Is this the economy plan? I ordered premium.' }, { ru: 'Слабовато. Вы точно профессионал?', en: "A bit weak. Are you sure you're a professional?" }],
      hard: [{ ru: 'Деликатнее! Это не решётка.', en: "More delicately! That's not the grille." }, { ru: 'Жалобу напишу в трёх экземплярах.', en: "I'll file a complaint in triplicate." }],
    },
    tooMuch: [{ ru: 'Вы превышаете бюджет, молодой человек.', en: "You're over budget, young man." }, { ru: 'Стоп. Это не входит в тариф.', en: "Stop. That's not included in the plan." }, { ru: 'Ещё раз — и вызову охрану.', en: "Once more and I'm calling security." }],
    art: 'assets/cars/bmw/art.webp',
    rotY: -Math.PI / 2,
    length: 2.7,
    wheels: { x: 0.564, y: 0.282, r: 0.195, z: [0.79, -0.83] }, // measured from the model's tyres
    orbit: { yaw: 0.6, pitch: 0.14, dist: 4.4 },
    demo: false,
    lines: {
      start: { ru: 'Время — деньги, дорогой. Намыль меня быстро… и дорого.', en: 'Time is money, darling. Lather me up fast… and expensively.' },
      ignite: { ru: 'Ты меня завёл. Это… непрофессионально. Продолжай.', en: 'You got me started. That\'s… unprofessional. Keep going.' },
      rinse: { ru: 'Моя решётка сама себя не вымоет. Давай напор — я плачу за премиум.', en: "My grille won't wash itself. Give me pressure — I'm paying for premium." },
      polish: { ru: 'Полируй как в автосалоне. Я привыкла, что на меня смотрят с открытым ртом.', en: "Polish me like a showroom. I'm used to people staring with their mouths open." },
      finish: { ru: 'Сделка закрыта. Твой бонус — мой номер. Не звони в рабочее время.', en: "Deal closed. Your bonus is my number. Don't call during business hours." },
    },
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
    zones: [
      { id: 'face', at: 'head', r: 0.09, rude: ['hose'], lines: {
        hose: [{ ru: 'Ma che fai?! Мой макияж!', en: 'Ma che fai?! My makeup!' }],
        cloth: [{ ru: 'Delicato… вот так, bello.', en: 'Delicato… like that, bello.' }, { ru: 'Ещё немного — и я тебя поцелую. Не шучу.', en: "A little more and I'll kiss you. Not kidding." }] } },
      { id: 'spoiler', want: 3, at: [-0.3, 0.4, 0.03], r: 0.14, lines: {
        any: [{ ru: 'Мой знаменитый спойлер. Можешь любоваться… и трогать.', en: 'My famous spoiler. You may admire it… and touch.' }, { ru: 'Bravo… ты знаешь, что делаешь.', en: "Bravo… you know what you're doing." }, { ru: 'Basta! А то мотор перегреется.', en: 'Basta! Or my engine will overheat.' }] } },
      { id: 'thighs', want: 1, at: [0.08, 0.32, 0.13], r: 0.13, lines: {
        sponge: [{ ru: 'Ах! Щекотно, cretino… ещё!', en: 'Ah! That tickles, cretino… more!' }, { ru: 'Ладно-ладно… чуть выше.', en: 'Fine, fine… a little higher.' }],
        hose: [{ ru: 'Холодно! Согрей меня взглядом.', en: 'Cold! Warm me up with your eyes.' }],
        cloth: [{ ru: 'Ммм… molto bene.', en: 'Mmm… molto bene.' }, { ru: 'Нарочно так медленно? Perfetto.', en: 'Slow on purpose? Perfetto.' }] } },
      { id: 'soles', at: [-0.1, 0.08, -0.12], r: 0.13, secret: true, lines: {
        any: [{ ru: 'Мои ступни?.. Ох, это так интимно…', en: "My soles?.. Oh, that's so intimate…" }, { ru: 'Никому не рассказывай, amore.', en: "Don't tell anyone, amore." }] } },
    ],
    wishes: {
      text: { ru: 'Спойлер — forte, forte! А бёдра — delicato, piano piano.', en: 'Spoiler — forte, forte! Thighs — delicato, piano piano.' },
      soft: [{ ru: 'Piano?! Нет-нет, тут нужно forte!', en: 'Piano?! No, no, this needs forte!' }, { ru: 'Mamma mia, это дождик, а не мойка!', en: "Mamma mia, that's drizzle, not a wash!" }],
      hard: [{ ru: 'Delicato, ragazzo! Я не трактор!', en: "Delicato, ragazzo! I'm not a tractor!" }, { ru: 'Basta! Нежнее, я же произведение искусства.', en: "Basta! Gentler, I'm a work of art." }],
    },
    tooMuch: [{ ru: 'Basta! Сначала цветы, потом всё остальное.', en: 'Basta! Flowers first, then everything else.' }, { ru: 'Ma dai! Ты слишком увлёкся, ragazzo.', en: "Ma dai! You're getting carried away, ragazzo." }, { ru: 'Ещё раз — и я позвоню своему адвокату в Модену.', en: "Once more and I'm calling my lawyer in Modena." }],
    art: 'assets/cars/pagani/art.webp',
    rotY: -Math.PI / 2,
    length: 2.6, // a low hypercar
    wheels: { x: 0.591, y: 0.251, r: 0.173, z: [0.79, -0.66] }, // measured from the model's tyres
    orbit: { yaw: 0.6, pitch: 0.14, dist: 4.2 },
    demo: false,
    lines: {
      start: { ru: 'Осторожнее с моим карбоном, ragazzo… хотя нет — трогай смелее.', en: 'Careful with my carbon, ragazzo… actually, no — touch me bolder.' },
      ignite: { ru: 'Двенадцать цилиндров — и все для тебя, тесоро.', en: 'Twelve cylinders — all for you, tesoro.' },
      rinse: { ru: 'Mamma mia, какой ты маленький! Ну же, облей меня с головы до шин.', en: "Mamma mia, you're tiny! Come on, soak me from head to tyres." },
      polish: { ru: 'Полируй, пока не засияю, как на подиуме в Милане… и не спеши, amore.', en: "Polish until I shine like a Milan runway… and don't rush, amore." },
    },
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
    zones: [
      { id: 'face', at: 'head', r: 0.09, rude: ['hose'], lines: {
        hose: [{ ru: 'Эй! Мне ещё визор надевать!', en: 'Hey! I still have to wear a visor!' }],
        cloth: [{ ru: 'Мм, аэродинамично.', en: 'Mm, aerodynamic.' }, { ru: 'Ты меня разгоняешь…', en: "You're revving me up…" }] } },
      { id: 'stripes', want: 3, at: [0, 0.62, 0.12], r: 0.12, lines: {
        any: [{ ru: 'Мои гоночные полосы? Они ведут куда надо.', en: 'My racing stripes? They lead the right way.' }, { ru: 'Быстрее… нет, медленнее. Вот так.', en: 'Faster… no, slower. Like that.' }, { ru: 'Всё, у меня перегрев!', en: "That's it, I'm overheating!" }] } },
      { id: 'knees', want: 2, at: [0, 0.12, 0.2], r: 0.13, lines: {
        any: [{ ru: 'Я стою на коленях только на пит-стопе… и сейчас.', en: 'I only kneel at a pit stop… and now.' }, { ru: 'Ну что, механик, нравится?', en: 'Well, mechanic, like what you see?' }] } },
      { id: 'neck', at: [0, 0.8, -0.08], r: 0.08, secret: true, lines: {
        any: [{ ru: 'Ммм… затылок. Откуда ты знал?', en: 'Mmm… the back of my head. How did you know?' }, { ru: 'Мурашки по всему корпусу…', en: 'Shivers all over my chassis…' }] } },
    ],
    wishes: {
      text: { ru: 'Полосы — на максимум! Колени — средне, они у меня рабочие.', en: "Stripes — max! Knees — medium, they're my working parts." },
      soft: [{ ru: 'Это что, прогревочный круг? Газу!', en: 'What is this, a warm-up lap? Floor it!' }, { ru: 'Медленно! Я засыпаю на старте.', en: "Slow! I'm falling asleep on the grid." }],
      hard: [{ ru: 'Эй, тормози! Колени мне ещё нужны.', en: 'Hey, brake! I still need my knees.' }, { ru: 'Не гони так — здесь средне.', en: "Don't push it — medium here." }],
    },
    tooMuch: [{ ru: 'Жёлтый флаг, гонщик! Притормози.', en: 'Yellow flag, racer! Slow down.' }, { ru: 'Ещё круг — и я дисквалифицирую тебя.', en: "One more lap and you're disqualified." }, { ru: 'Пит-стоп окончен, руки прочь!', en: "Pit stop's over, hands off!" }],
    art: 'assets/cars/dodge/art.webp',
    rotY: -Math.PI / 2,
    length: 2.7,
    wheels: { x: 0.595, y: 0.244, r: 0.169, z: [0.83, -0.71] }, // measured from the model's tyres
    orbit: { yaw: 0.6, pitch: 0.14, dist: 4.4 },
    demo: false,
    lines: {
      start: { ru: 'Шевелись, механик! Каждая секунда на мойке — секунда, которую я не гоняю.', en: "Move it, mechanic! Every second here is a second I'm not racing." },
      ignite: { ru: 'Слышишь этот рык? Теперь я опасна, красавчик.', en: 'Hear that growl? Now I\'m dangerous, handsome.' },
      rinse: { ru: 'Давай напор на максимум! Я люблю, когда быстро и жёстко.', en: 'Pressure to max! I like it fast and hard.' },
      polish: { ru: 'Финишная прямая, детка. Полируй так, будто от этого зависит гонка.', en: 'Final stretch, baby. Polish like the race depends on it.' },
      finish: { ru: 'Чистый круг! Ты заслужил место в моём гараже.', en: "A clean lap! You've earned a spot in my garage." },
    },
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
    zones: [
      { id: 'face', at: 'head', r: 0.08, rude: ['hose'], lines: {
        hose: [{ ru: 'Ай! Не в лицо, это нечестный приём!', en: "Ow! Not the face, that's a cheap shot!" }],
        cloth: [{ ru: 'Хи-хи, щекотно!', en: 'Hee-hee, that tickles!' }, { ru: 'Так приятно после тренировки…', en: 'Feels so good after training…' }] } },
      { id: 'thighs', want: 2, at: [-0.12, 0.38, 0.03], r: 0.13, lines: {
        any: [{ ru: 'Мои бёдра — мой главный аргумент в бою.', en: 'My thighs are my best argument in a fight.' }, { ru: 'Ммм… разминка удалась.', en: 'Mmm… what a warm-up.' }, { ru: 'Осторожно, рефлексы сработают!', en: 'Careful, my reflexes will kick in!' }] } },
      { id: 'chest', want: 1, at: [0.1, 0.62, -0.06], r: 0.1, lines: {
        any: [{ ru: 'Эй! Это моя броня… ну ладно, протри.', en: "Hey! That's my armour… oh fine, wipe it." }, { ru: 'Ты краснеешь сильнее меня.', en: "You're blushing harder than me." }] } },
      { id: 'buns', at: [-0.08, 0.9, -0.24], r: 0.06, secret: true, lines: {
        any: [{ ru: 'Мои пучки?! Их никто не трогает… кроме тебя.', en: 'My buns?! Nobody touches them… except you.' }, { ru: 'Ладно, тебе можно.', en: "Fine, you're allowed." }] } },
    ],
    wishes: {
      text: { ru: 'Грудь — помягче, пожалуйста, хи-хи! А бёдра — средним, я после тренировки.', en: 'Chest — softer, please, hee-hee! Thighs — medium, I just worked out.' },
      soft: [{ ru: 'Можно чуточку сильнее? Я не сахарная!', en: "Can you go a teeny bit harder? I'm not made of sugar!" }, { ru: 'Хи-хи, щекотно! Добавь напора.', en: 'Hee-hee, that tickles! More pressure.' }],
      hard: [{ ru: 'Ой-ой! Помягче, пожалуйста!', en: 'Oh-oh! Softer, please!' }, { ru: 'Ай! Это было слишком!', en: 'Ow! That was too much!' }],
    },
    tooMuch: [{ ru: 'Эй! Ещё раз — и получишь подсечку.', en: 'Hey! Once more and you get a sweep.' }, { ru: 'Нарушение! Жёлтая карточка.', en: 'Foul! Yellow card.' }, { ru: 'Стоп-стоп, у меня чёрный пояс!', en: "Stop, stop, I'm a black belt!" }],
    art: 'assets/cars/toyota/art.webp',
    rotY: -Math.PI / 2,
    length: 2.5,
    wheels: { x: 0.539, y: 0.242, r: 0.167, z: [0.74, -0.72] }, // measured from the model's tyres
    orbit: { yaw: 0.6, pitch: 0.14, dist: 4.4 },
    demo: false,
    lines: {
      start: { ru: 'Привет! Я после тренировки — вся пыльная. Поможешь?', en: "Hi! Just came from training — I'm all dusty. Will you help?" },
      ignite: { ru: 'Кья! Мотор на полную — я готова к бою!', en: 'Kyaa! Engine at full — I\'m ready to fight!' },
      rinse: { ru: 'Ух, ты такой маленький! Не бойся, я тебя не пну. Наверное.', en: "Wow, you're tiny! Don't worry, I won't kick you. Probably." },
      polish: { ru: 'Растяжка у меня отличная — дотянешься везде, обещаю.', en: "My flexibility is great — you'll reach everywhere, promise." },
      finish: { ru: 'Спасибо! Ты лучше любого массажиста.', en: "Thank you! You're better than any masseur." },
    },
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
    zones: [
      { id: 'face', at: 'head', r: 0.08, rude: ['hose'], lines: {
        hose: [{ ru: 'Ты замкнёшь мне схемы!', en: "You'll short my circuits!" }],
        cloth: [{ ru: 'Ммм… тёплые руки двадцатого века.', en: 'Mmm… warm twentieth-century hands.' }, { ru: 'Это нежнее, чем в будущем.', en: "That's gentler than in the future." }] } },
      { id: 'wings', want: 3, at: [-0.155, 0.685, 0.28], r: 0.15, lines: { // the near gullwing door
        any: [{ ru: 'Мои крылья-двери… осторожно, они чувствительные.', en: "My gullwing doors… careful, they're sensitive." }, { ru: 'Ах… они сами раскрываются.', en: 'Ah… they open by themselves.' }, { ru: 'Хватит, а то я взлечу!', en: "Stop, or I'll take off!" }] } },
      { id: 'rear', want: 1, at: [0.085, 0.34, 0.165], r: 0.12, lines: {
        any: [{ ru: 'Мои стоп-сигналы загорелись. Догадайся почему.', en: 'My brake lights are on. Guess why.' }, { ru: 'Продолжай… в будущем это запрещено.', en: 'Go on… this is forbidden in the future.' }] } },
      { id: 'timecore', at: [0.02, 0.5, -0.15], r: 0.07, secret: true, lines: {
        any: [{ ru: 'Ты нашёл мой временной контур… теперь у меня скачет время.', en: 'You found my time circuit… now my time is skipping.' }, { ru: 'Ещё секунда — и я в другом веке.', en: "One more second and I'm in another century." }] } },
    ],
    wishes: {
      text: { ru: 'Крылья — мощно, как на 88 милях в час. А корму — нежно, она у меня из восьмидесятых.', en: "Wings — powerful, like at 88 miles per hour. The rear — gently, it's from the eighties." },
      soft: [{ ru: 'Недостаточно гигаватт! Сильнее!', en: 'Not enough gigawatts! Harder!' }, { ru: 'Так мы в будущее не попадём.', en: "We'll never get to the future like this." }],
      hard: [{ ru: 'Осторожно! Это винтаж.', en: "Careful! That's vintage." }, { ru: 'Ай, ты мне сейчас сломаешь временную линию.', en: "Ow, you'll break my timeline." }],
    },
    tooMuch: [{ ru: 'Стоп! Ты сейчас создашь временной парадокс.', en: "Stop! You're about to cause a time paradox." }, { ru: 'Эй, я не машина времени для твоих рук!', en: "Hey, I'm not a time machine for your hands!" }, { ru: 'Притормози, а то откатимся в каменный век.', en: "Slow down or we'll roll back to the Stone Age." }],
    art: 'assets/cars/dmc/art.webp',
    fireTrails: true,
    rotY: -Math.PI / 2,
    length: 2.5,
    wheels: { x: 0.526, y: 0.22, r: 0.152, z: [0.68, -0.74] }, // measured from the model's tyres
    orbit: { yaw: 0.6, pitch: 0.14, dist: 4.4 },
    demo: false,
    lines: {
      start: { ru: 'Я прилетела из будущего. Там мойки хуже. Покажи, на что способно прошлое.', en: 'I came from the future. Car washes are worse there. Show me what the past can do.' },
      ignite: { ru: 'Восемьдесят восемь миль в час… кажется, я чувствую их прямо сейчас.', en: 'Eighty-eight miles per hour… I think I can feel it right now.' },
      rinse: { ru: 'Мои двери открываются вверх… как и мои ожидания. Не разочаруй.', en: "My doors open upward… like my expectations. Don't disappoint." },
      polish: { ru: 'Отполируй меня до зеркала — хочу увидеть в нём своё будущее. С тобой.', en: 'Polish me to a mirror — I want to see my future in it. With you.' },
      finish: { ru: 'В моём времени о тебе сложат легенды. Ну, в моих снах точно.', en: "In my time there'll be legends about you. Well, in my dreams for sure." },
    },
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
    zones: [
      { id: 'face', at: 'head', r: 0.08, rude: ['hose'], lines: {
        hose: [{ ru: 'Отставить! Кто учил целиться в лицо командиру?!', en: "As you were! Who taught you to aim at your commander's face?!" }],
        cloth: [{ ru: 'Мм… вольно.', en: 'Mm… at ease.' }, { ru: 'Продолжать, рядовой. Не останавливаться.', en: "Carry on, private. Don't stop." }] } },
      { id: 'pauldrons', want: 3, at: [-0.165, 0.626, -0.126], r: 0.13, lines: {
        any: [{ ru: 'Мои шины-погоны? Трогай с уважением.', en: 'My tyre pauldrons? Touch with respect.' }, { ru: 'Хм… а ты крепкий парень.', en: "Hm… you're a sturdy lad." }, { ru: 'Всё, рядовой, свободен!', en: "That's all, private, dismissed!" }] } },
      { id: 'thighs', want: 2, at: [0.225, 0.425, 0], r: 0.14, lines: {
        any: [{ ru: 'Эй, это не по уставу… но продолжай.', en: "Hey, that's against regulations… but carry on." }, { ru: 'Рядовой, ты покраснел. Приказ — не краснеть.', en: "Private, you're blushing. That's an order — stop." }] } },
      { id: 'boots', at: [0.306, 0.07, 0.251], r: 0.1, secret: true, lines: {
        any: [{ ru: 'Мои ботинки?.. Солдат, ты меня удивил.', en: 'My boots?.. Soldier, you surprised me.' }, { ru: 'Сапоги блестят — и я тоже.', en: 'Boots shining — and so am I.' }] } },
    ],
    wishes: {
      text: { ru: 'Наплечники — полный напор! Бёдра — средний, без самодеятельности.', en: 'Pauldrons — full pressure! Thighs — medium, no improvising.' },
      soft: [{ ru: 'Это что за брызгалка, рядовой?! Полный напор!', en: 'What is this squirt gun, private?! Full pressure!' }, { ru: 'Отставить нежности! Сильнее!', en: 'Cut the tenderness! Harder!' }],
      hard: [{ ru: 'Отставить! Я сказала — средний.', en: 'As you were! I said medium.' }, { ru: 'Рядовой, приказ был другой!', en: "Private, those weren't your orders!" }],
    },
    tooMuch: [{ ru: 'Отставить! Наряд вне очереди!', en: 'As you were! Extra duty!' }, { ru: 'Рядовой, вы превышаете полномочия!', en: "Private, you're exceeding your authority!" }, { ru: 'Смирно! Руки по швам!', en: 'Attention! Hands at your sides!' }],
    art: 'assets/cars/hammer/art.webp',
    rotY: -Math.PI / 2,
    length: 2.8,
    wheels: { x: 0.664, y: 0.336, r: 0.165, z: [0.86, -1.04], w: 0.55, model: 'assets/cars/hammer/wheel.glb',
      axles: [{ z: 0.857, y: 0.358, r: 0.354 }, { z: -1.015, y: 0.336, r: 0.335 }] }, // measured from the model's tyres; her own wheel model rolls on the drive-in
    orbit: { yaw: 0.6, pitch: 0.14, dist: 4.4 },
    demo: false,
    lines: {
      start: { ru: 'Рядовой! Машина в грязи — позор батальона. Приступить к помывке!', en: 'Private! A dirty vehicle shames the battalion. Commence washing!' },
      ignite: { ru: 'Двигатель запущен! Рядовой, ты заслужил благодарность.', en: 'Engine started! Private, you\'ve earned a commendation.' },
      rinse: { ru: 'Шланг к бою! Напор полный! Не стесняйся, солдат.', en: "Hose at the ready! Full pressure! Don't be shy, soldier." },
      polish: { ru: 'Полировать до уставного блеска. И нежно — это приказ.', en: "Polish to regulation shine. And gently — that's an order." },
      finish: { ru: 'Отлично, рядовой. Объявляю благодарность… лично. Вечером.', en: "Excellent, private. You'll get my thanks… personally. Tonight." },
    },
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
    zones: [
      { id: 'face', at: 'head', r: 0.08, rude: ['hose'], lines: {
        hose: [{ ru: 'ЭЙ! Сейчас кто-то полетит в стену!', en: "HEY! Someone's about to fly into the wall!" }],
        cloth: [{ ru: 'Хм… а ты не боишься.', en: "Hm… you're not scared." }, { ru: 'Мне нравятся смелые.', en: 'I like the brave ones.' }] } },
      { id: 'tires', want: 3, at: [0, 0.575, 0.05], r: 0.2, lines: {
        any: [{ ru: 'Мои шины огромные, да? Все так говорят.', en: 'My tyres are huge, right? Everyone says so.' }, { ru: 'Ммм, потри протектор…', en: 'Mmm, rub the tread…' }, { ru: 'Всё, у меня закипает радиатор!', en: "That's it, my radiator's boiling!" }] } },
      { id: 'flames', want: 2, at: [0, 0.275, 0.115], r: 0.17, lines: {
        any: [{ ru: 'Языки пламени горячие… осторожно, обожжёшься.', en: "The flames are hot… careful, you'll get burned." }, { ru: 'Ещё, малыш! Раздуй огонь!', en: 'More, little guy! Fan the fire!' }] } },
      { id: 'lights', at: [0, 0.975, -0.125], r: 0.09, secret: true, lines: {
        any: [{ ru: 'Мои прожекторы на макушке?! Ах ты хитрец.', en: 'The spotlights on my head?! You sly one.' }, { ru: 'Свечу только для тебя.', en: 'Shining just for you.' }] } },
    ],
    wishes: {
      text: { ru: 'Шины — на всю мощь! Пламя — средне, а то потушишь.', en: "Tires — full power! Flames — medium, or you'll put them out." },
      soft: [{ ru: 'Ха! Это всё?! Я ничего не чувствую!', en: "Ha! That's it?! I can't feel a thing!" }, { ru: 'Сильнее, малыш! Ты меня гладишь, что ли?', en: 'Harder, little guy! Are you petting me?' }],
      hard: [{ ru: 'Эй! Огонь мой не туши!', en: "Hey! Don't put out my fire!" }, { ru: 'Полегче с пламенем, герой!', en: 'Easy on the flames, hero!' }],
    },
    tooMuch: [{ ru: 'Эй, малыш, я тебя раздавлю — нечаянно!', en: "Hey, little guy, I'll squash you — by accident!" }, { ru: 'Полегче, а то сорвусь с ручника!', en: "Easy, or I'll slip the handbrake!" }, { ru: 'Хватит! Я сейчас газану.', en: "Enough! I'm about to floor it." }],
    art: 'assets/cars/monster/art.webp',
    rotY: -Math.PI / 2,
    length: 3.0,
    wheels: { x: 0.95, y: 0.504, r: 0.28, z: [0.86, -1.01], w: 0.85, model: 'assets/cars/monster/wheel.glb',
      axles: [{ z: 0.858, y: 0.497, r: 0.485 }, { z: -1.022, y: 0.477, r: 0.472 }] }, // measured from the model's tyres; her own wheel model rolls on the drive-in
    orbit: { yaw: 0.6, pitch: 0.14, dist: 4.4 },
    demo: false,
    lines: {
      start: { ru: 'ХА! Глянь на меня — вся в грязи после ралли. Отмывай, малыш, если сможешь!', en: 'HA! Look at me — all muddy after the rally. Wash me, little guy, if you can!' },
      ignite: { ru: 'ВРУМ-ВРУМ! Слышишь, малыш? Вот это мотор!', en: 'VROOM-VROOM! Hear that, little guy? Now THAT\'s an engine!' },
      rinse: { ru: 'Тебе понадобится шланг побольше. Намного побольше!', en: "You're gonna need a bigger hose. A lot bigger!" },
      polish: { ru: 'Полируй всю меня — это много работы. Надеюсь, ты выносливый.', en: "Polish all of me — that's a lot of work. Hope you've got stamina." },
      finish: { ru: 'Р-р-р! Блестящая и дикая. Поехали кататься, малыш?', en: 'Grrr! Shiny and wild. Wanna go for a ride, little guy?' },
    },
  },
];
