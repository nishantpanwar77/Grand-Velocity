// Deterministic noise utilities (worker-safe, no DOM / three dependencies)

export function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** integer hash -> [0,1) */
export function hash2(x: number, y: number, seed = 0) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 982451653)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h ^= h >>> 16
  return (h >>> 0) / 4294967296
}
export function hash1(x: number, seed = 0) { return hash2(x, 0x9e37, seed) }

// 2D simplex noise (Stefan Gustavson), seeded permutation
const F2 = 0.5 * (Math.sqrt(3) - 1), G2 = (3 - Math.sqrt(3)) / 6
const grad2 = new Float32Array([1, 1, -1, 1, 1, -1, -1, -1, 1, 0, -1, 0, 0, 1, 0, -1])
const RC = Math.cos(0.62), RS = Math.sin(0.62)

export class Simplex {
  perm = new Uint8Array(512)
  permMod8 = new Uint8Array(512)
  constructor(seed = 1) {
    const rnd = mulberry32(seed)
    const p = new Uint8Array(256)
    for (let i = 0; i < 256; i++) p[i] = i
    for (let i = 255; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); const t = p[i]; p[i] = p[j]; p[j] = t }
    for (let i = 0; i < 512; i++) { this.perm[i] = p[i & 255]; this.permMod8[i] = this.perm[i] % 8 }
  }
  noise(xin: number, yin: number): number {
    const perm = this.perm, pm = this.permMod8
    const s = (xin + yin) * F2
    const i = Math.floor(xin + s), j = Math.floor(yin + s)
    const t = (i + j) * G2
    const x0 = xin - (i - t), y0 = yin - (j - t)
    const i1 = x0 > y0 ? 1 : 0, j1 = x0 > y0 ? 0 : 1
    const x1 = x0 - i1 + G2, y1 = y0 - j1 + G2
    const x2 = x0 - 1 + 2 * G2, y2 = y0 - 1 + 2 * G2
    const ii = i & 255, jj = j & 255
    let n0 = 0, n1 = 0, n2 = 0
    let t0 = 0.5 - x0 * x0 - y0 * y0
    if (t0 > 0) { const g = pm[ii + perm[jj]] * 2; t0 *= t0; n0 = t0 * t0 * (grad2[g] * x0 + grad2[g + 1] * y0) }
    let t1 = 0.5 - x1 * x1 - y1 * y1
    if (t1 > 0) { const g = pm[ii + i1 + perm[jj + j1]] * 2; t1 *= t1; n1 = t1 * t1 * (grad2[g] * x1 + grad2[g + 1] * y1) }
    let t2 = 0.5 - x2 * x2 - y2 * y2
    if (t2 > 0) { const g = pm[ii + 1 + perm[jj + 1]] * 2; t2 *= t2; n2 = t2 * t2 * (grad2[g] * x2 + grad2[g + 1] * y2) }
    return 70 * (n0 + n1 + n2) // [-1,1]
  }
  // each octave is rotated and offset: kills the 45° streaks simplex lattices leave in ridged terrain
  fbm(x: number, y: number, oct = 5, lac = 2.0, gain = 0.5) {
    let a = 1, sum = 0, norm = 0
    for (let o = 0; o < oct; o++) {
      sum += a * this.noise(x, y); norm += a; a *= gain
      const nx = (x * RC - y * RS) * lac + 17.13, ny = (x * RS + y * RC) * lac - 9.71
      x = nx; y = ny
    }
    return sum / norm
  }
  ridged(x: number, y: number, oct = 5, lac = 2.0, gain = 0.5) {
    let a = 1, sum = 0, norm = 0, w = 1
    for (let o = 0; o < oct; o++) {
      let n = 1 - Math.abs(this.noise(x, y))
      n *= n; n *= w; w = Math.min(1, n * 1.8)
      sum += a * n; norm += a; a *= gain
      const nx = (x * RC - y * RS) * lac + 31.7, ny = (x * RS + y * RC) * lac + 5.3
      x = nx; y = ny
    }
    return sum / norm
  }
}

export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v)
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
/** frame-rate independent exponential approach */
export const damp = (cur: number, target: number, rate: number, dt: number) => cur + (target - cur) * (1 - Math.exp(-rate * Math.max(0, dt)))
