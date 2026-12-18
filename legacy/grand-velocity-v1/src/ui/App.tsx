import React, { useEffect, useRef, useState } from 'react'
import { Game } from '../game/game'
import { useUI } from '../game/store'
import { Loading } from './Loading'
import { Hud } from './Hud'
import { Overlay } from './Overlay'
import { SECTIONS } from '../game/route'
import { Rotate, lockLandscape } from './Rotate'

export function App() {
  const canvas = useRef<HTMLCanvasElement>(null)
  const [game] = useState(() => new Game())
  const phase = useUI(s => s.phase)
  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    ;(window as any).__game = game
    game.init(canvas.current!, (p, msg) => useUI.getState().set({ loadProgress: p, loadMessage: msg }))
      .then(() => { useUI.getState().set({ phase: 'ready', loadMessage: 'Ready at ' + SECTIONS[0].name, loadProgress: 1 }); game.newDrive('free', 0); game.start() })
      .catch((e) => { console.error(e); useUI.getState().set({ loadError: 'This browser could not start the drive. ' + (e?.message || e) }) })
  }, [])
  const onStart = () => {
    if (useUI.getState().phase !== 'ready') return
    // phones and tablets: fullscreen + landscape lock needs this tap (a user gesture)
    if (useUI.getState().touch) lockLandscape()
    game.audio.start()
    useUI.getState().set({ phase: 'driving' })
    canvas.current?.focus()
  }
  return (
    <>
      <canvas id="world" ref={canvas} tabIndex={0} aria-label="Grand Velocity driving game" />
      {phase !== 'loading' && <Hud game={game} />}
      <Overlay game={game} />
      <Loading onStart={onStart} />
      <Rotate />
    </>
  )
}
