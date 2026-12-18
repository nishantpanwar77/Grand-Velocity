# Grand Velocity

A browser driving game on a 24 km Alpine pass road, rendered in WebGL 2 with three.js and played in landscape. It runs at 60 fps on a laptop RTX 3050 Ti at 1280×720.

The world, renderer, physics, synthesized audio and the three Strada cars come from
[**Strada**](https://github.com/Leonxlnx/Strada) by Leonxlnx and the Strada contributors, used under the MIT licence (see `LICENSE`).
Grand Velocity adds the following on top:

![Lago di Sera](public/media/Grand%20Velocity%20-%20Lago%20di%20Sera%20-%201797601104166.png)
![Bosco Verde](public/media/Grand%20Velocity%20-%20Bosco%20Verde%20-%201797602004711.png)
![San Luca](public/media/Grand%20Velocity%20-%20San%20Luca%20-%201797602172894.png)
![Lago di Sera](public/media/Grand%20Velocity%20-%20Lago%20di%20Sera%20-%201797602310575.png)
![Lago di Sera](public/media/Grand%20Velocity%20-%20Lago%20di%20Sera%20-%201797609055794.png)
![Lago di Sera](public/media/Grand%20Velocity%20-%20Lago%20di%20Sera%20-%201797609441868.png)

- **24 more cars,** listed under [Cars](#cars) below. These are the glTF models from `vehicles/`, served from `public/models/cars/`, and you pick them in Pause → Change car. Each one is drawn with Strada's own lighting: shadow-mapped sun, sky bounce, the reflection probe and haze. Each also drives on its own power, weight, gearing, grip and drivetrain. The details are in `src/garage.js`, `src/glb-car.js` and `src/garage-cars.js`.
- **Recorded engine sounds.** These are V12, V10, twin-turbo V8, flat-six and supercharged V8 packs in `public/audio/engines/`. The AMG GT3 and the classic Challenger borrow the V8 pack, and the M4 and GT-R borrow the flat-six. The formula car, the Dacia 1300 and the rickshaw use Strada's synthesized engine. The code is in `src/engine-packs.js`.
- **Drift mode.** Press **G**, or pick Settings → Handling → Drift. The rear loosens under power, stability control backs off, and slides score points. Points chain while you keep sliding, and the multiplier grows up to ×5. A chain is banked once you straighten up, and contact loses it. The code is in `src/drift.js` and `src/chassis.js`.
- **Nitro.** Hold Shift or ↑ for a boost of extra power and top speed, with blue flames from each car's own exhaust tips. The N₂O bar above the speedometer drains as you use it and refills while you drive, faster when sliding. The code is in `src/chassis.js` and `src/nitro-flame.js`.
- **Landscape lock.** A portrait view shows a rotate prompt and pauses the drive. On phones the first tap goes fullscreen and locks landscape. The code is in `src/landscape-lock.js`.
- **Car options.** Customise offers factory colours or custom paint (plus twin stripes on the SVJ), a gloss, satin or pearl finish, and factory, silver, bronze or graphite wheels.

## Cars

Strada's own three cars, the Corsa 6S, Falco R and Strale 82, open the garage. Grand Velocity adds these 24:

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

The first three share one SVJ model in different builds. The figures are the in-game tune from `src/garage-cars.js`.

## Run it

```bash
npm install
npm run dev      # http://127.0.0.1:5173
npm run build    # production build in dist/
npm run preview  # serve dist/
npm test         # Strada's 400 unit tests
```

## Controls

| Key | Action |
|---|---|
| W / ↑ | Throttle (↑ also fires nitro) |
| Shift (left or right) | Nitro boost |
| S / ↓ | Brake, reverse |
| A D / ← → | Steer |
| Space | Handbrake (kicks the rear out in Drift mode) |
| G | Drift mode on/off |
| C | Camera: chase, far chase, hood, bumper, driver |
| Q / E, B | Look left/right, look back |
| X / Z | Paddle shift (with Paddles gearbox) |
| R | Recover / repair |
| V | Cruise |
| P | Photo mode |
| Esc | Pause menu: garage, race, time trial, settings |

Gamepads and touch controls work too (from Strada).

## Download managers (IDM)

Internet Download Manager and similar tools take over any browser request whose URL ends in `.bin`, `.ogg` or `.mp3`. The page gets an empty response, so the game would never load and stay silent. To avoid this, the game asks for those files as `name.ext-gv` (`src/asset.js`). The dev and preview servers map the suffix back (`vite.config.js`), and `npm run build` ships the files under the suffixed names. If you host `dist/` elsewhere, upload it as built.

## Layout

```
src/                 game code (Strada + the Grand Velocity modules named above)
public/models/       Strada's world and car data (.bin/.car) and cars/ with the glTF cars and cars.json
public/audio/        engine packs + CREDITS.txt (sources and licences)
public/sound/        Strada's two music tracks
server/              Strada's optional private-drive (two-player) worker; not needed to play
tools/               Strada's asset checks, tools/model (glTF car pipeline), tools/audio (engine packs)
vehicles/            source glTF models
legacy/              the earlier React version of Grand Velocity, and Strada's original README
```

## Credits

- Strada (world, rendering, physics, audio engine, Strada cars and music): MIT, © 2026 Leonxlnx and Strada contributors.
- three.js: MIT (`THREE-LICENSE.txt`). qrcode-generator: MIT (`QR-LICENSE.txt`).
- Engine recordings: CC BY 3.0. The authors and links are in `public/audio/CREDITS.txt`.
- The car models in `vehicles/` belong to their respective authors.
"# Grand-Velocity" 
