// UI + preference state (zustand). Per-frame HUD values bypass React and are written to DOM refs.
import { create } from 'zustand'
import { CARS } from './car/specs'

export interface Prefs {
  quality: number; dynamic: boolean; frameLimit: number; motion: boolean; fps: boolean
  assist: number; gearbox: number; traffic: boolean; rival: number; cinematic: boolean; vibration: boolean
  camera: number; hands: boolean; sky: number; weather: number; layout: number; imperial: boolean
  muted: boolean; sfx: number; music: number; track: number
  steering: number; reach: number; leftPedals: boolean; controlSize: number; contrast: number
  difficulty: number
  carId: number; paints: number[]; liveries: number[]; finishes: number[]; wheels: number[]
  best: number; bestSplits: number[]; bestDrift: number
}

const DEFAULTS: Prefs = {
  quality: 1, dynamic: true, frameLimit: 2, motion: true, fps: false,
  assist: 0, gearbox: 0, traffic: true, rival: 0, cinematic: true, vibration: true,
  camera: 0, hands: true, sky: 0, weather: 0, layout: 0, imperial: false,
  muted: false, sfx: 0.8, music: 0.45, track: 0,
  steering: 0, reach: 1, leftPedals: false, controlSize: 1, contrast: 1,
  difficulty: 0,
  carId: 0, paints: CARS.map(c => c.paint), liveries: CARS.map(c => c.livery), finishes: CARS.map(() => 0), wheels: CARS.map(() => 0),
  best: 0, bestSplits: [], bestDrift: 0,
}
const KEY = 'grand-velocity-prefs-v1'
/** per-car arrays saved by an older build hold fewer cars: keep what was saved, fill the rest with defaults */
const pad = (saved: unknown, def: number[]) => Array.isArray(saved) ? def.map((d, i) => typeof saved[i] === 'number' ? saved[i] as number : d) : def
function loadPrefs(): Prefs {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) {
      const saved = JSON.parse(raw)
      const p: Prefs = { ...DEFAULTS, ...saved }
      p.paints = pad(saved.paints, DEFAULTS.paints); p.liveries = pad(saved.liveries, DEFAULTS.liveries)
      p.finishes = pad(saved.finishes, DEFAULTS.finishes); p.wheels = pad(saved.wheels, DEFAULTS.wheels)
      if (!(p.carId >= 0 && p.carId < CARS.length)) p.carId = 0
      if (!(p.assist >= 0 && p.assist <= 2)) p.assist = 0
      return p
    }
  } catch { /* ignore */ }
  return { ...DEFAULTS }
}
export function savePrefs(p: Prefs) { try { localStorage.setItem(KEY, JSON.stringify(p)) } catch { /* ignore */ } }

export type Page = '' | 'pause' | 'garage' | 'workshop' | 'route' | 'lookouts' | 'viewpoint' | 'travel' | 'race' | 'standings' | 'trial' | 'finish' | 'splits'
  | 'settings' | 'controls' | 'restart' | 'endTrial' | 'endRace' | 'bookmark' | 'photo'

export interface Standing { name: string; paint: number; carId: number; gap: number; finished: boolean; time: number; player: boolean; s: number }
export interface UIState {
  prefs: Prefs
  phase: 'loading' | 'ready' | 'driving'
  loadProgress: number; loadMessage: string; loadError: string
  page: Page; pageIndex: number; history: [Page, number][]
  hud: boolean
  mode: 'free' | 'trial' | 'race'
  started: boolean
  finished: boolean
  place: number; field: number
  standings: Standing[]
  result: { time: number; distance: number; peak: number; penalty: number; passes: number; place: number; gap: number; record: boolean; mode: string; drift: number; driftBest: number } | null
  sectorTimes: number[]
  trackName: string
  toast: string
  site: number; travelTo: number
  touch: boolean
  /** garage: index of the car whose model is loading (-1 when none) and how far along it is */
  carLoading: number; carProgress: number
  /** what the model of the current car lets the workshop change: some bodies are one painted texture, some wheels have no separate rim */
  carCaps: { paint: boolean; rims: boolean }
  set: (p: Partial<UIState>) => void
  setPref: <K extends keyof Prefs>(k: K, v: Prefs[K]) => void
  go: (page: Page, index?: number) => void
  back: () => void
  close: () => void
}

export const useUI = create<UIState>((set, get) => ({
  prefs: loadPrefs(),
  phase: 'loading', loadProgress: 0.03, loadMessage: 'Opening the route', loadError: '',
  page: '', pageIndex: 0, history: [],
  hud: true, mode: 'free', started: false, finished: false, place: 1, field: 6, standings: [], result: null, sectorTimes: [],
  trackName: '', toast: '', site: 0, travelTo: 0, carLoading: -1, carProgress: 1, carCaps: { paint: true, rims: true },
  touch: typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches,
  set: (p) => set(p),
  setPref: (k, v) => { const prefs = { ...get().prefs, [k]: v }; savePrefs(prefs); set({ prefs }) },
  go: (page, index = 0) => set(s => ({ history: s.page ? [...s.history, [s.page, s.pageIndex]] : s.history, page, pageIndex: index })),
  back: () => set(s => { if (!s.history.length) return { page: '', pageIndex: 0 }; const h = [...s.history]; const [p, i] = h.pop()!; return { page: p, pageIndex: i, history: h } }),
  close: () => set({ page: '', pageIndex: 0, history: [] }),
}))

/** direct DOM refs for per-frame HUD writes */
export const hudRefs: Record<string, HTMLElement | SVGElement | HTMLCanvasElement | null> = {}
