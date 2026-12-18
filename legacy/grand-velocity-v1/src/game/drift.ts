// Drift scoring: points for slip angle × speed while sliding, linked into chains with a growing multiplier.
// A chain is banked when the car has been straight for a moment; contact or leaving the asphalt loses it.
import type { CarPhysics } from './car/physics'
import { clamp } from './noise'

export const DRIFT_RULES = {
  minAngle: 10, // deg of slip before a slide counts
  minKmh: 30,
  link: 1.6, // s to link the next slide into the chain
  multEvery: 3, // s of sliding per multiplier step
  maxMult: 5,
  transition: 250, // bonus for flicking from one direction straight into the other
  minBank: 60,
}

export type DriftEvent = { type: 'bank' | 'lost' | 'mult' | 'transition'; value: number; reason?: string }

export class DriftScore {
  sliding = false
  chain = 0 // points in the current chain, before the multiplier
  mult = 1
  chainTime = 0 // seconds of sliding in this chain
  grace = 0 // seconds left to link the next slide
  total = 0 // banked this drive
  best = 0 // best chain this drive
  angle = 0 // current slip angle (deg)
  private side = 0
  private offRoad = 0
  events: DriftEvent[] = []

  get pending() { return Math.round(this.chain * this.mult) }
  get live() { return this.chain > 0 }

  reset() { this.sliding = false; this.chain = 0; this.mult = 1; this.chainTime = 0; this.grace = 0; this.total = 0; this.best = 0; this.angle = 0; this.side = 0; this.offRoad = 0; this.events.length = 0 }

  update(dt: number, p: CarPhysics) {
    const kmh = p.vx * 3.6
    const deg = Math.abs(p.beta) * 57.2958
    this.angle = deg
    const onRoad = p.surface === 'asphalt'
    this.offRoad = onRoad ? 0 : this.offRoad + dt
    const sliding = deg >= DRIFT_RULES.minAngle && kmh >= DRIFT_RULES.minKmh && onRoad && !p.wrecked && p.gear > 0
    if (this.live && (this.offRoad > 0.35 || p.wrecked)) { this.fail(p.wrecked ? 'Wrecked' : 'Off the road'); return }
    if (sliding) {
      const side = Math.sign(p.beta)
      if (this.live && this.side && side !== this.side) { this.chain += DRIFT_RULES.transition; this.events.push({ type: 'transition', value: DRIFT_RULES.transition }) }
      this.side = side
      this.sliding = true
      this.grace = DRIFT_RULES.link
      this.chainTime += dt
      this.chain += (deg - DRIFT_RULES.minAngle + 4) * kmh * 0.11 * dt
      const m = clamp(1 + Math.floor(this.chainTime / DRIFT_RULES.multEvery), 1, DRIFT_RULES.maxMult)
      if (m > this.mult) { this.mult = m; this.events.push({ type: 'mult', value: m }) }
    } else {
      this.sliding = false
      if (this.live) { this.grace -= dt; if (this.grace <= 0) this.bank() }
    }
  }

  /** contact with a barrier or another car ends the chain without points */
  fail(reason: string) {
    if (!this.live) return
    this.events.push({ type: 'lost', value: this.pending, reason })
    this.clearChain()
  }

  bank() {
    const pts = this.pending
    if (pts >= DRIFT_RULES.minBank) { this.total += pts; this.best = Math.max(this.best, pts); this.events.push({ type: 'bank', value: pts }) }
    this.clearChain()
  }

  private clearChain() { this.chain = 0; this.mult = 1; this.chainTime = 0; this.grace = 0; this.side = 0; this.sliding = false }
}

export const fmtPoints = (n: number) => Math.round(n).toLocaleString('en-US')
