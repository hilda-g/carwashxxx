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
  /** what she says when one spot is overdone (−1 ♥), taken in turn */
  tooMuch?: L[];
}

export const CARS: CarDef[] = [
  {
    id: 'impala',
    name: { ru: 'Импи', en: 'Impy' }, // placeholder name
    car: 'assets/cars/impala/car.glb',
    robot: { url: 'assets/cars/impala/robot.glb', height: 3.6, rotY: 0 },
    zones: [
      { id: 'face', at: 'head', r: 0.09, rude: ['hose'], lines: {
        hose: [{ ru: 'Ай! Не в лицо, нахал! Целься ниже.', en: 'Ow! Not in the face, cheeky! Aim lower.' }],
        cloth: [{ ru: 'Ммм… нежнее, сладкий.', en: 'Mmm… gentler, sweetie.' }, { ru: 'Вот так… не останавливайся.', en: "Like that… don't stop." }, { ru: 'Хватит, а то растаю прямо тут.', en: "Stop, or I'll melt right here." }] } },
      { id: 'lights', at: [0.07, 0.5, 0.26], r: 0.12, lines: {
        any: [{ ru: 'Нравятся мои фары, да?', en: 'Like my headlights, huh?' }, { ru: 'Раз уж положил на них руку — протри как следует.', en: "Since you've got your hand on them — polish them properly." }, { ru: 'Всё, сияют… а ты покраснел.', en: "There, they're shining… and you're blushing." }] } },
      { id: 'thighs', at: [-0.12, 0.33, 0.2], r: 0.13, lines: {
        sponge: [{ ru: 'Хи-хи! Щекотно… ещё!', en: 'Hee-hee! That tickles… more!' }, { ru: 'Ладно… ещё чуть-чуть выше.', en: 'Okay… a little higher.' }],
        hose: [{ ru: 'Ах! Холодная!.. А теперь горячо.', en: "Ah! Cold!.. and now it's hot." }, { ru: 'Мурашки по всему кузову…', en: 'Goosebumps all over my body…' }],
        cloth: [{ ru: 'Ммм…', en: 'Mmm…' }, { ru: 'Ты специально так медленно? Мне нравится.', en: 'Going slow on purpose? I like it.' }] } },
      { id: 'rear', at: [-0.1, 0.39, -0.3], r: 0.11, secret: true, lines: {
        any: [{ ru: 'Ой… туда меня ещё никто не мыл.', en: "Oh… nobody's ever washed me there." }, { ru: 'Ну ты и дотошный… продолжай.', en: "Aren't you thorough… keep going." }] } },
    ],
    tooMuch: [{ ru: 'Эй, не наглей! Я ещё не решила, нравишься ли ты мне.', en: "Hey, slow down! I haven't decided if I like you yet." }, { ru: 'Хватит тереть одно место — у меня ещё целый кузов!', en: "Stop rubbing one spot — I've got a whole body here!" }, { ru: 'Ну всё, нахал, остынь.', en: "That's it, cheeky, cool off." }],
    art: 'assets/cars/impala/art.webp',
    comic: 'assets/comics/comic2.webp',
    rotY: -Math.PI / 2,
    length: 2.7,
    orbit: { yaw: 0.6, pitch: 0.16, dist: 4.2 },
    demo: true,
    lines: {
      start: { ru: 'Ну же, намыль меня скорее — я вся в пыли и ужасно нетерпеливая.', en: "Come on, lather me up — I'm all dusty and terribly impatient." },
      rinse: { ru: 'Что, язык проглотил? Бери шланг и окати меня как следует — я вся горю.', en: "Cat got your tongue? Grab the hose and drench me properly — I'm burning up." },
      polish: { ru: 'А теперь протри меня насухо… медленно. Да, я передумала торопиться.', en: "Now wipe me dry… slowly. Yes, I've changed my mind about hurrying." },
      finish: { ru: 'Ммм, блестяще. Я опаздываю… но ради тебя заеду ещё. И не раз.', en: "Mmm, brilliant. I'm late… but I'll come back for you. More than once." },
    },
  },
  {
    id: 'wendora',
    name: { ru: 'Ванда', en: 'Wanda' }, // placeholder name
    car: 'assets/cars/wendora/car.glb',
    robot: { url: 'assets/cars/wendora/robot.glb', height: 4.1, rotY: 0 },
    zones: [
      { id: 'face', at: 'head', r: 0.08, rude: ['hose'], lines: {
        hose: [{ ru: 'Душ для лица я не заказывала!', en: "I didn't order a face shower!" }],
        cloth: [{ ru: 'Ммм, приятно.', en: 'Mmm, nice.' }, { ru: 'Смотри мне в глаза, когда трёшь.', en: 'Look me in the eyes while you wipe.' }] } },
      { id: 'rear', at: [0, 0.48, -0.12], r: 0.12, lines: {
        any: [{ ru: 'Да-да, вот здесь! Не останавливайся.', en: "Yes, right there! Don't stop." }, { ru: 'Мм, хороший мальчик… сильнее.', en: 'Mmm, good boy… harder.' }, { ru: 'Ещё чуть-чуть — и я вся твоя. Шучу. Наверное.', en: "A little more and I'm all yours. Kidding. Probably." }] } },
      { id: 'thighs', at: [0, 0.35, 0.06], r: 0.12, lines: {
        any: [{ ru: 'Смелый какой. Мне нравится.', en: "Aren't you bold. I like it." }, { ru: 'Руки выше не задирай… пока.', en: 'Keep those hands low… for now.' }] } },
      { id: 'feet', at: [0, 0.03, 0.05], r: 0.1, secret: true, lines: {
        any: [{ ru: 'О, нашёл моё местечко…', en: 'Oh, you found my spot…' }, { ru: 'Ах… хватит, а то влюблюсь.', en: "Ah… stop, or I'll fall in love." }] } },
    ],
    tooMuch: [{ ru: 'Полегче, жеребец. Я не железная… хотя да, железная.', en: "Easy, stallion. I'm not made of steel… oh wait, I am." }, { ru: 'Эй, ты меня так до дыр протрёшь.', en: "Hey, you'll rub a hole in me." }, { ru: 'Не наглей — я тебе не бесплатная мойка.', en: "Don't push it — I'm not a free car wash." }],
    art: 'assets/cars/wendora/art.webp',
    rotY: -Math.PI / 2,
    length: 2.55, // a van: shorter than the Impala but taller
    orbit: { yaw: 0.6, pitch: 0.16, dist: 4.4 },
    demo: true,
    lines: {
      start: { ru: 'Наконец-то. Я вся пыльная и очень соскучилась по крепким рукам.', en: "Finally. I'm all dusty and I've missed strong hands." },
      rinse: { ru: 'Эй, красавчик! Бери свой длинный шланг — и не жалей напора.', en: "Hey, handsome! Grab that long hose of yours — and don't spare the pressure." },
      polish: { ru: 'Отполируй мою корму хорошенько. Я люблю, когда стараются.', en: 'Polish my rear nice and good. I like it when someone tries hard.' },
      finish: { ru: 'Вот это сервис… Я снова сияю, а ты весь мокрый. Мило.', en: "Now that's service… I'm shining again and you're soaking wet. Cute." },
    },
  },
  {
    id: 'pagani',
    name: { ru: 'Паола', en: 'Paola' }, // placeholder name: an Italian diva
    car: 'assets/cars/pagani/car.glb',
    robot: { url: 'assets/cars/pagani/robot.glb', height: 3.7, rotY: 0 },
    zones: [
      { id: 'face', at: 'head', r: 0.09, rude: ['hose'], lines: {
        hose: [{ ru: 'Ma che fai?! Мой макияж!', en: 'Ma che fai?! My makeup!' }],
        cloth: [{ ru: 'Delicato… вот так, bello.', en: 'Delicato… like that, bello.' }, { ru: 'Ещё немного — и я тебя поцелую. Не шучу.', en: "A little more and I'll kiss you. Not kidding." }] } },
      { id: 'spoiler', at: [-0.3, 0.4, 0.03], r: 0.14, lines: {
        any: [{ ru: 'Мой знаменитый спойлер. Можешь любоваться… и трогать.', en: 'My famous spoiler. You may admire it… and touch.' }, { ru: 'Bravo… ты знаешь, что делаешь.', en: "Bravo… you know what you're doing." }, { ru: 'Basta! А то мотор перегреется.', en: 'Basta! Or my engine will overheat.' }] } },
      { id: 'thighs', at: [0.08, 0.32, 0.13], r: 0.13, lines: {
        sponge: [{ ru: 'Ах! Щекотно, cretino… ещё!', en: 'Ah! That tickles, cretino… more!' }, { ru: 'Ладно-ладно… чуть выше.', en: 'Fine, fine… a little higher.' }],
        hose: [{ ru: 'Холодно! Согрей меня взглядом.', en: 'Cold! Warm me up with your eyes.' }],
        cloth: [{ ru: 'Ммм… molto bene.', en: 'Mmm… molto bene.' }, { ru: 'Нарочно так медленно? Perfetto.', en: 'Slow on purpose? Perfetto.' }] } },
      { id: 'soles', at: [-0.1, 0.08, -0.12], r: 0.13, secret: true, lines: {
        any: [{ ru: 'Мои ступни?.. Ох, это так интимно…', en: "My soles?.. Oh, that's so intimate…" }, { ru: 'Никому не рассказывай, amore.', en: "Don't tell anyone, amore." }] } },
    ],
    tooMuch: [{ ru: 'Basta! Сначала цветы, потом всё остальное.', en: 'Basta! Flowers first, then everything else.' }, { ru: 'Ma dai! Ты слишком увлёкся, ragazzo.', en: "Ma dai! You're getting carried away, ragazzo." }, { ru: 'Ещё раз — и я позвоню своему адвокату в Модену.', en: "Once more and I'm calling my lawyer in Modena." }],
    art: 'assets/cars/pagani/art.webp',
    rotY: -Math.PI / 2,
    length: 2.6, // a low hypercar
    orbit: { yaw: 0.6, pitch: 0.14, dist: 4.2 },
    demo: false,
    lines: {
      start: { ru: 'Осторожнее с моим карбоном, ragazzo… хотя нет — трогай смелее.', en: 'Careful with my carbon, ragazzo… actually, no — touch me bolder.' },
      rinse: { ru: 'Mamma mia, какой ты маленький! Ну же, облей меня с головы до шин.', en: "Mamma mia, you're tiny! Come on, soak me from head to tyres." },
      polish: { ru: 'Полируй, пока не засияю, как на подиуме в Милане… и не спеши, amore.', en: "Polish until I shine like a Milan runway… and don't rush, amore." },
    },
  },
];
