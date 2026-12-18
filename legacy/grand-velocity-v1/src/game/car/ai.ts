// AI drivers: rivals (racing line + speed planning), traffic (lane keeping), ghost playback
import { Route, ROUTE_LENGTH, TUNNELS, inRange } from '../route'
import { CarSpec, RIVAL_AI } from './specs'
import { clamp, damp, smooth } from '../noise'

export type AIRole = 'rival' | 'traffic' | 'ghost'

export class AICar {
  s = 0; l = -1.9; v = 0; lv = 0; psi = 0; steer = 0
  wheelF = 0; wheelR = 0; brake = 0; lamps = 0
  y = 0; pitch = 0; roll = 0
  dir: 1 | -1 = 1
  finished = false; finishTime = 0
  started = false
  targetL = -1.9; lanePref = -1.9
  name = ''
  paint = 0
  carId = 0
  progress = 0 // total distance covered
  aiIndex = 0
  boost = 1 // rubber band multiplier
  laneChange = 0
  stuckFor = 0
  constructor(public role: AIRole, public spec: CarSpec) {}

  /** target speed from look-ahead curvature with braking distance */
  plannedSpeed(route: Route, mu: number, brakeDecel: number, top: number) {
    let target = top
    for (let d = 0; d <= 170; d += 10) {
      const s = this.s + d * this.dir
      if (s < 0 || s > ROUTE_LENGTH) break
      const k = Math.abs(route.curvature(s)) + 1e-5
      const vc = Math.sqrt((mu * 9.81) / k)
      const allowed = Math.sqrt(vc * vc + 2 * brakeDecel * Math.max(0, d - 4))
      if (allowed < target) target = allowed
    }
    return target
  }

  updateRival(dt: number, route: Route, raceTime: number, wet: number, others: AICar[], player: { s: number; l: number; v: number }, difficulty: number) {
    const p = RIVAL_AI[this.aiIndex % RIVAL_AI.length]
    if (!this.started) { if (raceTime > p.reaction) this.started = true; else return }
    if (this.finished) { this.v = damp(this.v, 0, 0.6, dt); this.integrate(dt, route); return }
    const sp = this.spec
    const diff = difficulty === 1 ? 1.0 : 0.94
    // rubber band: gentle catch-up / hold-back relative to the player
    const gap = this.s - player.s
    const rb = difficulty === 1 ? clamp(1 - gap * 0.00004, 0.985, 1.02) : clamp(1 - gap * 0.00012, 0.95, 1.03)
    this.boost = damp(this.boost, rb, 0.5, dt)
    const mu = sp.grip * 1.02 * p.grip * diff * (1 - 0.2 * wet) * this.boost
    const brakeDecel = 9.81 * sp.brakes * 0.78 * p.brake * (1 - 0.2 * wet)
    const top = sp.speed / 3.6 * p.top * diff
    let target = this.plannedSpeed(route, mu, brakeDecel, top)
    // traffic awareness: slow behind a car in our lane if no room to pass
    let blocked = false
    for (const o of others) {
      if (o === this) continue
      const ds = (o.s - this.s) * this.dir
      if (ds > 2 && ds < 28 && Math.abs(o.l - this.l) < 2.1) {
        const ov = o.dir === this.dir ? o.v : -o.v
        if (ov < this.v + 0.5) { blocked = true; this.laneChange = this.l > o.l ? 1 : -1 }
        if (ds < 9) target = Math.min(target, Math.max(0, ov - 1))
      }
    }
    const pds = player.s - this.s
    if (pds > 2 && pds < 20 && Math.abs(player.l - this.l) < 2.1 && player.v < this.v) { blocked = true; this.laneChange = this.l > player.l ? 1 : -1; if (pds < 8) target = Math.min(target, player.v) }
    // power-limited acceleration
    const Pm = sp.power * 745.7 * 0.9 / sp.weight * p.power * diff * this.boost
    const aMax = Math.min(9.5 * (1 - 0.15 * wet), Pm / Math.max(8, this.v)) - (Pm / Math.pow(sp.speed / 3.6, 3)) * this.v * this.v * 0.9
    const aWant = (target - this.v) * 3
    const a = aWant > 0 ? Math.min(aWant, aMax) : Math.max(aWant, -brakeDecel)
    this.brake = a < -1.5 ? 1 : 0
    this.v = Math.max(0, this.v + a * dt)
    // racing line: apex toward the inside of upcoming bends
    const kA = route.curvature(this.s + 22) * 0.6 + route.curvature(this.s + 40) * 0.4
    let line = clamp(kA * 620 * p.line, -2.3, 2.3)
    if (inRange(this.s, TUNNELS, 20)) line = clamp(line, -1.6, 1.6)
    if (blocked) line = clamp(this.l + this.laneChange * 2.2, -2.6, 2.6)
    // lane separation between rivals (deterministic offsets)
    line += Math.sin(this.s * 0.004 + p.phase) * 0.6
    this.targetL = damp(this.targetL, clamp(line, -2.6, 2.6), 1.6, dt)
    this.integrate(dt, route)
  }

  updateTraffic(dt: number, route: Route, others: AICar[], player: { s: number; l: number; v: number }) {
    const lane = this.dir > 0 ? -1.85 : 1.85
    let target = this.spec.speed / 3.6 // used as cruise speed for traffic
    const vc = this.plannedSpeed(route, 0.55, 2.5, target)
    target = Math.min(target, vc)
    if (inRange(this.s, TUNNELS, 30)) target *= 0.9
    for (const o of others) {
      if (o === this || o.dir !== this.dir) continue
      const ds = (o.s - this.s) * this.dir
      if (ds > 0 && ds < 35 && Math.abs(o.l - this.l) < 2) target = Math.min(target, o.v * (ds < 14 ? 0.7 : 1))
    }
    const pds = (player.s - this.s) * this.dir
    if (pds > 0 && pds < 30 && Math.abs(player.l - this.l) < 2.2) target = Math.min(target, Math.max(0, (this.dir > 0 ? player.v : -player.v) - 0.5))
    const a = clamp((target - this.v) * 1.2, -6, 2.6)
    this.brake = a < -1 ? 1 : 0
    this.v = Math.max(0, this.v + a * dt)
    this.targetL = lane + Math.sin(this.s * 0.01 + this.aiIndex) * 0.15
    this.integrate(dt, route)
  }

  integrate(dt: number, route: Route) {
    const k = route.curvature(this.s)
    // lateral dynamics: critically damped toward targetL
    const w = 1.5
    const acc = w * w * (this.targetL - this.l) - 2 * w * this.lv
    this.lv += acc * dt
    this.l += this.lv * dt
    const ds = this.v * this.dir * dt / Math.max(0.5, 1 - k * this.l)
    this.s = clamp(this.s + ds, 0, ROUTE_LENGTH)
    this.progress += Math.abs(ds)
    // visual heading & steering
    const psiT = Math.atan2(this.lv, Math.max(1, this.v)) * this.dir + (this.dir < 0 ? Math.PI : 0)
    this.psi = psiT
    const steerT = clamp(Math.atan(2.7 * k) * this.dir + this.lv * 0.02, -0.5, 0.5)
    this.steer = damp(this.steer, steerT, 8, dt)
    this.wheelF = (this.wheelF + this.v / 0.339 * dt) % (Math.PI * 2)
    this.wheelR = (this.wheelR + this.v / 0.355 * dt) % (Math.PI * 2)
    const f = route.frame(this.s, fr)
    this.y = f.y + Math.tan(f.bank) * this.l + 0.04
    this.pitch = Math.atan(f.grade) * this.dir
    this.roll = f.bank * this.dir + clamp(this.v * this.v * k * 0.004, -0.04, 0.04) * this.dir
  }

  pose(route: Route, out: { x: number; y: number; z: number; yaw: number; pitch: number; roll: number }) {
    const f = route.frame(this.s, fr)
    out.x = f.x + f.nx * this.l; out.z = f.z + f.nz * this.l; out.y = this.y
    out.yaw = f.h + this.psi; out.pitch = this.pitch; out.roll = this.roll
    return out
  }
}
const fr = { x: 0, y: 0, z: 0, h: 0, k: 0, grade: 0, bank: 0, tx: 0, tz: 1, nx: 1, nz: 0 }

/** ghost recording at 10 Hz: [s, l, psi, v] */
export class GhostRecorder {
  data: number[] = []
  t = 0
  rec(dt: number, s: number, l: number, psi: number, v: number) { this.t += dt; while (this.t >= 0.1) { this.t -= 0.1; this.data.push(+s.toFixed(2), +l.toFixed(2), +psi.toFixed(3), +v.toFixed(2)) } }
  static sample(data: number[], time: number) {
    const i = time / 0.1, k = Math.floor(i), f = i - k, n = data.length / 4
    if (k >= n - 1) { const o = (n - 1) * 4; return { s: data[o], l: data[o + 1], psi: data[o + 2], v: data[o + 3] } }
    const a = k * 4, b = a + 4
    return { s: data[a] + (data[b] - data[a]) * f, l: data[a + 1] + (data[b + 1] - data[a + 1]) * f, psi: data[a + 2] + (data[b + 2] - data[a + 2]) * f, v: data[a + 3] + (data[b + 3] - data[a + 3]) * f }
  }
}
export { smooth }
