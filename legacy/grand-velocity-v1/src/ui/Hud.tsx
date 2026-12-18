import React, { useMemo } from 'react'
import { useUI, hudRefs } from '../game/store'
import { Icon } from './Icons'
import { CARS, tachMax } from '../game/car/specs'
import type { Game } from '../game/game'
import { Touch } from './Touch'

const ref = (k: string) => (el: any) => { hudRefs[k] = el }

function Tach({ redline, max }: { redline: number; max: number }) {
  const r = 108, cx = 132, cy = 132
  const pt = (a: number, rr: number) => [cx + rr * Math.sin(a * Math.PI / 180), cy - rr * Math.cos(a * Math.PI / 180)]
  const arc = (a0: number, a1: number, rr: number) => { const [x0, y0] = pt(a0, rr), [x1, y1] = pt(a1, rr); return `M${x0.toFixed(2)} ${y0.toFixed(2)} A${rr} ${rr} 0 ${a1 - a0 > 180 ? 1 : 0} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}` }
  const angle = (k: number) => -125 + (k / max) * 250
  const red = redline / 1000
  // high-revving engines get a number every 2k and ticks every 500 rpm so the dial stays legible
  const step = max > 10 ? 2 : 1, sub = 4
  const ticks = []
  for (let k = 0; k <= max / step * sub; k++) {
    const v = k * step / sub, a = angle(v), major = k % sub === 0
    const [x0, y0] = pt(a, r - (major ? 13 : 7)), [x1, y1] = pt(a, r - 2)
    ticks.push(<line key={k} x1={x0} y1={y0} x2={x1} y2={y1} stroke={v >= red ? '#ff8575' : '#f9faf9'} strokeWidth={major ? 2.4 : 1.2} opacity={major ? 1 : 0.7} />)
  }
  const nums = []
  for (let k = 0; k <= max; k += step) { const [x, y] = pt(angle(k), r - 30); nums.push(<text key={k} x={x} y={y + 5} fill={k >= Math.floor(red) ? '#ff8575' : '#f9faf9'}>{k}</text>) }
  return (
    <svg className="rpm" viewBox="0 0 264 264" fill="none" aria-hidden="true">
      <path d={arc(-125, 125, r + 6)} stroke="#ffffff30" strokeWidth="2" />
      <path d={arc(angle(red), 125, r + 6)} stroke="#ff6a4d" strokeWidth="4" />
      <path ref={ref('rpmArc')} d={arc(-125, 125, r + 6)} stroke="#f2f4f5" strokeWidth="4" strokeDasharray="470" strokeDashoffset="470" style={{ transition: 'stroke .2s' }} />
      {ticks}
      <g textAnchor="middle" fontSize="15.3" fontWeight="350" fontFamily="Bahnschrift, Segoe UI, sans-serif">{nums}</g>
      <g ref={ref('needle')} transform="rotate(-125 132 132)">
        <path d="M132 40 L134.6 120 L132 128 L129.4 120 Z" fill="#ffb512" />
      </g>
    </svg>
  )
}

export function Hud({ game }: { game: Game }) {
  const { prefs, mode, hud, page, touch, standings } = useUI()
  const redline = (CARS[prefs.carId] || CARS[0]).redline
  const tach = useMemo(() => <Tach redline={redline} max={tachMax(redline)} />, [redline])
  void standings
  const hidden = !hud || !!page
  return (
    <main id="hud" className={(hidden ? 'hidden ' : '') + (prefs.layout === 1 ? 'compact ' : '') + (mode !== 'free' ? 'inEvent ' : '') + (prefs.leftPedals ? 'leftPedals' : '')} data-size={prefs.controlSize} data-contrast={prefs.contrast}>
      <div className="objective">
        {mode === 'race' && <aside className="standing"><span className="upper">Position</span><div><strong ref={ref('rank')}>6</strong><small ref={ref('field')}>/ 6</small></div></aside>}
        <div className="routeUnit">
          <div className="objectiveTitle"><span className="upper" ref={ref('place')}>—</span><span className="trackRule"><i ref={ref('progress')} /></span></div>
          <div className="nextLeg"><Icon name="waypoint" className="waypoint" sw={1.8} /><span className="next" ref={ref('next')}>—</span><span className="remain" ref={ref('remain')}>—</span></div>
          <div className="now" ref={ref('now')} role="status" />
        </div>
      </div>
      <div className="corner">
        {mode !== 'free' && <aside className="timer"><span className="upper" ref={ref('discipline')}>Time trial</span><strong ref={ref('chrono')}>00:00.000</strong><small ref={ref('rival')} /><small ref={ref('penalty')} /></aside>}
        <div className="quick">
          <button className="tapCamera" aria-label="Hold for rear view" onPointerDown={() => (game.input.lookBack = true)} onPointerUp={() => (game.input.lookBack = false)}><Icon name="mirror" size={18} /></button>
          <button className="tapCamera" aria-label="Change camera" onClick={() => game.onAction('camera')}><Icon name="camera" size={18} /></button>
          <button aria-label="Toggle audio" title="Toggle audio · M" onClick={() => game.onAction('mute')}><Icon name={prefs.muted ? 'mute' : 'sound'} size={20} /></button>
          <i />
          <button aria-label="Pause" title="Pause · Escape" onClick={() => game.openMenu('pause')}><Icon name="pause" size={18} /></button>
        </div>
        <div className="fps" ref={ref('fps')} hidden={!prefs.fps} />
      </div>
      <div className="navigator" hidden={prefs.layout === 1}><canvas ref={ref('map')} width={448} height={448} aria-label="Route ahead" /></div>
      <div className="instruments">
        {tach}
        <span className="gear" ref={ref('gear')}>1</span>
        <span className="speedNum" ref={ref('speed')}>0</span>
        <span className="units" ref={ref('units')}>km/h</span>
        <div className="assists"><span className="abs" ref={ref('abs')}>ABS</span><span ref={ref('driveMode')}>tour</span><span className="tcs" ref={ref('tcs')}>TCS</span></div>
      </div>
      <div className={'driftMeter' + (prefs.assist === 2 ? ' driftMode' : '')} ref={ref('drift')} aria-live="off">
        <span className="driftLabel upper" ref={ref('driftLabel')}>Drift</span>
        <div className="driftScore"><strong ref={ref('driftPts')}>0</strong><b ref={ref('driftMult')}>×1</b></div>
        <span className="driftLink"><i ref={ref('driftLink')} /></span>
        <small ref={ref('driftTotal')} />
      </div>
      <button className="signal" ref={ref('signal')} hidden disabled onClick={() => game.recover()} aria-live="polite" />
      {touch && <Touch game={game} />}
    </main>
  )
}
