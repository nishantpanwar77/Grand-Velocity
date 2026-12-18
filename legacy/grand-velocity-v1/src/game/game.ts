// Game orchestrator: renderer, world, cars, modes, cameras, audio and HUD
import * as THREE from 'three'
import { EffectComposer, RenderPass, EffectPass, BloomEffect, SMAAEffect, ToneMappingEffect, ToneMappingMode, VignetteEffect, Effect, BlendFunction, EffectAttribute, DepthOfFieldEffect } from 'postprocessing'
import { getRoute, Route, ROUTE_LENGTH, SECTION_LENGTH, SECTIONS, FINISH_NAME, TUNNELS, VILLAGES, BRIDGES, LAKESIDE, COAST, rangeWeight, inRange, sectionAt, LOOKOUTS, ROAD_HALF } from './route'
import { WorldGen } from './world/worldGen'
import { TerrainSystem } from './world/terrain'
import { RoadSystem, tunnelLamp } from './world/road'
import { Landmarks } from './world/landmarks'
import { createWaters } from './world/water'
import { patchShaderChunks, G, lightingFor, createSky, journeySun, type LightState } from './world/atmosphere'
import { Weather } from './world/weather'
import { windUniform } from './world/vegetation'
import { CarPhysics, type Controls, type Assist } from './car/physics'
import { CarVisual, CarLibrary, SVJ_INFO, loadCarTemplates, type CarTemplates, type LoadedCar } from './car/carModel'
import { CARS, RIVALS, PAINTS, tachMax, type CarSpec } from './car/specs'
import { DriftScore, fmtPoints } from './drift'
import { TyreSmoke } from './fx/smoke'
import { SkidMarks } from './fx/skids'
import { AICar, GhostRecorder } from './car/ai'
import { CameraRig, ORBITS, PHOTO_VIEWS, CAMERA_NAMES } from './camera'
import { Input, type Action } from './input'
import { AudioManager, TRACKS } from './audio/audio'
import { useUI, hudRefs, type Prefs, type Page, type Standing } from './store'
import { clamp, damp, smooth, lerp } from './noise'

const SPEED_BLUR = `
uniform float strength; uniform vec2 center;
void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
  vec2 d = uv - center; float r = length(d);
  float amt = strength * smoothstep(0.18, 0.85, r);
  if (amt < 0.0005) { outputColor = inputColor; return; }
  vec4 acc = inputColor; float w = 1.0;
  for (int i = 1; i < 8; i++) { float t = float(i) / 7.0; float ww = 1.0 - t * 0.6; acc += texture2D(inputBuffer, uv - d * amt * t) * ww; w += ww; }
  outputColor = acc / w;
}`
class SpeedBlurEffect extends Effect {
  constructor() { super('SpeedBlur', SPEED_BLUR, { blendFunction: BlendFunction.NORMAL, attributes: EffectAttribute.CONVOLUTION, uniforms: new Map<string, THREE.Uniform<any>>([['strength', new THREE.Uniform(0)], ['center', new THREE.Uniform(new THREE.Vector2(0.5, 0.45))]]) }) }
}

const TRAFFIC_SPEC: CarSpec = { ...CARS[0], id: 99, speed: 82, power: 300 }
export const ASSISTS: Assist[] = ['tour', 'sport', 'drift']
export const ASSIST_NAMES = ['Tour', 'Sport', 'Drift']
const f0 = { x: 0, y: 0, z: 0, h: 0, k: 0, grade: 0, bank: 0, tx: 0, tz: 1, nx: 1, nz: 0 }
export const fmtTime = (ms: number) => { const t = Math.max(0, ms); const m = Math.floor(t / 60000), s = Math.floor(t / 1000) % 60, x = Math.floor(t % 1000); return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(x).padStart(3, '0')}` }

interface AIEntry { ai: AICar; lite: CarVisual | null; far: CarVisual | null; paint: number; livery: number }

export class Game {
  renderer!: THREE.WebGLRenderer
  composer!: EffectComposer
  scene = new THREE.Scene()
  rig!: CameraRig
  route!: Route
  gen!: WorldGen
  terrain!: TerrainSystem
  road!: RoadSystem
  landmarks!: Landmarks
  sky!: THREE.Mesh
  sun = new THREE.DirectionalLight(0xffffff, 3)
  hemi = new THREE.HemisphereLight(0xaaccff, 0x334422, 1)
  tunnelLight = new THREE.PointLight(0xff9a40, 0, 30, 1.6)
  headLight = new THREE.SpotLight(0xfff4e0, 0, 90, 0.42, 0.55, 1.2)
  weather = new Weather()
  templates!: CarTemplates
  library!: CarLibrary
  /** the model the player's car is drawn with (falls back to the SVJ if a garage car fails to load) */
  playerModel!: LoadedCar
  player!: CarPhysics
  playerVis!: CarVisual
  drift = new DriftScore()
  smoke = new TyreSmoke()
  skids = new SkidMarks()
  tachMax = 9
  private carToken = 0
  shadowProxy!: THREE.Object3D
  ghostVis: CarVisual | null = null
  ai: AIEntry[] = []
  input = new Input()
  audio = new AudioManager()
  bloom!: BloomEffect; tone!: ToneMappingEffect; speedBlur!: SpeedBlurEffect; dof!: DepthOfFieldEffect; smaa!: SMAAEffect
  dofPass!: EffectPass
  envRT: THREE.WebGLRenderTarget | null = null
  envScene = new THREE.Scene()
  pmrem!: THREE.PMREMGenerator
  light!: LightState
  lastEnv = { elev: -99, over: -1, t: -10 }
  canvas!: HTMLCanvasElement
  // state
  time = 0
  running = false
  paused = true
  mode: 'free' | 'trial' | 'race' = 'free'
  started = false
  finished = false
  raceClock = 0
  penalty = 0
  passes = 0
  entry = 0
  sectorTimes: number[] = []
  nextSector = 1
  ghostData: number[] | null = null
  recorder = new GhostRecorder()
  cruise = false
  hudVisible = true
  tunnel = 0
  nightFactor = 0
  lastSection = -1
  nowMsg = { text: '', t: 0 }
  fpsAcc = { n: 0, t: 0, fps: 60 }
  pixelRatio = 1
  dynScale = 1
  frameBudget = 0
  private raf = 0
  private lastT = 0
  private acc = 0
  private trafficTimer = 0
  private camPrev = new THREE.Vector3()
  private camVel = new THREE.Vector3()
  private prefs!: Prefs
  private pose = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0 }
  private impactCooldown = 0
  private lookoutShown = new Set<number>()
  photo = { aperture: 0, focus: 1 }
  minimap: { canvas: HTMLCanvasElement; ox: number; oz: number; scale: number } | null = null

  async init(canvas: HTMLCanvasElement, progress: (p: number, msg: string) => void) {
    this.canvas = canvas
    const tick = () => new Promise(r => setTimeout(r, 0))
    patchShaderChunks()
    this.prefs = useUI.getState().prefs
    useUI.subscribe((s) => { if (s.prefs !== this.prefs) { const old = this.prefs; this.prefs = s.prefs; this.applyPrefs(old) } })
    progress(0.04, 'Opening the route')
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false, depth: true, preserveDrawingBuffer: false })
    r.outputColorSpace = THREE.SRGBColorSpace
    r.toneMapping = THREE.NoToneMapping
    r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap
    this.pixelRatio = Math.min(window.devicePixelRatio, 2)
    r.setPixelRatio(this.pixelRatio * [0.75, 0.9, 1][this.prefs.quality])
    r.setSize(window.innerWidth, window.innerHeight, false)
    this.rig = new CameraRig(window.innerWidth / window.innerHeight)
    this.scene.fog = new THREE.FogExp2(0x9fb3c8, 0.0002)
    await tick()
    this.route = getRoute()
    progress(0.08, 'Surveying the valley')
    await tick()
    this.gen = new WorldGen(this.route)
    this.gen.buildFields()
    progress(0.16, 'Raising the mountains')
    await tick()
    this.terrain = new TerrainSystem(this.gen)
    this.scene.add(this.terrain.group, this.terrain.vegGroup)
    const heightAt = (x: number, z: number) => this.terrain.heightAt(x, z)
    this.road = new RoadSystem(this.route, this.gen, heightAt)
    this.scene.add(this.road.group)
    progress(0.24, 'Laying the asphalt')
    await tick()
    this.landmarks = new Landmarks(this.route, this.gen, (x, z) => this.gen.height(x, z), this.road.lampMat)
    this.scene.add(this.landmarks.group)
    this.scene.add(createWaters(this.gen))
    this.sky = createSky(); this.scene.add(this.sky)
    this.envScene.add(createSky())
    const ground = new THREE.Mesh(new THREE.CircleGeometry(20000, 32), new THREE.MeshBasicMaterial({ color: 0x1d2218 })); ground.rotation.x = -Math.PI / 2; ground.position.y = -400; this.envScene.add(ground)
    this.envScene.userData.ground = ground
    this.scene.add(this.weather.mesh)
    // lights
    this.sun.castShadow = true
    const ss = [1024, 2048, 3072][this.prefs.quality]
    this.sun.shadow.mapSize.set(ss, ss)
    const sc = this.sun.shadow.camera; sc.left = -46; sc.right = 46; sc.top = 46; sc.bottom = -46; sc.near = 1; sc.far = 600
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.04
    this.scene.add(this.sun, this.sun.target, this.hemi, this.tunnelLight, this.headLight, this.headLight.target)
    progress(0.3, 'Waking the engine')
    // cars + audio decode in parallel
    const audioP = this.audio.preload('./audio/', (p) => progress(0.3 + p * 0.06, 'Tuning the exhaust'))
    this.library = new CarLibrary('./models/', () => this.templates)
    const manifestP = this.library.loadManifest().catch(() => {})
    this.templates = await loadCarTemplates('./models/', (p) => progress(0.36 + p * 0.22, 'Fuelling the engines'))
    await manifestP
    const spec = CARS[this.prefs.carId] || CARS[0]
    this.playerModel = await this.library.load(spec.model, (p) => progress(0.58 + p * 0.16, 'Rolling out the ' + spec.short))
      .catch(() => this.library.load('svj'))
    await audioP.catch(() => {})
    this.audio.setEngine(spec).catch(() => {})
    this.player = new CarPhysics(this.route, this.gen, heightAt)
    this.player.setSpec(spec)
    this.player.manual = this.prefs.gearbox === 1
    this.player.assist = ASSISTS[this.prefs.assist] || 'tour'
    this.tachMax = tachMax(spec.redline)
    this.buildPlayerVisual()
    this.scene.add(this.smoke.points, this.skids.mesh)
    this.smoke.setViewport(window.innerHeight * r.getPixelRatio(), this.rig.camera.fov)
    this.player.reset(18, -1.9, 0)
    // post processing
    this.pmrem = new THREE.PMREMGenerator(r)
    this.setupComposer()
    this.updateLighting(0, true)
    // input
    this.input.setMenuMode(() => !!useUI.getState().page)
    this.input.on((a) => this.onAction(a))
    window.addEventListener('resize', () => this.resize())
    // the game is played in landscape: turning a phone upright pauses the drive
    const portrait = matchMedia('(orientation: portrait)')
    portrait.addEventListener?.('change', () => { const u = useUI.getState(); if (portrait.matches && !u.page && this.running && u.phase === 'driving') this.openMenu('pause') })
    document.addEventListener('visibilitychange', () => { if (document.hidden && !useUI.getState().page && this.running) this.openMenu('pause') })
    // first chunks around the start
    this.updateCameraNow()
    progress(0.76, 'Planting the forests')
    await this.terrain.ready
    const t0 = performance.now()
    while (performance.now() - t0 < 25000) {
      this.terrain.update(this.rig.camera.position, 4)
      const f = this.terrain.loadedNear(this.rig.camera.position, 700)
      progress(0.76 + f * 0.18, 'Planting the forests')
      if (f >= 0.999 && this.terrain.farMesh) break
      await new Promise(rs => setTimeout(rs, 60))
    }
    await this.terrain.farReady
    this.buildMinimapBase()
    progress(0.96, 'Preparing the light')
    await tick()
    try { (this.renderer as any).compile(this.scene, this.rig.camera) } catch { /* ignore */ }
    this.renderFrame(0.016)
    progress(1, 'Ready at ' + SECTIONS[0].name)
    this.audio.onTrack = (name) => useUI.getState().set({ trackName: name })
  }

  private buildPlayerVisual() {
    if (this.playerVis) { this.playerVis.root.removeFromParent(); this.playerVis.dispose() }
    if (this.shadowProxy) this.shadowProxy.removeFromParent()
    const id = this.prefs.carId
    const m = this.playerModel
    this.playerVis = new CarVisual(m.full, 'full', m.info)
    useUI.getState().set({ carCaps: { paint: this.playerVis.paintMats.length > 0, rims: this.playerVis.rimMats.length > 0 } })
    this.playerVis.setPaint(this.prefs.paints[id], this.prefs.liveries[id], this.prefs.finishes[id], this.prefs.wheels[id], CARS[id])
    this.scene.add(this.playerVis.root)
    this.rig.setCar(m.info)
    // shadow proxy (far LOD) – casts shadows without being drawn
    const proxy = m.far.clone(true)
    const inv = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })
    proxy.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) { m.material = inv; m.castShadow = true; m.receiveShadow = false } })
    this.shadowProxy = proxy
    this.playerVis.chassis.add(proxy)
  }

  /** change the player's car: load its model (cached after the first time), then swap physics, visuals and sound */
  async switchCar(id: number) {
    const spec = CARS[id]; if (!spec) return
    const token = ++this.carToken
    useUI.getState().set({ carLoading: id, carProgress: 0 })
    let model: LoadedCar
    try { model = await this.library.load(spec.model, (f) => { if (token === this.carToken) useUI.getState().set({ carProgress: f }) }) }
    catch (e) { console.warn('car model', spec.model, e); model = await this.library.load('svj'); if (token === this.carToken) this.flash(spec.name + ' model unavailable · showing the SVJ body') }
    if (token !== this.carToken) return
    if (spec.model !== 'svj' && model.info.id === 'svj') this.flash(spec.name + ' model not installed · showing the SVJ body')
    this.playerModel = model
    this.player.setSpec(spec)
    this.tachMax = tachMax(spec.redline)
    this.buildPlayerVisual()
    this.skids.breakAll()
    this.audio.setEngine(spec).then(() => { const pg = useUI.getState().page; if (token === this.carToken && (pg === 'garage' || pg === 'workshop')) this.audio.rev() }).catch(() => {})
    useUI.getState().set({ carLoading: -1, carProgress: 1 })
  }

  private setupComposer() {
    const composer = this.composer = new EffectComposer(this.renderer, { frameBufferType: THREE.HalfFloatType })
    composer.addPass(new RenderPass(this.scene, this.rig.camera))
    this.speedBlur = new SpeedBlurEffect()
    composer.addPass(new EffectPass(this.rig.camera, this.speedBlur))
    this.dof = new DepthOfFieldEffect(this.rig.camera, { focusDistance: 0.01, focalLength: 0.02, bokehScale: 3 })
    this.dofPass = new EffectPass(this.rig.camera, this.dof); this.dofPass.enabled = false
    composer.addPass(this.dofPass)
    this.bloom = new BloomEffect({ luminanceThreshold: 1.05, luminanceSmoothing: 0.35, intensity: 0.7, mipmapBlur: true, radius: 0.72 })
    this.tone = new ToneMappingEffect({ mode: ToneMappingMode.AGX })
    const vignette = new VignetteEffect({ offset: 0.3, darkness: 0.42 })
    composer.addPass(new EffectPass(this.rig.camera, this.bloom, vignette, this.tone))
    this.smaa = new SMAAEffect()
    composer.addPass(new EffectPass(this.rig.camera, this.smaa))
  }

  resize() {
    const w = window.innerWidth, h = window.innerHeight
    this.renderer.setSize(w, h, false)
    this.composer.setSize(w, h)
    this.rig.camera.aspect = w / h; this.rig.camera.updateProjectionMatrix()
    this.smoke.setViewport(h * this.renderer.getPixelRatio(), this.rig.camera.fov)
  }

  private applyPrefs(old: Prefs) {
    const p = this.prefs
    if (p.quality !== old.quality) { this.renderer.setPixelRatio(this.pixelRatio * [0.75, 0.9, 1][p.quality] * this.dynScale); const ss = [1024, 2048, 3072][p.quality]; this.sun.shadow.mapSize.set(ss, ss); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null as any; this.terrain.quality = [0.7, 1, 1.25][p.quality]; this.terrain.vegR = [700, 1050, 1300][p.quality]; this.resize() }
    if (p.carId !== old.carId) this.switchCar(p.carId)
    else if (p.paints !== old.paints || p.liveries !== old.liveries || p.finishes !== old.finishes || p.wheels !== old.wheels) { const id = p.carId; this.playerVis.setPaint(p.paints[id], p.liveries[id], p.finishes[id], p.wheels[id], CARS[id]) }
    this.player.manual = p.gearbox === 1
    this.player.assist = ASSISTS[p.assist] || 'tour'
    if (p.camera !== old.camera) { this.rig.mode = p.camera; this.rig.cut() }
    this.input.vibration = p.vibration
    this.audio.setPrefs({ muted: p.muted, sfx: p.sfx, music: p.music, musicOn: p.music > 0 })
    if (p.track !== old.track && this.audio.track !== p.track) this.audio.nextTrack()
    if (p.traffic !== old.traffic && this.mode === 'free') this.resetTraffic()
  }

  // ------------------------------------------------------------------ main loop
  start() {
    if (this.running) return
    this.running = true
    this.lastT = performance.now()
    this.rig.mode = this.prefs.camera
    const loop = (t: number) => {
      this.raf = requestAnimationFrame(loop)
      let dt = (t - this.lastT) / 1000
      const limit = this.prefs.frameLimit
      if (limit === 1 && dt < 1 / 31) return
      if (limit === 0 && dt < 1 / 61) return
      this.lastT = t
      dt = Math.max(0, Math.min(dt, 0.05))
      if (dt === 0) return
      this.frame(dt)
    }
    this.raf = requestAnimationFrame(loop)
  }

  frameNo = 0
  private frame(dt: number) {
    this.frameNo++
    const ui = useUI.getState()
    const menu = !!ui.page
    this.paused = menu
    this.time += dt
    this.input.pollGamepad(dt)
    const ctl = this.input.controls(dt)
    // fixed-step simulation
    if (!this.paused) {
      this.acc += dt
      const step = 1 / 120
      let n = 0
      while (this.acc >= step && n < 8) { this.simulate(step, ctl); this.acc -= step; n++ }
    } else this.acc = 0
    // fps / dynamic resolution — applied BEFORE rendering: resizing clears the canvas, and a resize after the
    // render would present that cleared (black) canvas for a frame
    this.fpsAcc.n++; this.fpsAcc.t += dt
    if (this.fpsAcc.t > 0.5) {
      this.fpsAcc.fps = this.fpsAcc.n / this.fpsAcc.t; this.fpsAcc.n = 0; this.fpsAcc.t = 0
      if (this.prefs.dynamic && !menu) {
        const target = this.prefs.frameLimit === 1 ? 29 : 55
        const ns = this.fpsAcc.fps < target ? Math.max(0.55, this.dynScale - 0.08) : this.fpsAcc.fps > target + 4 ? Math.min(1, this.dynScale + 0.04) : this.dynScale
        if (Math.abs(ns - this.dynScale) > 0.01) { this.dynScale = ns; this.renderer.setPixelRatio(this.pixelRatio * [0.75, 0.9, 1][this.prefs.quality] * ns); this.composer.setSize(window.innerWidth, window.innerHeight) }
      }
    }
    this.updateVisuals(dt)
    this.renderFrame(dt)
    this.updateHud(dt)
  }

  // ------------------------------------------------------------------ simulation
  private simulate(dt: number, ctl: Controls & { analog?: boolean }) {
    const p = this.player
    let c: Controls = { throttle: ctl.throttle, brake: ctl.brake, steer: ctl.steer, hand: ctl.hand }
    // keyboard steering is digital: soften at speed
    if (!ctl.analog) c.steer *= lerp(1, 0.62, smooth(15, 60, Math.abs(p.vx)))
    if (this.cruise && this.mode === 'free') {
      if (c.throttle > 0.1 || c.brake > 0.1 || Math.abs(c.steer) > 0.3) this.setCruise(false)
      else {
        const target = Math.min(this.route.limitAt(p.s) * 0.78, 27)
        const e = target - p.vx
        c = { throttle: clamp(e * 0.25, 0, 0.7), brake: clamp(-e * 0.15, 0, 0.6), steer: 0, hand: 0 }
      }
    }
    p.autopilot = this.cruise
    p.racing = this.mode !== 'free'
    p.wetness = this.weather.wet
    // race/trial start on throttle
    if (!this.started && (this.mode !== 'free')) {
      if (c.throttle > 0.05) { this.started = true; useUI.getState().set({ started: true }); if (this.mode === 'trial') this.flash('Clock running') }
      else { c = { ...c, throttle: 0 }; if (this.mode === 'race') c.brake = Math.max(c.brake, 0.4) }
    }
    if (this.finished) c = { throttle: 0, brake: 0.25, steer: 0, hand: 0 }
    const sBefore = p.s
    p.step(c, dt)
    if (this.started && !this.finished) this.raceClock += dt
    // events
    for (const e of p.events) {
      if (e.type === 'impact') this.onImpact(e.value, 'barrier')
      else if (e.type === 'shift') { this.audio.shift(e.value > 0); if (p.spec.turbo && e.value > 0) this.audio.blowOff() }
    }
    p.events.length = 0
    if (!this.finished) this.drift.update(dt, p)
    // AI
    const others = this.ai.map(a => a.ai)
    const pl = { s: p.s, l: p.l, v: p.vx }
    for (const a of this.ai) {
      if (a.ai.role === 'rival') a.ai.updateRival(dt, this.route, this.started ? this.raceClock : 0, this.weather.wet, others, pl, this.prefs.difficulty)
      else if (a.ai.role === 'traffic') a.ai.updateTraffic(dt, this.route, others, pl)
      if (a.ai.role === 'rival' && !a.ai.finished && a.ai.s >= ROUTE_LENGTH - 0.5) { a.ai.finished = true; a.ai.finishTime = this.raceClock }
    }
    this.collideCars(dt)
    // ghost recording
    if (this.mode === 'trial' && this.started && !this.finished) this.recorder.rec(dt, p.s, p.l, p.psi, p.vx)
    // sectors
    if (this.started && !this.finished && this.mode !== 'free') {
      while (this.nextSector <= 6 && p.s >= this.nextSector * SECTION_LENGTH - 0.5) {
        const t = this.raceClock * 1000 + this.penalty * 1000
        this.sectorTimes.push(t)
        const best = this.prefs.bestSplits[this.nextSector - 1]
        const delta = best ? (t - best) / 1000 : 0
        if (this.nextSector < 6) this.flash(`Sector ${this.nextSector} · ${fmtTime(t)}${best ? (delta < 0 ? '  −' : '  +') + Math.abs(delta).toFixed(3) : ''}`)
        this.nextSector++
        useUI.getState().set({ sectorTimes: [...this.sectorTimes] })
      }
    }
    // overtakes in free drive
    if (this.mode === 'free') for (const a of this.ai) if (a.ai.role === 'traffic' && a.ai.dir > 0) { const before = a.ai.s - sBefore, after = a.ai.s - p.s; if (before > 0 && after <= 0) this.passes++ }
    // finish
    if (!this.finished && p.s >= ROUTE_LENGTH - 0.6) this.finish()
    this.impactCooldown = Math.max(0, this.impactCooldown - dt)
  }

  private collideCars(dt: number) {
    const p = this.player
    for (const a of this.ai) {
      const o = a.ai
      if (o.role === 'ghost') continue
      const ds = o.s - p.s
      if (Math.abs(ds) > 7) continue
      const dl = o.l - p.l
      const ext = 2.0 + Math.abs(Math.sin(p.psi)) * 1.4
      const penS = 4.75 - Math.abs(ds), penL = ext - Math.abs(dl)
      if (penS <= 0 || penL <= 0) continue
      const cp = Math.cos(p.psi), spsi = Math.sin(p.psi)
      let pAlong = p.vx * cp - p.vy * spsi, pLat = p.vx * spsi + p.vy * cp
      let oAlong = o.v * o.dir, oLat = o.lv
      let imp = 0
      if (penL < penS * 0.6) {
        const sgn = Math.sign(dl) || 1
        p.l -= sgn * penL * 0.5; o.l += sgn * penL * 0.5
        const rel = (pLat - oLat) * sgn
        if (rel > 0) { imp = rel; const j = rel * 0.65; pLat -= j * sgn; oLat += j * sgn }
        pAlong *= 1 - 0.3 * dt;
      } else {
        const sgn = Math.sign(ds) || 1
        p.s -= sgn * penS * 0.5; o.s += sgn * penS * 0.5
        const rel = (pAlong - oAlong) * sgn
        if (rel > 0) { imp = rel; const j = rel * 0.62; pAlong -= j * sgn; oAlong += j * sgn }
      }
      const c2 = Math.cos(p.psi), s2 = Math.sin(p.psi)
      p.vx = pAlong * c2 + pLat * s2; p.vy = -pAlong * s2 + pLat * c2
      o.v = Math.max(0, oAlong * o.dir); o.lv = oLat
      if (imp > 1.5 && this.impactCooldown <= 0) { this.impactCooldown = 0.25; p.impact(imp, dl > 0 ? 1 : -1); this.onImpact(imp, 'car') }
    }
    for (const e of p.events) if (e.type === 'impact') { /* already handled */ }
    p.events.length = 0
  }

  private onImpact(speed: number, kind: 'barrier' | 'car') {
    this.audio.impact(speed, kind)
    if (speed > 2) this.drift.fail(kind === 'car' ? 'Contact' : 'Hit the wall')
    this.input.rumble(clamp(speed / 15, 0.2, 1), 0.6, 160)
    if (this.mode === 'trial' && this.started && speed > 6) { this.penalty += speed > 14 ? 2 : 1; }
    const w = this.player.warning
    if (w) this.signal()
  }

  private finish() {
    this.finished = true
    const p = this.player
    const ui = useUI.getState()
    const time = (this.raceClock + this.penalty) * 1000
    let record = false
    let place = 1, gap = 0
    if (this.mode === 'trial') {
      if (!this.prefs.best || time < this.prefs.best) {
        record = true
        ui.setPref('best', time)
        ui.setPref('bestSplits', [...this.sectorTimes])
        try { localStorage.setItem('grand-velocity-ghost', JSON.stringify(this.recorder.data)) } catch { /* ignore */ }
      }
    }
    if (this.mode === 'race') {
      const rivalsAhead = this.ai.filter(a => a.ai.role === 'rival' && a.ai.finished && a.ai.finishTime < this.raceClock)
      place = rivalsAhead.length + 1
      const leader = rivalsAhead.sort((a, b) => a.ai.finishTime - b.ai.finishTime)[0]
      gap = leader ? this.raceClock - leader.ai.finishTime : 0
    }
    this.drift.bank()
    this.handleDriftEvents()
    ui.set({ finished: true, result: { time: this.mode === 'free' ? this.raceClockFree() * 1000 : time, distance: ROUTE_LENGTH - this.entry, peak: p.peak, penalty: this.penalty, passes: this.passes, place, gap, record, mode: this.mode, drift: this.drift.total, driftBest: this.drift.best }, place })
    this.updateStandings()
    setTimeout(() => this.openMenu('finish'), 1200)
  }
  private freeClock = 0
  private raceClockFree() { return this.freeClock }

  // ------------------------------------------------------------------ visuals
  private updateVisuals(dt: number) {
    const p = this.player
    const pose = p.pose(this.pose)
    const lamps = this.nightFactor > 0.3 || this.tunnel > 0.2 || this.weather.rain > 0.5 ? 1 : 0
    this.playerVis.update(pose, p.wheelF, p.wheelR, p.steer, p.brakeLight, lamps, p.reverseLight)
    if (!this.paused && !this.finished) this.freeClock += dt
    this.tyreEffects(dt, pose)
    // AI visuals with LOD
    const cam = this.rig.camera.position
    const tmp = { x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0 }
    for (const a of this.ai) {
      const o = a.ai
      if (o.role === 'ghost' && this.ghostData) {
        const g = GhostRecorder.sample(this.ghostData, this.raceClock)
        o.s = g.s; o.l = g.l; o.psi = g.psi; o.v = g.v
        o.wheelF = (o.wheelF + g.v / 0.339 * dt) % 6.283; o.wheelR = o.wheelF
        const f = this.route.frame(o.s, f0); o.y = f.y + Math.tan(f.bank) * o.l + 0.04; o.pitch = Math.atan(f.grade); o.roll = f.bank
      }
      o.pose(this.route, tmp)
      const d = Math.hypot(tmp.x - cam.x, tmp.z - cam.z)
      const wantLite = d < 40
      if (o.role === 'ghost') {
        if (!a.lite) { a.lite = new CarVisual(this.templates.far, 'far', SVJ_INFO, { ghost: true }); a.lite.setPaint(a.paint, 0); this.scene.add(a.lite.root) }
        a.lite.root.visible = this.started && !this.finished && Math.abs(o.s - p.s) > 0.5
        a.lite.update(tmp, o.wheelF, o.wheelR, o.steer, 0, 0, 0)
        continue
      }
      const vis = d > 1600 ? null : wantLite ? (a.lite ||= this.makeAIVisual(a, 'lite')) : (a.far ||= this.makeAIVisual(a, 'far'))
      if (a.lite) a.lite.root.visible = vis === a.lite
      if (a.far) a.far.root.visible = vis === a.far
      if (vis) vis.update(tmp, o.wheelF, o.wheelR, o.steer, o.brake, this.nightFactor > 0.3 || this.tunnel > 0.2 ? 1 : 0, 0)
    }
    // environment
    this.updateLighting(dt, false)
    const cpos = this.rig.camera.position
    this.camVel.copy(cpos).sub(this.camPrev).divideScalar(Math.max(dt, 1e-3)); this.camPrev.copy(cpos)
    this.weather.update(dt, this.prefs.weather, p.s, this.tunnel, cpos, this.camVel, this.time, this.light.hemiSky)
    this.terrain.update(cpos)
    if (!this.paused) this.tickTraffic(dt)
    this.road.update(p.s, this.nightFactor, this.tunnel)
    this.landmarks.night = this.nightFactor
    this.landmarks.update(this.time, dt)
    windUniform.value = this.time
    G.uWeather.value.z = this.time
    tunnelLamp.value = 1
    // lights following the car
    const sunDir = this.light.sunDir
    const center = new THREE.Vector3(pose.x, pose.y, pose.z).addScaledVector(new THREE.Vector3(Math.sin(pose.yaw), 0, Math.cos(pose.yaw)), 12)
    const texel = 92 / this.sun.shadow.mapSize.x
    center.x = Math.round(center.x / texel) * texel; center.z = Math.round(center.z / texel) * texel
    this.sun.target.position.copy(center)
    this.sun.position.copy(center).addScaledVector(sunDir, 250)
    // tunnel light & headlights
    this.tunnelLight.position.set(pose.x, pose.y + 5, pose.z)
    this.tunnelLight.intensity = this.tunnel * (40 + 25 * Math.pow(Math.max(0, Math.cos((p.s % 12) / 12 * Math.PI * 2)), 6))
    const fwd = new THREE.Vector3(Math.sin(pose.yaw), 0, Math.cos(pose.yaw))
    this.headLight.position.set(pose.x, pose.y + 0.75, pose.z).addScaledVector(fwd, 2.2)
    this.headLight.target.position.copy(this.headLight.position).addScaledVector(fwd, 25).add(new THREE.Vector3(0, -2.2, 0))
    this.headLight.intensity = lamps ? 60 + 140 * this.nightFactor : 0
    // camera
    const info = { speed: p.vx, slide: p.slide, look: this.input.look, lookBack: this.input.lookBack, shake: this.paused ? 0 : p.vibration * (this.rig.mode >= 2 ? 0.5 : 1) + (p.contact ? 0.015 : 0), heightAt: (x: number, z: number) => this.terrain.heightAt(x, z), steer: p.steer }
    this.rig.update(dt, pose, info)
    // post fx
    const sp = Math.abs(p.vx)
    this.speedBlur.uniforms.get('strength')!.value = this.prefs.motion && !this.paused && this.rig.mode <= 1 ? smooth(35, 90, sp) * 0.06 : this.prefs.motion && !this.paused ? smooth(35, 90, sp) * 0.035 : 0
    // audio
    const others: { dist: number; pan: number; speed: number; rpm: number }[] = []
    const camR = new THREE.Vector3(1, 0, 0).applyQuaternion(this.rig.camera.quaternion)
    const near = this.ai.filter(a => a.ai.role !== 'ghost').map(a => { a.ai.pose(this.route, tmp); const dx = tmp.x - cpos.x, dz = tmp.z - cpos.z; return { d: Math.hypot(dx, dz), pan: (dx * camR.x + dz * camR.z) / Math.max(1, Math.hypot(dx, dz)), v: a.ai.v } }).sort((a, b) => a.d - b.d).slice(0, 2)
    for (const n of near) others.push({ dist: n.d, pan: n.pan, speed: n.v, rpm: 2200 + n.v * 60 })
    const s = p.s
    const audioFrame = {
      rpm: p.rpm, redline: p.spec.redline, load: Math.max(p.driveLoad, p.throttle * 0.6), cut: p.shift > 0 ? 1 : 0, boost: p.boost, turbo: p.spec.turbo, limiter: p.rpm > p.spec.redline * 0.99,
      speed: p.vx, slip: p.slip, drift: p.drifting, surface: p.surface, scrape: p.scrape, tunnel: this.tunnel, village: rangeWeight(s, VILLAGES, 60), rain: this.weather.rain,
      forest: (s > 3600 && s < 8000 ? 1 : s > 9000 && s < 16500 ? 0.6 : 0.2) * (1 - rangeWeight(s, VILLAGES)), coast: rangeWeight(s, COAST, 300), alpine: smooth(15000, 16500, s) * (1 - smooth(19500, 20500, s)), lake: rangeWeight(s, LAKESIDE, 200),
      waterfallDist: this.landmarks.waterfallPos.distanceTo(cpos), paused: this.paused, interior: this.rig.isInterior, camSpeed: this.camVel.length(), others,
    }
    this.audio.update(audioFrame, dt)
    // section change messages
    const sec = sectionAt(s)
    if (sec !== this.lastSection) { if (this.lastSection >= 0 && !this.paused) this.flash(SECTIONS[sec].name + ' · ' + SECTIONS[sec].label); this.lastSection = sec }
    for (let i = 0; i < LOOKOUTS.length; i++) { const lo = LOOKOUTS[i]; if (!this.lookoutShown.has(i) && s > lo.s - 160 && s < lo.s) { this.lookoutShown.add(i); if (this.mode === 'free') this.flash(lo.name) } }
    // signal (damage)
    if (this.player.warning) this.signal(); else this.clearSignal()
  }

  /** tyre smoke / dust and skid marks from the rear wheels' contact patches */
  private smokeAcc = 0
  private tmpV = new THREE.Vector3()
  private tyreEffects(dt: number, pose: { yaw: number }) {
    const p = this.player
    if (!this.paused) {
      const slip = p.rearSlip
      const onRoad = p.surface === 'asphalt'
      const sp = p.speed
      const sy = Math.sin(pose.yaw), cy = Math.cos(pose.yaw)
      // world velocity of the car, so puffs drift away in its wake
      const vwx = sy * p.vx + cy * p.vy, vwz = cy * p.vx - sy * p.vy
      const dust = !onRoad && sp > 4
      const amount = onRoad ? smooth(0.18, 0.75, slip) : dust ? smooth(4, 20, sp) * 0.6 : 0
      this.smokeAcc = Math.min(this.smokeAcc + amount * (onRoad ? 46 : 26) * dt, 6)
      const contacts = this.playerVis.contactPoints(true)
      this.playerVis.chassis.updateWorldMatrix(true, false)
      const mark = onRoad ? smooth(0.22, 0.7, slip) : 0
      for (let i = 0; i < contacts.length; i++) {
        const c = contacts[i]
        const w = this.tmpV.copy(c.local); this.playerVis.chassis.localToWorld(w)
        this.skids.lay(i, w.x, w.y + 0.015, w.z, sy, cy, c.width * 0.85, mark)
      }
      while (this.smokeAcc >= 1 && contacts.length) {
        this.smokeAcc -= 1
        const c = contacts[Math.floor(Math.random() * contacts.length)]
        const w = this.tmpV.copy(c.local); this.playerVis.chassis.localToWorld(w)
        this.smoke.emit(w.x, w.y, w.z, vwx, vwz, amount, dust)
      }
      this.skids.flush()
    }
    this.smoke.setLight((1 - this.nightFactor * 0.7) * (1 - this.tunnel * 0.6) * (0.75 + 0.25 * (1 - this.weather.overcast)))
    this.smoke.update(this.paused ? 0 : dt)
  }

  private driftFlash = { text: '', kind: '', t: 0 }
  private handleDriftEvents() {
    const ev = this.drift.events
    for (const e of ev) {
      if (e.type === 'bank') {
        if (e.value > (this.prefs.bestDrift || 0) && e.value >= 1000) { useUI.getState().setPref('bestDrift', e.value); this.driftFlash = { text: '+' + fmtPoints(e.value), kind: 'record', t: 2.4 } }
        else this.driftFlash = { text: '+' + fmtPoints(e.value), kind: 'banked', t: 1.8 }
      } else if (e.type === 'lost') { if (e.value > 0) this.driftFlash = { text: e.reason || 'Drift lost', kind: 'lost', t: 1.8 } }
      else if (e.type === 'transition') this.driftFlash = { text: 'Transition +' + e.value, kind: 'tick', t: 0.9 }
      else if (e.type === 'mult') this.driftFlash = { text: 'Multiplier ×' + e.value, kind: 'tick', t: 0.9 }
    }
    ev.length = 0
  }

  private makeAIVisual(a: AIEntry, lod: 'lite' | 'far') {
    const v = new CarVisual(this.templates[lod], lod, SVJ_INFO)
    v.setPaint(a.paint, a.livery === 2 ? 0 : a.livery)
    this.scene.add(v.root)
    return v
  }

  updateLighting(dt: number, force: boolean) {
    const s = this.player ? this.player.s : 0
    const skyPref = this.prefs.sky
    let elev: number, az: number
    if (skyPref === 0) ({ elev, az } = journeySun(s))
    else if (skyPref === 1) { elev = 33; az = 0.3 } else { elev = 3.2; az = 1.55 }
    const over = this.weather.overcast
    this.light = lightingFor(elev, az, over, this.light)
    const L = this.light
    // tunnel attenuation (camera inside)
    const camS = this.player ? this.player.s : 0
    const tw = this.player ? rangeWeight(camS, TUNNELS, 18) : 0
    this.tunnel = force ? tw : damp(this.tunnel, tw, 4, dt)
    this.nightFactor = smooth(9, 1.5, elev) * (1 - 0.3 * over) + over * 0.25
    this.sun.color.copy(L.sun); this.sun.intensity = L.sunI * (1 - this.tunnel * 0.95)
    this.hemi.color.copy(L.hemiSky); this.hemi.groundColor.copy(L.hemiGround); this.hemi.intensity = L.hemiI * 0.55 * (1 - this.tunnel * 0.8)
    G.uSunDir.value.x = L.sunDir.x; G.uSunDir.value.y = L.sunDir.y; G.uSunDir.value.z = L.sunDir.z
    G.uSunColor.value.x = L.sun.r * (0.6 + L.sunI * 0.1); G.uSunColor.value.y = L.sun.g * (0.6 + L.sunI * 0.1); G.uSunColor.value.z = L.sun.b * (0.6 + L.sunI * 0.1)
    G.uFogColor.value.x = L.fog.r; G.uFogColor.value.y = L.fog.g; G.uFogColor.value.z = L.fog.b
    G.uSkyTop.value.x = L.zenith.r; G.uSkyTop.value.y = L.zenith.g; G.uSkyTop.value.z = L.zenith.b
    G.uSkyHorizon.value.x = L.horizon.r; G.uSkyHorizon.value.y = L.horizon.g; G.uSkyHorizon.value.z = L.horizon.b
    const altitude = this.player ? this.player.y : 60
    G.uFogParams.value.x = (0.00016 + over * 0.00034 + this.weather.rain * 0.0004) * (1 + smooth(380, 450, altitude) * 0.5)
    G.uFogParams.value.y = 0.0022; G.uFogParams.value.z = 30
    G.uWeather.value.w = this.tunnel
    ;(this.sky.material as THREE.ShaderMaterial).uniforms.uSunI.value = L.sunI / 4
    ;(this.sky.material as THREE.ShaderMaterial).uniforms.uCover.value = 0.42 + over * 0.4
    const exposure = L.exposure * (1 + this.tunnel * 0.9)
    this.renderer.toneMappingExposure = force ? exposure : damp(this.renderer.toneMappingExposure, exposure, 1.5, dt)
    this.scene.environmentIntensity = (1 - this.tunnel * 0.85) * (0.9 + 0.2 * (1 - over))
    // environment map refresh
    if (force || ((Math.abs(this.lastEnv.elev - elev) > 0.8 || Math.abs(this.lastEnv.over - over) > 0.06) && this.time - this.lastEnv.t > 1.2)) {
      this.lastEnv = { elev, over, t: this.time }
      const envSky = this.envScene.children[0] as THREE.Mesh
      ;(envSky.material as THREE.ShaderMaterial).uniforms.uSunI.value = L.sunI / 4
      ;(envSky.material as THREE.ShaderMaterial).uniforms.uCover.value = 0.42 + over * 0.4
      const ground = this.envScene.userData.ground as THREE.Mesh
      ;(ground.material as THREE.MeshBasicMaterial).color.copy(L.hemiGround).multiplyScalar(0.6 + L.sunI * 0.08)
      const rt = this.pmrem.fromScene(this.envScene, 0, 1, 50000, { size: 128 })
      this.scene.environment = rt.texture
      this.envRT?.dispose(); this.envRT = rt
    }
  }

  private renderFrame(dt: number) {
    if (this.dofPass.enabled) {
      const fd = [3, 6, 12, 30][this.photo.focus] || 6
      this.dof.cocMaterial.worldFocusDistance = fd
      this.dof.cocMaterial.worldFocusRange = [0, 8, 3.5, 1.6][this.photo.aperture] * fd
      this.dof.bokehScale = [0, 2, 3.5, 5][this.photo.aperture]
    }
    this.composer.render(dt)
  }

  // ------------------------------------------------------------------ HUD
  private updateHud(dt: number) {
    const p = this.player
    const imp = this.prefs.imperial
    const kmh = Math.abs(p.vx) * 3.6
    const sp = Math.round(imp ? kmh * 0.621371 : kmh)
    const set = (k: string, v: string) => { const el = hudRefs[k]; if (el && el.textContent !== v) el.textContent = v }
    set('speed', String(sp))
    set('units', imp ? 'mph' : 'km/h')
    const g = p.gear === -1 ? 'R' : Math.abs(p.vx) < 0.3 && p.throttle < 0.05 && p.gear === 1 ? 'N' : String(p.gear)
    set('gear', g)
    const needle = hudRefs['needle'] as SVGGElement | null
    const tm = this.tachMax
    const rn = clamp(p.rpm / 1000, 0, tm)
    if (needle) needle.setAttribute('transform', `rotate(${(-125 + rn / tm * 250).toFixed(2)} 132 132)`)
    const arc = hudRefs['rpmArc'] as SVGPathElement | null
    if (arc) { const L = 470; arc.style.strokeDashoffset = String(L - L * clamp(p.rpm / (tm * 1000), 0, 1)); arc.style.stroke = p.rpm > p.spec.redline * 0.9 ? '#ff6a4d' : '#f2f4f5' }
    this.updateDriftHud(dt)
    const abs = hudRefs['abs'], tcs = hudRefs['tcs']
    if (abs) abs.classList.toggle('active', p.abs > 0.4)
    if (tcs) tcs.classList.toggle('active', p.tcs > 0.4)
    set('driveMode', this.cruise ? 'cruise' : p.assist)
    const gearEl = hudRefs['gear']; if (gearEl) gearEl.classList.toggle('shiftReady', p.manual && p.rpm > p.spec.redline * 0.93 && p.gear > 0 && p.gear < p.spec.gears.length)
    // objective
    const s = p.s
    const sec = sectionAt(s)
    set('place', SECTIONS[sec].name)
    const nextName = sec < 5 ? SECTIONS[sec + 1].name : FINISH_NAME
    set('next', nextName)
    const remain = (sec < 5 ? (sec + 1) * SECTION_LENGTH : ROUTE_LENGTH) - s
    set('remain', fmtDist(remain, imp))
    const prog = hudRefs['progress'] as HTMLElement | null
    if (prog) prog.style.transform = `scaleX(${clamp((s - sec * SECTION_LENGTH) / SECTION_LENGTH, 0.01, 1).toFixed(3)})`
    // timer
    if (this.mode !== 'free') {
      set('chrono', fmtTime((this.raceClock + this.penalty) * 1000))
      if (this.mode === 'trial') {
        set('discipline', 'Time trial')
        const best = this.prefs.bestSplits
        let rival = ''
        if (this.ghostData && this.started) {
          const gs = GhostRecorder.sample(this.ghostData, this.raceClock)
          const dsec = (p.s - gs.s) / Math.max(10, Math.abs(p.vx))
          rival = (dsec >= 0 ? '−' : '+') + Math.abs(dsec).toFixed(2) + ' s ghost'
          const r = hudRefs['rival']; if (r) r.classList.toggle('ahead', dsec >= 0)
        } else if (best.length) rival = 'Best ' + fmtTime(this.prefs.best)
        set('rival', rival)
        set('penalty', this.penalty ? `+${this.penalty} s penalty` : '')
      } else {
        set('discipline', 'Road race')
        set('rival', ''); set('penalty', '')
      }
    }
    // position
    if (this.mode === 'race') { this.updateStandings(); const st = useUI.getState(); set('rank', String(st.place)); set('field', '/ ' + st.field) }
    // now message
    const now = hudRefs['now']
    if (now) { if (this.nowMsg.t > 0) { this.nowMsg.t -= dt; now.textContent = this.nowMsg.text; now.classList.add('in') } else now.classList.remove('in') }
    // fps
    if (this.prefs.fps) set('fps', Math.round(this.fpsAcc.fps) + ' FPS')
    // minimap
    this.drawMinimap()
  }

  private updateDriftHud(dt: number) {
    this.handleDriftEvents()
    const el = hudRefs['drift'] as HTMLElement | null
    if (!el) return
    const d = this.drift, f = this.driftFlash
    if (f.t > 0) f.t = Math.max(0, f.t - dt)
    const set = (k: string, v: string) => { const e = hudRefs[k]; if (e && e.textContent !== v) e.textContent = v }
    const live = d.live
    const done = !live && f.t > 0 && f.kind !== 'tick'
    el.classList.toggle('on', live || done)
    el.classList.toggle('banked', done && (f.kind === 'banked' || f.kind === 'record'))
    el.classList.toggle('lost', done && f.kind === 'lost')
    el.classList.toggle('sliding', live && d.sliding)
    if (live) {
      set('driftPts', fmtPoints(d.pending))
      set('driftMult', '×' + d.mult)
      set('driftLabel', f.t > 0 && f.kind === 'tick' ? f.text : d.sliding ? `Drift · ${Math.round(d.angle)}°` : 'Link the next one')
    } else if (done) {
      set('driftPts', f.kind === 'lost' ? '0' : f.text)
      set('driftMult', '')
      set('driftLabel', f.kind === 'record' ? 'New best drift' : f.kind === 'banked' ? 'Drift banked' : f.text)
    }
    const link = hudRefs['driftLink'] as HTMLElement | null
    if (link) link.style.transform = `scaleX(${live ? (d.sliding ? 1 : clamp(d.grace / 1.6, 0, 1)).toFixed(3) : '0'})`
    set('driftTotal', d.total > 0 ? 'Session ' + fmtPoints(d.total) : '')
  }

  private standTimer = 0
  updateStandings() {
    this.standTimer += 1
    if (this.standTimer % 10 !== 0 && !this.finished) return
    const p = this.player
    const list: Standing[] = [{ name: 'You', paint: this.prefs.paints[this.prefs.carId], carId: this.prefs.carId, gap: 0, finished: this.finished, time: this.raceClock * 1000, player: true, s: p.s }]
    for (const a of this.ai) if (a.ai.role === 'rival') list.push({ name: a.ai.name, paint: a.paint, carId: a.ai.carId, gap: 0, finished: a.ai.finished, time: a.ai.finishTime * 1000, player: false, s: a.ai.s })
    list.sort((a, b) => (a.finished && b.finished) ? a.time - b.time : a.finished ? -1 : b.finished ? 1 : b.s - a.s)
    const lead = list[0]
    for (const e of list) e.gap = e.finished && lead.finished ? (e.time - lead.time) / 1000 : (lead.s - e.s) / Math.max(20, Math.abs(p.vx))
    const place = list.findIndex(e => e.player) + 1
    const st = useUI.getState()
    if (st.place !== place || st.standings.length !== list.length || this.standTimer % 30 === 0) st.set({ place, field: list.length, standings: list })
  }

  flash(text: string) { this.nowMsg = { text, t: 4.2 } }
  private signalText = ''
  signal() {
    const w = this.player.warning
    const msgs: Record<string, [string, string]> = {
      'tyre-fl': ['Front left losing pressure', 'Press R to repair'], 'tyre-fr': ['Front right losing pressure', 'Press R to repair'],
      'tyre-rl': ['Rear left losing pressure', 'Press R to repair'], 'tyre-rr': ['Rear right losing pressure', 'Press R to repair'],
      align: ['Steering knocked out of alignment', 'Press R to repair'], engine: ['Engine damaged', 'Press R to repair'],
      wrecked: ['Car wrecked', 'Press R to recover'], stuck: ['Off the road', 'Press R to recover'],
    }
    const m = msgs[w]; if (!m) return
    const key = m[0]
    if (this.signalText === key) return
    this.signalText = key
    const el = hudRefs['signal'] as HTMLButtonElement | null
    if (el) { el.hidden = false; el.disabled = false; el.classList.toggle('severe', w === 'wrecked' || w === 'engine'); el.innerHTML = `<svg class="axle" viewBox="0 0 22 32" fill="none" stroke="currentColor" stroke-width="1.6"><rect x="2" y="2" width="5" height="9" rx="1.5"/><rect x="15" y="2" width="5" height="9" rx="1.5"/><rect x="2" y="21" width="5" height="9" rx="1.5"/><rect x="15" y="21" width="5" height="9" rx="1.5"/><path d="M7 6.5h8M11 6.5v19M7 25.5h8"/></svg><span><b>${m[0]}</b><small>${m[1]}</small></span>` }
  }
  clearSignal() { if (!this.signalText) return; this.signalText = ''; const el = hudRefs['signal'] as HTMLButtonElement | null; if (el) { el.hidden = true; el.disabled = true; el.innerHTML = '' } }

  // ------------------------------------------------------------------ minimap
  private buildMinimapBase() {
    const far = this.terrain.farMesh!
    const pos = far.geometry.attributes.position
    // reconstruct grid from far mesh (row-major nx * nz)
    let nx = 1; const z0 = pos.getZ(0); while (nx < pos.count && Math.abs(pos.getZ(nx) - z0) < 1e-3) nx++
    const nz = Math.floor(pos.count / nx)
    const x0 = pos.getX(0), zz0 = pos.getZ(0), step = pos.getX(1) - pos.getX(0)
    const scale = 6 // metres per pixel
    const W = Math.ceil((nx - 1) * step / scale), H = Math.ceil((nz - 1) * step / scale)
    const c = document.createElement('canvas'); c.width = W; c.height = H
    const g = c.getContext('2d')!
    const img = g.createImageData(W, H)
    const hAt = (x: number, z: number) => {
      const fx = (x - x0) / step, fz = (z - zz0) / step
      const ix = clamp(Math.floor(fx), 0, nx - 2), iz = clamp(Math.floor(fz), 0, nz - 2), tx = fx - ix, tz = fz - iz
      const k = iz * nx + ix
      return (pos.getY(k) * (1 - tx) + pos.getY(k + 1) * tx) * (1 - tz) + (pos.getY(k + nx) * (1 - tx) + pos.getY(k + nx + 1) * tx) * tz
    }
    const hs = new Float32Array(W * H)
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) hs[j * W + i] = hAt(x0 + i * scale, zz0 + j * scale)
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const k = j * W + i, h = hs[k], x = x0 + i * scale, z = zz0 + j * scale
      const wl = this.gen.waterBodyLevel(x, z)
      const o = k * 4
      if (wl !== null && h < wl + 0.5) { img.data[o] = 38; img.data[o + 1] = 92; img.data[o + 2] = 104; img.data[o + 3] = 235; continue }
      const hr = hs[k + (i < W - 1 ? 1 : 0)], hd = hs[k + (j < H - 1 ? W : 0)]
      const contour = Math.floor(h / 30) !== Math.floor(hr / 30) || Math.floor(h / 30) !== Math.floor(hd / 30)
      const shade = clamp(0.5 + (h - hr) * 0.04 + (h - hd) * 0.03, 0.2, 0.9)
      const v = 30 + shade * 26
      img.data[o] = v; img.data[o + 1] = v + 3; img.data[o + 2] = v + 6; img.data[o + 3] = 225
      if (contour) { img.data[o] += 26; img.data[o + 1] += 26; img.data[o + 2] += 26 }
    }
    g.putImageData(img, 0, 0)
    this.minimap = { canvas: c, ox: x0, oz: zz0, scale }
  }

  private drawMinimap() {
    const cv = hudRefs['map'] as HTMLCanvasElement | null
    if (!cv || !this.minimap || this.prefs.layout === 1) return
    const g = cv.getContext('2d')!
    const W = cv.width, R = W / 2
    const p = this.player, pose = this.pose
    const mm = this.minimap
    const zoom = 1.9 // screen px per map px
    g.clearRect(0, 0, W, W)
    g.save()
    g.beginPath(); g.arc(R, R, R - 3, 0, Math.PI * 2); g.clip()
    g.fillStyle = 'rgba(16,22,28,0.82)'; g.fillRect(0, 0, W, W)
    g.translate(R, R * 1.22)
    g.rotate(pose.yaw + Math.PI) // heading up
    g.scale(zoom, zoom)
    const mx = (pose.x - mm.ox) / mm.scale, mz = (pose.z - mm.oz) / mm.scale
    g.drawImage(mm.canvas, -mx, -mz)
    // route behind / ahead
    const line = (a: number, b: number, color: string, w: number) => {
      g.beginPath()
      for (let s = Math.max(0, a); s <= Math.min(ROUTE_LENGTH, b); s += 8) { const f = this.route.frame(s, f0); const x = (f.x - pose.x) / mm.scale, z = (f.z - pose.z) / mm.scale; if (s === Math.max(0, a)) g.moveTo(x, z); else g.lineTo(x, z) }
      g.strokeStyle = color; g.lineWidth = w / zoom; g.lineJoin = 'round'; g.lineCap = 'round'; g.stroke()
    }
    line(p.s - 1600, p.s, 'rgba(240,242,244,0.85)', 4)
    line(p.s, p.s + 2600, '#ffb512', 5)
    // rivals
    for (const a of this.ai) {
      if (a.ai.role === 'traffic') continue
      if (Math.abs(a.ai.s - p.s) > 1500) continue
      const f = this.route.frame(a.ai.s, f0)
      g.fillStyle = a.ai.role === 'ghost' ? 'rgba(150,240,230,0.9)' : PAINTS[a.paint][1]
      g.beginPath(); g.arc((f.x + f.nx * a.ai.l - pose.x) / mm.scale, (f.z + f.nz * a.ai.l - pose.z) / mm.scale, 6 / zoom, 0, Math.PI * 2); g.fill()
    }
    g.restore()
    // player arrow
    g.save(); g.translate(R, R * 1.22)
    g.fillStyle = '#fff'; g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 2
    g.beginPath(); g.moveTo(0, -13); g.lineTo(9, 10); g.lineTo(0, 5); g.lineTo(-9, 10); g.closePath(); g.stroke(); g.fill()
    g.restore()
    // ring + north
    g.strokeStyle = 'rgba(255,255,255,0.45)'; g.lineWidth = 3; g.beginPath(); g.arc(R, R, R - 3, 0, Math.PI * 2); g.stroke()
    const na = -(pose.yaw + Math.PI) - Math.PI / 2 + Math.PI
    const nxp = R + Math.cos(na - Math.PI) * (R - 3), nyp = R + Math.sin(na - Math.PI) * (R - 3)
    g.fillStyle = '#1b2228'; g.beginPath(); g.arc(nxp, nyp, 15, 0, Math.PI * 2); g.fill()
    g.strokeStyle = 'rgba(255,255,255,.6)'; g.lineWidth = 2; g.stroke()
    g.fillStyle = '#fff'; g.font = '600 17px Bahnschrift, Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('N', nxp, nyp + 1)
  }

  // ------------------------------------------------------------------ actions & modes
  onAction(a: Action) {
    const ui = useUI.getState()
    if (ui.page) return // menu handles its own actions via the overlay
    switch (a) {
      case 'pause': this.openMenu('pause'); break
      case 'camera': { const m = (this.rig.mode + 1) % CAMERA_NAMES.length; this.rig.mode = m; this.rig.cut(); this.flash(CAMERA_NAMES[m] + ' camera'); break }
      case 'recover': this.recover(); break
      case 'photo': this.openMenu('photo'); break
      case 'hud': this.hudVisible = !this.hudVisible; useUI.getState().set({ hud: this.hudVisible }); break
      case 'mute': ui.setPref('muted', !ui.prefs.muted); break
      case 'nextSong': this.audio.nextTrack(); ui.setPref('track', this.audio.track); this.flash('♪ ' + TRACKS[this.audio.track].name + ' — ' + TRACKS[this.audio.track].artist); break
      case 'fullscreen': toggleFullscreen(); break
      case 'cruise': if (this.mode === 'free') this.setCruise(!this.cruise); else this.flash('Cruise is off in events'); break
      case 'shiftUp': if (this.player.manual) this.queueShift(1); break
      case 'shiftDown': if (this.player.manual) this.queueShift(-1); break
      case 'handling': { const n = (this.prefs.assist + 1) % ASSISTS.length; ui.setPref('assist', n); this.flash(ASSIST_NAMES[n] + ' handling' + (n === 2 ? ' · handbrake or lift to slide' : '')); break }
    }
  }
  private shiftReq = 0
  private queueShift(d: number) {
    const p = this.player
    const g = p.gear
    if (d > 0 && g < p.spec.gears.length && g > 0) { p.gear = g + 1; p.shift = p.shiftLen; this.audio.shift(true); if (p.spec.turbo) this.audio.blowOff() }
    if (d < 0 && g > 1) { const r = Math.abs(p.vx) * 3.6 / p.spec.gears[g - 2]; if (r < 0.985) { p.gear = g - 1; p.shift = p.shiftLen; p.downshift = true; this.audio.shift(false) } else this.flash('Over-rev protected') }
    void this.shiftReq
  }
  setCruise(on: boolean) { this.cruise = on; this.flash(on ? 'Cruise on · any input to take over' : 'Cruise off') }

  recover() {
    const p = this.player
    const s = clamp(p.s - (p.warning === 'wrecked' || p.warning === 'stuck' ? 6 : 0), 0, ROUTE_LENGTH - 10)
    const wasMoving = Math.abs(p.vx) > 5 && !p.wrecked && p.warning !== 'stuck'
    p.reset(s, -1.9, wasMoving ? Math.min(Math.abs(p.vx), 20) : 0)
    this.drift.fail('Recovered'); this.skids.breakAll()
    if (this.mode === 'trial' && this.started) { this.penalty += 5; this.flash('Recovered · +5 s') } else this.flash('Repaired')
    this.clearSignal()
    this.rig.cut()
  }

  openMenu(page: Page) {
    const ui = useUI.getState()
    ui.go(page)
    this.input.clear()
    if (page === 'photo') this.enterPhoto()
    else this.rig.setOrbit(page === 'garage' || page === 'workshop' ? ORBITS.garage : page === 'finish' ? ORBITS.finish : ORBITS.pause)
    this.audio.uiSound('select')
  }
  closeMenu() {
    useUI.getState().close()
    this.rig.setOrbit(null)
    this.dofPass.enabled = false
    this.input.clear()
    this.audio.start()
  }
  setOrbitFor(page: Page) {
    if (page === 'photo') return
    this.rig.setOrbit(page === 'garage' || page === 'workshop' ? ORBITS.garage : page === 'finish' ? ORBITS.finish : ORBITS.pause)
  }
  enterPhoto() { this.rig.setPhotoView(this.rig.mode === 4 ? 3 : 0); this.dofPass.enabled = true }
  photoCamera() { const i = (this.rig.photoIndex + 1) % PHOTO_VIEWS.length; this.rig.setPhotoView(i); return PHOTO_VIEWS[i].name }
  photoLight() { const ui = useUI.getState(); ui.setPref('sky', (ui.prefs.sky + 1) % 3); this.lastEnv.t = -10 }
  savePhoto() {
    this.renderFrame(0)
    const url = this.renderer.domElement.toDataURL('image/jpeg', 0.92)
    const a = document.createElement('a'); a.href = url; a.download = `grand-velocity-${Date.now()}.jpg`; a.click()
  }

  /** start a new drive (free/trial/race) at distance s */
  newDrive(mode: 'free' | 'trial' | 'race', s = 0) {
    this.mode = mode
    this.started = mode === 'free'
    this.finished = false
    this.raceClock = 0; this.freeClock = 0; this.penalty = 0; this.passes = 0; this.entry = s
    this.sectorTimes = []; this.nextSector = Math.floor(s / SECTION_LENGTH) + 1
    this.recorder = new GhostRecorder()
    this.drift.reset(); this.driftFlash.t = 0; this.skids.clear(); this.smoke.clear()
    this.cruise = false
    this.lookoutShown.clear()
    this.lastSection = sectionAt(s)
    for (const a of this.ai) { a.lite?.dispose(); a.far?.dispose() }
    this.ai = []
    const p = this.player
    p.peak = 0; p.odometer = 0
    if (mode === 'race') {
      p.reset(s + 6, -1.6, 0)
      const grid = [[s + 14, 1.7], [s + 22, -1.6], [s + 30, 1.7], [s + 38, -1.6], [s + 46, 1.7]]
      RIVALS.forEach((rv, i) => {
        const ai = new AICar('rival', CARS[rv.carId])
        ai.s = grid[i][0]; ai.l = grid[i][1]; ai.targetL = ai.l; ai.name = rv.name; ai.aiIndex = i; ai.carId = rv.carId
        this.ai.push({ ai, lite: null, far: null, paint: rv.paint, livery: 0 })
      })
      // slow cars in a couple of tunnels
      for (const [a] of TUNNELS) if (a > s + 500 && Math.random() < 0.7) { const t = new AICar('traffic', { ...TRAFFIC_SPEC, speed: 55 }); t.s = a + 40; t.dir = 1; t.l = -1.85; t.targetL = -1.85; t.v = 15; t.aiIndex = a; this.ai.push({ ai: t, lite: null, far: null, paint: 4 + (a % 3), livery: 0 }) }
      useUI.getState().set({ place: 6, field: 6 })
    } else {
      p.reset(s + (s === 0 ? 18 : 0), -1.9, 0)
    }
    if (mode === 'trial') {
      const rivalPref = this.prefs.rival
      let ghost: number[] | null = null
      try { const raw = localStorage.getItem('grand-velocity-ghost'); if (raw) ghost = JSON.parse(raw) } catch { /* ignore */ }
      this.ghostData = rivalPref === 2 ? null : (rivalPref === 0 && ghost) ? ghost : null
      if (this.ghostData) { const g = new AICar('ghost', CARS[this.prefs.carId]); this.ai.push({ ai: g, lite: null, far: null, paint: 4, livery: 0 }) }
      else if (rivalPref !== 2) { // pace car: a fast AI rival
        const pc = new AICar('rival', CARS[0]); pc.s = s + 10; pc.l = 1.5; pc.targetL = 1.5; pc.name = 'Pace car'; pc.aiIndex = 1
        this.ai.push({ ai: pc, lite: null, far: null, paint: 2, livery: 0 })
      }
    } else this.ghostData = null
    if (mode === 'free') this.resetTraffic()
    const ui = useUI.getState()
    ui.set({ mode, started: this.started, finished: false, result: null, sectorTimes: [], standings: [] })
    this.rig.cut()
    this.flash(mode === 'trial' ? 'Time trial · the clock starts on throttle' : mode === 'race' ? 'Road race · start on throttle' : SECTIONS[sectionAt(s)].name)
  }

  resetTraffic() {
    this.ai = this.ai.filter(a => { if (a.ai.role === 'traffic') { a.lite?.dispose(); a.far?.dispose(); return false } return true })
    if (!this.prefs.traffic || this.mode !== 'free') return
    const p = this.player
    for (let i = 0; i < 16; i++) {
      const dir: 1 | -1 = i % 2 ? 1 : -1
      const s = clamp(p.s + (i - 8) * 260 + Math.random() * 80 + (dir < 0 ? 300 : 0), 30, ROUTE_LENGTH - 30)
      if (Math.abs(s - p.s) < 60) continue
      const t = new AICar('traffic', { ...TRAFFIC_SPEC, speed: 62 + Math.random() * 30 })
      t.s = s; t.dir = dir; t.l = dir > 0 ? -1.85 : 1.85; t.targetL = t.l; t.v = 18; t.aiIndex = i
      this.ai.push({ ai: t, lite: null, far: null, paint: Math.floor(Math.random() * PAINTS.length), livery: 0 })
    }
  }
  private recycleTraffic() {
    const p = this.player
    for (const a of this.ai) {
      const o = a.ai
      if (o.role !== 'traffic' || this.mode !== 'free') continue
      if (Math.abs(o.s - p.s) > 1300 || o.s <= 1 || o.s >= ROUTE_LENGTH - 1) {
        // re-enter well out of sight. Near either end of the route there is no road on one side of the player:
        // use the other side instead of clamping (which dropped cars 12 m ahead of the start line, on top of each other)
        const side = Math.random() < 0.6 ? 1 : -1, gap = 700 + Math.random() * 500
        let ns = p.s + side * gap
        if (ns < 30 || ns > ROUTE_LENGTH - 30) ns = p.s - side * gap
        if (ns < 30 || ns > ROUTE_LENGTH - 30) continue
        const dir: 1 | -1 = Math.random() < 0.5 ? 1 : -1
        // keep a gap to the cars already there; otherwise wait for the next pass
        if (this.ai.some(b => b !== a && b.ai.role === 'traffic' && b.ai.dir === dir && Math.abs(b.ai.s - ns) < 45)) continue
        o.s = ns
        o.dir = dir; o.l = o.dir > 0 ? -1.85 : 1.85; o.targetL = o.l; o.lv = 0; o.v = 18
      }
    }
  }

  restart() { this.newDrive(this.mode, this.mode === 'free' ? this.entry : 0) }

  updateCameraNow() {
    const pose = this.player.pose(this.pose)
    this.rig.cut()
    this.rig.update(0.016, pose, { speed: 0, slide: 0, look: 0, lookBack: false, shake: 0, heightAt: (x, z) => this.gen.height(x, z), steer: 0 })
  }

  /** debug helper: place the car and refresh streaming */
  debugPlace(s: number, l = -1.9, speed = 0) { this.player.reset(s, l, speed); this.updateCameraNow(); this.lastEnv.t = -10; this.updateLighting(0.016, true); this.terrain.update(this.rig.camera.position, 6) }
  tickTraffic(dt: number) { this.trafficTimer += dt; if (this.trafficTimer > 1) { this.trafficTimer = 0; this.recycleTraffic() } }
}

export function fmtDist(m: number, imperial: boolean) {
  if (imperial) { const mi = m / 1609.34; return mi < 0.1 ? Math.round(m * 3.28084) + ' ft' : mi.toFixed(1) + ' mi' }
  return m < 1000 ? Math.round(m) + ' m' : (m / 1000).toFixed(1) + ' km'
}
export function toggleFullscreen() {
  if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {})
  else document.exitFullscreen?.().catch(() => {})
}
export { CAMERA_NAMES, ROAD_HALF, BRIDGES, inRange }
