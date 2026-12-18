// Keyboard, gamepad and touch input → normalised driving controls + discrete actions
import { clamp } from './noise'

export type Action = 'camera' | 'pause' | 'recover' | 'photo' | 'hud' | 'mute' | 'nextSong' | 'fullscreen' | 'cruise' | 'shiftUp' | 'shiftDown' | 'lookBack' | 'handling'
  | 'menuUp' | 'menuDown' | 'menuLeft' | 'menuRight' | 'menuSelect' | 'menuBack' | 'tabPrev' | 'tabNext' | 'aperture' | 'focus'

export class Input {
  keys = new Set<string>()
  touch = { throttle: 0, brake: 0, steer: 0, hand: 0 }
  pad = { throttle: 0, brake: 0, steer: 0, hand: 0, lookX: 0, lookY: 0, connected: false }
  look = 0 // -1 left, 1 right
  lookBack = false
  private listeners = new Set<(a: Action) => void>()
  private padPrev: boolean[] = []
  private menuMode = () => false
  vibration = true

  constructor() {
    window.addEventListener('keydown', (e) => this.onKey(e, true))
    window.addEventListener('keyup', (e) => this.onKey(e, false))
    window.addEventListener('blur', () => this.keys.clear())
  }
  setMenuMode(fn: () => boolean) { this.menuMode = fn }
  on(fn: (a: Action) => void) { this.listeners.add(fn); return () => this.listeners.delete(fn) }
  emit(a: Action) { for (const l of this.listeners) l(a) }

  private onKey(e: KeyboardEvent, down: boolean) {
    const t = e.target as HTMLElement
    if (t && (t.tagName === 'INPUT' && (t as HTMLInputElement).type === 'text')) return
    const code = e.code
    if (down) {
      if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(code)) e.preventDefault()
      if (e.repeat && !['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyQ', 'KeyE'].includes(code)) { this.keys.add(code); return }
      const menu = this.menuMode()
      if (menu) {
        const map: Record<string, Action> = { ArrowUp: 'menuUp', KeyW: 'menuUp', ArrowDown: 'menuDown', KeyS: 'menuDown', ArrowLeft: 'menuLeft', KeyA: 'menuLeft', ArrowRight: 'menuRight', KeyD: 'menuRight', Enter: 'menuSelect', Space: 'menuSelect', Escape: 'menuBack', Backspace: 'menuBack', KeyQ: 'tabPrev', KeyE: 'tabNext', KeyC: 'camera', KeyF: 'aperture', KeyG: 'focus' }
        const a = map[code]; if (a) { this.emit(a); e.preventDefault() }
        if (code === 'KeyM') this.emit('mute')
        if (code === 'KeyN') this.emit('nextSong')
      } else {
        if (!e.repeat) {
          if (code === 'KeyC') this.emit('camera')
          if (code === 'Escape') this.emit('pause')
          if (code === 'KeyP') this.emit('photo')
          if (code === 'KeyR') this.emit('recover')
          if (code === 'KeyH') this.emit('hud')
          if (code === 'KeyM') this.emit('mute')
          if (code === 'KeyN') this.emit('nextSong')
          if (code === 'KeyF') this.emit('fullscreen')
          if (code === 'KeyV') this.emit('cruise')
          if (code === 'KeyX') this.emit('shiftUp')
          if (code === 'KeyZ') this.emit('shiftDown')
          if (code === 'KeyG') this.emit('handling')
        }
      }
      this.keys.add(code)
    } else this.keys.delete(code)
  }

  clear() { this.keys.clear(); this.touch.throttle = this.touch.brake = this.touch.steer = this.touch.hand = 0 }

  pollGamepad(dt: number) {
    const pads = navigator.getGamepads ? navigator.getGamepads() : []
    const gp = [...pads].find(p => p && p.connected)
    this.pad.connected = !!gp
    if (!gp) { this.pad.throttle = this.pad.brake = this.pad.steer = this.pad.hand = 0; return }
    const dz = (v: number, d = 0.12) => Math.abs(v) < d ? 0 : (v - Math.sign(v) * d) / (1 - d)
    const b = (i: number) => !!gp.buttons[i]?.pressed
    const bv = (i: number) => gp.buttons[i]?.value || 0
    this.pad.steer = dz(gp.axes[0] || 0)
    this.pad.throttle = bv(7); this.pad.brake = bv(6)
    this.pad.hand = b(0) ? 1 : 0
    this.pad.lookX = dz(gp.axes[2] || 0, 0.25); this.pad.lookY = dz(gp.axes[3] || 0, 0.25)
    const menu = this.menuMode()
    const edge = (i: number, a: Action) => { const p = b(i); if (p && !this.padPrev[i]) this.emit(a); this.padPrev[i] = p }
    if (menu) {
      edge(12, 'menuUp'); edge(13, 'menuDown'); edge(14, 'menuLeft'); edge(15, 'menuRight'); edge(0, 'menuSelect'); edge(1, 'menuBack'); edge(9, 'menuBack'); edge(4, 'tabPrev'); edge(5, 'tabNext'); edge(3, 'camera')
      // stick navigation
      const y = gp.axes[1] || 0
      const st = y < -0.6 ? -1 : y > 0.6 ? 1 : 0
      if (st !== this.stickPrev) { if (st === -1) this.emit('menuUp'); if (st === 1) this.emit('menuDown'); this.stickPrev = st }
    } else {
      edge(9, 'pause'); edge(3, 'camera'); edge(2, 'recover'); edge(5, 'shiftUp'); edge(4, 'shiftDown'); edge(8, 'photo'); edge(12, 'handling')
    }
    void dt
  }
  private stickPrev = 0

  controls(dt: number) {
    const k = this.keys
    const kbThrottle = k.has('KeyW') || k.has('ArrowUp') ? 1 : 0
    const kbBrake = k.has('KeyS') || k.has('ArrowDown') ? 1 : 0
    const kbSteer = (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) - (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0)
    const kbHand = k.has('Space') ? 1 : 0
    this.look = (k.has('KeyQ') ? -1 : 0) + (k.has('KeyE') ? 1 : 0) + (this.pad.lookX)
    this.lookBack = k.has('KeyB') || this.pad.lookY > 0.7
    void dt
    return {
      throttle: clamp(Math.max(kbThrottle, this.pad.throttle, this.touch.throttle), 0, 1),
      brake: clamp(Math.max(kbBrake, this.pad.brake, this.touch.brake), 0, 1),
      steer: clamp(kbSteer + (-this.pad.steer) + this.touch.steer, -1, 1),
      hand: Math.max(kbHand, this.pad.hand, this.touch.hand),
      analog: this.pad.connected && Math.abs(this.pad.steer) > 0 || this.touch.steer !== 0,
    }
  }

  rumble(strong: number, weak: number, ms: number) {
    if (!this.vibration) return
    const gp = [...(navigator.getGamepads ? navigator.getGamepads() : [])].find(p => p && p.connected) as any
    gp?.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak }).catch?.(() => {})
  }
}
