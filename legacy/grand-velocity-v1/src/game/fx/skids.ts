// Skid marks: continuous rubber strips laid under sliding tyres, kept in a ring buffer of quads
import * as THREE from 'three'

const SEG = 1600 // quads
const STEP = 0.32 // m between strip points

interface Trail { lx: number; ly: number; lz: number; ax: number; ay: number; az: number; bx: number; by: number; bz: number; a: number; live: boolean }

export class SkidMarks {
  mesh: THREE.Mesh
  private pos = new Float32Array(SEG * 4 * 3)
  private col = new Float32Array(SEG * 4 * 4)
  private next = 0
  private trails: Trail[] = []
  private dirtyFrom = SEG; private dirtyTo = -1

  constructor() {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage))
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage))
    const idx = new Uint32Array(SEG * 6)
    for (let i = 0; i < SEG; i++) { const v = i * 4, k = i * 6; idx[k] = v; idx[k + 1] = v + 2; idx[k + 2] = v + 1; idx[k + 3] = v + 1; idx[k + 4] = v + 2; idx[k + 5] = v + 3 }
    g.setIndex(new THREE.BufferAttribute(idx, 1))
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 1e6)
    const m = new THREE.MeshBasicMaterial({ color: 0xffffff, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, side: THREE.DoubleSide })
    this.mesh = new THREE.Mesh(g, m)
    this.mesh.frustumCulled = false
    this.mesh.renderOrder = 1
  }

  /** lay rubber for tyre `wheel` at its contact point. dx,dz: car forward direction; strength 0..1 (0 breaks the strip) */
  lay(wheel: number, x: number, y: number, z: number, dx: number, dz: number, width: number, strength: number) {
    let t = this.trails[wheel]
    if (!t) t = this.trails[wheel] = { lx: 0, ly: 0, lz: 0, ax: 0, ay: 0, az: 0, bx: 0, by: 0, bz: 0, a: 0, live: false }
    if (strength <= 0.02) { t.live = false; return }
    // strip edges are perpendicular to the direction of travel of the tyre, not its heading
    const hw = width / 2
    const edges = (mx: number, mz: number) => { const L = Math.hypot(mx, mz) || 1; return [-mz / L * hw, mx / L * hw] as const }
    if (!t.live) {
      const [ex, ez] = edges(dx, dz)
      t.lx = x; t.ly = y; t.lz = z; t.ax = x + ex; t.ay = y; t.az = z + ez; t.bx = x - ex; t.by = y; t.bz = z - ez; t.a = strength; t.live = true
      return
    }
    const mx = x - t.lx, mz = z - t.lz
    const d = Math.hypot(mx, mz)
    if (d < STEP) return
    if (d > 4) { t.live = false; return } // teleported (recover) — start a new strip
    const [ex, ez] = edges(mx, mz)
    const ax = x + ex, az = z + ez, bx = x - ex, bz = z - ez
    const i = this.next; this.next = (this.next + 1) % SEG
    const p = i * 12, c = i * 16
    const P = this.pos, C = this.col
    P[p] = t.ax; P[p + 1] = t.ay; P[p + 2] = t.az
    P[p + 3] = t.bx; P[p + 4] = t.by; P[p + 5] = t.bz
    P[p + 6] = ax; P[p + 7] = y; P[p + 8] = az
    P[p + 9] = bx; P[p + 10] = y; P[p + 11] = bz
    const a0 = Math.min(0.78, t.a * 0.85), a1 = Math.min(0.78, strength * 0.85)
    for (let k = 0; k < 4; k++) { C[c + k * 4] = 0.04; C[c + k * 4 + 1] = 0.04; C[c + k * 4 + 2] = 0.045; C[c + k * 4 + 3] = k < 2 ? a0 : a1 }
    t.lx = x; t.ly = y; t.lz = z; t.ax = ax; t.ay = y; t.az = az; t.bx = bx; t.by = y; t.bz = bz; t.a = strength
    this.dirtyFrom = Math.min(this.dirtyFrom, i); this.dirtyTo = Math.max(this.dirtyTo, i)
  }

  /** break all strips (e.g. after a recover or a new drive) */
  breakAll() { for (const t of this.trails) if (t) t.live = false }
  clear() { this.col.fill(0); this.breakAll(); this.dirtyFrom = 0; this.dirtyTo = SEG - 1; this.flush() }

  flush() {
    if (this.dirtyTo < 0) return
    const g = this.mesh.geometry
    const pa = g.attributes.position as THREE.BufferAttribute, ca = g.attributes.color as THREE.BufferAttribute
    pa.clearUpdateRanges(); ca.clearUpdateRanges()
    pa.addUpdateRange(this.dirtyFrom * 12, (this.dirtyTo - this.dirtyFrom + 1) * 12)
    ca.addUpdateRange(this.dirtyFrom * 16, (this.dirtyTo - this.dirtyFrom + 1) * 16)
    pa.needsUpdate = true; ca.needsUpdate = true
    this.dirtyFrom = SEG; this.dirtyTo = -1
  }
}
