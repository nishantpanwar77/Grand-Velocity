// Per-car settings for process-vehicle.mjs.
// All coordinates in overrides are in the FINAL game space (metres, car faces +Z, left = +X, ground y = 0)
// unless noted. `forward` says which source axis points to the car's nose.
//
// Material lists (paint / rim / head / tail / glass / tyre) name ORIGINAL material names. Leave one out and it is
// guessed from the names, which is only right for well-named models — check with
//   node preview/shoot.mjs <id> --debug-only            (magenta paint, cyan head, red tail, orange spinning parts)
//   node preview/shoot.mjs <id> --ids                   (largest body materials in distinct colours + legend)
//   node preview/shoot.mjs <id> --normal-only --q "paint=ff00aa&rim=00ffcc"   (what the workshop will recolour)
//  - paint: what "Custom paint" recolours.   rim: what the wheel colour option recolours.
//  - head / tail: lamps the game lights (tail brightens under braking).
//  - split: [names]     cut a material at the axle midpoint into '<name>#front' / '<name>#rear'
//                       (one light atlas for both ends -> head: ['x#front'], tail: ['x#rear']).
//  - rimSplit: [names]  a material shared by rim and tyre (or rim and bodywork): its spinning parts that stay inside
//                       90 % of the tyre radius become '<name>#rim'.
//  - matFix: { name: { color: [r,g,b] (linear), opacity, alphaMode, metalness, roughness, emissive: [r,g,b],
//                      clearcoat, doubleSided, noMap, noEmissiveMap, noTransmission } }   also reaches #front/#rear/#rim.
//  - wheelsSrc: manual wheel centres/sizes in SOURCE units when detection fails;  dropMats: materials to leave out.
//  - eye / hood / bumper: camera anchors [x, y, z]. Left out, they are estimated from the roof line and the
//    windscreen glass, which is often wrong (mid-engined cars, roadsters, glass canopies) — place them with
//      node preview/shoot.mjs <id> --seat [--over tryout.json]   (cabin sections with a 0.1 m grid + the game's own
//                                                                 cockpit and hood cameras)
//    rhd: true for right-hand-drive models (the driver's eye then defaults to the right).
//  - lamps: check with   node preview/shoot.mjs <id> --ends --q "lamps=1"      (lit as at night with the brakes on)
//                        node preview/shoot.mjs <id> --ends --q "hi=matA,matB"  (named materials in signal colours)
//                        node preview/ray.mjs <id> "0.6,0.8,-5>0,0,1"           (material stack along a ray)
//    A lamp only shows if the lens in front of it is clear enough: dark lenses are thinned with matFix opacity.
export const SRC_DIR = new URL('../../vehicles/', import.meta.url);
export const OUT_DIR = new URL('../../public/models/cars/', import.meta.url);

const P1GTR = 'McLaren_P1GTRRewardRecycled_2015', W1 = 'W1McLaren_W1_2025', GTR = 'gtrNissan_LBGTRType2_2017';
const P911 = 'PorschePorsche_911GT3RRennsport_2023', AMG = 'amgMercedesAMG_GT3_2020';
const ZONDA = 'Pagani_ZondaCinqueRoadsterRewardRecycled_2010', HUAYRA = 'tempestaPagani_Huayra_2014', CHIRON = 'CH1Bugatti_ChironSuperSportWRE_2020';
const HUAYRA_INT = HUAYRA + 'InteriorA_Material1';
const LYKAN = 'WMotors_LykanHyperSportRewardRecycled_2015', M8 = 'BMW_M8RewardRecycled_2020', ADRO = 'adroToyota_GRSupraV2TNR3_2021';
const K = 0.006; // near-black, linear

export const VEHICLES = [
  {
    id: 'svj', prebuilt: true, identity: 'Lamborghini Aventador SVJ (2019), green', source: 'lambo-svj.glb',
    file: '../car.glb', far: '../car-far.glb',
    paint: ['tire_pirelli_pzerocorsa_d.003_9_31', 'Material.010', 'Material.001', 'Material.012', 'Material.016'],
    head: ['emc180_DASHBOARD.003_0_3', 'emc180_DASHBOARD.003_0_4', 'emc180_DASHBOARD.003_0_2'],
    rim: ['tire_pirelli_pzerocorsa_d.003_9_3'], tail: [],
    eye: [0.37, 0.99, -0.06], hood: [0, 1.08, 0.55], bumper: [0, 0.48, 2.45],
    notes: 'Original game car (tools/model/process-car.mjs). The game adds its own LED tail-light blades.',
  },
  {
    id: 'svj-roadster', src: 'lamborghini_SVJ_roadster_2019_yellow.glb', wheelbase: 2.7, forward: '+z',
    paint: ['carpaint'], rim: ['RIM22', 'RIMS'], eye: [0.385, 0.962, -0.1],
    // rear clusters: 'Lights.002' is the Y-shaped LEDs ('Lights.001' is the dark housing behind them); 'vehiclelights' holds the headlamp internals and the side markers
    split: ['vehiclelights'], head: ['HEADLIGHT EMIS', 'vehiclelights#front'], tail: ['Lights.002', 'vehiclelights#rear'],
  },
  {
    id: 'aventador-ks', src: '2018__lamborghini_aventador_k.s_edition.glb', wheelbase: 2.7, forward: '-z',
    paint: ['body.4'], rim: ['wheels.2'], tyre: ['wheels.1'], eye: [0.4, 0.92, -0.08],
    // 'lights.0' is the lamp interior at both ends; 'glass' is the lamp cover, black and 61 % opaque in the source
    split: ['lights.0'], head: ['right_front_light', 'left_front_light', 'lights.0#front'], tail: ['left_rear_light', 'right_rear_light', 'lights.0#rear'],
    matFix: { glass: { opacity: 0.3 } },
  },
  {
    id: 'huracan-performante', src: '2018_lamborghini_huracan_performante.glb', wheelbase: 2.62, forward: '+z',
    paint: ['M_CarPaint_Max.004'], rim: ['M_Rim_Secondary_SetPFC_Max', 'M_Rim_Main_SetPFC_Max'],
    eye: [0.371, 0.93, -0.09], hood: [0, 1.14, 0.42], // mid-engined: the roof peak is behind the seats
    split: ['M_Light_Max'], head: ['M_Light_Max#front'], tail: ['M_LightGlass_Red_Low', 'M_Light_Max#rear'],
  },
  {
    id: 'urus-venatus', src: '2019_mansory_venatus_lamborghini_urus.glb', wheelbase: 3.003, forward: '+z',
    paint: ['carpaint'], rim: ['rimsphong1SG1', 'rimsphong3SG1'], eye: [0.395, 1.4, -0.27],
    // lamp interiors at both ends; their texture is too dark to glow through, so they get a plain emissive colour
    split: ['mansory_1phong18SG1'], head: ['mansory_1phong18SG1#front'], tail: ['red_glass', 'mansory_1phong18SG1#rear'],
    matFix: { 'mansory_1phong18SG1#front': { emissive: [0.25, 0.24, 0.22] }, 'mansory_1phong18SG1#rear': { emissive: [1, 0.05, 0.03] } },
  },
  {
    // The Sketchfab conversion of this model points every body material at a WHITE placeholder texture (the real
    // 8x8 colour swatches are in the file but unused), so the colours are restored here from the material names.
    id: 'fenomeno', src: 'lamborghini-fenomeno-2026/source/12 9 9999548.glb', wheelbase: 2.779, forward: '-z',
    identity: 'Lamborghini Fenomeno (2026), blue over exposed carbon', eye: [0.384, 0.971, -0.02],
    paint: ['vehicle_generic_smallspecmap [PRIMARY]', 'vehicle_generic_smallspecmap [PRIMARY].001'],
    rim: ['carpaint_rims', 'carpaint_rims_0', 'carpaint_rims_0.001', 'rims_1', 'rims_1.001'],
    tyre: ['front_tires.001', 'rear_tires.001', 'rear_tires_0.001'],
    glass: ['glass_1', 'CAR_GLASS_MEDIUM.002'],
    split: ['przemo_l', 'hltex1_diff'], head: ['przemo_l#front', 'hltex1_diff#front'], tail: ['przemo_l#rear', 'hltex1_diff#rear'],
    matFix: {
      'vehicle_generic_smallspecmap [PRIMARY]': { color: [0.006, 0.073, 0.57], metalness: 0.55, roughness: 0.3 },
      'vehicle_generic_smallspecmap [PRIMARY].001': { color: [0.006, 0.073, 0.57], metalness: 0.55, roughness: 0.3 },
      'vehicle_generic_smallspecmap [SECONDARY]': { color: [0.02, 0.02, 0.022], metalness: 0.3, roughness: 0.4 },
      'emc_carbon_d': { color: [0.022, 0.022, 0.025], metalness: 0.35, roughness: 0.38 },
      'przemo_grey97': { color: [0.12, 0.12, 0.12], roughness: 0.55 },
      'przemo_black53': { color: [0.036, 0.036, 0.036], roughness: 0.55 },
      'przemo_black00': { color: [K, K, K], roughness: 0.55 }, 'przemo_black00.001': { color: [K, K, K], roughness: 0.55 }, 'przemo_black00.002': { color: [K, K, K], roughness: 0.55 },
      'black': { color: [K, K, K] }, 'rs7_black1': { color: [K, K, K] }, 'dinghyblack.001': { color: [K, K, K] }, 'default': { color: [K, K, K] },
      'emc180 [INTERIOR TRIM]': { color: [0.018, 0.018, 0.02], roughness: 0.65 },
      'emc180 [SECONDARY]': { color: [0.03, 0.03, 0.032], roughness: 0.6 }, 'emc180': { color: [0.03, 0.03, 0.032], roughness: 0.6 },
      'red': { color: [0.45, 0.012, 0.012], roughness: 0.4 },
      'front_tires.001': { color: [0.012, 0.012, 0.012], roughness: 0.9 }, 'rear_tires.001': { color: [0.012, 0.012, 0.012], roughness: 0.9 }, 'rear_tires_0.001': { color: [0.012, 0.012, 0.012], roughness: 0.9 },
      'przemo_l': { color: [0.03, 0.03, 0.03] }, 'przemo_l.001': { color: [0.03, 0.03, 0.03] }, 'hltex1_diff': { color: [0.03, 0.03, 0.03] },
      'dash': { color: [0, 0, 0] }, 'dash2': { color: [0, 0, 0] },
      'script_rt_dials_race': { color: [0.01, 0.01, 0.01], emissive: [0.3, 0.3, 0.3] }, 'script_rt_dials_race.001': { color: [0.01, 0.01, 0.01], emissive: [0.3, 0.3, 0.3] },
      'glass_1': { color: [0.02, 0.02, 0.025], opacity: 0.45, roughness: 0.05 },
      'glass_light': { color: [0.7, 0.7, 0.7], opacity: 0.18, roughness: 0.05 },
      'CAR_GLASS_MEDIUM.002': { color: [0.02, 0.02, 0.025], alphaMode: 'BLEND', opacity: 0.5, metalness: 0, roughness: 0.05 },
      'CAR_GLASS_MEDIUM.003': { color: [0.55, 0.55, 0.57], metalness: 1, roughness: 0.05 }, 'CAR_GLASS_WEAK.001': { color: [0.55, 0.55, 0.57], metalness: 1, roughness: 0.05 },
    },
  },
  { id: 'mclaren-p1', src: 'mclaren_p1__www.vecarz.com.glb', wheelbase: 2.67, forward: '+z', eye: [0.37, 0.97, -0.02], paint: ['Carpaint'], rim: ['material'], tyre: ['Tyre'], head: ['Headlights'], tail: ['Taillights'] },
  {
    id: 'mclaren-p1-gtr', src: '2015_mclaren_p1_gtr.glb', wheelbase: 2.67, forward: '+z',
    // tyres are two thin sidewall rings with no welded tread, so the round-component detector misses the rear pair:
    // centres and sizes measured from the sidewall rings (source units, model is 1:100)
    wheelsSrc: [
      { id: 'fl', x: 0.0083525, y: 0.003147, z: 0.0134, r: 0.0031875, w: 0.003189 }, { id: 'fr', x: -0.0083525, y: 0.003147, z: 0.0134, r: 0.0031875, w: 0.003189 },
      { id: 'rl', x: 0.0081915, y: 0.003367, z: -0.01335, r: 0.003366, w: 0.003507 }, { id: 'rr', x: -0.0081915, y: 0.003367, z: -0.01335, r: 0.003366, w: 0.003507 },
    ],
    paint: [P1GTR + 'PaintB_Material'], eye: [0.375, 0.949, 0.05],
    rimSplit: [P1GTR + '_Wheel1A_3D_3DWheel1A_Material'], rim: [P1GTR + '_Wheel1A_3D_3DWheel1A_Material#rim'],
    split: [P1GTR + 'LightA_Material'], head: [P1GTR + 'LightA_Material#front'], tail: ['RED_GLASS', P1GTR + 'LightA_Material#rear'],
  },
  {
    id: 'mclaren-570s', src: '2016_mclaren_570s_coupe.glb', wheelbase: 2.67, forward: '+z',
    paint: ['fullM_CarPaint_Max1'], rim: ['fullM_Rim_Secondary_Max1', 'fullM_Rim_Main_Max1'], eye: [0.373, 0.95, 0],
    split: ['fullM_Light_Max_002'], head: ['fullM_Light_Max_002#front'], tail: ['fullM_LightGlass_Red_Low1', 'fullM_Light_Max_002#rear'],
  },
  {
    id: 'mclaren-w1', src: '2025_mclaren_w1.glb', wheelbase: 2.68, forward: '+z',
    paint: [W1 + 'Paint_Material1'], eye: [0.376, 0.95, 0.02],
    rimSplit: [W1 + '_Wheel1A_3D_3DWheel1A_Material1'], rim: [W1 + '_Wheel1A_3D_3DWheel1A_Material1#rim'],
    split: ['amiss_mps' + 'McLaren_W1_2025LightEmissiveA_Material1'], head: ['amiss_mpsMcLaren_W1_2025LightEmissiveA_Material1#front'], tail: ['red_glass', 'amiss_mpsMcLaren_W1_2025LightEmissiveA_Material1#rear'],
  },
  {
    id: 'agera-r', src: '2013_zephyrs_koenigsegg_agera_r_-_patrol.glb', wheelbase: 2.662, forward: '+z',
    identity: 'Koenigsegg Agera R (2013) police build, black with graffiti livery + light bars', eye: [0.384, 0.94, -0.06],
    paint: ['CarPaint'], rimSplit: ['Carbon'], rim: ['Carbon#rim'], tyre: ['tire'],
    split: ['Light_C'], head: ['Light_C#front'], tail: ['red_glass', 'Light_C#rear'],
  },
  {
    id: 'gtr-lb', src: '2017_lbworks_nissan_gt-r_r35_type_2.glb', wheelbase: 2.78, forward: '+z',
    paint: [GTR + 'PaintA_Material1', GTR + 'TexturedA_Material1'], eye: [0.39, 1.1, -0.3],
    rimSplit: [GTR + '_Wheel1A_3DWheel3A_Details_Material1'], rim: [GTR + '_Wheel1A_3DWheel3A_Details_Material1#rim'],
    split: [GTR + 'LightC_Material1'], head: [GTR + 'LightC_Material1#front'], tail: ['red_galass', GTR + 'LightC_Material1#rear'],
  },
  {
    id: 'corvette-zr1', src: '2019_chevrolet_corvette_zr1.glb', wheelbase: 2.71, forward: '+z', paint: ['CarPaint'], rim: ['Cphong17SG1'], eye: [0.37, 0.98, -0.5],
    split: ['Cphong7SG1'], head: ['Cphong7SG1#front'], tail: ['red_glass', 'Cphong7SG1#rear'], // lamp interiors at both ends + third brake light
    matFix: { 'Cphong7SG1#rear': { color: [0.55, 0.06, 0.05] } }, // chrome reflectors behind a nearly clear lens: tint them like a red lens
  },
  {
    id: 'hellcat', src: 'dodge-challenger-srt-hellcat/source/Dodge Challenger SRT Hellcat.glb', wheelbase: 2.946, forward: '+z',
    paint: ['carpaint'], rim: ['rims'], tyre: ['EXT_TYRES'], eye: [0.372, 1.14, -0.27], hood: [0, 1.28, 0.48],
    // 'headlight' = the halo rings (red on this build), 'tailight' = the LED racetrack dots, 'redglass' = their lens
    head: ['headlight'], tail: ['tailight', 'redglass'],
    matFix: { tailight: { color: [0.25, 0.01, 0.01] }, redglass: { opacity: 0.35 } },
  },
  {
    id: 'challenger-classic', src: 'dodge_challenger_-_muscle_car_-_low-poly.glb', wheelbase: 2.794, forward: '-z',
    identity: 'Dodge Challenger R/T (1970), green with black stripes, low-poly',
    paint: ['Body_Shd'], livery: true, rimSplit: ['Tyres_Shd'], rim: ['Tyres_Shd#rim'],
    eye: [0.35, 1.12, 0.6], // no interior and opaque windows: the "cockpit" camera sits just ahead of the windscreen
    // lamps exist only in the emissive map of the trim atlas: split it so the two ends can be lit separately
    split: ['Other_Shd'], head: ['Other_Shd#front'], tail: ['Other_Shd#rear'], matFix: { 'Other_Shd#rear': { emissive: [1, 0.1, 0.05] } },
  },
  {
    id: 'gt3rs', src: 'Porsche_GT3RS.glb', wheelbase: 2.457, forward: '+z',
    paint: ['CarPaint_flake'], rim: ['RIM_chrome'], tyre: ['EXT_Tyre'],
    eye: [0.362, 1.06, -0.3],
    split: ['Headlight_led', 'EXT_EMISSIVE_STRIP'], head: ['Headlight_led#front', 'EXT_HL_DRL', 'frontlight', 'EXT_EMISSIVE_STRIP#front'],
    tail: ['EXT_GLASS_RED', 'Tailght_EMISSIVE', 'EXT_TL_THIRD_BRAKE', 'Headlight_led#rear', 'EXT_EMISSIVE_STRIP#rear'],
    matFix: { 'Headlight_led#rear': { color: [0.5, 0.02, 0.02], emissive: [1, 0.04, 0.02] } },
  },
  {
    id: '911-gt3r', src: '2023_porsche_911_gt3_r_rennsport.glb', wheelbase: 2.507, forward: '+z',
    paint: [P911 + 'PaintA_Material1'], eye: [0.379, 1.005, -0.245],
    rimSplit: [P911 + '_Wheel1A_3D_3DWheel1A_Material1'], rim: [P911 + '_Wheel1A_3D_3DWheel1A_Material1#rim'],
    split: [P911 + 'LightA_Material1'], head: [P911 + 'LightA_Material1#front'], tail: ['red_glass', P911 + 'LightA_Material1#rear'],
  },
  {
    id: 'bmw-m4', src: 'BMW_M4.glb', wheelbase: 2.857, forward: '+z',
    paint: ['bBMW_M4CompetitionG82TNR0_2021PaintTNR_Material_004'], rim: ['EXT_RIM.001'], tyre: ['EXT_tyre.001'],
    eye: [0.4, 1.14, -0.3],
    head: ['Lightfr', 'EXT_HL_DRL_FRONT_NM', 'EXT_HL_BULB_GLASS', 'EXT_HL_DRL_GLASS_LESS_TRANSPARENT'], tail: ['EXT_TL_EMISSIVE_AO', 'EXT_tl_emissives2', 'red_glass'],
    matFix: { EXT_TL_GLASS: { opacity: 0.22 }, red_glass: { color: [0.4, 0, 0], opacity: 0.3 } }, // tail lamps sit behind three dark lens layers
  },
  {
    id: 'amg-gt3', src: 'mercedes-benz_amg_gt3.glb', wheelbase: 2.63, forward: '+z',
    paint: [AMG + 'Paint_Material1'], eye: [0.39, 1.014, -0.636],
    rimSplit: [AMG + '_Wheel1A_3D_3DWheel1A_Material1'], rim: [AMG + '_Wheel1A_3D_3DWheel1A_Material1#rim'],
    split: [AMG + 'LightA_Material1'], head: [AMG + 'LightA_Material1#front'], tail: ['red_glaaass', AMG + 'LightA_Material1#rear'],
  },
  {
    id: 'audi-r26', src: '2026-audi-r26/source/f1_2026_r26.glb', wheelbase: 3.4, forward: '+z', f1: true, livery: true, eye: [0, 0.97, 0.0], hood: [0, 1.27, -0.25],
    identity: 'Audi R26 Formula 1 car (2026), silver/black/orange livery, driver in cockpit',
    paint: ['sauber_paint.007'], rim: ['sauber_wheel_hub.007'], tail: ['rear_light_2.015'],
  },
  {
    id: 'dacia', src: 'dacia_car.glb', wheelbase: 2.441, forward: '+x', identity: 'Dacia 1300 saloon (1969-79, Renault 12 based), red', eye: [0.35, 1.2, -0.15], livery: true,
    paint: [], rimSplit: ['Body'], rim: ['Body#rim'],
    head: ['Lights_front', 'Lights_front_high'], tail: ['TailLights', 'Fog_light'],
    notes: 'single texture atlas: paint is baked into "Body", so it cannot be recoloured',
  },
  {
    id: 'rickshaw', src: 'stylized_vehicle_autorickshaw.glb', wheelbase: 1.35, forward: '+z', trike: true,
    identity: 'Stylised auto rickshaw (three-wheeler)', paint: [], rim: [], eye: [0, 1.32, -0.11],
    // one material for everything, lamps only in its emissive map: split so the rear lamps can act as brake lights
    split: ['Rickshaw'], head: ['Rickshaw#front'], tail: ['Rickshaw#rear'], matFix: { 'Rickshaw#rear': { emissive: [1, 0.08, 0.04] } },
    notes: 'stylised proportions: scaled by height (about 1.8 m), not by a real wheelbase',
  },
  {
    id: 'zonda-cinque', src: '2009_pagani_zonda_cinque.glb', wheelbase: 2.73, forward: '+z',
    identity: 'Pagani Zonda Cinque (2009), white over exposed carbon with a red stripe', eye: [0.37, 0.96, 0.1],
    paint: ['MAT_Zonda_Cinque_Coupe_Metallic_Orange'],
    rimSplit: [ZONDA + '_Wheel1A_3D_3DWheel1B_Material'], rim: [ZONDA + '_Wheel1A_3D_3DWheel1B_Material#rim'],
    split: ['MAT_Lights'], head: ['MAT_Lights#front'], tail: ['MAT_Lights#rear'],
  },
  {
    id: 'huayra', src: '2014_pagani_huayra.glb', wheelbase: 2.795, forward: '+z', eye: [0.379, 0.975, 0.08],
    paint: [HUAYRA + 'Paint_Material1'],
    rimSplit: [HUAYRA + '_Wheel1D_3D_3DWheel1D_Material1'], rim: [HUAYRA + '_Wheel1D_3D_3DWheel1D_Material1#rim'],
    split: [HUAYRA + 'LightA_Material1'], head: [HUAYRA + 'LightA_Material1#front'], tail: ['red_glass', HUAYRA + 'LightA_Material1#rear'],
    // the interior's dash-glyph glow map (x3.7) lands on the headrests as two red dots: leave it out
    matFix: { [HUAYRA_INT]: { emissive: [0, 0, 0], noEmissiveMap: true } },
  },
  {
    id: 'chiron-ss', src: '2021_bugatti_chiron_super_sport_300.glb', wheelbase: 2.711, forward: '+z',
    identity: 'Bugatti Chiron Super Sport 300+ (2019-21), exposed black carbon with orange stripes', eye: [0.39, 0.98, 0],
    // the body is exposed carbon ('Carbon1'): it is paint too, so Custom paint colours the whole car and not just the stripes
    paint: [CHIRON + 'Paint_Material1', CHIRON + 'Carbon1_Material1'],
    rimSplit: [CHIRON + '_Wheel1A_3D_3DWheel1A_Material1'], rim: [CHIRON + '_Wheel1A_3D_3DWheel1A_Material1#rim'],
    split: [CHIRON + 'LightA_Material1'], head: [CHIRON + 'LightA_Material1#front'], tail: ['RED_GLASS', CHIRON + 'LightA_Material1#rear'],
  },
  {
    id: 'bolide', src: '2025_bugatti_bolide.glb', wheelbase: 2.75, forward: '+z', eye: [0.38, 0.84, 0.05],
    // one texture atlas ('main1') holds the whole blue-and-carbon livery: Custom paint colours all of it
    paint: ['main1'], rimSplit: ['misc1'], rim: ['misc1#rim'],
    split: ['emis'], head: ['emis#front'], tail: ['emis#rear'],
  },
  {
    id: 'sf90', src: '2020_ferrari_sf90_stradale.glb', wheelbase: 2.65, forward: '+z', eye: [0.38, 0.965, 0.04],
    paint: ['modelMAT_Carpaint_ROSSO_CORSA1'], rim: ['fer1Ferrari_SF90Stradale_2020_Wheel1A_3D_3DWheel2A_Material1'],
    split: ['modelMAT_Lights1'], head: ['modelMAT_Lights1#front'], tail: ['red_glass', 'modelMAT_Lights1#rear'],
    // the lamp glow map is dim (peak ~0.4, meant for x10): the head lamps glow from the light atlas itself instead
    matFix: { 'modelMAT_Lights1#front': { emissive: [0, 0, 0], noEmissiveMap: true } },
  },
  {
    id: 'lykan', src: '2015_w_motors_lykan_hypersport.glb', wheelbase: 2.63, forward: '+z', eye: [0.355, 0.98, -0.08],
    paint: [LYKAN + 'Paint_Material'], rim: ['material'], tyre: ['tire'],
    split: [LYKAN + 'LightA_Material'], head: [LYKAN + 'LightA_Material#front'], tail: [LYKAN + 'LightA_Material#rear'],
  },
  {
    id: 'lykan-halloween', src: 'w_motors_lykan_hypersport_halloween_edition.glb', wheelbase: 2.63, forward: '+z',
    identity: 'W Motors Lykan HyperSport, Halloween edition (Asphalt 8 game model), white widebody', eye: [0.38, 1.0, -0.2],
    // 'Material.009' (lamp glows) also holds two long headlight beam cards that stick 1.2 m out of the nose
    // + four crossed beam cards from the headlamps reaching 0.6 m past the nose (centroids at x ±0.56, y 0.63, z 2.42)
    dropBoxes: [[[-1.5, -0.5, 2.5], [1.5, 2, 4.5]], [[0.5, 0.58, 2.35], [0.65, 0.69, 2.48]], [[-0.65, 0.58, 2.35], [-0.5, 0.69, 2.48]]],
    paint: ['Material.001'], rimSplit: ['Material.005'], rim: ['Material.005#rim'], tyre: ['Material.010'],
    split: ['Material.009'], head: ['Material.009#front'], tail: ['Material.009#rear'],
  },
  {
    id: 'viper-acr', src: '2016_dodge_viper_acr.glb', wheelbase: 2.51, forward: '+z', eye: [0.366, 1.0, -0.3],
    paint: ['CarPaint_AO_1'], rim: ['rims_AO'], tyre: ['tire'],
    split: ['glass_light'], head: ['glass_light#front'], tail: ['emiss', 'glass_light#rear'],
    // the head reflectors sit in the car's general atlas: the clear lens over them glows evenly instead of its dark window texture
    matFix: { 'glass_light#front': { noMap: true, color: [0.04, 0.04, 0.04], opacity: 0.45 } },
  },
  {
    id: 'bmw-m8', src: 'bmw_m8_competition_widebody.glb', wheelbase: 2.827, forward: '-z', eye: [0.409, 1.08, -0.35],
    identity: 'BMW M8 Competition coupe (2020), widebody tuner build, grey with F7THY livery',
    paint: [M8 + 'Paint_Material'], rim: ['rim.001'], tyre: ['tire.001'],
    split: [M8 + 'LightA_Material'], head: ['whitelight', M8 + 'LightA_Material#front'], tail: ['redlight', M8 + 'LightA_Material#rear'],
  },
  {
    id: 'supra-adro', src: '2025_toyota_gr_supra_adro_widebody_kit.glb', wheelbase: 2.47, forward: '+z', eye: [0.411, 1.04, -0.45],
    identity: 'Toyota GR Supra (2025) with the ADRO widebody kit, green',
    paint: [ADRO + 'PaintTNR_Material1'], rim: ['rimMI_ChangeA_Rim_20000908'], tyre: ['rims_TNRRims_142A18WaTireBlur_Material1'],
    split: [ADRO + 'LightD_Material1'], head: [ADRO + 'LightD_Material1#front'], tail: ['red_glass', ADRO + 'LightD_Material1#rear'],
    // the interior's dash-glyph glow map (x6.8) lights the roll cage and seats red: leave it out
    matFix: { 'SupraToyota_GRSupraV2TNR0_2021InteriorA_Material1': { emissive: [0, 0, 0], noEmissiveMap: true } },
  },
  {
    id: 'ferrari-sf26', src: '2026_ferrari_sf-26.glb', wheelbase: 3.4, forward: '+z', f1: true, livery: true, eye: [0, 0.9, 0.15],
    identity: 'Ferrari SF-26 Formula 1 car (2026), red/white livery, driver in cockpit',
    paint: ['sf25_paints'], rim: ['sf25_wheel_hub'], tyre: ['tyre_tread', 'tyre_sides'], tail: ['rear_light.001'],
  },
];
