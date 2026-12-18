// Car line-up. Indices 0-2 are the original Aventador SVJ builds (saved prefs, rival grids and ghosts refer
// to them by index), the rest come from the models in /vehicles, processed into public/models/cars.
export interface CarSpec {
  id: number
  name: string
  short: string
  brand: string
  year: string
  type: string
  category: string // garage grouping / blurb
  model: string // key into public/models/cars/cars.json
  engine: string // engine sound pack in public/audio/engines (falls back to the synth if missing)
  cyl: number // cylinders, shapes the synthesized engine voice
  blower?: number // supercharger whine 0..1
  power: number // hp
  weight: number // kg
  speed: number // km/h top speed
  redline: number
  idle: number
  gears: number[] // km/h at redline per gear
  grip: number // tyre mu multiplier
  corner: number // cornering stiffness factor
  brakes: number // brake decel (g)
  front: number // static front weight fraction
  cgHeight: number
  inertia: number // yaw inertia factor (m^2)
  lock: number // max wheel angle (rad)
  aero: number // downforce factor
  delivery: number // throttle response time constant (s)
  turbo: number // 0 = NA, >0 turbo lag & whistle
  drive: number // front drive share (0 = RWD, 1 = FWD)
  wheelbase?: number // m (physics default 2.7)
  paint: number // default paint index
  livery: number // default livery
  sound: { pitch: number; growl: number; scream: number; crackle: number }
}

/** km/h at redline for n gears, from first gear to top speed with closer upper ratios */
const gears = (n: number, first: number, top: number) => Array.from({ length: n }, (_, i) => Math.round(first + (top - first) * Math.pow(i / (n - 1), 0.82)))

type Base = Omit<CarSpec, 'id' | 'gears' | 'paint' | 'livery'> & { gears?: number[]; nGears?: number; first?: number; paint?: number; livery?: number }
const car = (id: number, b: Base): CarSpec => ({ ...b, id, gears: b.gears || gears(b.nGears || 7, b.first || 90, b.speed), paint: b.paint ?? 0, livery: b.livery ?? 0 })

export const CARS: CarSpec[] = [
  car(0, {
    name: 'Aventador SVJ', short: 'SVJ', brand: 'Lamborghini', year: '2019', type: '6.5 L V12 · naturally aspirated', category: 'Supercar', model: 'svj', engine: 'v12', cyl: 12,
    power: 770, weight: 1525, speed: 350, redline: 8700, idle: 980,
    gears: [92, 138, 184, 230, 272, 312, 350], grip: 1.12, corner: 11.6, brakes: 1.28, front: 0.43, cgHeight: 0.44, inertia: 1.62,
    lock: 0.5, aero: 190e-6, delivery: 0.08, turbo: 0, drive: 0.3, paint: 3, livery: 0,
    sound: { pitch: 1, growl: 0.9, scream: 1.0, crackle: 0.8 },
  }),
  car(1, {
    name: 'SVJ Mansory', short: 'Mansory', brand: 'Lamborghini', year: '2023', type: '6.5 L V12 · twin-turbo', category: 'Supercar', model: 'svj', engine: 'v12', cyl: 12,
    power: 920, weight: 1560, speed: 360, redline: 8200, idle: 940,
    gears: [98, 146, 195, 243, 288, 326, 360], grip: 1.08, corner: 11.2, brakes: 1.24, front: 0.42, cgHeight: 0.45, inertia: 1.7,
    lock: 0.48, aero: 170e-6, delivery: 0.2, turbo: 1, drive: 0.26, paint: 5, livery: 2,
    sound: { pitch: 0.92, growl: 1.15, scream: 0.75, crackle: 1.2 },
  }),
  car(2, {
    name: 'SVJ 63 Corsa', short: 'Corsa', brand: 'Lamborghini', year: '2020', type: '6.5 L V12 · track tune', category: 'Supercar', model: 'svj', engine: 'v12', cyl: 12,
    power: 800, weight: 1450, speed: 330, redline: 9000, idle: 1050,
    gears: [86, 128, 170, 212, 252, 292, 330], grip: 1.18, corner: 12.4, brakes: 1.34, front: 0.42, cgHeight: 0.42, inertia: 1.52,
    lock: 0.52, aero: 230e-6, delivery: 0.06, turbo: 0, drive: 0.28, paint: 1, livery: 1,
    sound: { pitch: 1.07, growl: 0.8, scream: 1.25, crackle: 1.0 },
  }),
  car(3, {
    name: 'Aventador SVJ Roadster', short: 'SVJ Roadster', brand: 'Lamborghini', year: '2019', type: '6.5 L V12 · naturally aspirated', category: 'Supercar', model: 'svj-roadster', engine: 'v12', cyl: 12,
    power: 770, weight: 1575, speed: 350, redline: 8700, idle: 980, first: 92, wheelbase: 2.7,
    grip: 1.11, corner: 11.5, brakes: 1.27, front: 0.43, cgHeight: 0.45, inertia: 1.64, lock: 0.5, aero: 185e-6, delivery: 0.08, turbo: 0, drive: 0.3, paint: 2,
    sound: { pitch: 1, growl: 0.95, scream: 1.0, crackle: 0.9 },
  }),
  car(4, {
    name: 'Aventador S K.S Edition', short: 'Aventador S', brand: 'Lamborghini', year: '2018', type: '6.5 L V12 · naturally aspirated', category: 'Supercar', model: 'aventador-ks', engine: 'v12', cyl: 12,
    power: 740, weight: 1575, speed: 350, redline: 8500, idle: 1000, first: 90, wheelbase: 2.7,
    grip: 1.1, corner: 11.4, brakes: 1.25, front: 0.43, cgHeight: 0.45, inertia: 1.65, lock: 0.52, aero: 160e-6, delivery: 0.08, turbo: 0, drive: 0.3,
    sound: { pitch: 0.98, growl: 1.0, scream: 0.95, crackle: 0.9 },
  }),
  car(5, {
    name: 'Huracán Performante', short: 'Performante', brand: 'Lamborghini', year: '2018', type: '5.2 L V10 · naturally aspirated', category: 'Supercar', model: 'huracan-performante', engine: 'v10', cyl: 10,
    power: 640, weight: 1382, speed: 325, redline: 8500, idle: 1000, first: 84, wheelbase: 2.62,
    grip: 1.14, corner: 12.2, brakes: 1.3, front: 0.43, cgHeight: 0.42, inertia: 1.45, lock: 0.52, aero: 210e-6, delivery: 0.07, turbo: 0, drive: 0.3,
    sound: { pitch: 1.05, growl: 0.9, scream: 1.15, crackle: 1.1 },
  }),
  car(6, {
    name: 'Urus Venatus', short: 'Venatus', brand: 'Mansory · Lamborghini', year: '2019', type: '4.0 L V8 · twin-turbo', category: 'Super SUV', model: 'urus-venatus', engine: 'v8tt', cyl: 8,
    power: 810, weight: 2200, speed: 320, redline: 6800, idle: 800, nGears: 8, first: 70, wheelbase: 3.003,
    grip: 1.02, corner: 10.4, brakes: 1.18, front: 0.57, cgHeight: 0.62, inertia: 2.1, lock: 0.5, aero: 60e-6, delivery: 0.22, turbo: 1, drive: 0.4,
    sound: { pitch: 0.85, growl: 1.3, scream: 0.6, crackle: 1.3 },
  }),
  car(7, {
    name: 'Fenomeno', short: 'Fenomeno', brand: 'Lamborghini', year: '2026', type: '6.5 L V12 · hybrid', category: 'Hypercar', model: 'fenomeno', engine: 'v12', cyl: 12,
    power: 1080, weight: 1690, speed: 350, redline: 9500, idle: 1000, nGears: 8, first: 88, wheelbase: 2.779,
    grip: 1.16, corner: 12.2, brakes: 1.32, front: 0.42, cgHeight: 0.43, inertia: 1.6, lock: 0.5, aero: 230e-6, delivery: 0.05, turbo: 0, drive: 0.32,
    sound: { pitch: 1.06, growl: 0.9, scream: 1.2, crackle: 0.9 },
  }),
  car(8, {
    name: 'P1', short: 'P1', brand: 'McLaren', year: '2013', type: '3.8 L V8 · twin-turbo hybrid', category: 'Hypercar', model: 'mclaren-p1', engine: 'v8tt', cyl: 8,
    power: 916, weight: 1490, speed: 350, redline: 8500, idle: 1000, first: 90, wheelbase: 2.67,
    grip: 1.14, corner: 12.0, brakes: 1.32, front: 0.42, cgHeight: 0.41, inertia: 1.5, lock: 0.5, aero: 250e-6, delivery: 0.1, turbo: 1, drive: 0,
    sound: { pitch: 1, growl: 1.0, scream: 0.8, crackle: 1.0 },
  }),
  car(9, {
    name: 'P1 GTR', short: 'P1 GTR', brand: 'McLaren', year: '2015', type: '3.8 L V8 · twin-turbo hybrid · track', category: 'Track', model: 'mclaren-p1-gtr', engine: 'v8tt', cyl: 8,
    power: 986, weight: 1440, speed: 350, redline: 8500, idle: 1100, first: 92, wheelbase: 2.67,
    grip: 1.3, corner: 13.0, brakes: 1.45, front: 0.42, cgHeight: 0.38, inertia: 1.45, lock: 0.48, aero: 420e-6, delivery: 0.1, turbo: 1, drive: 0,
    sound: { pitch: 1.02, growl: 1.1, scream: 0.85, crackle: 1.4 },
  }),
  car(10, {
    name: '570S Coupé', short: '570S', brand: 'McLaren', year: '2016', type: '3.8 L V8 · twin-turbo', category: 'Supercar', model: 'mclaren-570s', engine: 'v8tt', cyl: 8,
    power: 570, weight: 1440, speed: 328, redline: 8500, idle: 950, first: 80, wheelbase: 2.67,
    grip: 1.06, corner: 11.2, brakes: 1.22, front: 0.42, cgHeight: 0.43, inertia: 1.5, lock: 0.52, aero: 80e-6, delivery: 0.14, turbo: 1, drive: 0,
    sound: { pitch: 1, growl: 0.95, scream: 0.75, crackle: 1.0 },
  }),
  car(11, {
    name: '765LT', short: '765LT', brand: 'McLaren', year: '2020', type: '4.0 L V8 · twin-turbo', category: 'Supercar', model: 'mclaren-765lt', engine: 'v8tt', cyl: 8,
    power: 765, weight: 1339, speed: 330, redline: 8100, idle: 1000, first: 84, wheelbase: 2.67,
    grip: 1.15, corner: 12.2, brakes: 1.33, front: 0.41, cgHeight: 0.41, inertia: 1.45, lock: 0.51, aero: 230e-6, delivery: 0.12, turbo: 1, drive: 0,
    sound: { pitch: 1.02, growl: 1.05, scream: 0.85, crackle: 1.3 },
  }),
  car(12, {
    name: 'W1', short: 'W1', brand: 'McLaren', year: '2025', type: '4.0 L V8 · twin-turbo hybrid', category: 'Hypercar', model: 'mclaren-w1', engine: 'v8tt', cyl: 8,
    power: 1275, weight: 1399, speed: 350, redline: 9200, idle: 1000, nGears: 8, first: 92, wheelbase: 2.68,
    grip: 1.2, corner: 12.8, brakes: 1.38, front: 0.42, cgHeight: 0.39, inertia: 1.45, lock: 0.5, aero: 380e-6, delivery: 0.06, turbo: 1, drive: 0,
    sound: { pitch: 1.05, growl: 1.0, scream: 0.95, crackle: 1.1 },
  }),
  car(13, {
    name: 'Agera R', short: 'Agera R', brand: 'Koenigsegg', year: '2013', type: '5.0 L V8 · twin-turbo', category: 'Hypercar', model: 'agera-r', engine: 'v8tt', cyl: 8,
    power: 1140, weight: 1435, speed: 410, redline: 8250, idle: 950, first: 100, wheelbase: 2.662,
    grip: 1.12, corner: 11.8, brakes: 1.3, front: 0.44, cgHeight: 0.41, inertia: 1.5, lock: 0.48, aero: 160e-6, delivery: 0.18, turbo: 1, drive: 0,
    sound: { pitch: 0.97, growl: 1.15, scream: 0.8, crackle: 1.2 },
  }),
  car(14, {
    name: '911 GT3 RS', short: 'GT3 RS', brand: 'Porsche', year: '2023', type: '4.0 L flat-six · naturally aspirated', category: 'Track', model: 'gt3rs', engine: 'flat6', cyl: 6,
    power: 518, weight: 1450, speed: 296, redline: 9000, idle: 950, first: 70, wheelbase: 2.457,
    grip: 1.16, corner: 12.6, brakes: 1.33, front: 0.39, cgHeight: 0.42, inertia: 1.42, lock: 0.53, aero: 420e-6, delivery: 0.05, turbo: 0, drive: 0,
    sound: { pitch: 1.08, growl: 0.85, scream: 1.3, crackle: 0.9 },
  }),
  car(15, {
    name: '911 GT3 R Rennsport', short: 'GT3 R', brand: 'Porsche', year: '2023', type: '4.2 L flat-six · race', category: 'Race', model: '911-gt3r', engine: 'flat6', cyl: 6,
    power: 620, weight: 1250, speed: 295, redline: 9400, idle: 1100, nGears: 6, first: 95, wheelbase: 2.507,
    grip: 1.32, corner: 13.4, brakes: 1.5, front: 0.4, cgHeight: 0.38, inertia: 1.35, lock: 0.48, aero: 520e-6, delivery: 0.05, turbo: 0, drive: 0,
    sound: { pitch: 1.1, growl: 1.0, scream: 1.35, crackle: 1.3 },
  }),
  car(16, {
    name: 'AMG GT3', short: 'AMG GT3', brand: 'Mercedes-AMG', year: '2016', type: '6.2 L V8 · race', category: 'Race', model: 'amg-gt3', engine: 'v8race', cyl: 8,
    power: 550, weight: 1285, speed: 290, redline: 7500, idle: 1100, nGears: 6, first: 100, wheelbase: 2.63,
    grip: 1.32, corner: 13.2, brakes: 1.48, front: 0.47, cgHeight: 0.38, inertia: 1.4, lock: 0.47, aero: 500e-6, delivery: 0.06, turbo: 0, drive: 0,
    sound: { pitch: 0.9, growl: 1.35, scream: 0.7, crackle: 1.6 },
  }),
  car(17, {
    name: 'M4 Competition', short: 'M4', brand: 'BMW', year: '2021', type: '3.0 L inline-six · twin-turbo', category: 'Sports', model: 'bmw-m4', engine: 'i6tt', cyl: 6,
    power: 503, weight: 1725, speed: 290, redline: 7200, idle: 750, nGears: 8, first: 62, wheelbase: 2.857,
    grip: 1.04, corner: 11.0, brakes: 1.2, front: 0.52, cgHeight: 0.48, inertia: 1.7, lock: 0.52, aero: 40e-6, delivery: 0.14, turbo: 1, drive: 0,
    sound: { pitch: 0.95, growl: 1.05, scream: 0.75, crackle: 1.15 },
  }),
  car(18, {
    name: 'GT-R LB Works', short: 'GT-R', brand: 'Nissan', year: '2017', type: '3.8 L V6 · twin-turbo', category: 'Tuner', model: 'gtr-lb', engine: 'v6tt', cyl: 6,
    power: 600, weight: 1750, speed: 315, redline: 7100, idle: 850, nGears: 6, first: 78, wheelbase: 2.78,
    grip: 1.08, corner: 11.2, brakes: 1.24, front: 0.54, cgHeight: 0.48, inertia: 1.75, lock: 0.5, aero: 110e-6, delivery: 0.2, turbo: 1, drive: 0.35,
    sound: { pitch: 0.95, growl: 1.1, scream: 0.7, crackle: 1.2 },
  }),
  car(19, {
    name: 'Corvette ZR1', short: 'ZR1', brand: 'Chevrolet', year: '2019', type: '6.2 L V8 · supercharged', category: 'Muscle', model: 'corvette-zr1', engine: 'v8sc', cyl: 8, blower: 0.8,
    power: 755, weight: 1615, speed: 341, redline: 6600, idle: 750, first: 92, wheelbase: 2.71,
    grip: 1.1, corner: 11.4, brakes: 1.28, front: 0.52, cgHeight: 0.46, inertia: 1.6, lock: 0.5, aero: 200e-6, delivery: 0.1, turbo: 0, drive: 0,
    sound: { pitch: 0.85, growl: 1.35, scream: 0.55, crackle: 1.2 },
  }),
  car(20, {
    name: 'Challenger SRT Hellcat', short: 'Hellcat', brand: 'Dodge', year: '2015', type: '6.2 L V8 · supercharged', category: 'Muscle', model: 'hellcat', engine: 'v8sc', cyl: 8, blower: 1,
    power: 717, weight: 2018, speed: 320, redline: 6200, idle: 750, nGears: 8, first: 70, wheelbase: 2.946,
    grip: 1.0, corner: 10.6, brakes: 1.15, front: 0.56, cgHeight: 0.52, inertia: 1.95, lock: 0.5, aero: 50e-6, delivery: 0.1, turbo: 0, drive: 0,
    sound: { pitch: 0.82, growl: 1.4, scream: 0.5, crackle: 1.3 },
  }),
  car(21, {
    name: 'Challenger', short: 'Challenger', brand: 'Dodge', year: '1970', type: '7.0 L V8 · carburetted', category: 'Classic', model: 'challenger-classic', engine: 'v8classic', cyl: 8,
    power: 425, weight: 1700, speed: 235, redline: 6000, idle: 700, nGears: 4, first: 90, wheelbase: 2.794,
    grip: 0.92, corner: 9.6, brakes: 0.98, front: 0.56, cgHeight: 0.55, inertia: 1.9, lock: 0.48, aero: 0, delivery: 0.12, turbo: 0, drive: 0,
    sound: { pitch: 0.78, growl: 1.5, scream: 0.4, crackle: 1.5 },
  }),
  car(22, {
    name: 'R26', short: 'R26', brand: 'Audi F1', year: '2026', type: '1.6 L V6 · turbo hybrid', category: 'Formula', model: 'audi-r26', engine: 'f1', cyl: 6,
    power: 1000, weight: 800, speed: 345, redline: 15000, idle: 4000, nGears: 8, first: 110, wheelbase: 3.4,
    grip: 1.5, corner: 15, brakes: 1.9, front: 0.45, cgHeight: 0.28, inertia: 1.05, lock: 0.35, aero: 650e-6, delivery: 0.04, turbo: 1, drive: 0,
    sound: { pitch: 1.3, growl: 0.7, scream: 1.5, crackle: 0.6 },
  }),
  car(23, {
    // the model is the 1970s Dacia 1300 saloon (a licence-built Renault 12): 54 hp, four gears, front-wheel drive, skinny tyres
    name: '1300', short: 'Dacia 1300', brand: 'Dacia', year: '1975', type: '1.3 L inline-four · carburetted', category: 'Classic', model: 'dacia', engine: 'i4', cyl: 4,
    power: 54, weight: 900, speed: 144, redline: 6000, idle: 850, nGears: 4, first: 42, wheelbase: 2.441,
    grip: 0.84, corner: 8.8, brakes: 0.86, front: 0.6, cgHeight: 0.56, inertia: 1.5, lock: 0.56, aero: 0, delivery: 0.22, turbo: 0, drive: 1,
    sound: { pitch: 1.0, growl: 0.9, scream: 0.5, crackle: 0.5 },
  }),
  car(24, {
    name: 'Auto-rickshaw', short: 'Rickshaw', brand: 'Tuk-tuk', year: '2020', type: '200 cc single · tuned', category: 'Novelty', model: 'rickshaw', engine: 'single', cyl: 1,
    power: 13, weight: 400, speed: 80, redline: 5500, idle: 1300, nGears: 4, first: 24, wheelbase: 1.6, // the stylised model is stubbier still (1.35 m); this keeps the steering calm
    grip: 0.85, corner: 8.5, brakes: 0.75, front: 0.35, cgHeight: 0.7, inertia: 1.2, lock: 0.6, aero: 0, delivery: 0.25, turbo: 0, drive: 0,
    sound: { pitch: 1.0, growl: 1.2, scream: 0.4, crackle: 0.3 },
  }),
]

export const PAINTS: [string, string][] = [
  ['Grigio Titans', '#5d636b'], ['Rosso Mars', '#a3170c'], ['Giallo Orion', '#f0a514'], ['Verde Mantis', '#5fae1c'],
  ['Bianco Monocerus', '#dcdcd6'], ['Nero Nemesis', '#111316'], ['Blu Nethuns', '#1b4f93'], ['Arancio Argos', '#e2570f'],
]
/** the SVJ builds keep their original options; the other cars start in their factory look */
export const SVJ_LIVERIES = ['Factory', 'Corsa stripes', 'Mansory wrap']
export const CAR_LIVERIES = ['Factory', 'Custom paint']
export const LIVERIES = SVJ_LIVERIES
export const FINISHES = ['Gloss', 'Satin', 'Pearl']
export const SVJ_WHEELS = ['Black', 'Bronze', 'Silver']
export const CAR_WHEELS = ['Factory', 'Black', 'Bronze', 'Silver']
export const WHEELS = SVJ_WHEELS
export const liveriesFor = (c: CarSpec) => c.model === 'svj' ? SVJ_LIVERIES : CAR_LIVERIES
export const wheelsFor = (c: CarSpec) => c.model === 'svj' ? SVJ_WHEELS : CAR_WHEELS
/** true when this livery index shows the swatch colour (rather than the model's own paint) */
export const usesSwatch = (c: CarSpec, livery: number) => c.model === 'svj' ? livery !== 2 : livery === 1
/** tachometer scale in thousands of rpm */
export const tachMax = (redline: number) => Math.max(9, Math.ceil(redline / 1000 + 0.4))

export interface Rival { name: string; carId: number; paint: number }
export const RIVALS: Rival[] = [
  { name: 'M. Conti', carId: 1, paint: 1 }, { name: 'L. Moretti', carId: 0, paint: 4 }, { name: 'G. Bianchi', carId: 2, paint: 2 },
  { name: 'S. Greco', carId: 1, paint: 6 }, { name: 'D. Marino', carId: 0, paint: 7 },
]
export const RIVAL_AI = [
  { reaction: 0.24, power: 0.74, grip: 1.0, brake: 0.95, top: 0.96, phase: 1.6, line: 0.8 },
  { reaction: 0.17, power: 0.79, grip: 1.03, brake: 1.0, top: 0.95, phase: 5.8, line: 0.9 },
  { reaction: 0.32, power: 0.86, grip: 0.99, brake: 0.97, top: 0.93, phase: 3.3, line: 0.7 },
  { reaction: 0.36, power: 0.8, grip: 1.04, brake: 1.02, top: 0.98, phase: 4.7, line: 0.85 },
  { reaction: 0.41, power: 0.76, grip: 0.98, brake: 0.98, top: 0.97, phase: 0.1, line: 0.75 },
]
export const DIFFICULTY = ['Club', 'Pro']
