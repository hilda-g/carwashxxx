// Every car is data: adding a car = a new entry + its GLB files, no code changes.
export interface CarDef {
  id: string;
  /** Character name shown to the player (real brands are not used in-game). */
  name: string;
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
  lines: { start?: string; rinse?: string; polish?: string; finish?: string };
}

export const CARS: CarDef[] = [
  {
    id: 'impala',
    name: 'Импи', // placeholder name
    car: 'assets/cars/impala/car.glb',
    robot: { url: 'assets/cars/impala/robot.glb', height: 1.35, rotY: 0 },
    art: 'assets/cars/impala/art.webp',
    comic: 'assets/comics/comic2.webp',
    rotY: -Math.PI / 2,
    length: 2.7,
    orbit: { yaw: 0.6, pitch: 0.16, dist: 4.2 },
    demo: true,
    lines: {
      start: 'Эй, начинай мыть быстрее! Я тороплюсь.',
      rinse: 'Чего открыл рот? Бери шланг — я всё ещё тороплюсь!',
      polish: 'А теперь скорее протри меня — только очень нежно!',
    },
  },
  {
    id: 'wendora',
    name: 'Ванда', // placeholder name
    car: 'assets/cars/wendora/car.glb',
    robot: { url: 'assets/cars/wendora/robot.glb', height: 1.9, rotY: 0 },
    art: 'assets/cars/wendora/art.webp',
    rotY: -Math.PI / 2,
    length: 2.55, // a van: shorter than the Impala but taller
    orbit: { yaw: 0.6, pitch: 0.16, dist: 4.4 },
    demo: true,
    lines: {
      rinse: 'Эй, красавчик! Бери скорее в руки свой длинный шланг!',
      polish: 'Ну-ка, отполируй мою корму хорошенько!',
    },
  },
];
