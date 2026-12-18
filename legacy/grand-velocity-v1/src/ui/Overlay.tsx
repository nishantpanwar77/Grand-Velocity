import React, { useEffect, useMemo, useRef, useState } from 'react'
import { useUI, type Page, type Prefs } from '../game/store'
import { Brand, Icon } from './Icons'
import { Game, fmtTime, fmtDist, toggleFullscreen, ASSIST_NAMES } from '../game/game'
import { CARS, PAINTS, FINISHES, DIFFICULTY, RIVALS, liveriesFor, wheelsFor, usesSwatch, type CarSpec } from '../game/car/specs'
import { fmtPoints } from '../game/drift'
import { SECTIONS, ROUTE_LENGTH, ROUTE_NAME, FINISH_NAME, LOOKOUTS, SECTION_LENGTH, TUNNELS, BRIDGES, sectionAt } from '../game/route'
import { CAMERA_NAMES, PHOTO_VIEWS } from '../game/camera'
import { WEATHER_NAMES } from '../game/world/weather'
import { TRACKS } from '../game/audio/audio'

interface Row { id: string; label: React.ReactNode; icon?: string; ordinal?: string; end?: React.ReactNode; onSelect?: () => void; onAdjust?: (d: number) => void; disabled?: boolean; help?: string; className?: string }

const TITLES: Record<string, string> = { pause: 'Pause', garage: 'Garage', workshop: 'Design', route: 'The route', lookouts: 'Scenic starts', viewpoint: 'Travel', travel: 'Travel', race: 'Road race', standings: 'Standings', trial: 'Time trial', finish: 'Finish', splits: 'Sector times', settings: 'Settings', controls: 'Controls', restart: 'Restart', endTrial: 'Leave trial', endRace: 'Leave race', bookmark: 'Continue' }

const SETTINGS: [string, [keyof Prefs, string, string, string[] | 'bool' | 'slider'][]][] = [
  ['Video', [['quality', 'Graphics', 'Higher detail draws more distant trees, rocks and sharper shadows.', ['Performance', 'Balanced', 'Quality']], ['dynamic', 'Adaptive resolution', 'Adjust resolution while driving to keep the picture moving smoothly.', 'bool'], ['frameLimit', 'Frame limit', 'Display follows your screen’s refresh rate.', ['60 FPS', '30 FPS', 'Display']], ['motion', 'Motion blur', 'Soften the road and scenery at speed.', 'bool'], ['fps', 'Show FPS', 'Display the average frame rate in the corner.', 'bool']]],
  ['Driving', [['assist', 'Handling', 'Tour helps you hold a line. Sport gives the rear wheels more freedom. Drift turns traction and stability control off so you can hold long slides and score them. Press G while driving to switch.', ASSIST_NAMES], ['gearbox', 'Transmission', 'Shift manually with paddles (Z / X) or let the gearbox choose.', ['Automatic', 'Paddles']], ['traffic', 'Road traffic', 'Add passing cars and oncoming traffic in free drive.', 'bool'], ['rival', 'Time trial rival', 'Follow your best run or the reference pace car.', ['Auto', 'Pace car', 'Off']], ['difficulty', 'Race difficulty', 'Pro rivals brake later and carry more speed.', DIFFICULTY], ['vibration', 'Controller vibration', 'Feel impacts on supported controllers.', 'bool']]],
  ['View', [['camera', 'Camera', 'Choose where to sit. Cycle cameras while driving with C.', CAMERA_NAMES], ['sky', 'Lighting', 'Journey changes the sun as you drive the route.', ['Journey', 'Afternoon', 'Sunset']], ['weather', 'Weather', 'Rain changes visibility and tyre grip.', WEATHER_NAMES], ['layout', 'Instruments', 'Minimal removes the route map and tachometer.', ['Full', 'Minimal']], ['imperial', 'Speed & distance', 'Use miles and mph or kilometres and km/h.', 'bool']]],
  ['Audio', [['muted', 'Sound', 'Mute or restore the entire mix.', 'bool'], ['sfx', 'Engine & road', 'Adjust the engine, traffic, weather and impact sounds.', 'slider'], ['music', 'Music', 'Set the volume of the in-car soundtrack.', 'slider'], ['track', 'Track', 'Press N while driving to switch tracks.', TRACKS.map(t => t.name)]]],
  ['Touch', [['steering', 'Steering', 'Slide to steer precisely, or hold the left and right buttons.', ['Slider', 'Buttons']], ['reach', 'Steering travel', 'Short needs less thumb movement to reach full lock.', ['Short', 'Standard', 'Long']], ['leftPedals', 'Pedal side', 'Swap steering and pedals for left-handed driving.', 'bool'], ['controlSize', 'Control size', 'Choose touch targets that fit your hands.', ['Small', 'Medium', 'Large']], ['contrast', 'Visibility', 'Set the contrast of the controls over the road.', ['Subtle', 'Standard', 'Strong']]]],
]

function Options({ value, onAdjust }: { value: string; onAdjust: (d: number) => void }) {
  // spans, not buttons: the whole row is already a <button> and buttons can't nest
  return <span className="options"><span className="arr" role="button" aria-label="Previous" onClick={(e) => { e.stopPropagation(); onAdjust(-1) }}><Icon name="left" size={14} /></span><b>{value}</b><span className="arr" role="button" aria-label="Next" onClick={(e) => { e.stopPropagation(); onAdjust(1) }}><Icon name="arrow" size={14} /></span></span>
}

export function Overlay({ game }: { game: Game }) {
  const ui = useUI()
  const { page, pageIndex, prefs, mode, started, finished, result, standings, sectorTimes } = ui
  const [tab, setTab] = useState(0)
  const [photoName, setPhotoName] = useState('')
  const listRef = useRef<HTMLDivElement>(null)
  const drag = useRef<{ id: number; x: number; y: number } | null>(null)
  const [, force] = useState(0)
  const imp = prefs.imperial
  const dist = (m: number) => fmtDist(m, imp)
  const car = CARS[prefs.carId] || CARS[0]
  /** bodies that are one painted texture cannot take a colour; wheels without a separate rim cannot take a finish */
  const caps = ui.carCaps
  const competing = mode === 'race', racing = mode === 'trial'

  const setPref = <K extends keyof Prefs>(k: K, v: Prefs[K]) => ui.setPref(k, v)
  const go = (p: Page, i = 0) => { game.audio.uiSound('select'); ui.go(p, i); game.setOrbitFor(p); if (p === 'photo') { game.enterPhoto(); setPhotoName(PHOTO_VIEWS[game.rig.photoIndex].name) } }
  const back = () => {
    game.audio.uiSound('back')
    if (page === 'finish') { game.closeMenu(); game.newDrive('free', 0); return }
    if (!ui.history.length) { game.closeMenu(); return }
    ui.back(); const prev = useUI.getState().page; game.setOrbitFor(prev); if (page === 'photo') game.dofPass.enabled = false
  }
  const resume = () => { game.closeMenu() }
  const cycle = <K extends keyof Prefs>(k: K, n: number, d: number) => setPref(k, (((prefs[k] as number) + d + n) % n) as Prefs[K])
  const paint = prefs.paints[prefs.carId]
  const setPaint = (d: number) => { if (!caps.paint) return; const p = [...prefs.paints]; p[prefs.carId] = (p[prefs.carId] + d + PAINTS.length) % PAINTS.length; setPref('paints', p) }
  const setArr = (k: 'liveries' | 'finishes' | 'wheels', n: number, d: number) => { const a = [...prefs[k]]; a[prefs.carId] = (a[prefs.carId] + d + n) % n; setPref(k, a) }
  const livery = prefs.liveries[prefs.carId]
  /** paint name shown above the swatches: factory finishes and the Mansory wrap aren't one of the swatch colours */
  const paintName = (c: CarSpec, l: number) => !caps.paint ? 'Factory paint · fixed' : c.model === 'svj' ? (l === 2 ? 'Mansory wrap' : PAINTS[paint][0]) : usesSwatch(c, l) ? PAINTS[paint][0] : 'Factory paint'
  /** choosing a swatch switches the car to a livery that shows it */
  const pickPaint = (i: number) => {
    const p = [...prefs.paints]; p[prefs.carId] = i; setPref('paints', p)
    if (!usesSwatch(car, livery)) { const l = [...prefs.liveries]; l[prefs.carId] = car.model === 'svj' ? 0 : 1; setPref('liveries', l) }
  }
  const swatches = <div className="swatches">{PAINTS.map(([n, c], i) => <button key={i} className={'swatch ' + (i === paint && usesSwatch(car, livery) ? 'on' : '')} style={{ ['--color' as any]: c }} title={n} aria-label={n} onClick={() => pickPaint(i)} />)}</div>
  const drivetrain = (c: CarSpec) => c.drive >= 0.95 ? 'Front-wheel drive' : c.drive <= 0.02 ? 'Rear-wheel drive' : 'All-wheel drive'

  // ------------------------------------------------------------- page content
  let rows: Row[] = []
  let pre: React.ReactNode = null, post: React.ReactNode = null
  let hints: [string, string, string][] = [['select', 'Select', 'Enter'], ['back', 'Back', 'Esc']]
  const startDrive = (m: 'free' | 'trial' | 'race', s: number) => { game.newDrive(m, s); game.closeMenu() }

  switch (page) {
    case 'pause': {
      rows.push({ id: 'resume', label: 'Resume', icon: 'resume', onSelect: resume })
      if (!(competing || racing) || !started) rows.push({ id: 'garage', label: 'Change car', icon: 'car', onSelect: () => go('garage', prefs.carId) })
      rows.push({ id: 'route', label: 'Route map', icon: 'pin', onSelect: () => go('route') })
      if (competing) { rows.push({ id: 'standings', label: 'Standings', icon: 'chequers', end: `${ui.place} / ${ui.field}`, onSelect: () => go('standings') }); rows.push({ id: 'endRace', label: 'Leave race', icon: 'road', onSelect: () => go('endRace') }) }
      else { if (!racing) rows.push({ id: 'race', label: 'Road race', icon: 'chequers', onSelect: () => go('race') }); rows.push({ id: 'trial', label: racing ? 'Leave time trial' : 'Time trial', icon: 'timer', onSelect: () => go(racing ? 'endTrial' : 'trial') }) }
      if (sectorTimes.length) rows.push({ id: 'splits', label: 'Sector times', icon: 'flag', onSelect: () => go('splits') })
      rows.push({ id: 'handling', label: 'Handling', icon: 'road', end: ASSIST_NAMES[prefs.assist], onSelect: () => cycle('assist', 3, 1), onAdjust: (d) => cycle('assist', 3, d) })
      rows.push({ id: 'photo', label: 'Photo mode', icon: 'photo', onSelect: () => go('photo') })
      rows.push({ id: 'settings', label: 'Settings', icon: 'tune', onSelect: () => go('settings') })
      rows.push({ id: 'controls', label: 'Controls', icon: 'controls', onSelect: () => go('controls') })
      rows.push({ id: 'restart', label: 'Restart', icon: 'restart', onSelect: () => go('restart') })
      hints = [['select', 'Select', 'Enter'], ['back', 'Resume', 'Esc']]
      break
    }
    case 'garage': {
      // stats follow the highlighted row; the car itself only changes (and loads) when chosen
      const hi = CARS[pageIndex] || car
      const loading = ui.carLoading >= 0
      pre = <>
        <div className="kicker">{hi.brand} &nbsp;/&nbsp; {hi.year} &nbsp;/&nbsp; {hi.category}</div>
        <div className="subhead">{hi.name}</div>
        <div className="detail">{hi.type}</div>
        <div className="dataRows"><div><span>Power</span><b>{hi.power.toLocaleString('en-US')} hp</b></div><div><span>Curb weight</span><b>{hi.weight.toLocaleString('en-US')} kg</b></div><div><span>Top speed</span><b>{imp ? Math.round(hi.speed * 0.621371) + ' mph' : hi.speed + ' km/h'}</b></div><div><span>Drivetrain</span><b>{drivetrain(hi)}</b></div></div>
        <div className={'kicker' + (hi === car && !loading ? '' : ' garageHint')}>{loading ? 'Loading ' + CARS[ui.carLoading].short + ' · ' + Math.round(ui.carProgress * 100) + '%' : hi === car ? paintName(car, livery) : 'Select to drive the ' + hi.short}</div>
        <div style={{ visibility: hi === car && !loading && caps.paint ? 'visible' : 'hidden' }}>{swatches}</div>
      </>
      CARS.forEach((c, i) => rows.push({
        id: 'car' + i, label: <>{c.name}<small className="carBrand">{c.brand}</small></>, ordinal: String(i + 1).padStart(2, '0'),
        end: ui.carLoading === i ? <span className="carLoad">{Math.round(ui.carProgress * 100)}%</span> : prefs.carId === i ? <Icon name="check" size={16} /> : <small className="carCat">{c.category}</small>,
        onSelect: () => { if (prefs.carId !== i) setPref('carId', i); else game.audio.rev() }, onAdjust: (d) => { if (prefs.carId === i) setPaint(d) },
      }))
      if (caps.paint || caps.rims) rows.push({ id: 'workshop', label: 'Customise ' + car.short, icon: 'tune', end: <Icon name="arrow" size={15} />, onSelect: () => go('workshop'), onAdjust: (d) => setPaint(d) })
      hints = caps.paint ? [['select', 'Drive', 'Enter'], ['left', 'Paint', '←'], ['right', 'Paint', '→'], ['rotate', 'Rotate', 'C'], ['back', 'Done', 'Esc']] : [['select', 'Drive', 'Enter'], ['rotate', 'Rotate', 'C'], ['back', 'Done', 'Esc']]
      break
    }
    case 'workshop': {
      pre = <>
        <div className="kicker">{car.brand} &nbsp;/&nbsp; {car.name}</div>
        <div className="subhead">{paintName(car, livery)}</div>
        {caps.paint ? swatches : <div className="detail">This body is a single painted texture, so its colour stays as built.</div>}
      </>
      const LIV = liveriesFor(car), WHL = wheelsFor(car)
      const colour = (d: number) => { if (!usesSwatch(car, livery)) pickPaint(paint); else setPaint(d) }
      if (caps.paint) rows.push({ id: 'colour', label: 'Colour', end: <Options value={usesSwatch(car, livery) ? PAINTS[paint][0] : 'Factory'} onAdjust={colour} />, onAdjust: colour, onSelect: () => colour(1) })
      if (caps.paint) rows.push({ id: 'livery', label: 'Livery', end: <Options value={LIV[livery] || LIV[0]} onAdjust={(d) => setArr('liveries', LIV.length, d)} />, onAdjust: (d) => setArr('liveries', LIV.length, d), onSelect: () => setArr('liveries', LIV.length, 1) })
      if (caps.paint) rows.push({ id: 'finish', label: 'Finish', end: <Options value={FINISHES[prefs.finishes[prefs.carId]]} onAdjust={(d) => setArr('finishes', FINISHES.length, d)} />, onAdjust: (d) => setArr('finishes', FINISHES.length, d), onSelect: () => setArr('finishes', FINISHES.length, 1) })
      if (caps.rims) rows.push({ id: 'wheels', label: 'Wheels', end: <Options value={WHL[prefs.wheels[prefs.carId]] || WHL[0]} onAdjust={(d) => setArr('wheels', WHL.length, d)} />, onAdjust: (d) => setArr('wheels', WHL.length, d), onSelect: () => setArr('wheels', WHL.length, 1) })
      rows.push({ id: 'factory', label: 'Restore original', icon: 'restart', onSelect: () => { const id = prefs.carId; const c = CARS[id]; const p = [...prefs.paints]; p[id] = c.paint; const l = [...prefs.liveries]; l[id] = c.livery; const f = [...prefs.finishes]; f[id] = 0; const w = [...prefs.wheels]; w[id] = 0; setPref('paints', p); setPref('liveries', l); setPref('finishes', f); setPref('wheels', w) } })
      hints = [['left', 'Prev', '←'], ['right', 'Next', '→'], ['rotate', 'Rotate', 'C'], ['back', 'Done', 'Esc']]
      break
    }
    case 'route': {
      pre = <><div className="kicker">{ROUTE_NAME} &nbsp;/&nbsp; {dist(ROUTE_LENGTH)}</div><RouteMap game={game} /></>
      if (!(competing || racing)) rows.push({ id: 'lookouts', label: 'Scenic starts', icon: 'view', end: <Icon name="arrow" size={15} />, onSelect: () => go('lookouts') })
      SECTIONS.forEach((sct, i) => rows.push({ id: 'sec' + i, label: sct.name, ordinal: '0' + (i + 1), end: dist(i * SECTION_LENGTH), disabled: competing || racing, onSelect: () => { ui.set({ travelTo: i }); go('travel') } }))
      post = <p className="detail">{competing || racing ? 'Finish or leave the event to start from a different section.' : 'Choose a section to start a new drive there.'}</p>
      break
    }
    case 'lookouts': {
      pre = <div className="kicker">{ROUTE_NAME} &nbsp;/&nbsp; {dist(ROUTE_LENGTH)}</div>
      LOOKOUTS.forEach((l, i) => rows.push({ id: 'site' + i, label: l.name, ordinal: String(i + 1).padStart(2, '0'), end: dist(l.s), onSelect: () => { ui.set({ site: i }); go('viewpoint') } }))
      break
    }
    case 'viewpoint': {
      const l = LOOKOUTS[ui.site]
      pre = <><div className="kicker">{SECTIONS[sectionAt(l.s)].name} &nbsp;/&nbsp; {dist(l.s)}</div><div className="subhead">{l.name}</div><div className="detail">{l.description}</div><br /></>
      rows.push({ id: 'go', label: 'Start drive', icon: 'resume', onSelect: () => startDrive('free', Math.max(0, l.s - 240)) })
      rows.push({ id: 'back', label: 'Back', icon: 'left', onSelect: back })
      break
    }
    case 'travel': {
      const i = ui.travelTo
      pre = <><div className="subhead">{SECTIONS[i].name}</div><div className="detail">Start a new drive here with your current car and paint.</div><br /></>
      rows.push({ id: 'go', label: 'Start drive', icon: 'resume', onSelect: () => startDrive('free', i * SECTION_LENGTH) })
      rows.push({ id: 'back', label: 'Back', icon: 'left', onSelect: back })
      break
    }
    case 'race': {
      pre = <><div className="kicker">{ROUTE_NAME} &nbsp;/&nbsp; {dist(ROUTE_LENGTH)}</div><div className="subhead">Six cars to {FINISH_NAME}</div><div className="detail">Start on throttle. The first car across the line wins. Watch for wet braking zones and slower cars in the tunnels.</div><GridTable /></>
      rows.push({ id: 'go', label: 'Start race', icon: 'chequers', onSelect: () => startDrive('race', 0) })
      rows.push({ id: 'diff', label: 'Difficulty', end: <Options value={DIFFICULTY[prefs.difficulty]} onAdjust={(d) => cycle('difficulty', 2, d)} />, onAdjust: (d) => cycle('difficulty', 2, d), onSelect: () => cycle('difficulty', 2, 1) })
      rows.push({ id: 'back', label: 'Back', icon: 'left', onSelect: back })
      break
    }
    case 'standings': {
      pre = <><div className="kicker">{DIFFICULTY[prefs.difficulty]} &nbsp;/&nbsp; {dist(ROUTE_LENGTH)}</div><div className="subhead">{fmtTime(game.raceClock * 1000)}</div><Places /></>
      rows.push({ id: 'back', label: 'Back', icon: 'left', onSelect: back })
      break
    }
    case 'trial': {
      const rivalName = ['Auto', 'Pace car', 'Off'][prefs.rival]
      pre = <><div className="subhead">One road. Six sectors.</div><div className="detail">Drive all {dist(ROUTE_LENGTH)} to {FINISH_NAME} against the clock. Traffic and cruise are off. Impacts and recoveries add time. The clock starts on throttle.</div><div className="dataRows"><div><span>Personal best</span><b>{prefs.best ? fmtTime(prefs.best) : '—'}</b></div></div></>
      rows.push({ id: 'go', label: 'Start time trial', icon: 'resume', onSelect: () => startDrive('trial', 0) })
      rows.push({ id: 'rival', label: 'Rival', end: <Options value={rivalName + (prefs.rival === 0 && prefs.best ? ' · ghost' : '')} onAdjust={(d) => cycle('rival', 3, d)} />, onAdjust: (d) => cycle('rival', 3, d), onSelect: () => cycle('rival', 3, 1) })
      rows.push({ id: 'back', label: 'Back', icon: 'left', onSelect: back })
      break
    }
    case 'restart': case 'endTrial': case 'endRace': {
      const t = { restart: ['Back to the start', 'This will restart the entire route.', 'Restart'], endTrial: ['Switch to free drive', 'End this attempt and continue driving from here.', 'Leave time trial'], endRace: ['Switch to free drive', 'End this race and continue from here in a repaired car.', 'Leave race'] }[page]
      pre = <><div className="subhead">{t[0]}</div><div className="detail">{t[1]}</div><br /></>
      rows.push({ id: 'go', label: t[2], icon: 'resume', onSelect: () => { if (page === 'restart') startDrive(mode, 0); else { const s = game.player.s; game.newDrive('free', s); game.closeMenu() } } })
      rows.push({ id: 'back', label: 'Back', icon: 'left', onSelect: back })
      break
    }
    case 'splits': {
      pre = <><div className="kicker">{competing ? 'Road race' : racing ? 'Time trial' : 'Free drive'} &nbsp;/&nbsp; {car.name}</div><Splits /></>
      rows.push({ id: 'back', label: 'Back', icon: 'left', onSelect: back })
      break
    }
    case 'finish': {
      if (result?.mode === 'race') {
        pre = <><div className="kicker">{DIFFICULTY[prefs.difficulty]} &nbsp;/&nbsp; {FINISH_NAME} &nbsp;/&nbsp; {dist(ROUTE_LENGTH)}</div><div className="subhead">{fmtTime(result.time)}{result.place > 1 && <> &nbsp;<small>+{result.gap.toFixed(3)} s</small></>}</div><Places /></>
        rows.push({ id: 'again', label: 'Race again', icon: 'restart', onSelect: () => startDrive('race', 0) })
        if (sectorTimes.length) rows.push({ id: 'splits', label: 'Sector times', icon: 'flag', onSelect: () => go('splits') })
        rows.push({ id: 'free', label: 'Free drive', icon: 'road', onSelect: () => startDrive('free', 0) })
        rows.push({ id: 'photo', label: 'Photo mode', icon: 'photo', onSelect: () => go('photo') })
      } else if (result) {
        pre = <><div className="kicker">{result.mode === 'trial' ? (result.record ? 'New personal best' : 'Time trial') : 'Drive complete'}</div><div className="subhead">{FINISH_NAME}</div>
          <div className="dataRows"><div><span>Distance</span><b>{dist(result.distance)}</b></div><div><span>Time</span><b>{fmtTime(result.time)}</b></div><div><span>Peak speed</span><b>{Math.round(result.peak * (imp ? 0.621371 : 1))} {imp ? 'mph' : 'km/h'}</b></div>{result.mode === 'trial' ? <div><span>Penalties</span><b>+{result.penalty} s</b></div> : <div><span>Overtakes</span><b>{result.passes}</b></div>}{result.drift > 0 && <><div><span>Drift points</span><b>{fmtPoints(result.drift)}</b></div><div><span>Longest drift</span><b>{fmtPoints(result.driftBest)}</b></div></>}</div></>
        rows.push({ id: 'again', label: result.mode === 'trial' ? 'Retry trial' : 'Drive again', icon: 'restart', onSelect: () => startDrive(result.mode as any, 0) })
        if (sectorTimes.length) rows.push({ id: 'splits', label: 'Sector times', icon: 'flag', onSelect: () => go('splits') })
        rows.push(result.mode === 'trial' ? { id: 'free', label: 'Free drive', icon: 'road', onSelect: () => startDrive('free', 0) } : { id: 'trial', label: 'Time trial', icon: 'timer', onSelect: () => go('trial') })
        rows.push({ id: 'photo', label: 'Photo mode', icon: 'photo', onSelect: () => go('photo') })
        if (result.mode !== 'trial') rows.push({ id: 'route', label: 'Route map', icon: 'pin', onSelect: () => go('route') })
      }
      hints = [['select', 'Select', 'Enter']]
      break
    }
    case 'settings': {
      const [, items] = SETTINGS[tab]
      for (const [k, label, help, kind] of items) {
        if (kind === 'bool') rows.push({ id: k, label, help, end: <span className={'switch ' + (prefs[k] ? 'on' : '')} />, onSelect: () => setPref(k, !prefs[k] as any), onAdjust: () => setPref(k, !prefs[k] as any) })
        else if (kind === 'slider') rows.push({ id: k, label, help, className: 'soundLevel', end: <><input type="range" min={0} max={100} value={Math.round((prefs[k] as number) * 100)} onChange={(e) => setPref(k, (+e.target.value / 100) as any)} onClick={(e) => e.stopPropagation()} /><output>{Math.round((prefs[k] as number) * 100)}%</output></>, onAdjust: (d) => setPref(k, Math.max(0, Math.min(1, Math.round(((prefs[k] as number) + d * 0.1) * 10) / 10)) as any) })
        else { const opts = kind as string[]; const v = prefs[k] as number; const adj = (d: number) => { const nv = (v + d + opts.length) % opts.length; setPref(k, nv as any); if (k === 'track' && game.audio.track !== nv) game.audio.nextTrack() }; rows.push({ id: k, label, help, end: <Options value={opts[v]} onAdjust={adj} />, onAdjust: adj, onSelect: () => adj(1) }) }
      }
      if (tab === 0) rows.push({ id: 'fullscreen', label: 'Fullscreen', help: 'Use the entire screen when supported by the browser.', end: <span className={'switch ' + (document.fullscreenElement ? 'on' : '')} />, onSelect: () => { toggleFullscreen(); setTimeout(() => force(x => x + 1), 300) } })
      pre = <div className="settingTabs" role="group">{SETTINGS.map(([n], i) => <button key={n} className={i === tab ? 'on' : ''} onClick={() => { setTab(i); ui.set({ pageIndex: 0 }) }}>{n}</button>)}</div>
      post = <p className="optionHelp">{rows[pageIndex]?.help}</p>
      hints = [['tab', 'Category', 'Q / E'], ['left', 'Less', '←'], ['right', 'More', '→'], ['back', 'Back', 'Esc']]
      break
    }
    case 'controls': {
      const keys: [string, string[]][] = [['Accelerate', ['W', '↑']], ['Brake / Reverse', ['S', '↓']], ['Steer', ['A', 'D', '←', '→']], ['Handbrake', ['Space']], ['Paddles down / up', ['Z', 'X']], ['Recover & repair', ['R']], ['Camera', ['C']], ['Look left / right', ['Q', 'E']], ['Look back', ['B']], ['Cruise', ['V']], ['Handling · Tour / Sport / Drift', ['G']], ['Photo mode', ['P']], ['Toggle HUD', ['H']], ['Sound / Next song', ['M', 'N']], ['Fullscreen', ['F']], ['Pause', ['Esc']]]
      pre = <div className="stack" style={{ marginTop: '3vh' }}><div className="dataRows">{keys.map(([a, k]) => <div key={a}><span>{a}</span><b>{k.map(x => <kbd key={x} style={{ marginLeft: '.36em' }}>{x}</kbd>)}</b></div>)}</div><div className="detail">Controller · Left stick to steer. Triggers for throttle and brake. Right stick to look around or pull it down to look back. LB and RB shift with paddles. A for the handbrake, Y for camera, X for recovery and Menu to pause. D-pad up switches handling. In Photo mode, press C to cycle through three exterior views and four cabin views; F and G set aperture and focus.</div><div className="detail" style={{ marginTop: '1.2em' }}>Drifting · Switch handling to Drift with G. Turn in, then lift off or tap the handbrake to step the rear out. Hold the slide with throttle and opposite lock. Slides above 10° score points, and linking corners builds a multiplier up to ×5. Leaving the road or hitting anything loses the chain.{prefs.bestDrift ? ` Best drift: ${fmtPoints(prefs.bestDrift)}.` : ''}</div></div>
      hints = [['back', 'Back', 'Esc']]
      break
    }
  }
  const items = rows

  // ------------------------------------------------------------- input
  useEffect(() => {
    if (!page) return
    const off = game.input.on((a) => {
      const st = useUI.getState()
      if (page === 'photo') {
        if (a === 'menuBack') back()
        if (a === 'camera' || a === 'menuRight') setPhotoName(game.photoCamera())
        if (a === 'aperture') { game.photo.aperture = (game.photo.aperture + 1) % 4; force(x => x + 1) }
        if (a === 'focus') { game.photo.focus = (game.photo.focus + 1) % 4; force(x => x + 1) }
        return
      }
      const n = items.length
      if (a === 'menuUp' || a === 'menuDown') {
        let i = st.pageIndex
        for (let k = 0; k < n; k++) { i = (i + (a === 'menuUp' ? -1 : 1) + n) % n; if (!items[i].disabled) break }
        st.set({ pageIndex: i }); game.audio.uiSound('move')
      } else if (a === 'menuSelect') { const r = items[st.pageIndex]; if (r && !r.disabled) { r.onSelect?.(); if (page === 'settings' || page === 'workshop' || page === 'garage') game.audio.uiSound('toggle') } }
      else if (a === 'menuLeft' || a === 'menuRight') { const r = items[st.pageIndex]; r?.onAdjust?.(a === 'menuLeft' ? -1 : 1); if (r?.onAdjust) game.audio.uiSound('toggle') }
      else if (a === 'menuBack') back()
      else if (a === 'tabPrev' || a === 'tabNext') { if (page === 'settings') { setTab(t => (t + (a === 'tabPrev' ? -1 : 1) + SETTINGS.length) % SETTINGS.length); st.set({ pageIndex: 0 }); game.audio.uiSound('move') } }
      else if (a === 'camera' && (page === 'garage' || page === 'workshop')) { if (game.rig.orbit) game.rig.orbit.azimuth += Math.PI / 2 }
    })
    return () => { off() }
  }, [page, items.length, tab, pageIndex, prefs])
  useEffect(() => { const el = listRef.current?.querySelector('.row.selected') as HTMLElement | null; el?.scrollIntoView({ block: 'nearest' }) }, [pageIndex, page])
  useEffect(() => { if (pageIndex >= items.length && items.length) ui.set({ pageIndex: 0 }) }, [items.length])

  if (!page) return null

  const pointer = {
    onPointerDown: (e: React.PointerEvent) => { if ((e.target as HTMLElement).closest('button,.panel,.hints,input')) return; drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY }; (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId); (e.currentTarget as HTMLElement).classList.add('dragging') },
    onPointerMove: (e: React.PointerEvent) => { const d = drag.current; if (!d || d.id !== e.pointerId) return; game.rig.dragOrbit(e.clientX - d.x, e.clientY - d.y); d.x = e.clientX; d.y = e.clientY },
    onPointerUp: (e: React.PointerEvent) => { drag.current = null; (e.currentTarget as HTMLElement).classList.remove('dragging') },
    onWheel: (e: React.WheelEvent) => { if ((e.target as HTMLElement).closest('.panel')) return; game.rig.zoom(e.deltaY * 0.02) },
  }

  if (page === 'photo') {
    const v = PHOTO_VIEWS[game.rig.photoIndex]
    return (
      <div id="overlay" className="photo" {...pointer}>
        <div className="tip">{(photoName || v.name) + (v.seat ? ' · Drag to look around' : ' · Drag to orbit')} &nbsp;·&nbsp; Scroll to zoom</div>
        <div className="focusRing">
          <button onClick={() => { game.photo.aperture = (game.photo.aperture + 1) % 4; force(x => x + 1) }} title="Aperture (F)"><Icon name="iris" size={18} />{['f/16', 'f/5.6', 'f/2.8', 'f/1.4'][game.photo.aperture]}</button>
          {game.photo.aperture > 0 && <button onClick={() => { game.photo.focus = (game.photo.focus + 1) % 4; force(x => x + 1) }} title="Focus (G)"><Icon name="view" size={17} />{['3 m', '6 m', '12 m', '30 m'][game.photo.focus]}</button>}
        </div>
        <div className="hints">
          <button onClick={() => setPhotoName(game.photoCamera())}><Icon name="view" /> Camera</button>
          <button onClick={() => game.photoLight()}><Icon name="sun" /> Light</button>
          <button onClick={() => game.savePhoto()}><Icon name="save" /> Save photo</button>
          <button onClick={back}><Icon name="close" /> Exit</button>
        </div>
      </div>
    )
  }

  const wide = page !== 'pause'
  return (
    <div id="overlay" className={page + (wide ? ' wide' : '')} {...pointer}>
      <div className="panel">
        <Brand />
        <h1>{TITLES[page] === 'Finish' && result?.mode === 'race' ? (result.place === 1 ? 'Winner' : `${result.place} of ${standings.length || 6}`) : TITLES[page]}</h1>
        {page === 'garage' ? <>
          {/* the car's stats stay put while the list scrolls: a card whose height never changes, so rows don't move under the pointer */}
          <div className="garageCard">{pre}</div>
          <div className="stack garageList" ref={listRef}>{renderRows()}</div>
        </> : <div className="stack" ref={listRef}>
          {pre}
          {(page === 'pause' ? <nav>{renderRows()}</nav> : page === 'settings' ? <nav className="setList">{renderRows()}</nav> : renderRows())}
          {post}
        </div>}
      </div>
      <div className="breadcrumb">{car.name}<i /><span className="dim">{dist(game.player.s)}</span></div>
      <div className="hints">{hints.map(([k, label, key]) => <button key={k} onClick={() => { if (k === 'back') back(); else if (k === 'select') items[pageIndex]?.onSelect?.(); else if (k === 'left') items[pageIndex]?.onAdjust?.(-1); else if (k === 'right') items[pageIndex]?.onAdjust?.(1); else if (k === 'rotate' && game.rig.orbit) game.rig.orbit.azimuth += Math.PI / 2; else if (k === 'tab') setTab(t => (t + 1) % SETTINGS.length) }}><kbd>{key}</kbd>{label}</button>)}</div>
    </div>
  )

  function renderRows() {
    return items.map((r, i) => (
      <div role="button" key={r.id} className={'row ' + (i === pageIndex ? 'selected ' : '') + (r.className || '')} aria-disabled={r.disabled} onPointerEnter={(e) => { if (e.pointerType !== 'touch' && !r.disabled && i !== useUI.getState().pageIndex) { ui.set({ pageIndex: i }) } }} onClick={(e) => { if (r.disabled) return; ui.set({ pageIndex: i }); if ((e.target as HTMLElement).closest('.options, input')) return; r.onSelect?.() }}>
        {r.ordinal ? <span className="ordinal">{r.ordinal}</span> : r.icon ? <Icon name={r.icon} /> : null}
        <span>{r.label}</span>
        {r.end != null && <span className="end">{r.end}</span>}
      </div>
    ))
  }
}

function GridTable() {
  return (
    <table className="places"><thead><tr><th>#</th><th>Driver</th><th>Car</th></tr></thead><tbody>
      <tr className="playerRow"><td>6</td><td><i style={{ ['--paint' as any]: PAINTS[useUI.getState().prefs.paints[useUI.getState().prefs.carId]][1] }} />You</td><td>{CARS[useUI.getState().prefs.carId].short}</td></tr>
      {RIVALS.map((r, i) => <tr key={r.name}><td>{5 - i}</td><td><i style={{ ['--paint' as any]: PAINTS[r.paint][1] }} />{r.name}</td><td>{CARS[r.carId].short}</td></tr>)}
    </tbody></table>
  )
}
function Places() {
  const standings = useUI(s => s.standings)
  return (
    <table className="places"><thead><tr><th>#</th><th>Driver</th><th>Car</th><th>Gap</th></tr></thead><tbody>
      {standings.map((e, i) => <tr key={e.name} className={e.player ? 'playerRow' : ''}><td>{i + 1}</td><td><i style={{ ['--paint' as any]: PAINTS[e.paint][1] }} />{e.name}</td><td>{CARS[e.carId].short}</td><td>{i === 0 ? (e.finished ? fmtTime(e.time) : 'Leader') : '+' + e.gap.toFixed(1) + ' s'}</td></tr>)}
    </tbody></table>
  )
}
function Splits() {
  const { sectorTimes, prefs } = useUI()
  const best = prefs.bestSplits
  return (
    <table className="lapChart"><thead><tr><th>Sector</th><th>Time</th><th>Split</th><th>Δ Best</th></tr></thead><tbody>
      {SECTIONS.map((s, i) => { const t = sectorTimes[i]; const prev = i ? sectorTimes[i - 1] : 0; const b = best[i]; const d = t && b ? (t - b) / 1000 : null; return <tr key={s.name}><td>{String(i + 1).padStart(2, '0')} {s.name}</td><td>{t ? fmtTime(t) : '—'}</td><td>{t ? fmtTime(t - prev) : '—'}</td><td className={d == null ? '' : d <= 0 ? 'gain' : 'loss'}>{d == null ? '—' : (d <= 0 ? '−' : '+') + Math.abs(d).toFixed(3)}</td></tr> })}
    </tbody></table>
  )
}

function RouteMap({ game }: { game: Game }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const c = ref.current; if (!c) return
    const g = c.getContext('2d')!
    const W = 932, H = 224, r = game.route
    g.clearRect(0, 0, W, H)
    const pts: [number, number][] = []
    for (let f = 0; f <= 480; f++) { const s = f * 50; pts.push([23 + f / 480 * (W - 46), 168 - (r.height(Math.min(ROUTE_LENGTH, s)) - 10) * 0.31]) }
    g.lineWidth = 1.5; g.strokeStyle = '#ffffff21'
    for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(0, 40 * i + 26); g.lineTo(W, 40 * i + 26); g.stroke() }
    g.beginPath(); g.moveTo(23, 182); pts.forEach(([x, y]) => g.lineTo(x, y)); g.lineTo(W - 23, 182); g.closePath()
    const grd = g.createLinearGradient(0, 31, 0, H); grd.addColorStop(0, '#ffb51256'); grd.addColorStop(1, '#ffb51202'); g.fillStyle = grd; g.fill()
    for (const [list, col] of [[BRIDGES, '#84d5eaad'], [TUNNELS, '#dadfda7a']] as const) { g.fillStyle = col; for (const [a, b] of list) g.fillRect(23 + a * (W - 46) / ROUTE_LENGTH, 186, (b - a) * (W - 46) / ROUTE_LENGTH, 6) }
    const cur = Math.round(480 * game.player.s / ROUTE_LENGTH)
    g.lineJoin = 'round'; g.lineWidth = 5
    for (const [col, arr] of [['#fff9', pts], ['#ffb512', pts.slice(0, cur + 1)]] as const) { g.strokeStyle = col; g.beginPath(); arr.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke() }
    const imp = useUI.getState().prefs.imperial
    for (let f = 0; f <= 6; f++) { const [x, y] = pts[f * 80]; g.fillStyle = f * 80 <= cur ? '#ffb512' : '#eee'; g.beginPath(); g.arc(x, y, 7, 0, Math.PI * 2); g.fill(); g.font = '21px Bahnschrift, Arial'; g.textAlign = 'center'; g.fillText(imp ? (4 * f * 0.621371).toFixed(f === 0 ? 0 : 1) : String(4 * f), x, 216) }
    const [px, py] = pts[cur]; g.strokeStyle = '#ffd854'; g.lineWidth = 4; g.beginPath(); g.arc(px, py, 12, 0, Math.PI * 2); g.stroke(); g.fillStyle = '#ffb512'; g.beginPath(); g.arc(px, py, 5, 0, Math.PI * 2); g.fill()
  }, [])
  return <canvas ref={ref} className="routeMap" width={932} height={224} />
}
