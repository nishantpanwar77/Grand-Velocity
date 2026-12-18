import React, { useRef, useState } from 'react'
import type { Game } from '../game/game'
import { useUI } from '../game/store'
import { Icon } from './Icons'

/** on-screen controls for touch devices: steering slider (or buttons), pedals, handbrake, paddles */
export function Touch({ game }: { game: Game }) {
  const prefs = useUI(s => s.prefs)
  const [pressed, setPressed] = useState<Record<string, boolean>>({})
  const slider = useRef<HTMLButtonElement>(null)
  const grip = useRef<HTMLSpanElement>(null)
  const steerId = useRef<number | null>(null)
  const startX = useRef(0)
  const press = (k: string, v: boolean) => setPressed(p => ({ ...p, [k]: v }))
  const reach = [0.55, 0.8, 1.1][prefs.reach]

  const onSteer = (e: React.PointerEvent) => {
    const el = slider.current!; const r = el.getBoundingClientRect()
    if (e.type === 'pointerdown') { steerId.current = e.pointerId; el.setPointerCapture(e.pointerId); startX.current = r.left + r.width / 2; press('steer', true) }
    if (steerId.current !== e.pointerId) return
    if (e.type === 'pointerup' || e.type === 'pointercancel') { steerId.current = null; game.input.touch.steer = 0; if (grip.current) grip.current.style.transform = ''; press('steer', false); return }
    const dx = (e.clientX - startX.current) / (r.width / 2 * reach)
    const v = Math.max(-1, Math.min(1, dx))
    game.input.touch.steer = -v
    if (grip.current) grip.current.style.transform = `translateX(${v * r.width * 0.32}px) rotate(${v * 60}deg)`
  }
  const hold = (key: 'throttle' | 'brake' | 'hand' | 'left' | 'right') => ({
    onPointerDown: (e: React.PointerEvent) => { (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); press(key, true); set(key, 1) },
    onPointerUp: () => { press(key, false); set(key, 0) },
    onPointerCancel: () => { press(key, false); set(key, 0) },
  })
  const set = (key: string, v: number) => {
    const t = game.input.touch
    if (key === 'throttle') t.throttle = v; else if (key === 'brake') t.brake = v; else if (key === 'hand') t.hand = v
    else if (key === 'left') t.steer = v ? 1 : 0; else if (key === 'right') t.steer = v ? -1 : 0
  }
  return (
    <div className="touch">
      <div className="steerPad">
        {prefs.steering === 0 ? (
          <button ref={slider} className={'slider ' + (pressed.steer ? 'pressed' : '')} aria-label="Slide left and right to steer" onPointerDown={onSteer} onPointerMove={onSteer} onPointerUp={onSteer} onPointerCancel={onSteer}>
            <span className="grip" ref={grip}><Icon name="wheel" size={30} /></span>
          </button>
        ) : (<>
          <button className={pressed.left ? 'pressed' : ''} aria-label="Steer left" {...hold('left')}><Icon name="left" size={30} /></button>
          <button className={pressed.right ? 'pressed' : ''} aria-label="Steer right" {...hold('right')}><Icon name="arrow" size={30} /></button>
        </>)}
      </div>
      {prefs.gearbox === 1 && <div className="shiftPad"><button onClick={() => game.onAction('shiftDown')} aria-label="Shift down">−</button><button onClick={() => game.onAction('shiftUp')} aria-label="Shift up">+</button></div>}
      <div className="drivePad">
        <button className={'hand ' + (pressed.hand ? 'pressed' : '')} aria-label="Handbrake" {...hold('hand')}><Icon name="hand" size={22} /></button>
        <button className={'pedal ' + (pressed.brake ? 'pressed' : '')} aria-label="Brake or reverse" {...hold('brake')}><svg viewBox="0 0 58 49" width="70%" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="6" width="52" height="37" rx="7" /><path d="M13 18h32M13 25h32M13 32h32" /></svg></button>
        <button className={'pedal gas ' + (pressed.throttle ? 'pressed' : '')} aria-label="Accelerate" {...hold('throttle')}><svg viewBox="0 0 46 72" width="62%" fill="none" stroke="currentColor" strokeWidth="2"><rect x="7" y="3" width="32" height="66" rx="8" /><path d="M16 16v40M23 16v40M30 16v40" /></svg></button>
      </div>
    </div>
  )
}
