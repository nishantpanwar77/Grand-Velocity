# Grand Velocity

A browser driving game on a 24 km Alpine pass road, rendered in WebGL 2 with three.js and played in landscape. It runs at 60 fps on a laptop RTX 3050 Ti at 1280×720.

The world, renderer, physics, synthesized audio and the three Strada cars come from
[**Strada**](https://github.com/Leonxlnx/Strada) by Leonxlnx and the Strada contributors, used under the MIT licence (see `LICENSE`).
Grand Velocity adds the following on top:

- **25 more cars.** These are the glTF models from `vehicles/`, served from `public/models/cars/`, and you pick them in Pause → Change car. Each one is drawn with Strada's own lighting: shadow-mapped sun, sky bounce, the reflection probe and haze. Each also drives on its own power, weight, gearing, grip and drivetrain. The details are in `src/garage.js`, `src/glb-car.js` and `src/garage-cars.js`.
- **Recorded engine sounds.** These are V12, V10, twin-turbo V8, flat-six and supercharged V8 packs in `public/audio/engines/`. The AMG GT3 and the classic Challenger borrow the V8 pack, and the M4 and GT-R borrow the flat-six. The formula car, the Dacia 1300 and the rickshaw use Strada's synthesized engine. The code is in `src/engine-packs.js`.
- **Drift mode.** Press **G**, or pick Settings → Handling → Drift. The rear loosens under power, stability control backs off, and slides score points. Points chain while you keep sliding, and the multiplier grows up to ×5. A chain is banked once you straighten up, and contact loses it. The code is in `src/drift.js` and `src/chassis.js`.
- **Landscape lock.** A portrait view shows a rotate prompt and pauses the drive. On phones the first tap goes fullscreen and locks landscape. The code is in `src/landscape-lock.js`.
- **Car options.** Customise offers factory colours or custom paint (plus twin stripes on the SVJ), a gloss, satin or pearl finish, and factory, silver, bronze or graphite wheels.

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
| W / ↑ | Throttle |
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
