// Procedural world generation (worker-safe): fields, terrain height, chunk meshes, vegetation.
import { Route, ROUTE_LENGTH, DS, ROAD_HALF, SHOULDER, TUNNELS, BRIDGES, VILLAGES, LAKESIDE, COAST, rangeWeight, inRange } from '../route'
import { Simplex, hash2, smooth, clamp, lerp, mulberry32 } from '../noise'

export const LAKE_LEVEL = 60
export const SEA_LEVEL = 0

export const enum SideT { Open = 0, Drop = 1, Cut = 2, Water = 3, Village = 4, Tunnel = 5, Bridge = 6 }

export const VEG = { broadleaf: 0, conifer: 1, cypress: 2, bush: 3, rock: 4, grass: 5, pine: 6 } as const
export const VEG_TYPES = 7

const EDGE = ROAD_HALF + SHOULDER // terrain carving edge (m from centreline)

export interface ChunkData {
  key: string; cx: number; cz: number; size: number; step: number; n: number
  positions: Float32Array; normals: Float32Array; colors: Float32Array; indices: Uint32Array
  heights: Float32Array // (n x n) grid for physics/vegetation sampling
  veg?: Float32Array[] // per type: [x,y,z,scale,rot,tint] * count
}

export class WorldGen {
  route: Route
  n1 = new Simplex(1337); n2 = new Simplex(4242); n3 = new Simplex(777)
  // per-sample side types (left, right) every 2 m
  sideL: Uint8Array; sideR: Uint8Array
  forest: Float32Array // forest density along s (every 2 m)
  // fields
  gx0 = 0; gz0 = 0; G = 32; gw = 0; gh = 0
  dist!: Float32Array; nearS!: Float32Array; nearL!: Float32Array; water!: Float32Array; waterLevel!: Float32Array
  /** heavily blurred water mask: lowers mountain relief near shores so coasts don't rise as cliffs */
  waterWide!: Float32Array
  /** 0..1 fall-off of the land from the coast road down to the sea (sea side only) */
  coastFall!: Float32Array
  /** distance (m) to the nearest open water and that water's level: shores rise no steeper than a ~40° envelope */
  shoreDist!: Float32Array
  E = new Float32Array(0); eg = 128; ew = 0; eh = 0; ex0 = 0; ez0 = 0
  private cand: number[] = []

  constructor(route: Route) {
    this.route = route
    const M = Math.ceil(ROUTE_LENGTH / 2) + 1
    this.sideL = new Uint8Array(M); this.sideR = new Uint8Array(M); this.forest = new Float32Array(M)
    this.buildSides()
  }

  // ----------------------------------------------------------------- sides
  private buildSides() {
    const n = this.n3
    for (let i = 0; i < this.sideL.length; i++) {
      const s = i * 2
      const r = this.route
      let L: SideT = SideT.Open, R: SideT = SideT.Open
      const slow = n.noise(s * 0.0011, 3.1), slow2 = n.noise(s * 0.0013, 7.7)
      if (s < 3700) { L = SideT.Water; R = slow > -0.15 ? SideT.Cut : SideT.Open }
      else if (s < 7800) { // forest mountain road
        if (slow > 0.05) { L = SideT.Drop; R = SideT.Cut } else if (slow < -0.25) { L = SideT.Cut; R = SideT.Drop } else { L = SideT.Open; R = slow2 > 0 ? SideT.Cut : SideT.Open }
      } else if (s < 9000) { L = s > 8560 ? SideT.Water : SideT.Open; R = slow2 > 0.2 ? SideT.Cut : SideT.Open }
      else if (s < 13900) { L = slow > 0.25 ? SideT.Drop : SideT.Open; R = slow2 > 0.1 ? SideT.Cut : SideT.Open }
      else if (s < 20500) { // pass: hairpins cut into slopes
        const k = r.curvature(s)
        if (Math.abs(k) > 1 / 120) { L = k > 0 ? SideT.Cut : SideT.Drop; R = k > 0 ? SideT.Drop : SideT.Cut }
        else if (slow > 0) { L = SideT.Drop; R = SideT.Cut } else { L = SideT.Cut; R = SideT.Drop }
        if (s < 16200 && slow2 < -0.3) { L = SideT.Open; R = SideT.Open }
      } else { L = s > 20550 ? SideT.Water : SideT.Drop; R = SideT.Cut }
      if (inRange(s, VILLAGES)) { L = L === SideT.Water ? SideT.Water : SideT.Village; R = SideT.Village }
      if (inRange(s, BRIDGES)) { L = SideT.Bridge; R = SideT.Bridge }
      if (inRange(s, TUNNELS)) { L = SideT.Tunnel; R = SideT.Tunnel }
      this.sideL[i] = L; this.sideR[i] = R
      // forest density
      let f = s < 3700 ? 0.38 : s < 7800 ? 0.95 : s < 9000 ? 0.35 : s < 13900 ? 0.62 : s < 20500 ? 0.72 : 0.3
      f *= 0.75 + 0.35 * n.noise(s * 0.004, 1.7)
      if (inRange(s, VILLAGES, 60)) f *= 0.25
      this.forest[i] = clamp(f, 0, 1)
    }
  }
  side(s: number, left: boolean): SideT { const i = clamp(Math.round(s / 2), 0, this.sideL.length - 1); return (left ? this.sideL : this.sideR)[i] as SideT }
  forestAt(s: number) { return this.forest[clamp(Math.round(s / 2), 0, this.forest.length - 1)] }
  /** guardrail present on this side */
  hasRail(s: number, left: boolean) { const t = this.side(s, left); return t === SideT.Drop || t === SideT.Water }
  /** lateral distance of the hard barrier from the centreline (for collisions) */
  barrier(s: number, left: boolean): number {
    const t = this.side(s, left)
    switch (t) {
      case SideT.Drop: case SideT.Water: return EDGE + 0.35
      case SideT.Cut: return EDGE + 1.6
      case SideT.Village: return EDGE + 1.8
      case SideT.Tunnel: return ROAD_HALF + 1.05
      case SideT.Bridge: return ROAD_HALF + 0.75
      default: return EDGE + 11
    }
  }

  // ----------------------------------------------------------------- fields
  buildFields() {
    const r = this.route, G = this.G, M = 6000
    this.gx0 = Math.floor((r.minX - M) / G) * G; this.gz0 = Math.floor((r.minZ - M) / G) * G
    this.gw = Math.ceil((r.maxX + M - this.gx0) / G) + 1; this.gh = Math.ceil((r.maxZ + M - this.gz0) / G) + 1
    const N = this.gw * this.gh
    this.dist = new Float32Array(N).fill(1e5); this.nearS = new Float32Array(N).fill(-1); this.nearL = new Float32Array(N)
    // stamp nearest-road info
    const RAD = 2600
    const rc = Math.ceil(RAD / G)
    for (let i = 0; i < r.N; i += 12) {
      const x = r.x[i], z = r.z[i]
      const cx = Math.round((x - this.gx0) / G), cz = Math.round((z - this.gz0) / G)
      const tx = Math.sin(r.h[i]), tz = Math.cos(r.h[i])
      for (let dz = -rc; dz <= rc; dz++) {
        const gz = cz + dz; if (gz < 0 || gz >= this.gh) continue
        for (let dx = -rc; dx <= rc; dx++) {
          const gx = cx + dx; if (gx < 0 || gx >= this.gw) continue
          const px = this.gx0 + gx * G - x, pz = this.gz0 + gz * G - z
          const d2 = px * px + pz * pz
          if (d2 > RAD * RAD) continue
          const k = gz * this.gw + gx
          const d = Math.sqrt(d2)
          if (d < this.dist[k]) { this.dist[k] = d; this.nearS[k] = i * DS; this.nearL[k] = px * tz - pz * tx }
        }
      }
    }
    // water mask (lake + sea)
    this.water = new Float32Array(N); this.waterLevel = new Float32Array(N)
    for (let gz = 0; gz < this.gh; gz++) for (let gx = 0; gx < this.gw; gx++) {
      const k = gz * this.gw + gx, s = this.nearS[k], l = this.nearL[k], d = this.dist[k]
      const wx = this.gx0 + gx * G, wz = this.gz0 + gz * G
      let w = 0, lvl = LAKE_LEVEL
      if (s >= 0) {
        if (inRange(s, LAKESIDE) && l > 0) {
          const shore = (s > 8000 ? 24 : 30) + 22 * (0.5 + 0.5 * this.n1.noise(s * 0.006, 2.2))
          const extent = s > 8000 ? 620 : 1900 + 400 * this.n1.noise(wz * 0.001, 5)
          w = smooth(shore - 6, shore + 18, l) * (1 - smooth(extent - 300, extent, l))
          lvl = LAKE_LEVEL
        } else if (s >= 20000 && l > 0) {
          const shore = this.coastShore(s)
          w = smooth(shore - 8, shore + 40, l) * smooth(20000, 20700, s)
          lvl = SEA_LEVEL
        }
        if (s > 23990 && l <= 0 && d > 90) { w = Math.max(w, smooth(90, 200, d)); lvl = SEA_LEVEL }
      } else {
        // beyond stamped area: open sea to the north-east, mountains elsewhere
        const cn = this.n3.fbm(wx * 0.0006, wz * 0.0006, 3)
        if (wz < -15600 + (wx - 1400) * 0.55 + 900 * cn && wx > 500 + 1300 * this.n3.fbm(wz * 0.0009, 3.3, 4) + 300 * cn) { w = 1; lvl = SEA_LEVEL }
      }
      this.water[k] = w; this.waterLevel[k] = lvl
    }
    // clear water near any road part that is not a waterside part
    for (let i = 0; i < r.N; i += 8) {
      const s = i * DS
      const wsd = inRange(s, LAKESIDE) || s >= 20450
      const clearR = wsd ? 26 : 120
      const cx = Math.round((r.x[i] - this.gx0) / G), cz = Math.round((r.z[i] - this.gz0) / G), rc2 = Math.ceil(clearR / G) + 1
      for (let dz = -rc2; dz <= rc2; dz++) for (let dx = -rc2; dx <= rc2; dx++) {
        const gx = cx + dx, gz = cz + dz; if (gx < 0 || gz < 0 || gx >= this.gw || gz >= this.gh) continue
        const px = this.gx0 + gx * G - r.x[i], pz = this.gz0 + gz * G - r.z[i]
        const d = Math.hypot(px, pz)
        if (d < clearR) { const k = gz * this.gw + gx; this.water[k] *= smooth(clearR * 0.55, clearR, d) }
      }
    }
    // blur water mask a little
    this.water = blur(this.water, this.gw, this.gh, 3)
    this.waterWide = blur(this.water, this.gw, this.gh, 16)
    {
      const cf = new Float32Array(N)
      for (let k = 0; k < N; k++) {
        const s = this.nearS[k], l = this.nearL[k]
        if (s >= 20250 && l > 0) {
          const shore = this.coastShore(s)
          cf[k] = smooth(12, shore + 30, l) * smooth(20250, 20650, s)
        }
      }
      this.coastFall = blur(cf, this.gw, this.gh, 2)
    }
    // chamfer distance transform from water cells, carrying the water level along
    {
      const W = this.gw, H = this.gh, D = new Float32Array(N).fill(1e6)
      for (let k = 0; k < N; k++) if (this.water[k] > 0.45) D[k] = 0
      const a = G, b = G * Math.SQRT2
      const relax = (k: number, j: number, c: number) => { const d = D[j] + c; if (d < D[k]) D[k] = d }
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const k = y * W + x
        if (x > 0) relax(k, k - 1, a)
        if (y > 0) { relax(k, k - W, a); if (x > 0) relax(k, k - W - 1, b); if (x < W - 1) relax(k, k - W + 1, b) }
      }
      for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) {
        const k = y * W + x
        if (x < W - 1) relax(k, k + 1, a)
        if (y < H - 1) { relax(k, k + W, a); if (x < W - 1) relax(k, k + W + 1, b); if (x > 0) relax(k, k + W - 1, b) }
      }
      // blur away the chamfer facets and the 32 m staircase of the mask
      this.shoreDist = blur(D.map(v => Math.min(v, 4000)), W, H, 5)
    }
    // water bodies (boxes): main lake, harbour lake, sea
    {
      const f = { x: 0, y: 0, z: 0, h: 0, k: 0, grade: 0, bank: 0, tx: 0, tz: 1, nx: 1, nz: 0 }
      r.frame(8700, f)
      this.waterBodies = [
        { x0: r.minX - 4000, x1: 160, z0: -4700, z1: 2600, level: LAKE_LEVEL },
        { x0: f.x - 900, x1: f.x + 500, z0: f.z - 300, z1: f.z + 900, level: LAKE_LEVEL },
        { x0: -20000, x1: 20000, z0: -40000, z1: -14600, level: SEA_LEVEL },
      ]
    }
    // coarse elevation field via IDW of road heights
    const eg = this.eg
    this.ex0 = this.gx0; this.ez0 = this.gz0
    this.ew = Math.ceil((this.gw * G) / eg) + 1; this.eh = Math.ceil((this.gh * G) / eg) + 1
    this.E = new Float32Array(this.ew * this.eh)
    const samples: number[] = []
    for (let i = 0; i < r.N; i += 40) samples.push(i)
    for (let ez = 0; ez < this.eh; ez++) for (let ex = 0; ex < this.ew; ex++) {
      const x = this.ex0 + ex * eg, z = this.ez0 + ez * eg
      let ws = 0, hs = 0
      for (const i of samples) {
        const dx = r.x[i] - x, dz = r.z[i] - z
        const w = 1 / (dx * dx + dz * dz + 260 * 260)
        ws += w; hs += w * r.y[i]
      }
      this.E[ez * this.ew + ex] = hs / ws
    }
  }

  /** lateral distance from the coast road to the waterline: roughly a 40° slope down from the road */
  coastShore(s: number) {
    const r = this.route
    const ry = r.y[Math.min(r.N - 1, Math.max(0, Math.round(s / DS)))]
    return 36 + 24 * (0.5 + 0.5 * this.n1.noise(s * 0.004, 9.1)) + 1.15 * Math.max(0, ry - 6)
  }
  private gridSample(arr: Float32Array, x: number, z: number) {
    const fx = (x - this.gx0) / this.G, fz = (z - this.gz0) / this.G
    const ix = clamp(Math.floor(fx), 0, this.gw - 2), iz = clamp(Math.floor(fz), 0, this.gh - 2)
    const tx = clamp(fx - ix, 0, 1), tz = clamp(fz - iz, 0, 1)
    const k = iz * this.gw + ix
    const a = arr[k], b = arr[k + 1], c = arr[k + this.gw], d = arr[k + this.gw + 1]
    return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz
  }
  elevField(x: number, z: number) {
    const fx = (x - this.ex0) / this.eg, fz = (z - this.ez0) / this.eg
    const ix = clamp(Math.floor(fx), 0, this.ew - 2), iz = clamp(Math.floor(fz), 0, this.eh - 2)
    const tx = clamp(fx - ix, 0, 1), tz = clamp(fz - iz, 0, 1), k = iz * this.ew + ix
    const a = this.E[k], b = this.E[k + 1], c = this.E[k + this.ew], d = this.E[k + this.ew + 1]
    return (a * (1 - tx) + b * tx) * (1 - tz) + (c * (1 - tx) + d * tx) * tz
  }
  roadDistance(x: number, z: number) { return this.gridSample(this.dist, x, z) }
  waterAt(x: number, z: number) { return this.gridSample(this.water, x, z) }
  waterBodies: { x0: number; x1: number; z0: number; z1: number; level: number }[] = []
  /** level of the water body whose box contains (x,z), or null */
  waterBodyLevel(x: number, z: number): number | null {
    for (const b of this.waterBodies) if (x >= b.x0 && x <= b.x1 && z >= b.z0 && z <= b.z1) return b.level
    return null
  }
  /** all lakes lie south of the pass, all sea north of it (a per-cell level field bleeds at blurred shores) */
  waterLevelAt(_x: number, z: number) { return z < -9500 ? SEA_LEVEL : LAKE_LEVEL }

  // ----------------------------------------------------------------- natural terrain
  /** natural terrain height ignoring the road corridor */
  natural(x: number, z: number, D: number): number {
    let E = this.elevField(x, z)
    // coastline: the land falls away to the sea (coast road side) and far coasts sit near sea level
    const fall = this.gridSample(this.coastFall, x, z)
    if (fall > 0) E = lerp(E, SEA_LEVEL - 6, Math.pow(fall, 0.85))
    const n1 = this.n1, n2 = this.n2
    // mountain relief grows with distance from road
    const Dc = Math.min(D, 6000)
    const shoreDamp = 1 - 0.82 * smooth(0.02, 0.5, this.gridSample(this.waterWide, x, z))
    // relief saturates before the edge of the stamped distance field (2.6 km) so there is no seam there
    const amp = (6 + 1020 * Math.pow(Math.min(1, Dc / 2400), 1.2)) * shoreDamp * (1 - 0.7 * fall)
    // domain warp gives the ranges some sweep instead of parallel combs
    const n3 = this.n3
    const wx = x + 700 * n3.fbm(x * 0.00028, z * 0.00028, 2), wz = z + 700 * n3.fbm(x * 0.00028 + 9.2, z * 0.00028 - 4.1, 2)
    const ridge = n1.ridged(wx * 0.00042, wz * 0.00042, 4)
    const soft = 0.5 + 0.5 * n2.fbm(wx * 0.0006, wz * 0.0006, 3)
    const mount = ridge * 0.72 + soft * 0.28
    const hills = n2.fbm(x * 0.0021, z * 0.0021, 4)
    const detail = n1.fbm(x * 0.012, z * 0.012, 3)
    let h = E + amp * (mount * 0.95 - 0.12) + hills * (8 + Math.min(60, Dc * 0.12)) + detail * 2.2
    // massif behind the pass: taller snowy peaks
    const pass = Math.exp(-((x + 200) ** 2 + (z + 13300) ** 2) / (2 * 3200 ** 2))
    h += pass * amp * 0.55 * ridge
    // shore envelope: land may rise from the waterline at ~35-48°, never as a wall (soft-min keeps it organic)
    const sd = this.gridSample(this.shoreDist, x, z)
    if (sd < 3000) {
      const lvl = this.waterLevelAt(x, z)
      const env = lvl - 5 + Math.max(0, sd - 24) * (0.72 + 0.32 * n2.noise(x * 0.0017, z * 0.0017)) + Math.max(0, sd - 260) ** 2 * 0.0025
      const k = 14
      const m = Math.min(h, env)
      h = m - k * Math.log(Math.exp(-(h - m) / k) + Math.exp(-(env - m) / k))
    }
    return h
  }

  /** final terrain height */
  height(x: number, z: number): number {
    const D = this.roadDistance(x, z)
    let N = this.natural(x, z, D)
    // water basins
    const w = this.waterAt(x, z)
    if (w > 0.001) {
      const lvl = this.waterLevelAt(x, z)
      const depth = lvl - 3 - 26 * smooth(0, 1, w) - 10 * smooth(0.6, 1, w)
      N = lerp(N, Math.min(N, depth), smooth(0, 0.7, w))
    }
    if (w < 0.03) { const lv = this.waterBodyLevel(x, z); if (lv !== null) N = Math.max(N, lv + 0.9 + (0.03 - w) * 20) }
    if (D > 380) return N
    // road corridor shaping (consider every nearby road part)
    const r = this.route
    const cand = r.near(x, z, 300, this.cand)
    if (!cand.length) return N
    cand.sort((a, b) => a - b)
    let acc = 0, wsum = 0, maxW = 0
    let start = 0
    for (let c = 1; c <= cand.length; c++) {
      if (c < cand.length && cand[c] - cand[c - 1] < 48) continue
      // part = cand[start..c-1]
      let best = -1, bd = Infinity
      for (let q = start; q < c; q++) { const i = cand[q]; const dx = r.x[i] - x, dz = r.z[i] - z, d = dx * dx + dz * dz; if (d < bd) { bd = d; best = i } }
      start = c
      // refine on 1 m samples
      let bi = best
      for (let i = Math.max(0, best - 4); i <= Math.min(r.N - 1, best + 4); i++) { const dx = r.x[i] - x, dz = r.z[i] - z, d = dx * dx + dz * dz; if (d < bd) { bd = d; bi = i } }
      const s = bi * DS
      const tx = Math.sin(r.h[bi]), tz = Math.cos(r.h[bi])
      const l = (x - r.x[bi]) * tz - (z - r.z[bi]) * tx
      const along = (x - r.x[bi]) * tx + (z - r.z[bi]) * tz
      const rh = r.y[bi] + r.grade[bi] * along
      const left = l > 0
      const al = Math.abs(l)
      const e = al - EDGE
      const st = this.side(s, left)
      const roadSurf = rh + Math.tan(r.bank[bi]) * l
      let target: number, W: number
      const bridgeW = rangeWeight(s, BRIDGES, 30), tunnelW = rangeWeight(s, TUNNELS, 26)
      if (e < 0) {
        target = roadSurf - 0.32
        W = 1
      } else {
        switch (st) {
          case SideT.Cut: {
            // blasted rock cut: steepness varies along the road, with buttresses, gullies and lumps
            const rock = Math.max(0, e - 1.2)
            const steep = 1.55 + 0.55 * this.n1.noise(s * 0.011, left ? 3.1 : 7.7)
            const ribs = this.n1.ridged(x * 0.05, z * 0.05, 2) - 0.5
            const lump = this.n2.noise(x * 0.07, z * 0.07)
            const capH = 18 + 30 * (0.5 + 0.5 * this.n2.noise(s * 0.0031, left ? 1.3 : 5.9))
            target = roadSurf - 0.55 + Math.min(rock * steep, capH) + Math.min(rock, 20) * (0.3 * lump + 0.5 * ribs) + Math.max(0, rock - 4) * 0.12 * this.n2.noise(x * 0.13, z * 0.13)
            W = 55; break
          }
          case SideT.Drop: { target = roadSurf - 0.4 - e * 0.62; W = 38; break }
          case SideT.Water: { target = roadSurf - 0.4 - e * 0.5; W = 34; break }
          case SideT.Village: { target = roadSurf - 0.3 + Math.max(0, e - 22) * 0.12; W = 60; break }
          default: { target = roadSurf - 0.36 + this.n2.noise(x * 0.03, z * 0.03) * Math.min(1, e * 0.08) * 1.2; W = 32 }
        }
      }
      let wt = 1 - smooth(0, W, Math.max(0, e))
      let h = lerp(N, target, wt)
      if (st === SideT.Drop || st === SideT.Water) h = Math.min(h, roadSurf - 0.4 - Math.max(0, e) * 0.25)
      if (st === SideT.Cut && e > 0) h = Math.max(h, roadSurf - 0.5 + Math.min(e, 14) * 0.9)
      // bridges: a valley crosses beneath the deck (smooth along s, wide laterally)
      // coastal bridges are cliff-side viaducts: only the sea side falls away beneath them
      if (bridgeW > 0 && !(s > 20000 && !left && e > -2)) {
        const br = BRIDGES.find(b => s >= b[0] - 40 && s <= b[1] + 40)!
        const t = clamp((s - br[0]) / (br[1] - br[0]), 0, 1)
        const depth = (10 + (br[1] - br[0]) * 0.11) * Math.pow(Math.sin(Math.PI * t), 0.55)
        // the ravine climbs quickly into high ground (no boxy notch cut into a mountainside), slowly across open valleys
        const climb = 0.08 + 0.2 * smooth(0, 70, N - roadSurf)
        const floor = roadSurf - 3 - depth * (1 - 0.35 * smooth(60, 420, al)) + Math.max(0, al - (N > roadSurf ? 60 : 120)) * climb
        const bw = smooth(0, 1, bridgeW) * (1 - smooth(260, 520, al))
        h = lerp(h, Math.min(h, floor), bw)
        wt = Math.max(wt, bw)
      }
      // tunnels: a hill/ridge above the tube with steep portal faces
      if (tunnelW > 0) {
        const tn = TUNNELS.find(b => s >= b[0] - 40 && s <= b[1] + 40)!
        const t = clamp((s - tn[0]) / (tn[1] - tn[0]), 0, 1)
        const crown = roadSurf + 9.5 + (12 + 0.2 * al) * Math.pow(Math.sin(Math.PI * t), 0.3) * (1 - smooth(40, 160, al))
        const tw = smooth(0, 1, tunnelW) * (1 - smooth(55, 170, al))
        h = lerp(h, Math.max(h, crown), tw)
        wt = Math.max(wt, tw)
      }
      acc += h * wt; wsum += wt; maxW = Math.max(maxW, wt)
    }
    if (wsum <= 0) return N
    const corridor = acc / wsum
    return lerp(N, corridor, smooth(0, 1, maxW))
  }

  // ----------------------------------------------------------------- chunk generation
  chunk(cx: number, cz: number, size: number, step: number, withVeg: boolean): ChunkData {
    const n = Math.round(size / step) + 1
    const x0 = cx * size, z0 = cz * size
    const H = new Float32Array(n * n)
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) H[j * n + i] = this.height(x0 + i * step, z0 + j * step)
    // vertices + skirt
    const vcount = n * n + 4 * n
    const pos = new Float32Array(vcount * 3), nor = new Float32Array(vcount * 3), col = new Float32Array(vcount * 3)
    const hAt = (i: number, j: number) => {
      if (i >= 0 && j >= 0 && i < n && j < n) return H[j * n + i]
      return this.height(x0 + i * step, z0 + j * step)
    }
    let v = 0
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = x0 + i * step, z = z0 + j * step, y = H[j * n + i]
      pos[v * 3] = x; pos[v * 3 + 1] = y; pos[v * 3 + 2] = z
      const hl = i > 0 ? H[j * n + i - 1] : hAt(i - 1, j), hr = i < n - 1 ? H[j * n + i + 1] : hAt(i + 1, j)
      const hd = j > 0 ? H[(j - 1) * n + i] : hAt(i, j - 1), hu = j < n - 1 ? H[(j + 1) * n + i] : hAt(i, j + 1)
      let nx = hl - hr, ny = 2 * step, nz = hd - hu
      const len = Math.hypot(nx, ny, nz); nx /= len; ny /= len; nz /= len
      nor[v * 3] = nx; nor[v * 3 + 1] = ny; nor[v * 3 + 2] = nz
      this.groundColor(x, y, z, ny, col, v * 3)
      v++
    }
    // skirt vertices (edges): bottom, right, top, left
    const edge: number[] = []
    for (let i = 0; i < n; i++) edge.push(i) // j=0
    for (let j = 0; j < n; j++) edge.push(j * n + n - 1) // i=n-1
    for (let i = n - 1; i >= 0; i--) edge.push((n - 1) * n + i) // j=n-1
    for (let j = n - 1; j >= 0; j--) edge.push(j * n) // i=0
    const skirtStart = v
    for (const k of edge.slice(0, 4 * n)) {
      pos[v * 3] = pos[k * 3]; pos[v * 3 + 1] = pos[k * 3 + 1] - Math.max(6, step * 1.5); pos[v * 3 + 2] = pos[k * 3 + 2]
      nor[v * 3] = nor[k * 3]; nor[v * 3 + 1] = nor[k * 3 + 1]; nor[v * 3 + 2] = nor[k * 3 + 2]
      col[v * 3] = col[k * 3]; col[v * 3 + 1] = col[k * 3 + 1]; col[v * 3 + 2] = col[k * 3 + 2]
      v++
    }
    const quads = (n - 1) * (n - 1) + 4 * (n - 1)
    const idx = new Uint32Array(quads * 6)
    let t = 0
    for (let j = 0; j < n - 1; j++) for (let i = 0; i < n - 1; i++) {
      const a = j * n + i, b = a + 1, c = a + n, d = c + 1
      // alternate diagonal to reduce artefacts
      if ((i + j) & 1) { idx[t++] = a; idx[t++] = c; idx[t++] = b; idx[t++] = b; idx[t++] = c; idx[t++] = d }
      else { idx[t++] = a; idx[t++] = c; idx[t++] = d; idx[t++] = a; idx[t++] = d; idx[t++] = b }
    }
    for (let side = 0; side < 4; side++) for (let q = 0; q < n - 1; q++) {
      const e0 = edge[side * n + q], e1 = edge[side * n + q + 1]
      const s0 = skirtStart + side * n + q, s1 = s0 + 1
      idx[t++] = e0; idx[t++] = s0; idx[t++] = e1; idx[t++] = e1; idx[t++] = s0; idx[t++] = s1
    }
    const data: ChunkData = { key: `${cx},${cz},${step}`, cx, cz, size, step, n, positions: pos, normals: nor, colors: col, indices: idx, heights: H }
    if (withVeg) data.veg = this.vegetation(cx, cz, size, H, n, step)
    return data
  }

  /** base ground colour (linear rgb) — the shader adds rock/snow/sand/detail */
  groundColor(x: number, y: number, z: number, ny: number, out: Float32Array, o: number) {
    const D = this.roadDistance(x, z)
    const s = this.nearSAt(x, z)
    const f = s >= 0 ? this.forestAt(s) * (1 - smooth(500, 1400, D)) : 0.3
    const coast = s >= 20300 ? smooth(20300, 21000, s) : 0
    const alt = smooth(240, 420, y)
    const v1 = this.n2.fbm(x * 0.004, z * 0.004, 3), v2 = this.n1.noise(x * 0.02, z * 0.02)
    // meadow green -> forest floor -> alpine -> dry coast
    let r = 0.19 + 0.05 * v1, g = 0.27 + 0.06 * v1, b = 0.075
    const fr = 0.10, fg = 0.13, fb = 0.055 // forest floor
    const forestMix = clamp(f * (0.6 + 0.5 * v2), 0, 1) * 0.85
    r = lerp(r, fr, forestMix); g = lerp(g, fg, forestMix); b = lerp(b, fb, forestMix)
    r = lerp(r, 0.24, alt * 0.6); g = lerp(g, 0.26, alt * 0.5); b = lerp(b, 0.12, alt * 0.5)
    r = lerp(r, 0.33, coast * 0.75); g = lerp(g, 0.29, coast * 0.75); b = lerp(b, 0.15, coast * 0.75)
    // distant mountains: rockier, bluish
    const far = smooth(900, 2600, D)
    r = lerp(r, 0.23, far * 0.5); g = lerp(g, 0.24, far * 0.5); b = lerp(b, 0.2, far * 0.5)
    out[o] = r * r * 1.6; out[o + 1] = g * g * 1.6; out[o + 2] = b * b * 1.6 // rough srgb->linear
  }
  nearSAt(x: number, z: number) {
    const gx = clamp(Math.round((x - this.gx0) / this.G), 0, this.gw - 1), gz = clamp(Math.round((z - this.gz0) / this.G), 0, this.gh - 1)
    return this.nearS[gz * this.gw + gx]
  }

  // ----------------------------------------------------------------- vegetation
  vegetation(cx: number, cz: number, size: number, H: Float32Array, n: number, step: number): Float32Array[] {
    const out: number[][] = Array.from({ length: VEG_TYPES }, () => [])
    const x0 = cx * size, z0 = cz * size
    const rnd = mulberry32((cx * 73856093) ^ (cz * 19349663) ^ 0x5bd1e995)
    const r = this.route
    const hAt = (x: number, z: number) => {
      const fx = (x - x0) / step, fz = (z - z0) / step
      const ix = clamp(Math.floor(fx), 0, n - 2), iz = clamp(Math.floor(fz), 0, n - 2)
      const tx = fx - ix, tz = fz - iz, k = iz * n + ix
      return (H[k] * (1 - tx) + H[k + 1] * tx) * (1 - tz) + (H[k + n] * (1 - tx) + H[k + n + 1] * tx) * tz
    }
    const cell = 7
    const cells = Math.floor(size / cell)
    for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) {
      const x = x0 + (i + rnd()) * cell, z = z0 + (j + rnd()) * cell
      const D = this.roadDistance(x, z)
      if (D > 1500) continue
      const w = this.waterAt(x, z)
      if (w > 0.25) continue
      const s = this.nearSAt(x, z)
      if (s < 0) continue
      const y = hAt(x, z)
      // precise road distance near road
      let roadE = D - EDGE
      if (D < 60) { const nr = r.nearest(x, z, s, 120); roadE = Math.abs(nr.l) - EDGE; if (nr.l > 0 === false && false) roadE = 0 }
      if (inRange(s, TUNNELS, 30) && roadE < 30) continue
      if (inRange(s, BRIDGES, 10) && roadE < 12) continue
      const village = inRange(s, VILLAGES, 40)
      // slope
      const hx = hAt(x + 2, z) - hAt(x - 2, z), hz = hAt(x, z + 2) - hAt(x, z - 2)
      const slope = Math.hypot(hx, hz) / 4
      const wl = this.waterLevelAt(x, z)
      if (y < wl + 0.8 && w > 0.02) continue
      const forest = this.forestAt(s)
      const coast = s >= 20300
      const alt = y
      const clearing = this.n2.noise(x * 0.006, z * 0.006)
      const dens = forest * smooth(-0.55, 0.1, clearing) * (1 - smooth(560, 720, alt))
      const roll = rnd()
      // rocks on steep slopes and cut sides
      if (slope > 0.75 && roll < 0.08 && roadE > 3) {
        // sink boulders into steep faces so the downhill side never floats
        const sc = 0.8 + rnd() * 2.0
        push(out[VEG.rock], x, y - 0.3 - Math.min(slope, 2.2) * sc * 0.62, z, sc, rnd() * 6.28, rnd()); continue
      }
      if (slope > 1.1) continue
      if (roadE < 2.2) continue
      if (village && roadE < 26) { if (roll < 0.05 && roadE > 5) push(out[VEG.cypress], x, y, z, 0.8 + rnd() * 0.4, rnd() * 6.28, rnd()); continue }
      const treeMin = 4.2 + rnd() * 3
      if (roll < dens * 0.62 && roadE > treeMin) {
        const conF = clamp(smooth(170, 330, alt) * 0.9 + (s > 14000 && s < 20500 ? 0.35 : 0), 0, 0.97)
        let type: number = rnd() < conF ? VEG.conifer : VEG.broadleaf
        if (coast) type = rnd() < 0.55 ? VEG.cypress : VEG.pine
        const sc = type === VEG.conifer ? 0.75 + rnd() * 0.7 : type === VEG.cypress ? 0.8 + rnd() * 0.5 : 0.7 + rnd() * 0.6
        push(out[type], x, y - 0.2, z, sc, rnd() * 6.28, rnd())
      } else if (roll < dens * 0.62 + 0.10 && D < 420) {
        push(out[VEG.bush], x, y - 0.1, z, 0.6 + rnd() * 0.9, rnd() * 6.28, rnd())
      } else if (roll < dens * 0.62 + 0.16 && D < 400 && slope > 0.25) {
        push(out[VEG.rock], x, y - 0.25, z, 0.4 + rnd() * 1.2, rnd() * 6.28, rnd())
      }
      // grass tufts near the road edge
      if (D < 160 && alt < 520 && rnd() < 0.85) {
        for (let g = 0; g < 3; g++) {
          const gxp = x + (rnd() - 0.5) * cell, gzp = z + (rnd() - 0.5) * cell
          push(out[VEG.grass], gxp, hAt(gxp, gzp) - 0.05, gzp, 0.6 + rnd() * 0.8, rnd() * 6.28, rnd())
        }
      }
    }
    return out.map(a => new Float32Array(a))
  }
}

function push(arr: number[], x: number, y: number, z: number, s: number, r: number, t: number) { arr.push(x, y, z, s, r, t) }

function blur(src: Float32Array, w: number, h: number, rad: number) {
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let a = 0, c = 0
    for (let k = -rad; k <= rad; k++) { const xx = x + k; if (xx < 0 || xx >= w) continue; a += src[y * w + xx]; c++ }
    tmp[y * w + x] = a / c
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let a = 0, c = 0
    for (let k = -rad; k <= rad; k++) { const yy = y + k; if (yy < 0 || yy >= h) continue; a += tmp[yy * w + x]; c++ }
    out[y * w + x] = a / c
  }
  return out
}
