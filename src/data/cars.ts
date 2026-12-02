// Every car is data: adding a car = a new entry + its GLB files, no code changes.
export interface CarDef {
  id: string;
  /** Character name shown to the player (real brands are not used in-game). */
  name: string;
  /** GLB of the car, relative to public/ */
  car: string;
  /** GLB of the robot form; empty until the asset exists */
  robot?: string;
  /** Yaw applied after import so the car's nose points down the tunnel (-z) */
  rotY: number;
  /** Length of the car in scene units (metres) after normalisation */
  length: number;
  /** Starting orbit camera */
  orbit: { yaw: number; pitch: number; dist: number };
  /** In the free Web demo */
  demo: boolean;
  lines: { start?: string; rinse?: string; polish?: string; finish?: string };
}

export const CARS: CarDef[] = [
  {
    id: 'impala',
    name: 'Импи', // placeholder name
    car: 'assets/cars/impala/car.glb',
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
