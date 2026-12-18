/// <reference lib="webworker" />
import { getRoute } from '../route'
import { WorldGen } from './worldGen'

const route = getRoute()
const wg = new WorldGen(route)
wg.buildFields()
;(self as DedicatedWorkerGlobalScope).postMessage({ type: 'ready' })

self.onmessage = (e: MessageEvent) => {
  const m = e.data
  if (m.type === 'chunk') {
    const c = wg.chunk(m.cx, m.cz, m.size, m.step, m.veg)
    const transfer: Transferable[] = [c.positions.buffer, c.normals.buffer, c.colors.buffer, c.indices.buffer, c.heights.buffer]
    if (c.veg) for (const v of c.veg) transfer.push(v.buffer)
    ;(self as DedicatedWorkerGlobalScope).postMessage({ type: 'chunk', id: m.id, data: c }, transfer)
  } else if (m.type === 'far') {
    // coarse whole-map terrain: conservative (min) heights so it always sits below detailed chunks
    const step = m.step as number
    const x0 = Math.floor(wg.gx0 / step) * step, z0 = Math.floor(wg.gz0 / step) * step
    const nx = Math.floor((wg.gx0 + wg.gw * wg.G - x0) / step), nz = Math.floor((wg.gz0 + wg.gh * wg.G - z0) / step)
    const pos = new Float32Array(nx * nz * 3), col = new Float32Array(nx * nz * 3), nor = new Float32Array(nx * nz * 3)
    const H = new Float32Array(nx * nz)
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const x = x0 + i * step, z = z0 + j * step
      const D = wg.roadDistance(x, z)
      let h = wg.height(x, z)
      if (D < 900) { // conservative near the corridor: take min of a few samples
        const q = step * 0.5
        h = Math.min(h, wg.height(x + q, z), wg.height(x - q, z), wg.height(x, z + q), wg.height(x, z - q)) - 3 - Math.max(0, 900 - D) * 0.01
      }
      H[j * nx + i] = h
    }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const k = j * nx + i, x = x0 + i * step, z = z0 + j * step, h = H[k]
      pos[k * 3] = x; pos[k * 3 + 1] = h; pos[k * 3 + 2] = z
      const hl = H[j * nx + Math.max(0, i - 1)], hr = H[j * nx + Math.min(nx - 1, i + 1)], hd = H[Math.max(0, j - 1) * nx + i], hu = H[Math.min(nz - 1, j + 1) * nx + i]
      let ax = hl - hr, ay = 2 * step, az = hd - hu; const l = Math.hypot(ax, ay, az); ax /= l; ay /= l; az /= l
      nor[k * 3] = ax; nor[k * 3 + 1] = ay; nor[k * 3 + 2] = az
      wg.groundColor(x, h, z, ay, col, k * 3)
    }
    const idx = new Uint32Array((nx - 1) * (nz - 1) * 6)
    let t = 0
    for (let j = 0; j < nz - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const a = j * nx + i, b = a + 1, c = a + nx, d = c + 1
      idx[t++] = a; idx[t++] = c; idx[t++] = d; idx[t++] = a; idx[t++] = d; idx[t++] = b
    }
    ;(self as DedicatedWorkerGlobalScope).postMessage({ type: 'far', id: m.id, data: { positions: pos, normals: nor, colors: col, indices: idx } }, [pos.buffer, nor.buffer, col.buffer, idx.buffer])
  }
}
