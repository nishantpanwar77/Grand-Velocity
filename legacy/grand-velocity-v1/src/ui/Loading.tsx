import React, { useEffect, useRef, useState } from 'react'
import { useUI } from '../game/store'
import { Brand } from './Icons'
import { ROUTE_NAME } from '../game/route'

interface Plate { file: string; title: string; place: string; pos?: string }

export function Loading({ onStart }: { onStart: () => void }) {
  const { phase, loadProgress, loadMessage, loadError } = useUI()
  const [plates, setPlates] = useState<Plate[]>([])
  const [idx, setIdx] = useState(0)
  const [front, setFront] = useState(0)
  const imgs = [useRef<HTMLImageElement>(null), useRef<HTMLImageElement>(null)]
  const [hidden, setHidden] = useState(false)

  useEffect(() => {
    fetch('./plates/plates.json').then(r => r.ok ? r.json() : []).then((p: Plate[]) => {
      if (!Array.isArray(p) || !p.length) return
      let start = 0
      try { start = (Number(localStorage.getItem('gv-plate')) || 0) % p.length; localStorage.setItem('gv-plate', String((start + 1) % p.length)) } catch { /* ignore */ }
      setPlates(p); setIdx(start)
    }).catch(() => {})
  }, [])
  useEffect(() => {
    if (!plates.length) return
    const el = imgs[front].current
    if (el) { el.src = './plates/' + plates[idx].file; el.style.objectPosition = plates[idx].pos || '50% 50%' }
    const t = setTimeout(() => { setFront(f => 1 - f); setIdx(i => (i + 1) % plates.length) }, 3600)
    return () => clearTimeout(t)
  }, [plates, idx])
  useEffect(() => {
    if (phase !== 'ready') return
    const go = (e: Event) => { if ((e as KeyboardEvent).key === 'Tab') return; e.preventDefault?.(); onStart() }
    // pointerup, not pointerdown: a lifted touch counts as a user gesture, so fullscreen and the landscape lock are allowed
    window.addEventListener('keydown', go, { once: true })
    window.addEventListener('pointerup', go, { once: true })
    return () => { window.removeEventListener('keydown', go); window.removeEventListener('pointerup', go) }
  }, [phase])
  useEffect(() => { if (phase === 'driving') { const t = setTimeout(() => setHidden(true), 700); return () => clearTimeout(t) } }, [phase])
  if (hidden) return null
  const plate = plates.length ? plates[idx] : null // the visible plate is always plates[idx]
  const pct = Math.round(Math.min(1, loadProgress) * 100)
  return (
    <div id="load" className={(phase === 'driving' ? 'done ' : '') + (phase === 'ready' ? 'ready ' : '') + (loadError ? 'error' : '')} style={{ pointerEvents: phase === 'ready' ? 'auto' : 'none' }}>
      <div className="plates" aria-hidden="true">
        <img ref={imgs[0]} className={'plate ' + (front === 0 && plates.length ? 'visible' : '')} alt="" onLoad={(e) => (e.currentTarget.dataset.ok = '1')} />
        <img ref={imgs[1]} className={'plate ' + (front === 1 && plates.length ? 'visible' : '')} alt="" />
      </div>
      <div className="bootBlock">
        <Brand />
        <p className="routeName">{ROUTE_NAME}</p>
      </div>
      {plate && <div className="photoNote"><b>{plate.title}</b><span>{plate.place}</span></div>}
      <div className="loadFooter">
        <aside className="boarding" aria-label="Driving controls">
          <span><kbd>W</kbd> Drive</span><span><kbd>A</kbd><kbd>D</kbd> Steer</span><span><kbd>S</kbd> Brake</span><span><kbd>C</kbd> Camera</span><span><kbd>Esc</kbd> Menu</span>
        </aside>
        <div className="loadMeter">
          <p role="status">{loadError || (phase === 'ready' ? loadMessage : loadMessage)}</p>
          <span className="num">{loadError ? '' : pct + '%'}</span>
          <div className="bar"><i style={{ transform: `scaleX(${Math.max(0.03, Math.min(1, loadProgress))})` }} /></div>
          {phase === 'ready' && <button className="tapToDrive" onClick={onStart}>Press any key to drive</button>}
        </div>
      </div>
    </div>
  )
}
