// Every car is data: adding a car = a new entry + its GLB files, no code changes.
import type { L } from '../i18n';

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
}

export const CARS: CarDef[] = [
  {
    id: 'impala',
    name: { ru: 'Импи', en: 'Impy' }, // placeholder name
    car: 'assets/cars/impala/car.glb',
    robot: { url: 'assets/cars/impala/robot.glb', height: 3.6, rotY: 0 },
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
