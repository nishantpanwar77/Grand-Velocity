# Grand Velocity

**Play it in your browser: [grand-velocity.web.app](https://grand-velocity.web.app/)**

A browser driving game on four 24 km roads: the Alpine pass Passo Sera, the desert highway Mesa Seca, the winter road Col Blanc and the green hill road Colline Verdi. It is rendered in WebGL 2 with three.js and played in landscape. It runs at 60 fps on a laptop RTX 3050 Ti at 1280×720.

The world, renderer, physics, synthesized audio and the three Strada cars come from
[**Strada**](https://github.com/Leonxlnx/Strada) by Leonxlnx and the Strada contributors, used under the MIT licence (see `LICENSE`).
Grand Velocity adds the following on top:

![Lago di Sera](public/media/Grand%20Velocity%20-%20Lago%20di%20Sera%20-%201797601104166.png)
![Bosco Verde](public/media/Grand%20Velocity%20-%20Bosco%20Verde%20-%201797602004711.png)
![San Luca](public/media/Grand%20Velocity%20-%20San%20Luca%20-%201797602172894.png)
![Lago di Sera](public/media/Grand%20Velocity%20-%20Lago%20di%20Sera%20-%201797602310575.png)
![Lago di Sera](public/media/Grand%20Velocity%20-%20Lago%20di%20Sera%20-%201797609055794.png)
![Lago di Sera](public/media/Grand%20Velocity%20-%20Lago%20di%20Sera%20-%201797609441868.png)
![Lago di Sera](public/media/Grand%20Velocity%20-%20Lac%20Bleu%20-%201797674067903.png)

- **Four-lane roads.** All four maps have two lanes each way, with a double solid centre line, broken lane lines and solid edge lines. Traffic cruises in both lanes, and the guardrails, tunnels, bridges, finish gantries and roadside scenery moved out with the road. The code is in `src/route.js` (`WIDEN`, `lateral`, `lanePoint`), `src/surface.js` and `src/traffic.js`.
- **Three more maps.** Mesa Seca, a desert highway with cacti, sand houses, mesas and windmills. Col Blanc, a snowy mountain road with snow-laden forest, Christmas trees, frozen lakes, castles, cabins and igloos. Colline Verdi, a winding road over rolling green hills with wooded hilltops, lakes beside the road and four glTF tree models. See [Maps](#maps) below.
- **46 more vehicles (41 cars and 5 motorcycles),** listed under [Cars](#cars) below. These are the glTF models from `vehicles/`, served from `public/models/cars/`, and you pick them in Pause → Change car. Each one is drawn with Strada's own lighting: shadow-mapped sun, sky bounce, the reflection probe and haze. Each also drives on its own power, weight, gearing, grip and drivetrain. The details are in `src/garage.js`, `src/glb-car.js` and `src/garage-cars.js`.
- **Motorcycles.** The five bikes are quick and planted. They dart across a lane in about 0.6 s, lean up to 43° the moment you steer, and their tyres never slide: not in the rain, under full braking or in Drift mode. Space works the rear brake. The bars and front wheel steer, both wheels spin, and the nitro flames come from each bike's own silencers. They are ridden by Deadpool, from `vehicles/deadpool_movie_model.glb`, leaning forward to the bars: tucked low on the sport bikes and more upright on the naked ones. The driver camera looks out from his eyes, and the hood camera looks over the bars and dash. The code is in `src/bike.js` (handling), `src/lean.js`, `src/rider.js` and `src/glb-car.js`.
- **Recorded engine sounds.** These are V12, V10, twin-turbo V8, flat-six and supercharged V8 packs in `public/audio/engines/`. The AMG GT3, the classic Challenger and both Corvette Stingrays borrow the supercharged V8 pack, and the M4, GT-R and GR Supra borrow the flat-six. The Bugatti W16s use the twin-turbo V8 pack, pitched down. The two formula cars (Audi R26 and Ferrari SF-26), the Dacia 1300 and the rickshaw use Strada's synthesized engine. The motorcycles have a synthesized voice of their own, a high-revving inline-four or, for the Streetfighter, a V4, with a deep bass under it. The code is in `src/engine-packs.js` and, for the bikes, `src/sonic-power.js`.
- **Easy drifting, for every car.** From about 50 km/h up to top speed, hold a direction and tap Space: the tail steps out, and the car holds the slide for as long as you steer. Steer the other way to swing it over, let go to straighten up. The front wheels countersteer by themselves, the car follows the road and keeps most of its speed, and the rear tyres leave smoke and black lines. A bend that is far too tight for the speed still carries you wide.
- **Drift mode.** Press **G**, or pick Settings → Handling → Drift. Steering alone now starts a slide, even when pulling away, and slides score points. Points chain while you keep sliding, and the multiplier grows up to ×5. A chain is banked once you straighten up, and contact loses it. The code for both is in `src/powerslide.js`, `src/chassis.js` and `src/drift.js`.
- **Nitro.** Hold Shift or ↑ for a boost of extra power and top speed, with blue flames from each car's own exhaust tips. The N₂O bar above the speedometer drains as you use it and refills while you drive, faster while a car slides. On a touch screen, hold the NOS button; it opens the throttle as well. The code is in `src/chassis.js`, `src/nitro-flame.js` and `src/touch.js`.
- **Steady graphics.** The Graphics setting holds while you drive, so the picture no longer drops in quality when you accelerate. Settings → Adaptive resolution (off by default) lowers the resolution only when the frame rate falls. A stopped car no longer makes the picture shake: the anti-aliasing always resolves its jittered samples on a fixed grid while you drive (`src/optics.js`, `src/renderer.js`).
- **Landscape lock.** A portrait view shows a rotate prompt and pauses the drive. On phones the first tap goes fullscreen and locks landscape, and the fullscreen button in the top-right quick bar turns fullscreen on and off. The code is in `src/landscape-lock.js` and `src/hud.js`.
- **Car options.** Customise offers factory colours or custom paint (plus twin stripes on the SVJ), a gloss, satin or pearl finish, and factory, silver, bronze or graphite wheels.

## Cars

Strada's own three cars, the Corsa 6S, Falco R and Strale 82, open the garage. Grand Velocity adds these 46, 41 cars followed by 5 motorcycles:

| # | Make | Car | Year | Engine | Power (hp) | Top speed (km/h) | Class |
|---:|---|---|---|---|---:|---:|---|
| 1 | Lamborghini | Aventador SVJ | 2019 | 6.5 L V12, naturally aspirated | 770 | 350 | Supercar |
| 2 | Lamborghini | SVJ Mansory | 2023 | 6.5 L V12, twin-turbo | 920 | 360 | Supercar |
| 3 | Lamborghini | SVJ 63 Corsa | 2020 | 6.5 L V12, track tune | 800 | 330 | Supercar |
| 4 | Lamborghini | Aventador SVJ Roadster | 2019 | 6.5 L V12, naturally aspirated | 770 | 350 | Supercar |
| 5 | Lamborghini | Aventador S K.S Edition | 2018 | 6.5 L V12, naturally aspirated | 740 | 350 | Supercar |
| 6 | Lamborghini | Huracán Performante | 2018 | 5.2 L V10, naturally aspirated | 640 | 325 | Supercar |
| 7 | Mansory · Lamborghini | Urus Venatus | 2019 | 4.0 L V8, twin-turbo | 810 | 320 | Super SUV |
| 8 | Lamborghini | Fenomeno | 2026 | 6.5 L V12, hybrid | 1,080 | 350 | Hypercar |
| 9 | McLaren | P1 | 2013 | 3.8 L V8, twin-turbo hybrid | 916 | 350 | Hypercar |
| 10 | McLaren | P1 GTR | 2015 | 3.8 L V8, twin-turbo hybrid, track | 986 | 350 | Track |
| 11 | McLaren | 570S Coupé | 2016 | 3.8 L V8, twin-turbo | 570 | 328 | Supercar |
| 12 | McLaren | W1 | 2025 | 4.0 L V8, twin-turbo hybrid | 1,275 | 350 | Hypercar |
| 13 | Koenigsegg | Agera R | 2013 | 5.0 L V8, twin-turbo | 1,140 | 410 | Hypercar |
| 14 | Porsche | 911 GT3 RS | 2023 | 4.0 L flat-six, naturally aspirated | 518 | 296 | Track |
| 15 | Porsche | 911 GT3 R Rennsport | 2023 | 4.2 L flat-six, race | 620 | 295 | Race |
| 16 | Mercedes-AMG | AMG GT3 | 2016 | 6.2 L V8, race | 550 | 290 | Race |
| 17 | BMW | M4 Competition | 2021 | 3.0 L inline-six, twin-turbo | 503 | 290 | Sports |
| 18 | Nissan | GT-R LB Works | 2017 | 3.8 L V6, twin-turbo | 600 | 315 | Tuner |
| 19 | Chevrolet | Corvette ZR1 | 2019 | 6.2 L V8, supercharged | 755 | 341 | Muscle |
| 20 | Dodge | Challenger SRT Hellcat | 2015 | 6.2 L V8, supercharged | 717 | 320 | Muscle |
| 21 | Dodge | Challenger | 1970 | 7.0 L V8, carburetted | 425 | 235 | Classic |
| 22 | Audi F1 | R26 | 2026 | 1.6 L V6, turbo hybrid | 1,000 | 345 | Formula |
| 23 | Dacia | 1300 | 1975 | 1.3 L inline-four, carburetted | 54 | 144 | Classic |
| 24 | Tuk-tuk | Auto-rickshaw | 2020 | 200 cc single, tuned | 13 | 80 | Novelty |
| 25 | Pagani | Zonda Cinque | 2009 | 7.3 L V12, naturally aspirated | 669 | 350 | Hypercar |
| 26 | Pagani | Huayra | 2014 | 6.0 L V12, twin-turbo | 720 | 370 | Hypercar |
| 27 | Bugatti | Chiron Super Sport 300+ | 2021 | 8.0 L W16, quad-turbo | 1,578 | 440 | Hypercar |
| 28 | Bugatti | Bolide | 2025 | 8.0 L W16, quad-turbo, track | 1,578 | 380 | Track |
| 29 | Ferrari | SF90 Stradale | 2020 | 4.0 L V8, twin-turbo plug-in hybrid | 986 | 340 | Hypercar |
| 30 | W Motors | Lykan HyperSport | 2015 | 3.7 L flat-six, twin-turbo | 769 | 385 | Hypercar |
| 31 | W Motors | Lykan HyperSport Halloween | 2015 | 3.7 L flat-six, twin-turbo, widebody | 769 | 380 | Hypercar |
| 32 | Dodge | Viper ACR | 2016 | 8.4 L V10, naturally aspirated | 645 | 285 | Track |
| 33 | BMW | M8 Competition Widebody | 2020 | 4.4 L V8, twin-turbo | 617 | 305 | Tuner |
| 34 | Toyota | GR Supra ADRO Widebody | 2025 | 3.0 L inline-six, turbo | 382 | 250 | Tuner |
| 35 | Ferrari | SF-26 | 2026 | 1.6 L V6, turbo hybrid | 1,000 | 350 | Formula |
| 36 | Chevrolet | Corvette Stingray | 2014 | 6.2 L V8, naturally aspirated | 460 | 290 | Sports |
| 37 | Chevrolet | Harlow's Corvette Stingray | 2020 | 6.2 L V8, tuned, widebody | 620 | 325 | Tuner |
| 38 | Aston Martin | Vantage GTE | 2020 | 4.0 L V8, twin-turbo, race | 535 | 300 | Race |
| 39 | BMW | M8 GTE | 2018 | 4.0 L V8, twin-turbo, race | 550 | 300 | Race |
| 40 | Bugatti | Chiron Super Sport Yellow | 2022 | 8.0 L W16, quad-turbo | 1,578 | 320 | Hypercar |
| 41 | Shelby · Ford | Mustang Super Snake (Tekken 8 livery) | 2026 | 5.0 L V8, supercharged | 830 | 290 | Muscle |
| 42 | MV Agusta | Brutale 1000 Serie Oro | 2019 | 998 cc inline-four | 208 | 300 | Naked |
| 43 | Ducati | Streetfighter V4 S | 2024 | 1,103 cc V4 | 208 | 290 | Naked |
| 44 | Kawasaki | Ninja ZX-6R | 2024 | 636 cc inline-four | 129 | 260 | Supersport |
| 45 | BMW | S 1000 RR | 2023 | 999 cc inline-four, ShiftCam | 207 | 303 | Superbike |
| 46 | Honda | CBR650R | 2024 | 649 cc inline-four | 94 | 230 | Sport |

The first three share one SVJ model in different builds. Numbers 42 to 46 are the motorcycles, ridden by Deadpool. The figures are the in-game tune from `src/garage-cars.js`.

## Maps

Switch maps in Pause → Change map. The game reloads, then starts on the chosen road, and it remembers your choice for the next visit. You can also open the game with `?map=sera`, `?map=desert`, `?map=winter` or `?map=hills` in the address bar.

| Map | Road | What you see |
|---|---|---|
| **Passo Sera** | 24 km four-lane Alpine pass | Strada's world: lake, forests, villages, tunnels, bridges, snowy peaks |
| **Mesa Seca** | 24 km four-lane desert highway | Sand dunes, cacti, adobe sand houses, red mesas, windmills, a dry sky |
| **Col Blanc** | 24 km four-lane winter mountain road | Snow-laden firs, birches, oaks and maples, Christmas trees, frozen lakes, snowy hills and mountains, ice and stone castles, cabins, snow and ice igloos, snowmen, snowfall |
| **Colline Verdi** | 24 km four-lane hill road | Rolling green fields, wooded hilltops, 31 lakes, lindens, big old trees, banyans and anime trees, wildflowers along the verge |

**Mesa Seca in detail.** The road runs from Puerta del Sol to Pozo Viejo in six sections. It has long straights, sweeping bends, a few tight S-bends and gentle grades.

- **Cacti** line the roadside and carry on to the horizon:
  - saguaros (from young armless stems to big four-armed ones)
  - organ pipes, barrel cactus, prickly pear with red fruit
  - desert scrub and boulders

  Far plants use simpler models, so the desert stays full without slowing the game.
- **Sand houses** come in six adobe designs: flat roofs with parapets, beams, painted window trim, ladders, shaded porches, clay pots, chimneys, a second storey on some, and a water tank on one. They sit in seven hamlets (Rancho Alegre, Casas del Pozo, Los Adobes, Adobe row, San Isidro, Agua Dulce, La Posada), with farmsteads scattered along the rest of the road. Each faces the road on a levelled yard. You can see them on the minimap.
- **Placement is random but fixed.** Every 80 m piece of road scatters its own cacti, rocks and houses from a fixed seed. So the road looks random, but every drive is the same, and houses never land on the road or inside each other.
- Each hamlet has a windmill with a turning fan. Red mesas, buttes and rock spires stand on both horizons.
- The default weather (Changing) stays dry on Mesa Seca. Picking Rain or After rain in the settings still wets the road.

**Col Blanc in detail.** The road runs from Les Sapins to the finish at Lac Polaire in six sections: Les Sapins, Lac Bleu, Saint Nicolas, Pic Blanc, Combe des Ours and Lac des Etoiles. It winds more than the desert road. It climbs from about 50 m to 220 m at Pic Blanc, then drops into the igloo hollow and down to the lakes.

- **Trees** are the same realistic models as Passo Sera's forest: mostly firs, with birches, oaks, maples and cypresses on the valley floor. Heavy snow loads the top of every branch and crown and is plastered up the windward side of the trunks. Dark needles still show underneath. Snowy shrubs and boulders line the verge.

  The woods alternate with open snowfields. Every few hundred metres a glade clears one side of the road, and now and then both sides, so the snowy hills and peaks show. About 45% of the road has an open side. The trees thin out high on the mountain walls, which turn to bare rock. Far trees are flat tree-line sprites that carry the same snow.
- **Christmas trees** are snowy firs with baubles, a spiral of twinkling lights and a glowing star. Every hamlet has a big one, there is a pair at the start and at the finish, and more stand beside the road at random (92 in all).
- **Lakes.** 22 frozen lakes sit beside the road and farther out, up to about 260 m away. They have clear blue ice with cracks and snow drifts; the bigger ones keep dark open water that reflects the sky and the mountains. Each lake sits in its own hollow and shows on the minimap.
- **Snowy mountains.** Mountain walls rise on both sides and open into wide valleys. Snow-covered ranges fill the skyline, and a snowfield with dark woods and frozen lakes runs to the horizon.
- **Houses** are snow-roofed cabins in six designs: a log cabin, an A-frame chalet with a glass front, a two-storey chalet with a balcony, a red Nordic cottage, a small sauna hut and a barn. They have lit windows, chimneys, woodpiles, snow banked against the walls and, on some, coloured lights along the eaves. They stand in seven hamlets (Chalets du Lac, Hameau des Pins, Saint Nicolas, Les Granges, Refuge du Pic, Les Etoiles, Bout du Monde), and single cabins or small groups of two or three stand between them (170 homes in all). Snowmen stand in some front yards.
- **Igloos** are built from snow blocks or from clear blue ice, with an entrance tunnel turned toward the road; some have a lantern glowing in the doorway, and the ice ones glow from inside. There is a camp of them in Combe des Ours (Camp des Igloos), a ring of ice igloos at the foot of each ice castle, and small groups out on the snowfields along the road (90 igloos, 35 of them ice).
- **Castles.** Four castles stand off the road in open meadows, so you see them on the approach:

  | Castle | Where | Built of |
  |---|---|---|
  | Chateau de Glace | Lac Bleu, left | Ice: blue-white towers with spires and flags, lit from inside |
  | Chateau des Neiges | Saint Nicolas, right | Stone: snow on the battlements and roofs, warm lit windows |
  | Fort de Givre | Combe des Ours, right | Ice: a smaller fort |
  | Palais des Etoiles | Lac des Etoiles, left | Ice: the great palace above the starlit lakes |

  Each has curtain walls with battlements, a gate between towers, corner towers, a keep and a tall central tower. Their names are in the scenic-start list.
- **Placement is random but fixed,** as on Mesa Seca. Trees, bushes, rocks and the roadside Christmas trees are scattered per 80 m of road from a fixed seed. Cabins, igloos, castles and lakes never overlap each other or the road.
- **Weather.** The default (Changing) gives bright, cold spells between three snow showers, and slush keeps the road damp. Rain in the settings becomes heavy snow. Snowflakes drift and sway, and stretch into streaks at speed.
- The road has kerbs on both sides, ploughed snow banks and orange-and-white snow poles all the way.

**Colline Verdi in detail.** The road runs from Prati Alti to the finish at Riva Verde in six sections: Prati Alti, Riva Smeraldo, Bosco del Colle, Le Onde, Cima Verde and Valle Serena. It winds over the crests in S-bends (tightest radius about 113 m) and climbs from about 78 m to 236 m at the Cima Verde hill station, then rolls down through the valley of lakes.

- **Rolling fields.** Green hills roll away on both sides, with mown stripes, tractor tramlines, tall grass and wildflowers along the verge. Green ranges with wooded crowns fill the skyline.
- **Hilltop woods.** Strada's forest (firs, cypresses, birches, oaks and maples) gathers on the hilltops and high slopes, with dark firs on the summits. The fields near the road stay open, so the hills show.
- **Tree models.** The four glTF trees in `objects/` stand nearest the road: lindens in hedgerows and copses, lone lindens and big old autumn trees out in the fields, the odd banyan as a landmark, and anime trees along the lake shores (about 1,100 in all). They sway in the wind, light shows through their leaves, and their leaves cast shadows. `tools/model/process-tree.mjs` turns them into the light models in `public/models/trees/` (base on the ground, a set height, fewer bark triangles, WebP textures). Run it with `node tools/model/process-tree.mjs` after changing a model in `objects/`.
- **Lakes.** 31 lakes lie in the hollows between the fields, 27 of them right beside the road and the rest up to about 230 m out. They reflect the sky and the hills, ripple in the wind and catch the sun. Each shows on the minimap, and the scenic-start list has a lake for each section.
- **Weather.** The default (Changing) is a bright summer day with one shower over Le Onde; the road dries out again after it.
- There are no buildings, tunnels or guardrails on this map: just the road, the fields, the woods and the water.

Best times and time-trial ghosts are kept separately for each map. Private drives (two-player) are Passo Sera only. The pace-car ghost runs on Passo Sera only.

The desert code is in `src/map.js` (map choice), `src/desert.js` (the plants, houses, mesas, windmills and their shader) and `src/desert-sites.js` (hamlets and house plots). `src/route.js` holds the desert road and terrain. `tests/desert.test.js` checks the road, the terrain and the house plots.

The winter code is in `src/winter.js` (Christmas decorations, cabins, igloos, castles, snowmen, lakes and their shaders), `src/winter-sites.js` (hamlets, cabin plots, igloo camps and castles), `src/winter-grove.js` (the forest, glades, rocks and shrubs, in the records Strada's forest uses) and `src/winter-trees.js` (where the Christmas trees stand). The snow on the trees is in `src/vegetation.js`. `src/route.js` holds the winter road, the terrain and the lakes. `src/scenery-kit.js` holds the mesh builders and chunk streaming that both new maps share. Snowfall reuses the rain in `src/weather.js`. `tests/winter.test.js` checks the road, the terrain, the lakes, the forest and the building plots.

The hills code is in `src/hills.js` (the lake water), `src/hills-grove.js` (the hilltop woods, field trees and verge flowers, in the records Strada's forest uses), `src/hills-trees.js` (where the tree models stand) and `src/tree-models.js` (loading, streaming, wind and leaf shadows for the tree models). `src/route.js` holds the hill road, the terrain, the hilltops and the lakes; `src/surface.js` draws the fields and `src/light.js` the green ranges on the skyline. `tests/hills.test.js` checks the road, the terrain, the lakes and where the trees stand.

## Run it

```bash
npm install
npm run dev      # http://127.0.0.1:5173
npm run build    # production build in dist/
npm run preview  # serve dist/
npm test         # 457 unit tests (Strada's 400 + checks of the added maps, the motorcycles and drifting)
```

## Controls

| Key | Action |
|---|---|
| W / ↑ | Throttle (↑ also fires nitro) |
| Shift (left or right) | Nitro boost |
| S / ↓ | Brake, reverse |
| A D / ← → | Steer |
| Space | Handbrake. With a direction held, it starts a drift; on a bike it is the rear brake |
| G | Drift mode on/off: cars slide as you steer, and slides score points |
| C | Camera: chase, far chase, hood, bumper, driver |
| Q / E, B | Look left/right, look back |
| X / Z | Paddle shift (with Paddles gearbox) |
| R | Recover / repair |
| V | Cruise |
| P | Photo mode |
| F | Fullscreen on/off |
| Esc | Pause menu: garage, map, race, time trial, settings |

Gamepads and touch controls work too (from Strada).

## Download managers (IDM)

Internet Download Manager and similar tools take over any browser request whose URL ends in `.bin`, `.ogg` or `.mp3`. The page gets an empty response, so the game would never load and stay silent. To avoid this, the game asks for those files as `name.ext-gv` (`src/asset.js`). The dev and preview servers map the suffix back (`vite.config.js`), and `npm run build` ships the files under the suffixed names. If you host `dist/` elsewhere, upload it as built.

## Layout

```
src/                 game code (Strada + the Grand Velocity modules named above)
public/models/       Strada's world and car data (.bin/.car), cars/ with the glTF cars, bikes, rider and cars.json, trees/ with the hills tree models and trees.json
public/audio/        engine packs + CREDITS.txt (sources and licences)
public/sound/        Strada's two music tracks
server/              Strada's optional private-drive (two-player) worker; not needed to play
tools/               Strada's asset checks, tools/model (glTF vehicle, rider and tree pipelines), tools/audio (engine packs)
vehicles/            source glTF car and bike models, and the rider
objects/             source glTF tree models (Colline Verdi)
legacy/              the earlier React version of Grand Velocity, and Strada's original README
```

## Credits

- Strada (world, rendering, physics, audio engine, Strada cars and music): MIT, © 2026 Leonxlnx and Strada contributors.
- three.js: MIT (`THREE-LICENSE.txt`). qrcode-generator: MIT (`QR-LICENSE.txt`).
- Engine recordings: CC BY 3.0. The authors and links are in `public/audio/CREDITS.txt`.
- The car, bike and rider models in `vehicles/` and the tree models in `objects/` belong to their respective authors.
"# Grand-Velocity" 
