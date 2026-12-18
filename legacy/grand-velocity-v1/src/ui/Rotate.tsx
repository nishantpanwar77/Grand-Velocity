import React, { useEffect, useState } from 'react'
import { useUI } from '../game/store'

/**
 * Landscape only. On phones and tablets the first tap asks for fullscreen and locks the screen to landscape
 * (Android Chrome, Samsung Internet, iPadOS). Where the browser won't lock (iPhone Safari, desktop windows),
 * a portrait viewport gets this prompt over the game instead, and the drive pauses.
 */
export async function lockLandscape() {
  const el = document.documentElement as HTMLElement & { webkitRequestFullscreen?: () => void }
  try {
    if (!document.fullscreenElement) {
      if (el.requestFullscreen) await el.requestFullscreen({ navigationUI: 'hide' } as FullscreenOptions)
      else el.webkitRequestFullscreen?.()
    }
  } catch { /* fullscreen refused: the rotate prompt still covers portrait */ }
  try { await (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> })?.lock?.('landscape') } catch { /* not supported here */ }
}

const portraitQuery = () => typeof matchMedia !== 'undefined' ? matchMedia('(orientation: portrait)') : null

export function usePortrait() {
  const [portrait, setPortrait] = useState(() => !!portraitQuery()?.matches)
  useEffect(() => {
    const q = portraitQuery(); if (!q) return
    const on = () => setPortrait(q.matches)
    q.addEventListener?.('change', on); window.addEventListener('resize', on)
    return () => { q.removeEventListener?.('change', on); window.removeEventListener('resize', on) }
  }, [])
  return portrait
}

export function Rotate() {
  const portrait = usePortrait()
  const touch = useUI(s => s.touch)
  if (!portrait) return null
  return (
    <div id="rotate" role="alertdialog" aria-labelledby="rotateTitle">
      <svg className="rotatePhone" viewBox="0 0 120 120" aria-hidden="true">
        <g className="phone"><rect x="38" y="16" width="44" height="88" rx="7" fill="none" stroke="currentColor" strokeWidth="3.4" /><path d="M54 24h12" stroke="currentColor" strokeWidth="3" strokeLinecap="round" /></g>
        <path d="M22 48a40 40 0 0 1 22-30" fill="none" stroke="#ffbf31" strokeWidth="3" strokeLinecap="round" /><path d="m42 12 3 7-7 2" fill="none" stroke="#ffbf31" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <h2 id="rotateTitle">{touch ? 'Turn your device sideways' : 'Make the window wider'}</h2>
      <p>{touch ? 'Grand Velocity is driven in landscape. Rotate your phone or tablet to carry on.' : 'Grand Velocity is played in landscape. Widen the browser window, or go fullscreen.'}</p>
      <button className="tapToDrive" onClick={() => { lockLandscape() }}>{touch ? 'Go fullscreen in landscape' : 'Go fullscreen'}</button>
    </div>
  )
}
