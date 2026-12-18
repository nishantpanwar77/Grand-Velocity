# GRAND VELOCITY — Passo Lumina

A browser driving game built with React + three.js, modelled on the structure and feel of
*STRADA — Passo Sera*: one continuous 24 km point-to-point mountain road, free drive, road races,
time trials, scenic starts, a route map, a 25-car garage, drift scoring, photo mode and a full
settings menu. The cars are the models in `vehicles/`, processed into game-ready files.

Everything else — terrain, road, villages, water, sky and textures — is generated procedurally
at load time. No assets were copied from the reference game.

---

## Run it

Needs **Node 18+** and a browser with WebGL2 (Chrome, Edge or Firefox; a dedicated GPU helps).

```bash
npm install
npm run dev        # http://localhost:5173
```

Production build:

```bash
npm run build      # type-checks, then writes dist/
npm run preview    # serves dist/ at http://localhost:4173
```

`dist/` must be served over HTTP (the terrain runs in a Web Worker and assets are fetched), so
opening `dist/index.html` straight from disk will not work. Any static server works, e.g.
`npx serve dist`.

### Landscape only

The game is laid out for a landscape screen.

- **Phones and tablets** — the first tap asks for fullscreen and locks the screen to landscape
  where the browser allows it (Android Chrome, Samsung Internet, iPadOS). Installed to the home
  screen it opens fullscreen in landscape (`public/manifest.webmanifest`).
- **Where the browser won't lock** (iPhone Safari, a narrow desktop window) — a portrait viewport
  shows a "rotate your device" prompt over the game and the drive pauses until it is wide again.

### No engine sound, or files appearing in your Downloads folder

Some download managers (Internet Download Manager and similar) hook the browser and grab every
`.ogg` / `.mp3` a page requests: the file lands in Downloads and the game gets an empty response,
so it plays silent. Add `localhost` (or wherever you host the game) to the download manager's
exception list, or turn off its browser integration for audio files.

### Blank white page with "504 (Outdated Optimize Dep)"

In dev mode Vite pre-bundles the dependencies into a temporary folder and then renames it into
place. On Windows that rename fails when another process is holding files in that folder (a code
indexer, antivirus, or a second `npm run dev` on the same project), and every page load then
returns 504s. This project keeps that cache in your OS temp folder (see `vite.config.ts`) to stay
clear of tools watching the project folder. If it still happens:

1. Stop every running `npm run dev` (Ctrl+C in each terminal).
2. Run `npm run dev:fresh` (rebuilds the cache), then hard-refresh the browser with Ctrl+Shift+R.
3. Still blank? `npm run build && npm run preview` serves a production build and doesn't use the
   dev cache at all. The terminal running `npm run dev` prints the underlying error
   (usually `EPERM ... rename`).

---

## Controls

| Action | Keyboard | Gamepad |
|---|---|---|
| Accelerate / brake & reverse | W / S or ↑ / ↓ | RT / LT |
| Steer | A / D or ← / → | Left stick |
| Handbrake | Space | A |
| Handling: Tour → Sport → Drift | G | D-pad up |
| Paddles down / up (Paddles transmission) | Z / X | LB / RB |
| Recover & repair | R | X |
| Camera (Chase, Wide, Hood, Bumper, Cockpit) | C | Y |
| Look left / right / back | Q / E / B | Right stick |
| Cruise (free drive) | V | — |
| Photo mode | P | View |
| Menu | Esc | Start |
| Hide HUD · mute · next song · fullscreen | H · M · N · F | — |

Touch controls (slider or buttons steering, pedals, handbrake, paddles) appear automatically on
touch devices. Handling can also be changed from the pause menu.

### Drifting

Switch handling to **Drift** (G, D-pad up, or Pause → Handling). Traction and stability control
let go, and the car holds a slide instead of snapping back:

1. Turn in and **pull the handbrake** briefly, or **lift off** sharply mid-corner, to break the
   rear loose.
2. Get back on the throttle and **counter-steer** to hold the angle; ease the throttle to
   tighten the line, add more to push the tail wider.
3. Flick straight into the opposite slide for a transition bonus.

Sliding tyres lay skid marks and smoke. The drift meter at the top of the screen scores slip
angle × speed (from 10° and 30 km/h), linked slides build a multiplier up to ×5, and the chain is
banked once the car has been straight for a moment. Touching a wall or a car, or leaving the
asphalt, loses the chain. Your best drift is saved. Rear-wheel-drive cars (Hellcat, Corvette,
GT3 RS, the McLarens) are the easiest to slide.

---

## What's in it

- **Route** — 24 km, six 4 km sections: Lago Azzurro (lakeside), Bosco Antico (old forest),
  San Vito (villages), Val Serena (upper valley), Passo del Falco (mountain pass, ~440 m, snow)
  and Riviera d’Ambra (sunset coast) to the lighthouse at Capo Faro. Six tunnels, six bridges
  (stone arch viaducts by the lakes, a tall concrete viaduct, coastal cliff viaducts), hairpins,
  rock cuts, guardrails, delineators, chevrons, warning signs and street lamps.
- **Landmarks** — village houses and churches, island fortress, waterfall, harbour with boats,
  gondola line, rotating observatory dome, lighthouse with sweeping beams.
- **Modes** — free drive with traffic, road race (six cars, Club / Pro rivals, live standings),
  time trial (six sectors, ghost of your best run or a pace car, recover penalties),
  10 scenic starts, travel to any section.
- **Cars** — 25, each with its own power, weight, gearing, grip, drivetrain, cockpit camera and
  engine voice (Pause → Change car). The model of a car is downloaded the first time it is picked.

  | | |
  |---|---|
  | Lamborghini | Aventador SVJ, SVJ Mansory, SVJ 63 Corsa, Aventador SVJ Roadster, Aventador S K.S Edition, Huracán Performante, Urus Venatus (Mansory), Fenomeno |
  | McLaren | P1, P1 GTR, 570S Coupé, 765LT (right-hand drive), W1 |
  | Porsche | 911 GT3 RS, 911 GT3 R Rennsport |
  | Others | Koenigsegg Agera R, Mercedes-AMG GT3, BMW M4 Competition, Nissan GT-R LB Works, Chevrolet Corvette ZR1, Dodge Challenger SRT Hellcat, Dodge Challenger (1970), Audi R26 Formula 1 car, Dacia 1300, auto-rickshaw |

  Every car starts in its factory look. The workshop (Garage → Customise) offers 8 custom paints,
  finishes and wheel colours where the model allows it: the Dacia and the rickshaw are a single
  painted texture and keep their colour, and the rickshaw's wheels have no separate rim.
- **Driving model** — road-relative bicycle model with load transfer, combined-slip tyres,
  gearbox per car (auto or paddles), ABS / TCS, **Tour, Sport and Drift** handling, turbo spool,
  barrier collisions and damage (tyre pressure, alignment, engine; R repairs).
- **Look** — streamed terrain (worker-generated chunks + whole-map far mesh), instanced vegetation
  with wind, height fog, a journey sun that moves from morning to sunset along the route,
  changing weather with rain and wet roads, tyre smoke and skid marks, working head, tail and
  brake lamps, bloom, AGX tone mapping, SMAA, speed blur and depth-of-field in photo mode,
  adaptive resolution.
- **Sound** — recorded engine loops per engine type, crossfaded by rpm and throttle, over a
  live-synthesised voice (AudioWorklet: firing-order harmonics, exhaust resonances, overrun pops,
  turbo whistle and blow-off, supercharger whine); plus sampled tyres, wind, rain, waves,
  ambience, impacts, gear shifts and a two-track soundtrack.

  | Engine pack | Recorded from | Used by |
  |---|---|---|
  | `v12` | Lamborghini Aventador SV / SVJ | the three SVJs, SVJ Roadster, Aventador S, Fenomeno |
  | `v10` | Lamborghini Huracán Performante | Huracán Performante |
  | `v8tt` | McLaren 570S / 765LT | Urus, P1, P1 GTR, 570S, 765LT, W1, Agera R |
  | `flat6` | Porsche 911 GT3 RS / 911 (997) | 911 GT3 RS, 911 GT3 R; borrowed by the M4 and the GT-R |
  | `v8sc` | Chevrolet Corvette Z06 | Corvette ZR1, Hellcat; borrowed by the AMG GT3 and the 1970 Challenger |
  | synthesised only | — | Audi R26, Dacia 1300, rickshaw |

### Not included

- **Private drive** (the reference's online two-player mode) needs a server and was left out.
- The visuals are procedural, so they are simpler than a hand-modelled, baked-lighting world.
- Rivals and traffic all drive the SVJ body; the other 24 cars are for the player.

---

## Project layout

```
src/
  main.tsx, ui/            React UI: loading screen, HUD, touch controls, menus (Overlay.tsx), rotate prompt (Rotate.tsx)
  game/game.ts             game loop, modes, cameras, lighting, HUD updates, post-processing
  game/drift.ts            drift scoring;  game/fx/  tyre smoke and skid marks
  game/route.ts            the road: spline, elevation, curvature, sections, tunnels, bridges, lookouts
  game/world/              terrain (worker), road meshes, landmarks, vegetation, water, sky, weather
  game/car/                physics, car visuals + lazy model loading, AI rivals/traffic/ghost, car specs (specs.ts)
  game/audio/              audio manager (engine packs, mixing) + engine synthesis worklet
vehicles/                  source car models as supplied (not served; read by tools/model)
public/models/             car.glb, car-lite.glb, car-far.glb: the SVJ (player, AI, shadows)
public/models/cars/        the other cars: <id>.glb, <id>-far.glb and cars.json (wheels, materials, camera anchors)
public/audio/              sound effects, music, engines/<id>/ loop packs (see CREDITS.txt)
public/plates/             loading-screen photos taken in-game
tools/model/               model pipeline: process-vehicle.mjs + vehicles.config.mjs, preview/ (QA renders)
tools/audio/               engine-credits.mjs: rebuilds the engine section of public/audio/CREDITS.txt
```

### Adding or regenerating car models

```bash
cd tools/model
npm install
npm run vehicles                 # every car in vehicles.config.mjs  ->  public/models/cars/
npm run vehicle -- hellcat       # one car
npm run all                      # the SVJ only (vehicles/lambo-svj.glb -> public/models/car*.glb)
```

`process-vehicle.mjs` bakes transforms, turns the car to face +Z, finds the wheels (spinning
rims/tyres vs. steering hubs), scales to the real wheelbase, drops the car on the ground, sorts
materials into paint / glass / lamps / rims, welds and simplifies, converts textures to WebP,
applies meshopt compression, builds a far LOD and writes the car's entry in `cars.json`.

Source models vary a lot, so each car has an entry in `vehicles.config.mjs`: which way it faces,
its wheelbase, which materials are paint, rims and lamps, the driver's eye point, and material
repairs. The header of that file documents every option. To add a car: drop the model into
`vehicles/`, add a config entry, process it, then add its stats to `src/game/car/specs.ts`
(`model` = the config id).

Check the result before trusting it (needs Chrome; renders PNG contact sheets):

```bash
npm run shoot -- hellcat                                              # normal + debug sheets
npm run shoot -- hellcat --normal-only --q "paint=ff00aa&rim=00ffcc"  # what the workshop recolours
npm run shoot -- hellcat --seat                                       # cabin sections + cockpit/hood cameras
npm run shoot -- hellcat --ends --q "lamps=1"                         # which lamps light up
node preview/ray.mjs hellcat "0.6,0.8,-5>0,0,1"                       # materials along a ray
```

Lamp colours in these renders are only a guide: the game adds bloom, so judge them in the game.

### Adding an engine sound pack

A pack is a folder `public/audio/engines/<id>/` with a few seamless loops and a `pack.json`:

```json
{
  "id": "v8sc", "engine": "Cross-plane pushrod V8", "cylinders": 8, "gain": 1,
  "loops": [
    { "file": "idle.ogg", "kind": "idle", "rpm": 663 },
    { "file": "on_low.ogg", "kind": "on", "rpm": 2837 },
    { "file": "on_high.ogg", "kind": "on", "rpm": 4304 },
    { "file": "off.ogg", "kind": "off", "rpm": 4258 }
  ],
  "sources": [{ "title": "…", "author": "…", "license": "CC BY 3.0", "url": "…" }]
}
```

`rpm` is the engine speed the loop was recorded at; the game plays each loop at
`current rpm / loop rpm` and crossfades between neighbours, `on` under throttle and `off` on the
overrun (optional). A car uses the pack named by `engine` in `specs.ts`; engines without a folder
borrow the closest one (`PACK_FALLBACK` in `src/game/audio/audio.ts`) or stay on the synth.
After adding or editing a pack run `node tools/audio/engine-credits.mjs` from the project root to
refresh the attribution list.

Recordings must be steady-rpm passages (a rev-up cannot be looped) and under a licence that
allows redistribution. Pixabay's sound effects are fine to use, but the site blocks automated
downloads, so fetch those by hand.

---

## Credits

**Car models** — the files in `vehicles/`, supplied by the project owner. Check each model's
original licence before publishing the game.

**Engine recordings** — cut from car videos published on Wikimedia Commons under CC BY 3.0
(FiExhaust, Chester Ng, ePic eXhaust, Super Cars for you, Hungarian Supercar Spotters,
NEW CARS 2015 Official, Supercars67, Odonnell Chevy Buick). Titles, authors and links for every
loop are in `public/audio/CREDITS.txt`.

**Sound effects** (all from OpenGameArt.org, processed into looping OGG files)

- "car tire squeal skid loop" — audible-edge (Tom Haigh), CC-BY 3.0
- "car tire skid squealing" — Mike Koenig (Soundbible), CC-BY 3.0
- "Ambient Mountain, River, Wind and Forest and Waterfall" — Blender Foundation (Yo Frankie!), CC-BY 3.0
- "Impact" — qubodup, CC0
- "Wind" — IgnasD, CC0
- "Rain (loopable)" — Ylmir, CC0
- "Ambient Bird Sounds" — isaiah658, CC0
- "Beach Ocean Waves" — jasinski, CC0
- "51 UI sound effects" — Kenney, CC0
- "Some sounds" — Ziph, CC0
- "Car engine start 01" — looneybits, CC0
- "racing car engine sound loops" — domasx2, CC0
- "Engine sounds(2)" — pauliuw, CC0
- "SuperTuxKart sound effects" — Scribe, CC0

**Music** — "Midnight Cruiser" by Zane Little Music (CC0); "Calm Relax 1 (Synthwave 421k)" by cynicmusic (CC0).

**Engine synthesis** — approach inspired by Antonio-R1/engine-sound-generator (MIT), after
Baldan et al., *Physically informed car engine sound synthesis for virtual and augmented
environments* (2015). The worklet in `src/game/audio/engineWorklet.ts` is an independent implementation.

The CC-BY 3.0 items (three sound effects and all engine recordings) require attribution wherever
the game is distributed; keep `public/audio/CREDITS.txt` with any public build.

**Libraries** — three.js, postprocessing, React, zustand, Vite.
