// Vehicle dynamics in road (Frenet) coordinates: s along the route, l lateral (left +), psi yaw relative to road.
// Bicycle model with load transfer, combined-slip tyres, gearbox, ABS/TCS, Tour/Sport assists,
// barrier collisions and a light damage model.
import { Route, ROUTE_LENGTH, ROAD_HALF, SHOULDER } from '../route'
import { CarSpec } from './specs'
import { clamp, damp, smooth, lerp } from '../noise'
import type { WorldGen } from '../world/worldGen'

const GRAV = 9.81
const EDGE = ROAD_HALF + SHOULDER
export const CAR_HALF_W = 1.02
export const CAR_HALF_L = 2.42
/** drift-mode tuning (see step()): countersteer assist, rear grip kept when sliding past the peak, wheelspin cap (share of
 *  rear grip), rear grip scale, yaw stability gain, spin-out guard angle (rad) and gain, slip angles where the
 *  drift controller engages (on0..on1), target angle = angle0 + angleThrottle·throttle + angleSteer·steer-into-turn
 *  (capped at maxAngle), how fast the angle settles (1/s), yaw-rate tracking gain, and forward push that offsets
 *  tyre scrub while sliding on throttle (m/s²) */
export const DRIFT = {
  counter: 0.5, slide: 0.85, spinCap: 0.9, rearGrip: 0.96, esc: 1.4, betaLim: 1.05, spinGuard: 7,
  on0: 0.14, on1: 0.26, angle0: 0.05, angleThrottle: 0.28, angleSteer: 0.3, maxAngle: 0.75, settle: 2.5, hold: 10, release: 0.6, push: 2.4,
}

export interface Controls { throttle: number; brake: number; steer: number; hand: number; shiftUp?: boolean; shiftDown?: boolean }

export type Warning = '' | 'tyre-fl' | 'tyre-fr' | 'tyre-rl' | 'tyre-rr' | 'align' | 'engine' | 'wrecked' | 'stuck'
/** Tour: stability control holds a line. Sport: more rear freedom. Drift: assists off, wheelspin, angle hold. */
export type Assist = 'tour' | 'sport' | 'drift'

export class CarPhysics {
  spec!: CarSpec
  s = 0; l = -1.9; psi = 0
  vx = 0; vy = 0; r = 0
  steer = 0; steerIn = 0; throttle = 0; brake = 0; hand = 0
  gear = 1; rpm = 900; shift = 0; shiftLen = 0.12; downshift = false; driveLoad = 0
  manual = false; assist: Assist = 'tour'; racing = false; autopilot = false
  /** drift state for scoring/effects: 0..1 how much the car is in a controlled slide, rear wheelspin 0..1 */
  drifting = 0; spin = 0; beta = 0; private driftHold = 0
  /** how hard the rear tyres are sliding or spinning 0..1 (smoke, skid marks) */
  rearSlip = 0
  reverseHold = 0
  wheelF = 0; wheelR = 0
  pitch = 0; roll = 0; heave = 0; pitchV = 0; rollV = 0; heaveV = 0
  ax = 0; ay = 0
  abs = 0; tcs = 0; slip = 0; slipF = 0; slipR = 0; slide = 0
  y = 0; worldYaw = 0; groundPitch = 0; groundRoll = 0
  surface: 'asphalt' | 'gravel' | 'grass' = 'asphalt'
  contact = 0; scrape = 0; lastImpact = 0; impactSide = 0
  damage = 0; pressure = [1, 1, 1, 1]; leak = [0, 0, 0, 0]; alignment = 0; engineDamage = 0; wrecked = false
  warning: Warning = ''
  boost = 0 // turbo spool 0..1
  brakeLight = 0; reverseLight = 0
  time = 0; odometer = 0; peak = 0
  offTime = 0
  vibration = 0
  events: { type: string; value: number }[] = []
  private kMemo = 0

  constructor(public route: Route, public gen: WorldGen, public terrainHeight: (x: number, z: number) => number) {}

  setSpec(spec: CarSpec) { this.spec = spec; this.shiftLen = spec.turbo ? 0.15 : 0.1 }

  reset(s: number, l = -1.9, speed = 0) {
    this.s = clamp(s, 0, ROUTE_LENGTH); this.l = l; this.psi = 0; this.vx = speed; this.vy = 0; this.r = 0
    this.steer = 0; this.steerIn = 0; this.throttle = 0; this.brake = 0; this.hand = 0
    this.gear = 1; this.rpm = this.spec.idle; this.shift = 0; this.driveLoad = 0; this.reverseHold = 0
    this.spin = 0; this.drifting = 0; this.driftHold = 0; this.beta = 0; this.slip = 0; this.slide = 0; this.rearSlip = 0
    this.pitch = this.roll = this.heave = this.pitchV = this.rollV = this.heaveV = 0
    this.repair()
    this.offTime = 0
    if (speed > 0) { while (this.gear < this.spec.gears.length && speed * 3.6 > this.spec.gears[this.gear - 1] * 0.86) this.gear++ }
    this.updateHeight(0, true)
  }
  repair() {
    this.damage = 0; this.pressure = [1, 1, 1, 1]; this.leak = [0, 0, 0, 0]; this.alignment = 0; this.engineDamage = 0; this.wrecked = false; this.warning = ''
    this.scrape = 0; this.contact = 0
  }

  get speed() { return Math.hypot(this.vx, this.vy) }
  get kmh() { return this.vx * 3.6 }

  private emit(type: string, value = 0) { this.events.push({ type, value }) }

  // ------------------------------------------------------------------ gearbox
  private gearbox(c: Controls) {
    const sp = this.spec, kmh = Math.abs(this.vx) * 3.6, gears = sp.gears
    let g = this.gear
    if (this.vx < -0.1 || this.reverseHold > 0.4) g = -1
    else if (g < 1) g = 1
    if (g > 0) {
      if (this.manual && !this.autopilot) {
        if (c.shiftUp && this.shift <= 0 && g < gears.length) { g++; }
        if (c.shiftDown && this.shift <= 0 && g > 1) { const r = kmh / gears[g - 2]; if (r < 0.985) g--; else this.emit('shiftLimit') }
        if (kmh < 4 && c.brake > 0.1 && c.throttle < 0.05) g = 1
      } else {
        const up = 0.86 + 0.12 * this.throttle
        while (g < gears.length && kmh > gears[g - 1] * up) g++
        while (g > 1 && kmh < gears[g - 2] * (0.55 + 0.2 * this.throttle)) g--
      }
    }
    if (g !== this.gear) {
      if (kmh > 10 && g > 0 && this.gear > 0) { this.shift = this.shiftLen; this.downshift = g < this.gear; this.emit('shift', g - this.gear) }
      this.gear = g
    }
    const top = this.gear === -1 ? 48 : gears[this.gear - 1]
    return kmh / top * sp.redline
  }

  // ------------------------------------------------------------------ main step
  step(c: Controls, dt: number) {
    const sp = this.spec, R = this.route
    this.time += dt
    const wrecked = this.wrecked
    // inputs
    const tIn = wrecked ? 0 : clamp(c.throttle, 0, 1), bIn = wrecked ? 0.85 : clamp(c.brake, 0, 1), hIn = wrecked ? 0 : clamp(c.hand, 0, 1)
    this.throttle = damp(this.throttle, tIn, tIn > this.throttle ? 14 : 24, dt)
    this.brake = damp(this.brake, bIn, 26, dt)
    this.hand = damp(this.hand, hIn, hIn > this.hand ? 12 : 8, dt)
    const sIn = wrecked ? 0 : clamp(c.steer, -1, 1)
    this.steerIn = damp(this.steerIn, sIn, sIn === 0 ? 10 : sIn * this.steerIn < 0 ? 9 : 5.5, dt)

    const v = Math.abs(this.vx), vs = this.speed
    const tour = this.assist === 'tour' || this.autopilot
    const drift = this.assist === 'drift' && !this.autopilot
    const k = R.curvature(this.s), grade = R.gradeAt(this.s)
    this.kMemo = k

    // reverse logic: hold brake at standstill
    if (this.reverseHold > 0.4) { if (this.throttle > 0.18 || this.brake < 0.12 || wrecked) this.reverseHold = 0 }
    else if (!wrecked && this.brake > 0.45 && v < 0.2 && this.throttle < 0.05 && this.hand < 0.1) this.reverseHold += dt
    else this.reverseHold = 0
    this.shift = Math.max(0, this.shift - dt)
    const rpmTarget = this.gearbox(c)
    const reversing = this.gear === -1
    const throttleEff = reversing ? (this.reverseHold > 0.4 ? this.brake : 0) : this.throttle
    const brakeEff = wrecked ? 0.85 : reversing ? (this.reverseHold > 0.4 ? Math.max(0, this.throttle * 0.8) : 0) : this.brake
    this.brakeLight = wrecked ? 1 : reversing ? (this.throttle > 0.18 ? 1 : 0) : (this.brake > 0.05 ? 1 : 0)
    this.reverseLight = reversing && !wrecked ? 1 : 0

    // engine rpm (rear wheelspin lets the revs climb above road speed — the drift "flare")
    const idle = sp.idle + Math.sin(this.time * 8.7) * 20 + this.engineDamage * Math.sin(this.time * 31) * 60
    const free = Math.max(idle, idle + throttleEff * (2400 + this.gear * 2000) - v * 110)
    const shiftDip = this.shift > 0 ? Math.sin(Math.PI * this.shift / this.shiftLen) * (this.downshift ? 420 : -240) : 0
    const tcsDrop = this.tcs * 260
    const flare = this.spin * throttleEff * sp.redline * 0.22
    const target = wrecked ? idle : clamp(Math.max(free * (v < 3 ? 1 : 0), rpmTarget + flare + throttleEff * 120 * Math.max(0, 1 - v / 4) + shiftDip - tcsDrop), sp.idle * 0.85, sp.redline * 1.01)
    this.rpm = damp(this.rpm, target, this.shift > 0 ? 22 : 14, dt)
    const rn = this.rpm / sp.redline
    // limiter
    const limiter = rn > 0.995 ? 0.25 + 0.75 * (Math.sin(this.time * 90) > 0 ? 0 : 1) : 1
    // turbo spool
    if (sp.turbo) this.boost = damp(this.boost, throttleEff > 0.3 ? smooth(0.35, 0.75, rn) : 0, throttleEff > 0.3 ? 2.6 : 9, dt)
    else this.boost = 0
    // drive load with delivery lag
    let x = throttleEff * limiter * (this.shift > 0 ? 0.15 : 1)
    this.driveLoad = damp(this.driveLoad, x, x > this.driveLoad ? 1 / Math.max(0.02, sp.delivery) : 20, dt)
    const torqueShape = (0.74 + 0.46 * Math.sin(clamp((rn + 0.13) * 2.52, 0, Math.PI))) * (sp.turbo ? 0.78 + 0.32 * this.boost : 1)
    const Pm = sp.power * 745.7 * 0.9 / sp.weight // W per kg
    const gearTop = (reversing ? 48 : sp.gears[Math.max(0, this.gear - 1)]) / 3.6
    const topCut = smooth(sp.speed + 3, sp.speed - 6, Math.abs(this.kmh))
    let aDrive = reversing ? -this.driveLoad * 4.2 * smooth(13, 9, v) : this.driveLoad * Pm * torqueShape / gearTop * topCut
    aDrive *= 1 - 0.5 * this.engineDamage

    // resistances
    const cd = Pm / Math.pow(sp.speed / 3.6, 3) * 0.9
    const aDrag = cd * vs * vs
    const roll0 = 0.13 + 0.005 * v + (this.surface === 'grass' ? 1.4 : this.surface === 'gravel' ? 0.8 : 0) + this.scrape * (0.5 + 0.05 * v)
    const engBrake = reversing ? 0 : (1 - throttleEff) * (0.35 + 0.75 * rn) * (this.gear > 0 ? 1 : 0)
    // normal loads (per axle, in g units of mass) with longitudinal transfer
    const L = sp.wheelbase || 2.7, a = L * (1 - sp.front), b = L * sp.front // a: cg->front axle, b: cg->rear axle
    const down = sp.aero * vs * vs // extra g from downforce
    const gEff = GRAV * (1 + down)
    let Ff = (b / L) * gEff - (this.ax * sp.cgHeight) / L
    let Fr = (a / L) * gEff + (this.ax * sp.cgHeight) / L
    Ff = Math.max(0.2 * GRAV, Ff); Fr = Math.max(0.2 * GRAV, Fr)
    // grip
    const wet = this.wetness
    let mu = sp.grip * (1.0 - 0.26 * wet) * (tour ? 1.05 : 1)
    if (this.surface === 'grass') mu *= 0.58; else if (this.surface === 'gravel') mu *= 0.7
    const pf = (this.pressure[0] + this.pressure[1]) / 2, pr = (this.pressure[2] + this.pressure[3]) / 2
    // drift setup: a looser rear so the car rotates on power or a handbrake flick
    const muF = mu * (0.6 + 0.4 * pf), muR = mu * (0.6 + 0.4 * pr) * (drift ? DRIFT.rearGrip : 1)

    // steering: speed sensitive lock + assists (drift keeps more lock at speed for countersteer)
    const lockV = sp.lock * lerp(1, drift ? 0.32 : 0.13, smooth(4, 62, v)) * (1 + 0.25 * this.hand)
    const dir = this.vx < -0.05 ? -1 : 1
    const beta = Math.atan2(this.vy, Math.max(2.4, v))
    let assistSteer = 0
    if (!wrecked) {
      // curvature feed-forward (lane keep feel) & countersteer
      const kAhead = R.curvature(this.s + this.vx * (this.autopilot ? 0.14 : 0.1))
      const ff = this.autopilot ? 1 : this.racing ? (tour ? 0.3 : drift ? 0.08 : 0.14) : (tour ? 0.86 : drift ? 0.22 : 0.42)
      const yawAbs = this.psi
      assistSteer = Math.atan(L * kAhead) * ff * dir - (dir > 0 ? clamp(this.psi, -0.45, 0.45) * clamp(v * 0.06, 0, tour ? 0.9 : 0.5) * (this.autopilot ? 1 : 0.35) : 0)
      if (this.autopilot) assistSteer += clamp((-1.9 - this.l) * 0.025, -0.06, 0.06)
      void yawAbs
    }
    const counter = dir > 0 ? clamp(beta, -0.45, 0.45) * (tour ? 0.75 : drift ? DRIFT.counter : 0.32) * smooth(4, 12, v) : 0
    const demand = (this.steerIn + this.alignment) * lockV * dir + (1 - 0.7 * this.hand) * (assistSteer + counter)
    this.steer = damp(this.steer, clamp(demand, -sp.lock, sp.lock), 18, dt)

    // ------------------- tyre forces (bicycle model)
    const vxs = Math.max(Math.abs(this.vx), 0.5) * dir
    const alphaF = Math.atan2(this.vy + a * this.r, Math.abs(vxs)) - this.steer * dir
    const alphaR = Math.atan2(this.vy - b * this.r, Math.abs(vxs))
    this.slipF = alphaF; this.slipR = alphaR
    const C = sp.corner
    const latF = (alpha: number) => Math.sin(1.55 * Math.atan(C * alpha * 0.95))
    // drift: past the grip peak a sliding rear keeps more of its grip (normally it falls to ~65 %), so a slide can
    // be held and steered with the throttle; below the peak it is the same tyre
    const latR = drift ? (alpha: number) => {
      const x = C * alpha * 0.95, f = Math.sin(1.55 * Math.atan(x))
      return Math.abs(x) <= 1.6 ? f : Math.sign(f) * lerp(1, DRIFT.slide, (1 - Math.abs(f)) / 0.3506)
    } : latF
    // longitudinal demands per axle
    const brakeDecel = brakeEff * sp.brakes * GRAV * 1.05
    const drivePerMass = aDrive
    const fxDriveF = drivePerMass * sp.drive, fxDriveR = drivePerMass * (1 - sp.drive)
    const brakeBias = 0.62
    let fxBrF = brakeDecel * brakeBias, fxBrR = brakeDecel * (1 - brakeBias) + this.hand * 9.5
    // ABS: clamp braking to available grip
    const capF = muF * Ff, capR = muR * Fr
    const absActive = brakeEff > 0.3 && v > 3 && (fxBrF > capF * 0.92 || fxBrR > capR * 0.92)
    this.abs = damp(this.abs, absActive ? 1 : 0, 20, dt)
    if (v > 1) { fxBrF = Math.min(fxBrF, capF * (absActive ? 0.95 : 1.0)); if (this.hand < 0.3) fxBrR = Math.min(fxBrR, capR * (absActive ? 0.95 : 1.0)) }
    // TCS
    let fxR = fxDriveR - fxBrR * dir * Math.sign(Math.abs(this.vx) > 0.2 ? 1 : 0)
    let fxF = fxDriveF - fxBrF * dir * Math.sign(Math.abs(this.vx) > 0.2 ? 1 : 0)
    const tcsLimit = capR * (tour ? 0.9 : 1.0)
    const tcsOn = !drift && fxDriveR > tcsLimit && this.hand < 0.3 && v > 0.5
    this.tcs = damp(this.tcs, tcsOn ? clamp((fxDriveR - tcsLimit) / tcsLimit + 0.5, 0, 1) : 0, 15, dt)
    if (tcsOn && !reversing) { const cut = tour ? tcsLimit : lerp(tcsLimit, fxDriveR, 0.22); fxR = cut - fxBrR; fxF = fxDriveF * (cut / Math.max(1e-3, fxDriveR)) - fxBrF }
    // drift: no traction control — surplus torque spins the rear tyres (drive capped at the friction circle)
    const spinT = drift && !reversing && v > 1 ? clamp((fxDriveR - capR * 0.85) / (capR * 0.5), 0, 1) : 0
    this.spin = damp(this.spin, spinT, spinT > this.spin ? 10 : 5, dt)
    if (drift) fxR = clamp(fxR, -capR, capR * DRIFT.spinCap)
    // combined slip: lateral capacity reduced by longitudinal usage
    const latCapF = Math.sqrt(Math.max(0, capF * capF - fxF * fxF))
    const latCapR = Math.sqrt(Math.max(0, capR * capR - fxR * fxR)) * (1 - 0.68 * this.hand)
    let FyF = -latF(alphaF) * latCapF
    let FyR = -latR(alphaR) * latCapR
    // pull from flat tyres / misalignment
    const pull = (this.pressure[1] - this.pressure[0]) * 0.6 + (this.pressure[3] - this.pressure[2]) * 0.4
    // ------------------- integrate (per unit mass)
    const cosd = Math.cos(this.steer), sind = Math.sin(this.steer)
    let axl = fxR + fxF * cosd - FyF * sind - Math.sign(this.vx) * (aDrag + roll0 + engBrake) - GRAV * grade * 1.0
    if (Math.abs(this.vx) < 0.3 && throttleEff < 0.02) { axl -= this.vx * 4 } // static friction-ish
    let ayl = FyR + FyF * cosd + fxF * sind
    const Iz = sp.inertia * 2.7 // yaw inertia per mass
    let yawAcc = (a * (FyF * cosd + fxF * sind) - b * FyR) / Iz + pull * 0.6 * smooth(3, 20, v)
    // stability control (Tour) and sport yaw damping
    const rKin = this.vx * Math.tan(this.steer) / L
    const rMax = (mu * GRAV * 1.05) / Math.max(4, v)
    const rTarget = clamp(rKin, -rMax, rMax)
    const esc = tour ? 3.6 + 4.5 * this.brake : drift ? DRIFT.esc : 1.1
    yawAcc += (rTarget - this.r) * esc * (1 - 0.85 * this.hand) * smooth(3, 13, v) * (this.autopilot ? 2 : 1)
    const betaLim = tour ? 0.16 : drift ? DRIFT.betaLim : 0.38
    if (Math.abs(beta) > betaLim && v > 5) yawAcc -= Math.sign(this.r) * Math.min(Math.abs(this.r), 2) * (Math.abs(beta) - betaLim) * (tour ? 22 : drift ? DRIFT.spinGuard : 9.5) * (1 - this.hand * 0.8)
    // drift angle control: once the rear has broken loose, yaw rate is steered so the slip angle settles on a
    // target the player sets — throttle and steering into the turn hold more angle, lifting or countersteering
    // brings the car straight. Slip-angle rate ≈ ay/v − r, so tracking r_d = ay/v + k(β − β_target) settles β.
    // The controller stays engaged for a moment after the slide shrinks (hysteresis) so the exit is caught
    // instead of snapping the car the other way.
    let driftW = 0, ctlW = 0
    if (drift && !wrecked && dir > 0) {
      const speedW = smooth(6, 12, v)
      driftW = smooth(DRIFT.on0, DRIFT.on1, Math.abs(beta)) * speedW
      this.driftHold = Math.max(driftW, this.driftHold - dt / DRIFT.release)
      ctlW = this.driftHold * speedW
      if (ctlW > 0) {
        const side = Math.sign(beta) || 1
        const into = clamp(this.steerIn * -side, -1, 1)
        let angleT = (DRIFT.angle0 + DRIFT.angleThrottle * throttleEff + DRIFT.angleSteer * Math.max(0, into) + 0.25 * this.hand) * (into < 0 ? 1 + into : 1)
        if (angleT < DRIFT.on0) angleT = 0 // not asking for a slide: straighten up
        const rD = ayl / Math.max(4, v) + DRIFT.settle * (beta - side * Math.min(angleT, DRIFT.maxAngle))
        yawAcc += (rD - this.r) * DRIFT.hold * ctlW
        yawAcc -= (rTarget - this.r) * esc * ctlW * smooth(3, 13, v) // the drift controller owns yaw while engaged
        axl += driftW * throttleEff * DRIFT.push // tyre scrub would otherwise kill the slide's momentum
      }
    } else this.driftHold = 0
    this.drifting = damp(this.drifting, driftW, 8, dt)
    this.beta = beta

    // integrate velocities in car frame
    let vx = this.vx + (axl + this.vy * this.r) * dt
    let vy = this.vy + (ayl - this.vx * this.r) * dt
    let r = clamp(this.r + yawAcc * dt, -3.2, 3.2)
    // low-speed kinematic blend (avoids numerical issues, allows parking manoeuvres)
    if (v < 6) {
      const blend = (1 - smooth(1.2, 6, v)) * (1 - Math.exp(-dt * 26))
      const rk = vx * Math.tan(this.steer) / L
      r = lerp(r, rk, blend); vy = lerp(vy, rk * b * 0.3, blend)
    }
    // prevent reversing through zero when braking forward / forward when reversing
    if (this.vx >= 0 && this.gear > 0 && vx < 0) vx = 0
    if (this.vx <= 0 && this.gear < 0 && vx > 0) vx = 0
    if (Math.abs(vx) < 0.14 && throttleEff < 0.01 && this.reverseHold <= 0.4) vx = 0
    if ((this.hand > 0.75) && Math.abs(vx) < 0.3) vx = 0
    if (wrecked && Math.abs(vx) < 0.2) vx = 0
    vy *= Math.exp(-(v < 1 ? 6 : 0.0) * dt)
    if (vx === 0 && Math.abs(vy) < 0.08 && Math.abs(r) < 0.06) { vy = 0; r = 0 }
    this.ax = damp(this.ax, clamp((vx - this.vx) / dt, -16, 14), 12, dt)
    this.ay = damp(this.ay, clamp(ayl, -25, 25), 10, dt)
    this.vx = clamp(vx, -14, sp.speed / 3.6 + 2); this.vy = clamp(vy, -40, 40); this.r = r

    // ------------------- Frenet kinematics
    const cp = Math.cos(this.psi), spsi = Math.sin(this.psi)
    const denom = Math.max(0.3, 1 - k * this.l)
    const sDot = (this.vx * cp - this.vy * spsi) / denom
    const lDot = this.vx * spsi + this.vy * cp
    const h0 = R.heading(this.s)
    this.s = clamp(this.s + sDot * dt, 0, ROUTE_LENGTH)
    this.l += lDot * dt
    if (this.s <= 0 && this.vx < 0) this.vx = 0
    this.psi += this.r * dt - (R.heading(this.s) - h0)
    this.psi = Math.atan2(Math.sin(this.psi), Math.cos(this.psi))
    this.odometer += Math.abs(sDot) * dt
    this.peak = Math.max(this.peak, Math.abs(this.kmh))
    this.slide = damp(this.slide, beta, 12, dt)
    const slipAmt = Math.max(Math.abs(alphaR) - 0.08, Math.abs(alphaF) - 0.1, 0) * 4 + (absActive ? 0.25 : 0) + this.tcs * 0.6 + this.hand * smooth(2, 15, v) + this.spin * 0.7
    this.slip = damp(this.slip, clamp(slipAmt * smooth(1.5, 6, vs), 0, 1), 14, dt)
    this.rearSlip = damp(this.rearSlip, clamp((Math.abs(alphaR) - 0.12) * 3 + this.spin * 0.9 + this.hand * smooth(3, 12, v) * 0.5, 0, 1) * smooth(2, 6, vs), 12, dt)

    // ------------------- wheels
    const radF = 0.339, radR = 0.355
    this.wheelF = (this.wheelF + this.vx / radF * dt * (1 - 0.15 * this.abs)) % (Math.PI * 2)
    const spinBoost = (this.tcs * 0.08 + (throttleEff > 0.8 && v < 8 && this.assist !== 'tour' ? 0.4 : 0) + this.spin * 1.2)
    this.wheelR = (this.wheelR + this.vx / radR * dt * (1 - this.hand) * (1 + spinBoost)) % (Math.PI * 2)

    // ------------------- barriers & surfaces
    this.collide(dt, lDot)
    this.updateDamage(dt)
    this.updateHeight(dt, false)
    this.suspension(dt)
  }

  wetness = 0

  private collide(dt: number, lDot: number) {
    const gen = this.gen
    const ext = CAR_HALF_L * Math.abs(Math.sin(this.psi)) + CAR_HALF_W * Math.abs(Math.cos(this.psi))
    const limL = gen.barrier(this.s, true), limR = gen.barrier(this.s, false)
    let hit = 0
    this.contact = 0
    const al = Math.abs(this.l)
    this.surface = al < ROAD_HALF + 0.3 ? 'asphalt' : al < EDGE + 0.6 ? 'gravel' : 'grass'
    for (const side of [1, -1]) {
      const lim = side > 0 ? limL : limR
      const pen = side * this.l + ext - lim
      if (pen > 0) {
        this.l -= side * pen
        // lateral velocity in road frame into the barrier
        const into = side * lDot
        const cp = Math.cos(this.psi), sp = Math.sin(this.psi)
        // road-frame velocity
        let vAlong = this.vx * cp - this.vy * sp
        let vLat = this.vx * sp + this.vy * cp
        if (into > 0) {
          const imp = into
          hit = Math.max(hit, imp)
          vLat = -side * imp * 0.22
          vAlong *= 1 - clamp(imp * 0.035, 0, 0.5)
        }
        vAlong *= 1 - 0.55 * dt
        // align with barrier
        this.psi *= 1 - clamp(dt * 4, 0, 0.5)
        const c2 = Math.cos(this.psi), s2 = Math.sin(this.psi)
        this.vx = vAlong * c2 + vLat * s2
        this.vy = -vAlong * s2 + vLat * c2
        this.r *= 0.85
        this.contact = side
        this.scrape = damp(this.scrape, smooth(1, 12, Math.abs(vAlong)), 10, dt)
      }
    }
    if (!this.contact) this.scrape = damp(this.scrape, 0, 6, dt)
    if (hit > 2.5) { this.impact(hit, this.l > 0 ? 1 : -1) }
  }

  impact(speed: number, side: number) {
    this.lastImpact = speed; this.impactSide = side
    this.emit('impact', speed)
    if (this.wrecked) return
    this.damage += speed * speed * 0.0022
    if (speed > 24) { this.wrecked = true; this.warning = 'wrecked'; this.emit('wrecked') }
    else if (speed > 13) { if (this.engineDamage < 0.5) { this.engineDamage = 0.55; this.warning = 'engine' } }
    else if (speed > 7.5) {
      const front = Math.random() < 0.6
      const idx = (front ? 0 : 2) + (side > 0 ? 0 : 1)
      if (Math.random() < 0.5) { this.leak[idx] = Math.max(this.leak[idx], 0.06 + speed * 0.005); this.warning = (['tyre-fl', 'tyre-fr', 'tyre-rl', 'tyre-rr'] as Warning[])[idx] }
      else { this.alignment = clamp(this.alignment + side * (0.025 + speed * 0.002), -0.09, 0.09); this.warning = 'align' }
    }
  }

  private updateDamage(dt: number) {
    for (let i = 0; i < 4; i++) if (this.leak[i] > 0) this.pressure[i] = Math.max(0.25, this.pressure[i] - this.leak[i] * dt * 0.25)
    const al = Math.abs(this.l)
    if (al > EDGE + 8 || (this.speed < 0.5 && this.throttle > 0.5 && al > EDGE + 2)) this.offTime += dt; else this.offTime = Math.max(0, this.offTime - dt)
    if (this.offTime > 4 && !this.warning) this.warning = 'stuck'
    if (this.warning === 'stuck' && this.offTime === 0) this.warning = ''
  }

  updateHeight(dt: number, snap: boolean) {
    const R = this.route
    const f = R.frame(this.s, frame)
    const al = Math.abs(this.l)
    const roadY = f.y + Math.tan(f.bank) * this.l + 0.04
    let y = roadY, gp = Math.atan(f.grade), gr = f.bank
    if (al > EDGE - 0.2) {
      const wx = f.x + f.nx * this.l, wz = f.z + f.nz * this.l
      const th = this.terrainHeight(wx, wz)
      const blend = smooth(EDGE - 0.2, EDGE + 1.2, al)
      y = lerp(roadY, Math.max(th, roadY - 6), blend)
      // ground slope from terrain samples
      const fx = this.terrainHeight(wx + f.tx * 1.5, wz + f.tz * 1.5) - this.terrainHeight(wx - f.tx * 1.5, wz - f.tz * 1.5)
      const lx = this.terrainHeight(wx + f.nx * 1, wz + f.nz * 1) - this.terrainHeight(wx - f.nx * 1, wz - f.nz * 1)
      gp = lerp(gp, Math.atan(fx / 3), blend); gr = lerp(gr, Math.atan(lx / 2) * -1, blend)
      // rough ground vibration
      this.vibration = damp(this.vibration, blend * smooth(1, 15, this.speed) * 0.02, 10, dt)
    } else this.vibration = damp(this.vibration, (this.surface === 'gravel' ? 0.01 : 0.0012) * smooth(2, 30, this.speed), 10, dt)
    this.y = snap ? y : damp(this.y, y, 30, dt)
    this.groundPitch = snap ? gp : damp(this.groundPitch, gp, 12, dt)
    this.groundRoll = snap ? gr : damp(this.groundRoll, gr, 12, dt)
    this.worldYaw = f.h + this.psi
  }

  private suspension(dt: number) {
    const sp = this.spec
    const spring = (val: number, vel: number, target: number, k: number, c: number) => {
      const acc = -k * (val - target) - c * vel
      vel += acc * dt; val += vel * dt
      return [val, vel]
    }
    const tp = clamp(this.ax * sp.cgHeight * 0.0062, -0.045, 0.035) // + nose up
    const tr = clamp(this.ay * sp.cgHeight * 0.0058, -0.06, 0.06)
    const th = clamp(-(sp.aero * this.speed * this.speed) * 0.4, -0.02, 0)
    ;[this.pitch, this.pitchV] = spring(this.pitch, this.pitchV, tp, 300, 22)
    ;[this.roll, this.rollV] = spring(this.roll, this.rollV, tr, 260, 18)
    ;[this.heave, this.heaveV] = spring(this.heave, this.heaveV, th + (Math.random() - 0.5) * this.vibration * 4, 240, 16)
  }

  /** world transform helper for rendering */
  pose(out: { x: number; y: number; z: number; yaw: number; pitch: number; roll: number }) {
    const f = this.route.frame(this.s, frame)
    out.x = f.x + f.nx * this.l; out.z = f.z + f.nz * this.l
    out.y = this.y + this.heave
    out.yaw = f.h + this.psi
    out.pitch = this.groundPitch * Math.cos(this.psi) + this.pitch
    out.roll = this.groundRoll * Math.cos(this.psi) + this.roll
    return out
  }
  get curvature() { return this.kMemo }
}

const frame = { x: 0, y: 0, z: 0, h: 0, k: 0, grade: 0, bank: 0, tx: 0, tz: 1, nx: 1, nz: 0 }
