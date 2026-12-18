// Car visuals: the SVJ (full / lite / far LODs, used by the player and all AI) plus the garage cars, which are
// loaded on demand from public/models/cars (cars.json describes wheels, materials and camera anchors).
import * as THREE from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js'
import { PAINTS, type CarSpec, usesSwatch } from './specs'

export type CarLod = 'full' | 'lite' | 'far'
type V3 = [number, number, number]

/** one entry of public/models/cars/cars.json */
export interface CarInfo {
  id: string; file: string; far: string; bytes?: number; identity?: string
  length: number; width: number; height: number; wheelbase: number
  wheels: { id: string; x: number; y: number; z: number; r: number; w: number }[]
  materials: { paint: string[]; glass?: string[]; head: string[]; tail: string[]; rim: string[]; tyre?: string[] }
  livery?: boolean
  eye: V3; hood: V3; bumper: V3
  tailPoints?: V3[]
}

/** the original car; used when cars.json is missing and as the AI/traffic model */
export const SVJ_INFO: CarInfo = {
  id: 'svj', file: '../car.glb', far: '../car-far.glb', length: 4.94, width: 2.1, height: 1.14, wheelbase: 2.7,
  wheels: [
    { id: 'fl', x: 0.84, y: 0.34, z: 1.35, r: 0.339, w: 0.29 }, { id: 'fr', x: -0.84, y: 0.34, z: 1.35, r: 0.339, w: 0.29 },
    { id: 'rl', x: 0.81, y: 0.355, z: -1.35, r: 0.355, w: 0.35 }, { id: 'rr', x: -0.81, y: 0.355, z: -1.35, r: 0.355, w: 0.35 },
  ],
  materials: {
    paint: ['tire_pirelli_pzerocorsa_d.003_9_31', 'Material.010', 'Material.001', 'Material.012', 'Material.016'],
    head: ['emc180_DASHBOARD.003_0_3', 'emc180_DASHBOARD.003_0_4', 'emc180_DASHBOARD.003_0_2'], tail: [], rim: ['tire_pirelli_pzerocorsa_d.003_9_3'],
  },
  eye: [0.37, 0.99, -0.06], hood: [0, 1.08, 0.55], bumper: [0, 0.48, 2.45],
}

export interface CarTemplates { full: THREE.Group; lite: THREE.Group; far: THREE.Group }

function gltfLoader() { const l = new GLTFLoader(); l.setMeshoptDecoder(MeshoptDecoder); return l }

export async function loadCarTemplates(base: string, onProgress: (f: number) => void): Promise<CarTemplates> {
  const loader = gltfLoader()
  const files: [CarLod, string, number][] = [['full', 'car.glb', 11.2], ['lite', 'car-lite.glb', 3.1], ['far', 'car-far.glb', 0.5]]
  const total = files.reduce((a, f) => a + f[2], 0)
  const prog: Record<string, number> = {}
  const report = () => onProgress(Object.entries(prog).reduce((a, [k, v]) => a + v * (files.find(f => f[0] === k)![2]), 0) / total)
  const out: Partial<CarTemplates> = {}
  await Promise.all(files.map(([lod, file]) => new Promise<void>((res, rej) => {
    loader.load(base + file, (g) => { out[lod] = g.scene; prog[lod] = 1; report(); res() }, (e) => { if (e.total) { prog[lod] = e.loaded / e.total; report() } }, rej)
  })))
  return out as CarTemplates
}

export interface LoadedCar { info: CarInfo; full: THREE.Group; far: THREE.Group }

/** garage cars: manifest + lazily loaded, cached models */
export class CarLibrary {
  infos = new Map<string, CarInfo>([['svj', SVJ_INFO]])
  private cache = new Map<string, Promise<LoadedCar>>()
  constructor(public base: string, private svj: () => CarTemplates) {}

  async loadManifest() {
    try {
      const r = await fetch(this.base + 'cars/cars.json')
      if (!r.ok) return
      const list = await r.json() as CarInfo[]
      if (Array.isArray(list)) for (const c of list) if (c && c.id && c.file) this.infos.set(c.id, c.id === 'svj' ? { ...SVJ_INFO, ...c } : c)
    } catch { /* no manifest: only the SVJ is available */ }
  }
  has(id: string) { return this.infos.has(id) }
  info(id: string) { return this.infos.get(id) || SVJ_INFO }

  load(id: string, onProgress?: (f: number) => void): Promise<LoadedCar> {
    if (id === 'svj' || !this.infos.has(id)) { const t = this.svj(); return Promise.resolve({ info: SVJ_INFO, full: t.full, far: t.far }) }
    let p = this.cache.get(id)
    if (!p) {
      const info = this.infos.get(id)!
      const loader = gltfLoader()
      const get = (file: string, w: (f: number) => void) => new Promise<THREE.Group>((res, rej) => loader.load(this.base + 'cars/' + file, (g) => res(g.scene), (e) => { if (e.total) w(e.loaded / e.total) }, rej))
      let a = 0, b = 0
      const rep = () => onProgress?.(a * 0.94 + b * 0.06)
      p = Promise.all([get(info.file, (f) => { a = f; rep() }), get(info.far, (f) => { b = f; rep() }).catch(() => null)])
        .then(([full, far]) => ({ info, full, far: far || full }))
      p.catch(() => this.cache.delete(id))
      this.cache.set(id, p)
    }
    return p
  }
}

interface WheelRig { pivot: THREE.Group; spin: THREE.Object3D | null; front: boolean; left: boolean; scale: number }

/** shared per-template material fixes, applied once */
const prepared = new WeakSet<THREE.Object3D>()
function prepareTemplate(t: THREE.Group, lod: CarLod) {
  if (prepared.has(t)) return
  prepared.add(t)
  t.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    const mats = Array.isArray(m.material) ? m.material : [m.material]
    for (const mat of mats as THREE.MeshPhysicalMaterial[]) {
      if (!mat || (mat as any).__prepared) continue
      ;(mat as any).__prepared = true
      mat.envMapIntensity = 1
      // transmission needs an extra full-scene render every frame — show glass as tinted, see-through instead
      if (mat.transmission > 0) { mat.transmission = 0; mat.transparent = true; mat.opacity = Math.min(mat.opacity, 0.38); mat.depthWrite = false; mat.roughness = Math.min(mat.roughness, 0.1) }
      if (mat.transparent && mat.opacity < 0.5) { mat.depthWrite = false }
      if (lod !== 'full' && mat.name === 'lite_glass') { mat.envMapIntensity = 1.5 }
    }
  })
}

const NO_EMISSIVE = (m: THREE.MeshStandardMaterial) => !m.emissive || (m.emissive.r + m.emissive.g + m.emissive.b < 0.02)
/** tail-lamp glow that came with the model is often a near-white lamp atlas: pull it to brake-light red */
const TAIL_TINT = new THREE.Color(1, 0.07, 0.04)
const texturePeaks = new WeakMap<object, number>()
/** brightest lit level of a lamp texture, linear 0..1: the 90th percentile of the texels that are lit at all (1 without a texture) */
function texturePeak(tex: THREE.Texture | null): number {
  const img = tex?.image as (CanvasImageSource & { width?: number }) | undefined
  if (!img || !img.width || typeof document === 'undefined') return 1
  let p = texturePeaks.get(img)
  if (p === undefined) {
    p = 1
    try {
      const S = 64, cv = document.createElement('canvas'); cv.width = cv.height = S
      const cx = cv.getContext('2d', { willReadFrequently: true })!
      cx.drawImage(img, 0, 0, S, S)
      const d = cx.getImageData(0, 0, S, S).data, lit: number[] = []
      for (let i = 0; i < d.length; i += 4) { const v = Math.max(d[i], d[i + 1], d[i + 2]); if (v > 30) lit.push(v) }
      if (lit.length) { lit.sort((a, b) => a - b); p = Math.pow(lit[Math.floor(lit.length * 0.9)] / 255, 2.2) }
    } catch { /* an image the canvas cannot read: treat it as full range */ }
    texturePeaks.set(img, p)
  }
  return p
}
/**
 * Scale a lamp's glow so its lit parts peak at 1, however dark or bright its texture and authored colour are.
 * Every car's tail lamps then take the same intensity curve as the SVJ's brake lights (see CarVisual.update).
 */
function levelLamp(m: THREE.MeshStandardMaterial) {
  const peak = Math.max(m.emissive.r, m.emissive.g, m.emissive.b) * texturePeak(m.emissiveMap)
  m.emissive.multiplyScalar(Math.min(4, Math.max(0.25, 1 / Math.max(peak, 1e-3))))
}

export class CarVisual {
  root = new THREE.Group()
  chassis = new THREE.Group()
  model: THREE.Group
  wheels: WheelRig[] = []
  paintMats: THREE.MeshPhysicalMaterial[] = []
  headMats: THREE.MeshStandardMaterial[] = []
  tailMats: THREE.MeshStandardMaterial[] = []
  rimMats: THREE.MeshStandardMaterial[] = []
  brakeMat = new THREE.MeshStandardMaterial({ color: 0x220000, emissive: new THREE.Color(1, 0.04, 0.02), emissiveIntensity: 0.3, roughness: 0.3, toneMapped: true })
  reverseMat = new THREE.MeshStandardMaterial({ color: 0x222222, emissive: new THREE.Color(1, 1, 1), emissiveIntensity: 0, roughness: 0.3 })
  shadowBlob: THREE.Mesh
  lod: CarLod
  info: CarInfo
  private svj: boolean
  private headBase = 0.5
  private originalMaps = new Map<THREE.Material, { map: THREE.Texture | null; color: THREE.Color; metal: number; rough: number; cc: number; ccr: number }>()

  constructor(tpl: THREE.Group, lod: CarLod, info: CarInfo = SVJ_INFO, opts: { shadow?: boolean; ghost?: boolean } = {}) {
    this.lod = lod
    this.info = info
    this.svj = info.id === 'svj'
    prepareTemplate(tpl, lod)
    this.model = tpl.clone(true)
    const M = info.materials
    const paintSet = new Set(M.paint), headSet = new Set(M.head), tailSet = new Set(M.tail), rimSet = new Set(M.rim)
    const swapped = new Map<THREE.Material, THREE.Material>()
    // materials that change per car (paint, lamps, rims) are cloned; everything else stays shared with the template
    this.model.traverse((o) => {
      const m = o as THREE.Mesh
      if (!m.isMesh) return
      m.castShadow = false; m.receiveShadow = lod === 'full'
      const swap = (mat: THREE.Material) => {
        const done = swapped.get(mat); if (done) return done
        const name = mat.name
        let out: THREE.Material = mat
        if (paintSet.has(name) || name === 'lite_paint') {
          let pm: THREE.MeshPhysicalMaterial
          if ((mat as THREE.MeshPhysicalMaterial).isMeshPhysicalMaterial) pm = (mat as THREE.MeshPhysicalMaterial).clone()
          else { pm = new THREE.MeshPhysicalMaterial(); THREE.MeshStandardMaterial.prototype.copy.call(pm, mat as THREE.MeshStandardMaterial); if (this.svj) { pm.clearcoat = 1; pm.clearcoatRoughness = 0.06; pm.envMapIntensity = 1.15 } }
          this.originalMaps.set(pm, { map: pm.map, color: pm.color.clone(), metal: pm.metalness, rough: pm.roughness, cc: pm.clearcoat, ccr: pm.clearcoatRoughness })
          this.paintMats.push(pm)
          out = pm
        } else if (headSet.has(name) || name === 'lite_emissive') {
          const hm = (mat as THREE.MeshStandardMaterial).clone()
          if (!this.svj && NO_EMISSIVE(hm)) { hm.emissive = new THREE.Color(1, 0.96, 0.88); hm.emissiveMap = hm.map; this.headBase = 0.12 }
          hm.emissiveIntensity = this.headBase; this.headMats.push(hm); out = hm
        } else if (tailSet.has(name)) {
          const tm = (mat as THREE.MeshStandardMaterial).clone()
          if (NO_EMISSIVE(tm)) { tm.emissive = new THREE.Color(1, 0.06, 0.03); tm.emissiveMap = tm.map }
          else tm.emissive = tm.emissive.clone().multiply(TAIL_TINT)
          levelLamp(tm)
          tm.emissiveIntensity = 0.3; this.tailMats.push(tm); out = tm
        } else if (rimSet.has(name)) {
          const rm = (mat as THREE.MeshStandardMaterial).clone()
          this.originalMaps.set(rm, { map: rm.map, color: rm.color.clone(), metal: rm.metalness, rough: rm.roughness, cc: 0, ccr: 0 })
          this.rimMats.push(rm); out = rm
        }
        swapped.set(mat, out)
        return out
      }
      m.material = Array.isArray(m.material) ? m.material.map(swap) : swap(m.material)
      if (opts.ghost) {
        const g = (mm: THREE.Material) => { const c = (mm as THREE.MeshStandardMaterial).clone(); c.transparent = true; c.opacity = 0.32; c.depthWrite = false; return c }
        m.material = Array.isArray(m.material) ? m.material.map(g) : g(m.material)
      }
    })
    // wheel rigs: wheel_xx (spin) + hub_xx (static) under a steer pivot at the wheel centre
    const car = this.model.getObjectByName('car') || this.model
    for (const id of ['fl', 'fr', 'rl', 'rr']) {
      const w = car.getObjectByName('wheel_' + id), h = car.getObjectByName('hub_' + id)
      const anchor = w || h
      if (!anchor) continue
      const pivot = new THREE.Group(); pivot.name = 'pivot_' + id
      pivot.position.copy(anchor.position)
      car.add(pivot)
      if (w) { w.position.set(0, 0, 0); pivot.add(w) }
      if (h) { h.position.set(0, 0, 0); pivot.add(h) }
      const r = info.wheels.find(x => x.id === id)?.r || (anchor.userData?.radius as number) || 0.34
      // physics turns the wheels for a 0.339 m front / 0.355 m rear tyre; scale to this car's tyres
      this.wheels.push({ pivot, spin: w || null, front: id[0] === 'f', left: id[1] === 'l', scale: (id[0] === 'f' ? 0.339 : 0.355) / r })
    }
    if (!opts.ghost) {
      if (this.svj) this.addTailLights()
      else if (!this.tailMats.length && info.tailPoints?.length) this.addTailPoints(info.tailPoints)
    }
    this.chassis.add(this.model)
    this.root.add(this.chassis)
    // contact shadow blob sized to the car
    const blobTex = blobTexture()
    this.shadowBlob = new THREE.Mesh(new THREE.PlaneGeometry(info.width * 1.24, info.length * 1.09), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, depthWrite: false, opacity: opts.ghost ? 0.2 : 0.85, blending: THREE.MultiplyBlending, premultipliedAlpha: true }))
    this.shadowBlob.rotation.x = -Math.PI / 2; this.shadowBlob.position.y = 0.03; this.shadowBlob.renderOrder = 1
    this.root.add(this.shadowBlob)
    if (opts.shadow) this.setShadow(true)
  }

  /** slim LED tail-light blades on the SVJ's rear fender edges, a centre rain light and reverse lamps.
   *  Positions were ray-cast against the model's rear surface (it has an open, intercooled tail). */
  private addTailLights() {
    const g = new THREE.Group()
    const up = new THREE.Vector3(0, 1, 0)
    const seg = (a: THREE.Vector3, b: THREE.Vector3, mat: THREE.Material, th: number) => {
      const d = b.clone().sub(a), L = d.length()
      const m = new THREE.Mesh(new THREE.BoxGeometry(th, L, th * 0.7), mat)
      m.position.copy(a).add(b).multiplyScalar(0.5)
      m.quaternion.setFromUnitVectors(up, d.normalize())
      g.add(m)
    }
    const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
    for (const sd of [-1, 1]) {
      seg(V(sd * 0.885, 0.57, -1.955), V(sd * 0.885, 0.752, -1.958), this.brakeMat, 0.024) // vertical blade
      seg(V(sd * 0.896, 0.752, -1.962), V(sd * 0.795, 0.752, -2.0), this.brakeMat, 0.022) // inward top arm
      const rev = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.028, 0.016), this.reverseMat); rev.position.set(sd * 0.4, 0.4, -2.262); g.add(rev)
    }
    const rain = new THREE.Mesh(new THREE.BoxGeometry(0.17, 0.034, 0.016), this.brakeMat); rain.position.set(0, 0.4, -2.232); g.add(rain)
    ;(this.model.getObjectByName('car') || this.model).add(g)
  }

  /** small lamp lenses at the manifest's rear points, for models whose tail-light material couldn't be found */
  private addTailPoints(points: V3[]) {
    const g = new THREE.Group()
    for (const [x, y, z] of points) { const m = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.05, 0.02), this.brakeMat); m.position.set(x, y, z - 0.005); g.add(m) }
    ;(this.model.getObjectByName('car') || this.model).add(g)
  }

  setShadow(on: boolean) { this.model.traverse(o => { if ((o as THREE.Mesh).isMesh) o.castShadow = on }) }

  /** paint, livery, finish and wheel options; `spec` decides how a livery index is read */
  setPaint(index: number, livery: number, finish = 0, wheel = 0, spec?: CarSpec) {
    const hex = PAINTS[index % PAINTS.length][1]
    const swatch = spec ? usesSwatch(spec, livery) : livery !== 2
    for (const pm of this.paintMats) {
      const orig = this.originalMaps.get(pm)!
      const keepOriginal = this.svj ? (livery === 2 && this.lod === 'full') : !swatch
      if (keepOriginal) {
        pm.map = orig.map; pm.color.copy(orig.color); pm.metalness = orig.metal; pm.roughness = orig.rough
        if (!this.svj) { pm.clearcoat = orig.cc; pm.clearcoatRoughness = orig.ccr }
      } else {
        pm.map = null
        pm.color.set(hex)
        pm.metalness = finish === 1 ? 0.35 : finish === 2 ? 0.75 : 0.55
        pm.roughness = finish === 1 ? 0.55 : finish === 2 ? 0.22 : 0.3
        pm.clearcoat = finish === 1 ? 0.25 : 1
        pm.clearcoatRoughness = finish === 1 ? 0.4 : 0.05
        if (this.svj && livery === 2 && this.lod !== 'full') pm.color.set('#d8d8d4')
      }
      pm.needsUpdate = true
      pm.userData.stripes = this.svj && livery === 1
    }
    // SVJ wheel options: black / bronze / silver. Other cars: factory / black / bronze / silver
    const w = this.svj ? wheel : wheel - 1
    for (const rm of this.rimMats) {
      const orig = this.originalMaps.get(rm)!
      if (w < 0) { rm.map = orig.map; rm.color.copy(orig.color); rm.metalness = orig.metal; rm.roughness = orig.rough }
      else {
        const c = w === 1 ? '#7a5a2e' : w === 2 ? '#b8bcc0' : '#1a1b1d'
        rm.color.set(c); rm.metalness = w === 0 ? 0.6 : 0.85; rm.roughness = 0.3; rm.map = w === 0 && this.svj ? orig.map : null
      }
      rm.needsUpdate = true
    }
    this.applyStripes(this.svj && livery === 1)
  }

  private stripes?: THREE.Group
  private applyStripes(on: boolean) {
    if (!on) { if (this.stripes) this.stripes.visible = false; return }
    if (!this.stripes) {
      // twin racing stripes projected as thin decals over the SVJ's hood, roof and engine deck
      const mat = new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.25, metalness: 0.1, polygonOffset: true, polygonOffsetFactor: -4 })
      const g = new THREE.Group()
      const pts: [number, number][] = [[2.55, 0.62], [2.0, 0.83], [1.2, 0.96], [0.65, 1.02], [0.35, 1.08]]
      for (const sd of [-1, 1]) {
        for (let i = 0; i < pts.length - 1; i++) {
          const [z0, y0] = pts[i], [z1, y1] = pts[i + 1]
          const len = Math.hypot(z1 - z0, y1 - y0)
          const m = new THREE.Mesh(new THREE.PlaneGeometry(0.16, len), mat)
          m.position.set(sd * 0.14, (y0 + y1) / 2 + 0.008, (z0 + z1) / 2)
          m.rotation.x = -Math.atan2(z1 - z0, y1 - y0)
          g.add(m)
        }
      }
      this.stripes = g
      ;(this.model.getObjectByName('car') || this.model).add(g)
    }
    this.stripes.visible = true
  }

  /** ground contact points of the rear (or all) wheels in car-local space */
  contactPoints(rearOnly = true) {
    return this.wheels.filter(w => !rearOnly || !w.front).map(w => {
      const info = this.info.wheels.find(x => x.id === w.pivot.name.slice(6))
      return { local: new THREE.Vector3(w.pivot.position.x, 0, w.pivot.position.z), width: info?.w || 0.3 }
    })
  }

  /** per-frame visual update */
  update(p: { x: number; y: number; z: number; yaw: number; pitch: number; roll: number }, wheelF: number, wheelR: number, steer: number, brake: number, lamps: number, reverse: number) {
    this.root.position.set(p.x, p.y, p.z)
    this.root.rotation.set(0, p.yaw, 0)
    this.chassis.rotation.set(-p.pitch, 0, p.roll, 'YXZ')
    for (const w of this.wheels) {
      w.pivot.rotation.set(0, w.front ? steer : 0, 0)
      if (w.spin) w.spin.rotation.x = (w.front ? wheelF : wheelR) * w.scale
    }
    this.brakeMat.emissiveIntensity = 0.35 + lamps * 1.2 + brake * 7
    this.reverseMat.emissiveIntensity = reverse * 3
    for (const h of this.headMats) h.emissiveIntensity = this.headBase + lamps * (this.svj ? 3.5 : 2.4)
    for (const t of this.tailMats) t.emissiveIntensity = this.brakeMat.emissiveIntensity
  }

  dispose() {
    this.root.removeFromParent()
    for (const pm of this.paintMats) pm.dispose()
    for (const m of [...this.headMats, ...this.tailMats, ...this.rimMats]) m.dispose()
  }
}

let _blob: THREE.Texture | null = null
function blobTexture() {
  if (_blob) return _blob
  const c = document.createElement('canvas'); c.width = 64; c.height = 128
  const g = c.getContext('2d')!
  // multiply blending: white = no change, dark = shadow
  const img = g.createImageData(64, 128)
  for (let i = 0; i < img.data.length; i += 4) { const y = (i / 4 / 64) | 0, x = (i / 4) % 64; const dx = (x - 32) / 30, dy = (y - 64) / 62; const d = Math.sqrt(dx * dx + dy * dy); const v = 1 - 0.62 * Math.max(0, 1 - d) ** 1.4; img.data[i] = img.data[i + 1] = img.data[i + 2] = v * 255; img.data[i + 3] = 255 }
  g.putImageData(img, 0, 0)
  _blob = new THREE.CanvasTexture(c)
  return _blob
}
