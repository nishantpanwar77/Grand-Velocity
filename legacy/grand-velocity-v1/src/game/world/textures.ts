// Procedural textures generated at load time (no external image assets needed)
import * as THREE from 'three'
import { mulberry32 } from '../noise'

function grad(ix: number, iy: number, seed: number) {
  let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(seed, 1442695041)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177); h ^= h >>> 16
  const a = ((h >>> 0) / 4294967296) * Math.PI * 2
  return [Math.cos(a), Math.sin(a)]
}
const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10)
/** tileable gradient noise in [-1,1]; period in lattice cells */
function pnoise(x: number, y: number, period: number, seed: number) {
  const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0
  const m = (v: number) => ((v % period) + period) % period
  const g00 = grad(m(x0), m(y0), seed), g10 = grad(m(x0 + 1), m(y0), seed), g01 = grad(m(x0), m(y0 + 1), seed), g11 = grad(m(x0 + 1), m(y0 + 1), seed)
  const n00 = g00[0] * fx + g00[1] * fy, n10 = g10[0] * (fx - 1) + g10[1] * fy
  const n01 = g01[0] * fx + g01[1] * (fy - 1), n11 = g11[0] * (fx - 1) + g11[1] * (fy - 1)
  const u = fade(fx), v = fade(fy)
  return 1.414 * ((n00 * (1 - u) + n10 * u) * (1 - v) + (n01 * (1 - u) + n11 * u) * v)
}
function pfbm(x: number, y: number, period: number, oct: number, seed: number) {
  let a = 0.5, f = 1, s = 0, n = 0
  for (let o = 0; o < oct; o++) { s += a * pnoise(x * f, y * f, period * f, seed + o * 17); n += a; a *= 0.5; f *= 2 }
  return s / n
}
/** tileable worley (F1, F2-F1) */
function pworley(x: number, y: number, period: number, seed: number) {
  const x0 = Math.floor(x), y0 = Math.floor(y)
  let f1 = 9, f2 = 9
  for (let j = -1; j <= 1; j++) for (let i = -1; i <= 1; i++) {
    const cx = x0 + i, cy = y0 + j
    const mx = ((cx % period) + period) % period, my = ((cy % period) + period) % period
    const r = mulberry32((mx * 7919 + my * 104729 + seed * 31337) >>> 0)
    const px = cx + r(), py = cy + r()
    const d = Math.hypot(px - x, py - y)
    if (d < f1) { f2 = f1; f1 = d } else if (d < f2) f2 = d
  }
  return [f1, f2 - f1]
}

function dataTexture(size: number, fill: (u: number, v: number, out: number[]) => void, srgb = false, repeat = true) {
  const data = new Uint8Array(size * size * 4)
  const px = [0, 0, 0, 0]
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    fill(x / size, y / size, px)
    const o = (y * size + x) * 4
    data[o] = clamp255(px[0]); data[o + 1] = clamp255(px[1]); data[o + 2] = clamp255(px[2]); data[o + 3] = clamp255(px[3])
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true
  t.anisotropy = 8
  if (srgb) t.colorSpace = THREE.SRGBColorSpace
  t.needsUpdate = true
  return t
}
const clamp255 = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v | 0)

export interface Textures {
  noise: THREE.DataTexture // R fine fbm, G mid fbm, B worley edges, A large blotches
  detail: THREE.DataTexture // high-frequency grain for asphalt/rock
  leaf: THREE.Texture; needle: THREE.Texture; grass: THREE.Texture
  chevron: THREE.Texture; warnL: THREE.Texture; warnR: THREE.Texture; facade: THREE.Texture; roof: THREE.Texture
  clouds: THREE.DataTexture
  signs: Map<string, THREE.Texture>
}

let cached: Textures | null = null
export function getTextures(): Textures {
  if (cached) return cached
  const noise = dataTexture(256, (u, v, o) => {
    const f = pfbm(u * 8, v * 8, 8, 5, 1), m = pfbm(u * 3, v * 3, 3, 4, 7)
    const [w1, w2] = pworley(u * 6, v * 6, 6, 3)
    const big = pfbm(u * 2, v * 2, 2, 3, 11)
    o[0] = 128 + f * 150; o[1] = 128 + m * 150; o[2] = Math.min(1, w2 * 3.2) * 255; o[3] = 128 + big * 160
    void w1
  })
  const detail = dataTexture(256, (u, v, o) => {
    const a = pfbm(u * 32, v * 32, 32, 3, 21), b = pfbm(u * 16, v * 16, 16, 3, 23)
    const [w1] = pworley(u * 24, v * 24, 24, 5)
    o[0] = 128 + a * 170; o[1] = 128 + b * 160; o[2] = w1 * 255; o[3] = 255
  })
  const clouds = dataTexture(256, (u, v, o) => {
    const a = pfbm(u * 4, v * 4, 4, 6, 31), b = pfbm(u * 8 + 3.1, v * 8 + 1.7, 8, 5, 37)
    const [w1] = pworley(u * 5, v * 5, 5, 41)
    o[0] = 128 + a * 200; o[1] = 128 + b * 200; o[2] = (1 - Math.min(1, w1 * 1.4)) * 255; o[3] = 255
  })
  cached = {
    noise, detail, clouds,
    leaf: leafTexture(), needle: needleTexture(), grass: grassTexture(),
    chevron: chevronTexture(), warnL: warnTexture(true), warnR: warnTexture(false),
    facade: facadeTexture(), roof: roofTexture(), signs: new Map(),
  }
  return cached
}

function canvas(w: number, h: number) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')!] as const }
function canvasTex(c: HTMLCanvasElement, srgb = true, repeat = false) {
  const t = new THREE.CanvasTexture(c)
  if (srgb) t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter
  return t
}

function leafTexture() {
  const [c, g] = canvas(256, 256)
  const r = mulberry32(99)
  g.clearRect(0, 0, 256, 256)
  // cluster of leaves in a soft disc
  for (let i = 0; i < 900; i++) {
    const a = r() * Math.PI * 2, d = Math.pow(r(), 0.6) * 112
    const x = 128 + Math.cos(a) * d, y = 128 + Math.sin(a) * d
    const s = 6 + r() * 9, rot = r() * Math.PI
    const shade = 0.55 + 0.45 * (1 - d / 120) * r()
    const hue = 85 + r() * 30, sat = 35 + r() * 25, lit = 18 + shade * 26
    g.save(); g.translate(x, y); g.rotate(rot)
    g.fillStyle = `hsl(${hue},${sat}%,${lit}%)`
    g.beginPath(); g.ellipse(0, 0, s, s * 0.45, 0, 0, Math.PI * 2); g.fill()
    g.fillStyle = `hsla(${hue},${sat}%,${lit + 12}%,0.5)`
    g.beginPath(); g.ellipse(-s * 0.2, -s * 0.12, s * 0.5, s * 0.18, 0, 0, Math.PI * 2); g.fill()
    g.restore()
  }
  return canvasTex(c)
}
function needleTexture() {
  const [c, g] = canvas(256, 256)
  const r = mulberry32(5)
  g.fillStyle = '#16261a'; g.fillRect(0, 0, 256, 256)
  for (let i = 0; i < 2600; i++) {
    const x = r() * 256, y = r() * 256, l = 6 + r() * 14, a = Math.PI * 0.5 + (r() - 0.5) * 1.2
    g.strokeStyle = `hsl(${120 + r() * 30},${25 + r() * 20}%,${10 + r() * 22}%)`
    g.lineWidth = 1 + r()
    g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke()
  }
  return canvasTex(c, true, true)
}
function grassTexture() {
  const [c, g] = canvas(128, 128)
  const r = mulberry32(17)
  g.clearRect(0, 0, 128, 128)
  for (let i = 0; i < 70; i++) {
    const x = 8 + r() * 112, h = 50 + r() * 75, w = 2 + r() * 3, bend = (r() - 0.5) * 30
    const grd = g.createLinearGradient(0, 128, 0, 128 - h)
    const hue = 70 + r() * 30
    grd.addColorStop(0, `hsl(${hue},40%,14%)`); grd.addColorStop(1, `hsl(${hue - 10},${45 + r() * 15}%,${36 + r() * 18}%)`)
    g.fillStyle = grd
    g.beginPath(); g.moveTo(x - w, 128); g.quadraticCurveTo(x + bend * 0.5, 128 - h * 0.6, x + bend, 128 - h); g.quadraticCurveTo(x + bend * 0.5 + w * 0.3, 128 - h * 0.6, x + w, 128); g.fill()
  }
  return canvasTex(c)
}
function chevronTexture() {
  const [c, g] = canvas(128, 128)
  g.fillStyle = '#f4b311'; g.fillRect(0, 0, 128, 128)
  g.fillStyle = '#121212'
  g.beginPath(); g.moveTo(34, 14); g.lineTo(70, 64); g.lineTo(34, 114); g.lineTo(58, 114); g.lineTo(94, 64); g.lineTo(58, 14); g.closePath(); g.fill()
  g.strokeStyle = '#121212'; g.lineWidth = 6; g.strokeRect(3, 3, 122, 122)
  return canvasTex(c)
}
function warnTexture(left: boolean) {
  const [c, g] = canvas(128, 128)
  g.clearRect(0, 0, 128, 128)
  g.fillStyle = '#c4161c'
  g.beginPath(); g.moveTo(64, 6); g.lineTo(124, 116); g.lineTo(4, 116); g.closePath(); g.fill()
  g.fillStyle = '#f7f5ef'
  g.beginPath(); g.moveTo(64, 26); g.lineTo(108, 106); g.lineTo(20, 106); g.closePath(); g.fill()
  g.strokeStyle = '#141414'; g.lineWidth = 7; g.lineCap = 'round'
  g.beginPath()
  const d = left ? -1 : 1
  g.moveTo(64 - 8 * d, 100); g.bezierCurveTo(64 - 8 * d, 78, 64 + 14 * d, 74, 64 + 12 * d, 58); g.bezierCurveTo(64 + 10 * d, 48, 64 - 6 * d, 46, 64 - 6 * d, 40)
  g.stroke()
  g.fillStyle = '#141414'; g.beginPath(); g.moveTo(64 - 6 * d - 7, 44); g.lineTo(64 - 6 * d, 32); g.lineTo(64 - 6 * d + 7, 44); g.fill()
  return canvasTex(c)
}
export function nameSign(text: string, sub = '', color = '#f2f0e8', bg = '#ffffff'): THREE.Texture {
  const tx = getTextures()
  const key = text + '|' + sub
  const hit = tx.signs.get(key); if (hit) return hit
  const [c, g] = canvas(512, 160)
  g.fillStyle = bg; g.fillRect(0, 0, 512, 160)
  g.strokeStyle = '#1b1b1b'; g.lineWidth = 10; g.strokeRect(9, 9, 494, 142)
  g.fillStyle = '#16181a'; g.font = '600 62px Bahnschrift, Arial Narrow, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'
  g.fillText(text.toUpperCase(), 256, sub ? 66 : 82)
  if (sub) { g.font = '500 30px Bahnschrift, Arial, sans-serif'; g.fillStyle = '#4a4d50'; g.fillText(sub, 256, 122) }
  void color
  const t = canvasTex(c); tx.signs.set(key, t); return t
}
function facadeTexture() {
  // plaster wall with shuttered windows (one storey tile 4m x 3.2m)
  const [c, g] = canvas(256, 256)
  const r = mulberry32(3)
  g.fillStyle = '#d8c9a8'; g.fillRect(0, 0, 256, 256)
  for (let i = 0; i < 4000; i++) { g.fillStyle = `rgba(${90 + r() * 80},${80 + r() * 60},${60 + r() * 40},${0.04 + r() * 0.06})`; g.fillRect(r() * 256, r() * 256, 2 + r() * 6, 2 + r() * 6) }
  // window
  g.fillStyle = '#2b2a28'; g.fillRect(92, 70, 72, 110)
  g.fillStyle = '#3d5f45'; g.fillRect(64, 66, 30, 118); g.fillRect(162, 66, 30, 118)
  g.strokeStyle = 'rgba(0,0,0,.35)'; g.lineWidth = 2
  for (let y = 72; y < 182; y += 8) { g.beginPath(); g.moveTo(66, y); g.lineTo(92, y); g.moveTo(164, y); g.lineTo(190, y); g.stroke() }
  g.fillStyle = '#efe8da'; g.fillRect(86, 180, 84, 8); g.fillRect(86, 62, 84, 6)
  // floor band
  g.fillStyle = 'rgba(80,60,40,.25)'; g.fillRect(0, 248, 256, 8)
  return canvasTex(c, true, true)
}
function roofTexture() {
  const [c, g] = canvas(128, 128)
  const r = mulberry32(8)
  for (let y = 0; y < 128; y += 8) for (let x = 0; x < 128; x += 16) {
    const off = (y / 8) % 2 ? 8 : 0
    g.fillStyle = `hsl(${12 + r() * 10},${45 + r() * 15}%,${30 + r() * 12}%)`
    g.fillRect(x + off - 16, y, 15, 7); g.fillRect(x + off, y, 15, 7)
  }
  return canvasTex(c, true, true)
}
