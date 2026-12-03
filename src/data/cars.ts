// Every car is data: adding a car = a new entry + its GLB files, no code changes.
import type { WheelDef } from '../wash/WheelFX';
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
  /** wheel discs for the drive-in (fake spinning wheels); metres in the normalised car */
  wheels?: WheelDef;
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
    wheels: { x: 0.497, y: 0.245, r: 0.17, z: [0.70, -0.82] },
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
    id: 'bmw',
    name: { ru: 'Бимма', en: 'Bimma' }, // placeholder name: a cool business lady, time is money
    car: 'assets/cars/bmw/car.glb',
    robot: { url: 'assets/cars/bmw/robot.glb', height: 3.6, rotY: 0 },
    zones: [
      { id: 'face', at: 'head', r: 0.08, rude: ['hose'], lines: {
        hose: [{ ru: 'Вода в лицо? Это расторжение контракта!', en: "Water in my face? That's breach of contract!" }],
        cloth: [{ ru: 'Ммм… вы приняты на работу.', en: "Mmm… you're hired." }, { ru: 'Продолжайте, у вас испытательный срок.', en: "Carry on, you're on probation." }] } },
      { id: 'grille', at: [0, 0.6, 0.2], r: 0.13, lines: {
        any: [{ ru: 'Моя решётка. Нравится дизайн?', en: 'My grille. Like the design?' }, { ru: 'Протри каждую ламель. Я замечу каждую пылинку.', en: "Wipe every slat. I'll notice every speck." }, { ru: 'Хватит. Это уже сверхурочные.', en: "Enough. That's overtime now." }] } },
      { id: 'thighs', at: [0, 0.3, 0.12], r: 0.13, lines: {
        any: [{ ru: 'Смело. Обсудим это на совещании.', en: "Bold. We'll discuss it at the meeting." }, { ru: 'Ладно… можно без протокола.', en: 'Fine… off the record.' }] } },
      { id: 'hair', at: [0, 0.6, -0.15], r: 0.1, secret: true, lines: {
        any: [{ ru: 'Мои волосы?.. Ну ты и романтик.', en: "My hair?.. Aren't you a romantic." }, { ru: 'Только в офисе никому ни слова.', en: 'Not a word to anyone at the office.' }] } },
    ],
    tooMuch: [{ ru: 'Вы превышаете бюджет, молодой человек.', en: "You're over budget, young man." }, { ru: 'Стоп. Это не входит в тариф.', en: "Stop. That's not included in the plan." }, { ru: 'Ещё раз — и вызову охрану.', en: "Once more and I'm calling security." }],
    art: 'assets/cars/bmw/art.webp',
    rotY: -Math.PI / 2,
    length: 2.7,
    orbit: { yaw: 0.6, pitch: 0.14, dist: 4.4 },
    demo: false,
    lines: {
      start: { ru: 'Время — деньги, дорогой. Намыль меня быстро… и дорого.', en: 'Time is money, darling. Lather me up fast… and expensively.' },
      rinse: { ru: 'Моя решётка сама себя не вымоет. Давай напор — я плачу за премиум.', en: "My grille won't wash itself. Give me pressure — I'm paying for premium." },
      polish: { ru: 'Полируй как в автосалоне. Я привыкла, что на меня смотрят с открытым ртом.', en: "Polish me like a showroom. I'm used to people staring with their mouths open." },
      finish: { ru: 'Сделка закрыта. Твой бонус — мой номер. Не звони в рабочее время.', en: "Deal closed. Your bonus is my number. Don't call during business hours." },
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
  {
    id: 'chevrolet',
    name: { ru: 'Сакура', en: 'Sakura' }, // placeholder name: a cool samurai beauty, black lacquer and cherry blossoms
    car: 'assets/cars/chevrolet/car.glb',
    robot: { url: 'assets/cars/chevrolet/robot.glb', height: 4.2, rotY: 0 },
    zones: [
      { id: 'face', at: 'head', r: 0.08, rude: ['hose'], lines: {
        hose: [{ ru: 'Вода в лицо? Ты смелый. Или глупый.', en: "Water in my face? You're brave. Or foolish." }],
        cloth: [{ ru: 'Мм… у тебя лёгкая рука.', en: 'Mm… you have a light hand.' }, { ru: 'Не останавливайся, ученик.', en: "Don't stop, apprentice." }] } },
      { id: 'rear', at: [0.24, 0.63, 0.05], r: 0.14, lines: {
        any: [{ ru: 'Нравится вид, да? Я знаю.', en: 'Like the view, huh? I know.' }, { ru: 'Тщательнее. Самурай не спешит.', en: 'More thoroughly. A samurai never hurries.' }, { ru: 'Довольно. Ты уже весь красный.', en: "Enough. You've gone all red." }] } },
      { id: 'blossoms', at: [0.12, 0.4, 0.11], r: 0.12, lines: {
        any: [{ ru: 'Сакура на моих бёдрах цветёт от твоих прикосновений.', en: 'The blossoms on my thighs bloom at your touch.' }, { ru: 'Ещё… пусть лепестки опадут.', en: 'More… let the petals fall.' }] } },
      { id: 'heels', at: [0.05, 0.03, 0.1], r: 0.1, secret: true, lines: {
        any: [{ ru: 'Мои каблуки?.. Как дерзко. Мне нравится.', en: 'My heels?.. How bold. I like it.' }, { ru: 'Никто не смел касаться их раньше.', en: 'No one has dared touch them before.' }] } },
    ],
    tooMuch: [{ ru: 'Остановись, пока я не достала катану.', en: 'Stop before I draw my katana.' }, { ru: 'Ты забываешься, смертный.', en: 'You forget yourself, mortal.' }, { ru: 'Терпение — добродетель. Твоё кончилось.', en: 'Patience is a virtue. Yours ran out.' }],
    art: 'assets/cars/chevrolet/art.webp',
    rotY: -Math.PI / 2,
    length: 2.7,
    orbit: { yaw: 0.6, pitch: 0.14, dist: 4.4 },
    demo: false,
    lines: {
      start: { ru: 'Пыль на моём лаке — это бесчестье. Смой её… и не торопись.', en: 'Dust on my lacquer is a dishonour. Wash it away… and take your time.' },
      rinse: { ru: 'Ты смотришь на меня снизу вверх. Правильно. Теперь — шланг.', en: 'You look up at me. As you should. Now — the hose.' },
      polish: { ru: 'Протирай медленно, как точат клинок. Я почувствую каждую ошибку.', en: "Wipe slowly, the way a blade is sharpened. I'll feel every mistake." },
      finish: { ru: 'Безупречно. Можешь поцеловать рукоять моей катаны… шучу. Почти.', en: "Flawless. You may kiss my katana's hilt… kidding. Almost." },
    },
  },
  {
    id: 'dodge',
    name: { ru: 'Дина', en: 'Dina' }, // placeholder name: a racer, all adrenaline
    car: 'assets/cars/dodge/car.glb',
    robot: { url: 'assets/cars/dodge/robot.glb', height: 3.6, rotY: 0 },
    zones: [
      { id: 'face', at: 'head', r: 0.09, rude: ['hose'], lines: {
        hose: [{ ru: 'Эй! Мне ещё визор надевать!', en: 'Hey! I still have to wear a visor!' }],
        cloth: [{ ru: 'Мм, аэродинамично.', en: 'Mm, aerodynamic.' }, { ru: 'Ты меня разгоняешь…', en: "You're revving me up…" }] } },
      { id: 'stripes', at: [0, 0.62, 0.12], r: 0.12, lines: {
        any: [{ ru: 'Мои гоночные полосы? Они ведут куда надо.', en: 'My racing stripes? They lead the right way.' }, { ru: 'Быстрее… нет, медленнее. Вот так.', en: 'Faster… no, slower. Like that.' }, { ru: 'Всё, у меня перегрев!', en: "That's it, I'm overheating!" }] } },
      { id: 'knees', at: [0, 0.12, 0.2], r: 0.13, lines: {
        any: [{ ru: 'Я стою на коленях только на пит-стопе… и сейчас.', en: 'I only kneel at a pit stop… and now.' }, { ru: 'Ну что, механик, нравится?', en: 'Well, mechanic, like what you see?' }] } },
      { id: 'neck', at: [0, 0.8, -0.08], r: 0.08, secret: true, lines: {
        any: [{ ru: 'Ммм… затылок. Откуда ты знал?', en: 'Mmm… the back of my head. How did you know?' }, { ru: 'Мурашки по всему корпусу…', en: 'Shivers all over my chassis…' }] } },
    ],
    tooMuch: [{ ru: 'Жёлтый флаг, гонщик! Притормози.', en: 'Yellow flag, racer! Slow down.' }, { ru: 'Ещё круг — и я дисквалифицирую тебя.', en: "One more lap and you're disqualified." }, { ru: 'Пит-стоп окончен, руки прочь!', en: "Pit stop's over, hands off!" }],
    art: 'assets/cars/dodge/art.webp',
    rotY: -Math.PI / 2,
    length: 2.7,
    orbit: { yaw: 0.6, pitch: 0.14, dist: 4.4 },
    demo: false,
    lines: {
      start: { ru: 'Шевелись, механик! Каждая секунда на мойке — секунда, которую я не гоняю.', en: "Move it, mechanic! Every second here is a second I'm not racing." },
      rinse: { ru: 'Давай напор на максимум! Я люблю, когда быстро и жёстко.', en: 'Pressure to max! I like it fast and hard.' },
      polish: { ru: 'Финишная прямая, детка. Полируй так, будто от этого зависит гонка.', en: 'Final stretch, baby. Polish like the race depends on it.' },
      finish: { ru: 'Чистый круг! Ты заслужил место в моём гараже.', en: "A clean lap! You've earned a spot in my garage." },
    },
  },
  {
    id: 'toyota',
    name: { ru: 'Тоя', en: 'Toya' }, // placeholder name: a cheerful martial-arts girl
    car: 'assets/cars/toyota/car.glb',
    robot: { url: 'assets/cars/toyota/robot.glb', height: 3.9, rotY: 0 },
    zones: [
      { id: 'face', at: 'head', r: 0.08, rude: ['hose'], lines: {
        hose: [{ ru: 'Ай! Не в лицо, это нечестный приём!', en: "Ow! Not the face, that's a cheap shot!" }],
        cloth: [{ ru: 'Хи-хи, щекотно!', en: 'Hee-hee, that tickles!' }, { ru: 'Так приятно после тренировки…', en: 'Feels so good after training…' }] } },
      { id: 'thighs', at: [-0.12, 0.38, 0.03], r: 0.13, lines: {
        any: [{ ru: 'Мои бёдра — мой главный аргумент в бою.', en: 'My thighs are my best argument in a fight.' }, { ru: 'Ммм… разминка удалась.', en: 'Mmm… what a warm-up.' }, { ru: 'Осторожно, рефлексы сработают!', en: 'Careful, my reflexes will kick in!' }] } },
      { id: 'chest', at: [0.1, 0.62, -0.06], r: 0.1, lines: {
        any: [{ ru: 'Эй! Это моя броня… ну ладно, протри.', en: "Hey! That's my armour… oh fine, wipe it." }, { ru: 'Ты краснеешь сильнее меня.', en: "You're blushing harder than me." }] } },
      { id: 'buns', at: [-0.08, 0.9, -0.24], r: 0.06, secret: true, lines: {
        any: [{ ru: 'Мои пучки?! Их никто не трогает… кроме тебя.', en: 'My buns?! Nobody touches them… except you.' }, { ru: 'Ладно, тебе можно.', en: "Fine, you're allowed." }] } },
    ],
    tooMuch: [{ ru: 'Эй! Ещё раз — и получишь подсечку.', en: 'Hey! Once more and you get a sweep.' }, { ru: 'Нарушение! Жёлтая карточка.', en: 'Foul! Yellow card.' }, { ru: 'Стоп-стоп, у меня чёрный пояс!', en: "Stop, stop, I'm a black belt!" }],
    art: 'assets/cars/toyota/art.webp',
    rotY: -Math.PI / 2,
    length: 2.5,
    orbit: { yaw: 0.6, pitch: 0.14, dist: 4.4 },
    demo: false,
    lines: {
      start: { ru: 'Привет! Я после тренировки — вся пыльная. Поможешь?', en: "Hi! Just came from training — I'm all dusty. Will you help?" },
      rinse: { ru: 'Ух, ты такой маленький! Не бойся, я тебя не пну. Наверное.', en: "Wow, you're tiny! Don't worry, I won't kick you. Probably." },
      polish: { ru: 'Растяжка у меня отличная — дотянешься везде, обещаю.', en: "My flexibility is great — you'll reach everywhere, promise." },
      finish: { ru: 'Спасибо! Ты лучше любого массажиста.', en: "Thank you! You're better than any masseur." },
    },
  },
  {
    id: 'dmc',
    name: { ru: 'Делла', en: 'Della' }, // placeholder name: a retro-futurist from the future
    car: 'assets/cars/dmc/car.glb',
    robot: { url: 'assets/cars/dmc/robot.glb', height: 3.6, rotY: 0 },
    zones: [
      { id: 'face', at: 'head', r: 0.08, rude: ['hose'], lines: {
        hose: [{ ru: 'Ты замкнёшь мне схемы!', en: "You'll short my circuits!" }],
        cloth: [{ ru: 'Ммм… тёплые руки двадцатого века.', en: 'Mmm… warm twentieth-century hands.' }, { ru: 'Это нежнее, чем в будущем.', en: "That's gentler than in the future." }] } },
      { id: 'wings', at: [-0.2, 0.83, -0.26], r: 0.14, lines: {
        any: [{ ru: 'Мои крылья-двери… осторожно, они чувствительные.', en: "My gullwing doors… careful, they're sensitive." }, { ru: 'Ах… они сами раскрываются.', en: 'Ah… they open by themselves.' }, { ru: 'Хватит, а то я взлечу!', en: "Stop, or I'll take off!" }] } },
      { id: 'rear', at: [0.05, 0.33, -0.16], r: 0.12, lines: {
        any: [{ ru: 'Мои стоп-сигналы загорелись. Догадайся почему.', en: 'My brake lights are on. Guess why.' }, { ru: 'Продолжай… в будущем это запрещено.', en: 'Go on… this is forbidden in the future.' }] } },
      { id: 'timecore', at: [0.04, 0.56, 0.06], r: 0.07, secret: true, lines: {
        any: [{ ru: 'Ты нашёл мой временной контур… теперь у меня скачет время.', en: 'You found my time circuit… now my time is skipping.' }, { ru: 'Ещё секунда — и я в другом веке.', en: "One more second and I'm in another century." }] } },
    ],
    tooMuch: [{ ru: 'Стоп! Ты сейчас создашь временной парадокс.', en: "Stop! You're about to cause a time paradox." }, { ru: 'Эй, я не машина времени для твоих рук!', en: "Hey, I'm not a time machine for your hands!" }, { ru: 'Притормози, а то откатимся в каменный век.', en: "Slow down or we'll roll back to the Stone Age." }],
    art: 'assets/cars/dmc/art.webp',
    rotY: -Math.PI / 2,
    length: 2.5,
    orbit: { yaw: 0.6, pitch: 0.14, dist: 4.4 },
    demo: false,
    lines: {
      start: { ru: 'Я прилетела из будущего. Там мойки хуже. Покажи, на что способно прошлое.', en: 'I came from the future. Car washes are worse there. Show me what the past can do.' },
      rinse: { ru: 'Мои двери открываются вверх… как и мои ожидания. Не разочаруй.', en: "My doors open upward… like my expectations. Don't disappoint." },
      polish: { ru: 'Отполируй меня до зеркала — хочу увидеть в нём своё будущее. С тобой.', en: 'Polish me to a mirror — I want to see my future in it. With you.' },
      finish: { ru: 'В моём времени о тебе сложат легенды. Ну, в моих снах точно.', en: "In my time there'll be legends about you. Well, in my dreams for sure." },
    },
  },
  {
    id: 'hammer',
    name: { ru: 'Хэмми', en: 'Hammy' }, // placeholder name: an army sergeant
    car: 'assets/cars/hammer/car.glb',
    robot: { url: 'assets/cars/hammer/robot.glb', height: 3.7, rotY: 0 },
    zones: [
      { id: 'face', at: 'head', r: 0.08, rude: ['hose'], lines: {
        hose: [{ ru: 'Отставить! Кто учил целиться в лицо командиру?!', en: "As you were! Who taught you to aim at your commander's face?!" }],
        cloth: [{ ru: 'Мм… вольно.', en: 'Mm… at ease.' }, { ru: 'Продолжать, рядовой. Не останавливаться.', en: "Carry on, private. Don't stop." }] } },
      { id: 'pauldrons', at: [0.26, 0.55, 0.12], r: 0.12, lines: {
        any: [{ ru: 'Мои шины-погоны? Трогай с уважением.', en: 'My tyre pauldrons? Touch with respect.' }, { ru: 'Хм… а ты крепкий парень.', en: "Hm… you're a sturdy lad." }, { ru: 'Всё, рядовой, свободен!', en: "That's all, private, dismissed!" }] } },
      { id: 'thighs', at: [0.03, 0.28, 0.1], r: 0.13, lines: {
        any: [{ ru: 'Эй, это не по уставу… но продолжай.', en: "Hey, that's against regulations… but carry on." }, { ru: 'Рядовой, ты покраснел. Приказ — не краснеть.', en: "Private, you're blushing. That's an order — stop." }] } },
      { id: 'boots', at: [0.0, 0.04, 0.15], r: 0.1, secret: true, lines: {
        any: [{ ru: 'Мои ботинки?.. Солдат, ты меня удивил.', en: 'My boots?.. Soldier, you surprised me.' }, { ru: 'Сапоги блестят — и я тоже.', en: 'Boots shining — and so am I.' }] } },
    ],
    tooMuch: [{ ru: 'Отставить! Наряд вне очереди!', en: 'As you were! Extra duty!' }, { ru: 'Рядовой, вы превышаете полномочия!', en: "Private, you're exceeding your authority!" }, { ru: 'Смирно! Руки по швам!', en: 'Attention! Hands at your sides!' }],
    art: 'assets/cars/hammer/art.webp',
    rotY: -Math.PI / 2,
    length: 2.8,
    orbit: { yaw: 0.6, pitch: 0.14, dist: 4.4 },
    demo: false,
    lines: {
      start: { ru: 'Рядовой! Машина в грязи — позор батальона. Приступить к помывке!', en: 'Private! A dirty vehicle shames the battalion. Commence washing!' },
      rinse: { ru: 'Шланг к бою! Напор полный! Не стесняйся, солдат.', en: "Hose at the ready! Full pressure! Don't be shy, soldier." },
      polish: { ru: 'Полировать до уставного блеска. И нежно — это приказ.', en: "Polish to regulation shine. And gently — that's an order." },
      finish: { ru: 'Отлично, рядовой. Объявляю благодарность… лично. Вечером.', en: "Excellent, private. You'll get my thanks… personally. Tonight." },
    },
  },
  {
    id: 'monster',
    name: { ru: 'Монти', en: 'Monty' }, // placeholder name: a huge wild hooligan, the final boss
    car: 'assets/cars/monster/car.glb',
    robot: { url: 'assets/cars/monster/robot.glb', height: 4.6, rotY: 0 },
    zones: [
      { id: 'face', at: 'head', r: 0.08, rude: ['hose'], lines: {
        hose: [{ ru: 'ЭЙ! Сейчас кто-то полетит в стену!', en: "HEY! Someone's about to fly into the wall!" }],
        cloth: [{ ru: 'Хм… а ты не боишься.', en: "Hm… you're not scared." }, { ru: 'Мне нравятся смелые.', en: 'I like the brave ones.' }] } },
      { id: 'tires', at: [0, 0.67, 0.08], r: 0.13, lines: {
        any: [{ ru: 'Мои шины огромные, да? Все так говорят.', en: 'My tyres are huge, right? Everyone says so.' }, { ru: 'Ммм, потри протектор…', en: 'Mmm, rub the tread…' }, { ru: 'Всё, у меня закипает радиатор!', en: "That's it, my radiator's boiling!" }] } },
      { id: 'flames', at: [0, 0.43, 0.09], r: 0.12, lines: {
        any: [{ ru: 'Языки пламени горячие… осторожно, обожжёшься.', en: "The flames are hot… careful, you'll get burned." }, { ru: 'Ещё, малыш! Раздуй огонь!', en: 'More, little guy! Fan the fire!' }] } },
      { id: 'lights', at: [0, 0.98, 0], r: 0.08, secret: true, lines: {
        any: [{ ru: 'Мои прожекторы на макушке?! Ах ты хитрец.', en: 'The spotlights on my head?! You sly one.' }, { ru: 'Свечу только для тебя.', en: 'Shining just for you.' }] } },
    ],
    tooMuch: [{ ru: 'Эй, малыш, я тебя раздавлю — нечаянно!', en: "Hey, little guy, I'll squash you — by accident!" }, { ru: 'Полегче, а то сорвусь с ручника!', en: "Easy, or I'll slip the handbrake!" }, { ru: 'Хватит! Я сейчас газану.', en: "Enough! I'm about to floor it." }],
    art: 'assets/cars/monster/art.webp',
    rotY: -Math.PI / 2,
    length: 3.0,
    orbit: { yaw: 0.6, pitch: 0.14, dist: 4.4 },
    demo: false,
    lines: {
      start: { ru: 'ХА! Глянь на меня — вся в грязи после ралли. Отмывай, малыш, если сможешь!', en: 'HA! Look at me — all muddy after the rally. Wash me, little guy, if you can!' },
      rinse: { ru: 'Тебе понадобится шланг побольше. Намного побольше!', en: "You're gonna need a bigger hose. A lot bigger!" },
      polish: { ru: 'Полируй всю меня — это много работы. Надеюсь, ты выносливый.', en: "Polish all of me — that's a lot of work. Hope you've got stamina." },
      finish: { ru: 'Р-р-р! Блестящая и дикая. Поехали кататься, малыш?', en: 'Grrr! Shiny and wild. Wanna go for a ride, little guy?' },
    },
  },
];
