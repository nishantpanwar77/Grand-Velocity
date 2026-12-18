// Route: a 24 km point-to-point mountain road from an alpine lake to the sea.
// The road is generated from a hand-laid waypoint map, smoothed into a C2-ish
// centreline, resampled by arc length and annotated with sections and features.
// World convention: x = east, y = up, z = south (north = -z).
// Heading h: tangent = (sin h, 0, cos h). Car local +Z is forward, +X is LEFT.
// Lateral offset l > 0 is to the LEFT of the centreline. Curvature k > 0 turns LEFT.

export const ROUTE_LENGTH = 24000
export const SECTION_LENGTH = 4000
export const DS = 1 // sample spacing (m)
export const LANE_WIDTH = 3.6
export const ROAD_HALF = 4.25 // asphalt half width (2 lanes + edge)
export const SHOULDER = 1.1

export const ROUTE_NAME = 'Passo Lumina'
export const FINISH_NAME = 'Capo Faro'

export interface Section { name: string; label: string; start: number }
export const SECTIONS: Section[] = [
  { name: 'Lago Azzurro', label: 'Lakeside', start: 0 },
  { name: 'Bosco Antico', label: 'Old forest', start: 4000 },
  { name: 'San Vito', label: 'The villages', start: 8000 },
  { name: 'Val Serena', label: 'Upper valley', start: 12000 },
  { name: 'Passo del Falco', label: 'Mountain pass', start: 16000 },
  { name: 'Riviera d’Ambra', label: 'Sunset coast', start: 20000 },
]
export const sectionAt = (s: number) => Math.min(SECTIONS.length - 1, Math.max(0, Math.floor(s / SECTION_LENGTH)))

export type Range = [number, number]
// Feature ranges along s (metres). Terrain, props and audio adapt to these.
export const TUNNELS: Range[] = [[1480, 1650], [5360, 5530], [10380, 10560], [15300, 15520], [19050, 19160], [21140, 21330]]
export const BRIDGES: Range[] = [[2890, 3130], [6720, 6800], [8930, 9050], [13930, 14320], [20640, 20990], [22510, 22660]]
export const VILLAGES: Range[] = [[2080, 2420], [7840, 8560], [8600, 8820], [11300, 11560], [23250, 23560]]
export const LAKESIDE: Range[] = [[0, 3700], [8560, 9000]]
export const COAST: Range[] = [[20550, 24000]]

export interface Lookout { s: number; name: string; description: string }
export const LOOKOUTS: Lookout[] = [
  { s: 2226, name: 'Lakeside village', description: 'Follow the waterfront past the bell tower and the stone houses of Riva.' },
  { s: 2960, name: 'Island fortress', description: 'Look left across the water from the viaduct to the Rocca sull’Isola.' },
  { s: 4070, name: 'Forest falls', description: 'The cascade drops into the creek on the right, beyond the timber rail.' },
  { s: 8180, name: 'San Vito square', description: 'Pass the church and the fountain in the old centre of San Vito.' },
  { s: 8700, name: 'Old harbour', description: 'Look toward the moored boats and the boathouse on the left.' },
  { s: 14060, name: 'High viaduct', description: 'Drive out of the trees onto the long crossing above Val Serena.' },
  { s: 17170, name: 'Gondola line', description: 'Watch the cabins glide above the snowy pass.' },
  { s: 18160, name: 'Observatory', description: 'Look left at the white dome and its turning telescope.' },
  { s: 20810, name: 'Sunset crossing', description: 'Take the elevated curve along the Riviera toward the sea.' },
  { s: 23910, name: 'Capo Faro', description: 'Roll into the final bend beside the lighthouse and its turning beacon.' },
]

export const inRange = (s: number, ranges: Range[], pad = 0) => {
  for (const [a, b] of ranges) if (s >= a - pad && s <= b + pad) return true
  return false
}
/** 0..1 blend for being inside ranges with soft edges of width `fade` */
export const rangeWeight = (s: number, ranges: Range[], fade = 40) => {
  let w = 0
  for (const [a, b] of ranges) {
    if (s < a - fade || s > b + fade) continue
    const t = Math.min(1, (s - (a - fade)) / fade, ((b + fade) - s) / fade)
    w = Math.max(w, Math.min(1, t))
  }
  return w
}

// ---------------------------------------------------------------------------
// Waypoint map (east, north) in metres. Scaled so the road totals 24 km.
const WAYPOINTS: [number, number][] = [
  // Lakeside: heading north along the east shore, lake on the left (west)
  [0, -120], [0, 0], [26, 240], [-6, 520], [36, 830], [8, 1120], [-30, 1420], [6, 1690], [-28, 1960],
  [4, 2200], [58, 2470], [36, 2740], [10, 2990], [62, 3250], [150, 3480], [300, 3660],
  // Old forest: climbing inland to the north-east
  [470, 3800], [600, 3990], [660, 4240], [600, 4480], [700, 4700], [880, 4820], [1000, 5030], [960, 5280],
  [1080, 5480], [1260, 5560], [1330, 5780], [1220, 5990], [1260, 6220], [1150, 6400], [960, 6460],
  [800, 6600], [640, 6680],
  // The villages: back down to the north end of the lake (lake on the left), harbour
  [460, 6720], [280, 6780], [110, 6830], [-60, 6830], [-230, 6870], [-390, 6960], [-520, 7090],
  [-600, 7270], [-610, 7480], [-700, 7660], [-660, 7880], [-760, 8080], [-720, 8300],
  // Upper valley: north up Val Serena, crossing it on the high viaduct
  [-820, 8500], [-780, 8720], [-880, 8920], [-840, 9150], [-940, 9360], [-860, 9560],
  [-700, 9690], [-520, 9760], [-330, 9800], [-150, 9880], [-60, 10060], [-120, 10260],
  // Mountain pass: switchbacks up to the col
  [-280, 10360], [-420, 10450], [-330, 10560], [-120, 10590], [60, 10650], [60, 10760],
  [-130, 10800], [-330, 10860], [-380, 10980], [-220, 11060], [0, 11090], [160, 11180],
  [220, 11370], [150, 11560], [230, 11760], [430, 11850], [600, 11960],
  // Over the col and down to the coast (sea to the north), sunset ahead
  [720, 12130], [880, 12240], [1060, 12300], [1150, 12470], [1080, 12650], [1200, 12820],
  [1420, 12880], [1600, 12990], [1720, 13180], [1900, 13280], [2120, 13300], [2330, 13350],
  [2520, 13460], [2700, 13530], [2900, 13540], [3100, 13600], [3260, 13720], [3420, 13760],
]

// Elevation control points: [s (m), height (m)] with lake level at 60 m, sea at 0 m.
const ELEVATION: [number, number][] = [
  [0, 66], [700, 69], [1400, 67], [2200, 66.5], [2900, 71], [3500, 78], [4000, 90], [4600, 108], [5200, 128],
  [5800, 150], [6400, 166], [6900, 158], [7400, 128], [7900, 96], [8300, 80], [8700, 68], [9200, 76],
  [9800, 104], [10400, 136], [11000, 165], [11600, 190], [12200, 212], [12900, 240], [13500, 262], [14100, 270],
  [14700, 292], [15300, 320], [15900, 352], [16500, 386], [17000, 414], [17600, 440], [18200, 432],
  [18800, 408], [19400, 370], [20000, 326], [20600, 280], [21200, 228], [21800, 176], [22400, 124],
  [23000, 76], [23500, 42], [24000, 16],
]

// ---------------------------------------------------------------------------
function centripetalCatmullRom(points: [number, number][], samplesPerSeg = 40): [number, number][] {
  const out: [number, number][] = []
  const P = points
  for (let i = 0; i < P.length - 3; i++) {
    const p0 = P[i], p1 = P[i + 1], p2 = P[i + 2], p3 = P[i + 3]
    const tj = (ti: number, a: [number, number], b: [number, number]) => ti + Math.pow(Math.hypot(b[0] - a[0], b[1] - a[1]), 0.5)
    const t0 = 0, t1 = tj(t0, p0, p1), t2 = tj(t1, p1, p2), t3 = tj(t2, p2, p3)
    for (let k = 0; k < samplesPerSeg; k++) {
      const t = t1 + (t2 - t1) * (k / samplesPerSeg)
      const A1 = lerp2(p0, p1, (t - t0) / (t1 - t0)), A2 = lerp2(p1, p2, (t - t1) / (t2 - t1)), A3 = lerp2(p2, p3, (t - t2) / (t3 - t2))
      const B1 = lerp2(A1, A2, (t - t0) / (t2 - t0)), B2 = lerp2(A2, A3, (t - t1) / (t3 - t1))
      out.push(lerp2(B1, B2, (t - t1) / (t2 - t1)))
    }
  }
  out.push(P[P.length - 2])
  return out
}
function lerp2(a: [number, number], b: [number, number], t: number): [number, number] { return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t] }

function smoothstep(a: number, b: number, x: number) { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }

/** monotone cubic (Fritsch–Carlson) interpolation */
function monotone(xs: number[], ys: number[]) {
  const n = xs.length, d: number[] = [], m: number[] = new Array(n)
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]))
  m[0] = d[0]; m[n - 1] = d[n - 2]
  for (let i = 1; i < n - 1; i++) m[i] = d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = m[i + 1] = 0; continue }
    const a = m[i] / d[i], b = m[i + 1] / d[i], h = a * a + b * b
    if (h > 9) { const t = 3 / Math.sqrt(h); m[i] = t * a * d[i]; m[i + 1] = t * b * d[i] }
  }
  return (x: number) => {
    if (x <= xs[0]) return ys[0]
    if (x >= xs[n - 1]) return ys[n - 1]
    let i = 0; while (i < n - 2 && x > xs[i + 1]) i++
    const h = xs[i + 1] - xs[i], t = (x - xs[i]) / h
    const t2 = t * t, t3 = t2 * t
    return (2 * t3 - 3 * t2 + 1) * ys[i] + (t3 - 2 * t2 + t) * h * m[i] + (-2 * t3 + 3 * t2) * ys[i + 1] + (t3 - t2) * h * m[i + 1]
  }
}

export interface Frame { x: number; y: number; z: number; h: number; k: number; grade: number; bank: number; tx: number; tz: number; nx: number; nz: number }

export class Route {
  readonly N: number
  readonly x: Float32Array
  readonly z: Float32Array
  readonly y: Float32Array
  readonly h: Float32Array // heading
  readonly k: Float32Array // curvature (+ left)
  readonly grade: Float32Array // dy/ds
  readonly bank: Float32Array // camber: surface height offset = tan(bank) * l  (left turns bank < 0: inside lower)
  readonly limit: Float32Array // advisory speed m/s from curvature
  private grid = new Map<number, number[]>()
  private cell = 48
  minX = Infinity; maxX = -Infinity; minZ = Infinity; maxZ = -Infinity

  constructor() {
    // 1. spline through waypoints, scale to length
    let pts = centripetalCatmullRom(WAYPOINTS, 60)
    let len = 0
    for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])
    // the first waypoint is a lead-in; measure from waypoint index 1
    const scale = ROUTE_LENGTH / len
    pts = pts.map(([e, n]) => [e * scale, n * scale] as [number, number])
    // 2. arc-length resample
    const N = this.N = Math.round(ROUTE_LENGTH / DS) + 1
    const ex = new Float64Array(N), nx = new Float64Array(N)
    {
      let seg = 0, acc = 0
      const segLen = (i: number) => Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1])
      let cur = segLen(0)
      for (let i = 0; i < N; i++) {
        const target = i * DS
        while (acc + cur < target && seg < pts.length - 2) { acc += cur; seg++; cur = segLen(seg) }
        const t = cur > 0 ? Math.min(1, (target - acc) / cur) : 0
        ex[i] = pts[seg][0] + (pts[seg + 1][0] - pts[seg][0]) * t
        nx[i] = pts[seg][1] + (pts[seg + 1][1] - pts[seg][1]) * t
      }
    }
    // 3. heading from finite differences, smoothed curvature, re-integrate for a clean C2 path
    const head = new Float64Array(N)
    for (let i = 0; i < N; i++) {
      const a = Math.max(0, i - 1), b = Math.min(N - 1, i + 1)
      const de = ex[b] - ex[a], dn = nx[b] - nx[a]
      // world: x = east, z = -north. tangent (sin h, cos h) in (x, z)
      head[i] = Math.atan2(de, -dn)
    }
    for (let i = 1; i < N; i++) { let d = head[i] - head[i - 1]; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; head[i] = head[i - 1] + d }
    // heading smoothing (gaussian, sigma ~ 9 m) to get continuous curvature
    const sm = gaussianSmooth(head, 13)
    const kk = new Float64Array(N)
    for (let i = 0; i < N; i++) { const a = Math.max(0, i - 1), b = Math.min(N - 1, i + 1); kk[i] = (sm[b] - sm[a]) / ((b - a) * DS) }
    const ks = gaussianSmooth(kk, 4)
    // integrate positions from smoothed heading; anchor at start of the original path
    this.x = new Float32Array(N); this.z = new Float32Array(N); this.h = new Float32Array(N); this.k = new Float32Array(N)
    let px = ex[0], pz = -nx[0]
    // integrate heading from curvature to keep consistency
    let hh = sm[0]
    for (let i = 0; i < N; i++) {
      this.x[i] = px; this.z[i] = pz; this.h[i] = hh; this.k[i] = ks[i]
      const hm = hh + 0.5 * ks[i] * DS
      px += Math.sin(hm) * DS; pz += Math.cos(hm) * DS
      hh += ks[i] * DS
    }
    // gentle drift correction toward the original path (prevents accumulated error)
    const corrX = new Float64Array(N), corrZ = new Float64Array(N)
    for (let i = 0; i < N; i++) { corrX[i] = ex[i] - this.x[i]; corrZ[i] = -nx[i] - this.z[i] }
    const cX = gaussianSmooth(corrX, 220), cZ = gaussianSmooth(corrZ, 220)
    for (let i = 0; i < N; i++) { this.x[i] += cX[i]; this.z[i] += cZ[i] }
    // recompute heading & curvature after correction
    for (let i = 0; i < N; i++) {
      const a = Math.max(0, i - 1), b = Math.min(N - 1, i + 1)
      head[i] = Math.atan2(this.x[b] - this.x[a], this.z[b] - this.z[a])
    }
    for (let i = 1; i < N; i++) { let d = head[i] - head[i - 1]; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI; head[i] = head[i - 1] + d }
    const sm2 = gaussianSmooth(head, 3)
    for (let i = 0; i < N; i++) {
      this.h[i] = sm2[i]
      const a = Math.max(0, i - 2), b = Math.min(N - 1, i + 2)
      kk[i] = (sm2[b] - sm2[a]) / ((b - a) * DS)
    }
    const kf = gaussianSmooth(kk, 8)
    for (let i = 0; i < N; i++) this.k[i] = kf[i]

    // 4. elevation, grade, banking
    const elev = monotone(ELEVATION.map(e => e[0]), ELEVATION.map(e => e[1]))
    const yraw = new Float64Array(N)
    for (let i = 0; i < N; i++) yraw[i] = elev(i * DS)
    const ys = gaussianSmooth(yraw, 30)
    this.y = new Float32Array(N); this.grade = new Float32Array(N); this.bank = new Float32Array(N); this.limit = new Float32Array(N)
    for (let i = 0; i < N; i++) this.y[i] = ys[i]
    for (let i = 0; i < N; i++) { const a = Math.max(0, i - 2), b = Math.min(N - 1, i + 2); this.grade[i] = (this.y[b] - this.y[a]) / ((b - a) * DS) }
    const bankRaw = new Float64Array(N)
    for (let i = 0; i < N; i++) bankRaw[i] = -Math.max(-0.07, Math.min(0.07, this.k[i] * 6.5)) * (1 - 0.6 * rangeWeight(i * DS, VILLAGES))
    const bs = gaussianSmooth(bankRaw, 14)
    for (let i = 0; i < N; i++) this.bank[i] = bs[i]
    // advisory speed: v = sqrt(a_lat / k), with look-ahead min over 60 m
    const vk = new Float32Array(N)
    for (let i = 0; i < N; i++) vk[i] = Math.min(95, Math.sqrt(9.0 / Math.max(1e-4, Math.abs(this.k[i]))))
    for (let i = 0; i < N; i++) { let m = vk[i]; for (let j = i; j < Math.min(N, i + 60); j += 3) m = Math.min(m, vk[j]); this.limit[i] = m }

    // bounds + spatial grid for nearest queries
    for (let i = 0; i < N; i++) {
      this.minX = Math.min(this.minX, this.x[i]); this.maxX = Math.max(this.maxX, this.x[i])
      this.minZ = Math.min(this.minZ, this.z[i]); this.maxZ = Math.max(this.maxZ, this.z[i])
    }
    for (let i = 0; i < N; i += 4) {
      const key = this.key(this.x[i], this.z[i])
      let arr = this.grid.get(key); if (!arr) { arr = []; this.grid.set(key, arr) } arr.push(i)
    }
  }

  private key(x: number, z: number) { return (Math.floor(x / this.cell) + 4096) * 8192 + (Math.floor(z / this.cell) + 4096) }

  idx(s: number) { return Math.max(0, Math.min(this.N - 1, s / DS)) }
  private lerpArr(a: Float32Array, s: number) {
    const f = this.idx(s), i = Math.min(this.N - 2, Math.floor(f)), t = f - i
    return a[i] + (a[i + 1] - a[i]) * t
  }
  heading(s: number) { return this.lerpArr(this.h, s) }
  curvature(s: number) { return this.lerpArr(this.k, s) }
  height(s: number) { return this.lerpArr(this.y, s) }
  gradeAt(s: number) { return this.lerpArr(this.grade, s) }
  bankAt(s: number) { return this.lerpArr(this.bank, s) }
  limitAt(s: number) { return this.lerpArr(this.limit, s) }

  frame(s: number, out: Frame): Frame {
    const f = this.idx(s), i = Math.min(this.N - 2, Math.floor(f)), t = f - i
    out.x = this.x[i] + (this.x[i + 1] - this.x[i]) * t
    out.z = this.z[i] + (this.z[i + 1] - this.z[i]) * t
    out.y = this.y[i] + (this.y[i + 1] - this.y[i]) * t
    out.h = this.h[i] + (this.h[i + 1] - this.h[i]) * t
    out.k = this.k[i] + (this.k[i + 1] - this.k[i]) * t
    out.grade = this.grade[i] + (this.grade[i + 1] - this.grade[i]) * t
    out.bank = this.bank[i] + (this.bank[i + 1] - this.bank[i]) * t
    out.tx = Math.sin(out.h); out.tz = Math.cos(out.h)
    out.nx = out.tz; out.nz = -out.tx // left normal
    return out
  }

  /** World point at distance s, lateral offset l (left +), height above road surface */
  point(s: number, l: number, up = 0, out?: { x: number; y: number; z: number }) {
    const f = this.frame(s, tmpFrame)
    const o = out || { x: 0, y: 0, z: 0 }
    o.x = f.x + f.nx * l
    o.z = f.z + f.nz * l
    o.y = f.y + up + Math.tan(f.bank) * l
    return o
  }

  /** Nearest road point to world (x,z). Returns s and signed lateral offset. */
  nearest(x: number, z: number, hint = -1, window = 400): { s: number; l: number; d: number } {
    let best = -1, bd = Infinity
    if (hint >= 0) {
      const i0 = Math.max(0, Math.floor((hint - window) / DS)), i1 = Math.min(this.N - 1, Math.ceil((hint + window) / DS))
      for (let i = i0; i <= i1; i += 2) { const dx = this.x[i] - x, dz = this.z[i] - z, d = dx * dx + dz * dz; if (d < bd) { bd = d; best = i } }
    } else {
      const cx = Math.floor(x / this.cell), cz = Math.floor(z / this.cell)
      for (let r = 0; r < 40 && best < 0; r++) {
        for (let gx = cx - r; gx <= cx + r; gx++) for (let gz = cz - r; gz <= cz + r; gz++) {
          if (Math.max(Math.abs(gx - cx), Math.abs(gz - cz)) !== r) continue
          const arr = this.grid.get((gx + 4096) * 8192 + (gz + 4096)); if (!arr) continue
          for (const i of arr) { const dx = this.x[i] - x, dz = this.z[i] - z, d = dx * dx + dz * dz; if (d < bd) { bd = d; best = i } }
        }
        if (best >= 0) { // search one more ring for safety
          for (let gx = cx - r - 1; gx <= cx + r + 1; gx++) for (let gz = cz - r - 1; gz <= cz + r + 1; gz++) {
            const arr = this.grid.get((gx + 4096) * 8192 + (gz + 4096)); if (!arr) continue
            for (const i of arr) { const dx = this.x[i] - x, dz = this.z[i] - z, d = dx * dx + dz * dz; if (d < bd) { bd = d; best = i } }
          }
        }
      }
      if (best < 0) return { s: 0, l: 0, d: Infinity }
    }
    // refine around best
    let lo = Math.max(0, best - 4), hi = Math.min(this.N - 1, best + 4)
    for (let i = lo; i <= hi; i++) { const dx = this.x[i] - x, dz = this.z[i] - z, d = dx * dx + dz * dz; if (d < bd) { bd = d; best = i } }
    // project onto segment
    const i = Math.min(this.N - 2, best)
    const sx = this.x[i + 1] - this.x[i], sz = this.z[i + 1] - this.z[i]
    let t = ((x - this.x[i]) * sx + (z - this.z[i]) * sz) / (sx * sx + sz * sz)
    t = Math.max(-1, Math.min(2, t))
    const s = (i + t) * DS
    const f = this.frame(Math.max(0, Math.min(ROUTE_LENGTH, s)), tmpFrame2)
    const l = (x - f.x) * f.nx + (z - f.z) * f.nz
    return { s: Math.max(0, Math.min(ROUTE_LENGTH, s)), l, d: Math.sqrt(bd) }
  }

  /** all road sample indices (every 4 m) within radius r of (x,z) */
  near(x: number, z: number, r: number, out: number[]) {
    out.length = 0
    const c = this.cell, x0 = Math.floor((x - r) / c), x1 = Math.floor((x + r) / c), z0 = Math.floor((z - r) / c), z1 = Math.floor((z + r) / c)
    for (let gx = x0; gx <= x1; gx++) for (let gz = z0; gz <= z1; gz++) {
      const arr = this.grid.get((gx + 4096) * 8192 + (gz + 4096)); if (!arr) continue
      for (const i of arr) out.push(i)
    }
    return out
  }
}

const tmpFrame: Frame = { x: 0, y: 0, z: 0, h: 0, k: 0, grade: 0, bank: 0, tx: 0, tz: 1, nx: 1, nz: 0 }
const tmpFrame2: Frame = { ...tmpFrame }

export function gaussianSmooth(a: ArrayLike<number>, sigma: number): Float64Array {
  const n = a.length, r = Math.ceil(sigma * 3), w: number[] = []
  let ws = 0
  for (let i = -r; i <= r; i++) { const v = Math.exp(-(i * i) / (2 * sigma * sigma)); w.push(v); ws += v }
  for (let i = 0; i < w.length; i++) w[i] /= ws
  const out = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    let acc = 0
    for (let j = -r; j <= r; j++) { const k = Math.min(n - 1, Math.max(0, i + j)); acc += a[k] * w[j + r] }
    out[i] = acc
  }
  return out
}

export { smoothstep }

let _route: Route | null = null
export const getRoute = () => (_route ||= new Route())
