// Audio manager: per-car recorded engine packs over the engine worklet, sample layers (open-source packs),
// ambience, tunnel reverb, music
import { ENGINE_WORKLET } from './engineWorklet'
import { clamp, smooth, lerp } from '../noise'
import type { CarSpec } from '../car/specs'

const FILES = ['skid', 'skid2', 'wind', 'rain', 'birds', 'waterfall', 'river', 'forest', 'mountain', 'engine-low', 'engine-mid',
  'wave1', 'wave2', 'wave3', 'wave4', 'impact-metal', 'impact-stone', 'impact-wood', 'impact-soft', 'shift1', 'shift2', 'shift3', 'handbrake', 'start',
  'ui-move', 'ui-select', 'ui-back', 'ui-toggle']
export const TRACKS = [
  { name: 'Midnight Cruiser', artist: 'Zane Little Music', file: 'music-midnight-cruiser.mp3' },
  { name: 'Synthwave 421k', artist: 'cynicmusic', file: 'music-synthwave-421k.mp3' },
]

interface Loop { src: AudioBufferSourceNode; gain: GainNode; filter?: BiquadFilterNode; panner?: StereoPannerNode }

/** public/audio/engines/<id>/pack.json */
export interface EngineLoop { file: string; kind: 'idle' | 'on' | 'off'; rpm: number }
export interface EnginePack { id: string; engine?: string; cylinders?: number; loops: EngineLoop[]; gain?: number }
interface PackVoice { loop: EngineLoop; buf: AudioBuffer; src?: AudioBufferSourceNode; gain?: GainNode }
interface LoadedPack { pack: EnginePack; voices: PackVoice[] }
interface ActivePack { id: string; voices: PackVoice[]; bus: GainNode; filter: BiquadFilterNode; gain: number }

/**
 * Engines with no recording of their own borrow the closest pack. The cylinder count matches, so the firing pitch is right.
 * A pack folder named after the engine itself always wins, so dropping one into public/audio/engines needs no code change.
 * Engines that are neither on disk nor listed here (f1, i4, single) play the synthesized voice alone.
 */
const PACK_FALLBACK: Record<string, string> = { v8race: 'v8sc', v8classic: 'v8sc', i6tt: 'flat6', v6tt: 'flat6' }
/** how much of the synthesized voice stays under a recorded pack: the car's own recording, or one borrowed from a similar engine */
const SYNTH_UNDER_PACK = 0.3, SYNTH_UNDER_BORROWED = 0.42

export interface AudioFrame {
  rpm: number; redline: number; load: number; cut: number; boost: number; turbo: number; limiter: boolean
  speed: number; slip: number; drift: number; surface: string; scrape: number; tunnel: number; village: number; rain: number
  forest: number; coast: number; alpine: number; lake: number; waterfallDist: number; paused: boolean; interior: boolean
  camSpeed: number; others: { dist: number; pan: number; speed: number; rpm: number }[]
}

export class AudioManager {
  ac: AudioContext | null = null
  buffers = new Map<string, AudioBuffer>()
  master!: GainNode; sfx!: GainNode; music!: GainNode; ui!: GainNode; world!: GainNode; engineBus!: GainNode; ambience!: GainNode
  pauseFilter!: BiquadFilterNode
  reverb!: ConvolverNode; reverbSend!: GainNode
  engine: AudioWorkletNode | null = null
  loops: Record<string, Loop> = {}
  roadNoise!: { src: AudioBufferSourceNode; gain: GainNode; filter: BiquadFilterNode }
  gravel!: { gain: GainNode; filter: BiquadFilterNode }
  scrapeN!: { gain: GainNode; filter: BiquadFilterNode }
  otherCars: Loop[] = []
  musicEls: HTMLAudioElement[] = []
  track = 0
  prefs = { muted: false, sfx: 0.8, music: 0.5, musicOn: true }
  ready = false
  private loading: Promise<void> | null = null
  private waveTimer = 2
  private base = './audio/'
  onTrack?: (name: string) => void
  private decodeCtx: BaseAudioContext | null = null
  private packs = new Map<string, Promise<LoadedPack | null>>()
  private activePack: ActivePack | null = null
  private pendingPack: LoadedPack | null | undefined = undefined
  private wantPack = ''
  private car = { idle: 900, redline: 8700 }
  private character: Record<string, number> = {}
  private revT = 0
  /** id of the engine pack currently playing ('' = synthesized engine only) */
  get enginePack() { return this.activePack?.id || '' }

  private decoder() {
    if (!this.decodeCtx) { const OAC = (window as any).OfflineAudioContext || (window as any).webkitOfflineAudioContext; this.decodeCtx = new OAC(1, 44100, 44100) }
    return this.decodeCtx!
  }

  /** decode buffers early (needs no gesture), create graph on first gesture */
  preload(base = './audio/', onProgress?: (f: number) => void) {
    this.base = base
    if (this.loading) return this.loading
    const decodeCtx = this.decoder()
    let done = 0
    this.loading = Promise.all(FILES.map(async (f) => {
      try {
        const r = await fetch(base + f + '.ogg'); const ab = await r.arrayBuffer()
        const buf = await decodeCtx.decodeAudioData(ab)
        this.buffers.set(f, buf)
      } catch (e) { console.warn('audio', f, e) }
      done++; onProgress?.(done / FILES.length)
    })).then(() => {})
    return this.loading
  }

  /** must be called from a user gesture */
  async start() {
    if (this.ac) { if (this.ac.state !== 'running') this.ac.resume().catch(() => {}); this.playMusic(); return }
    const AC = window.AudioContext || (window as any).webkitAudioContext
    if (!AC) return
    const ac = new AC({ latencyHint: 'interactive' })
    this.ac = ac
    const limiter = ac.createDynamicsCompressor(); limiter.threshold.value = -6; limiter.knee.value = 6; limiter.ratio.value = 8; limiter.attack.value = 0.003; limiter.release.value = 0.2
    limiter.connect(ac.destination)
    this.master = this.gain(1, limiter)
    this.pauseFilter = ac.createBiquadFilter(); this.pauseFilter.type = 'lowpass'; this.pauseFilter.frequency.value = 20000; this.pauseFilter.connect(this.master)
    this.sfx = this.gain(this.prefs.sfx, this.pauseFilter)
    this.world = this.gain(1, this.sfx)
    this.engineBus = this.gain(0.9, this.world)
    this.ambience = this.gain(0.8, this.sfx)
    this.music = this.gain(this.prefs.music, this.master)
    this.ui = this.gain(0.6, this.master)
    // tunnel reverb
    this.reverb = ac.createConvolver(); this.reverb.buffer = this.impulse(2.2, 2.6)
    this.reverbSend = this.gain(0, this.reverb); this.reverb.connect(this.sfx)
    this.engineBus.connect(this.reverbSend); this.world.connect(this.reverbSend)
    await this.preload(this.base)
    // sample loops
    const mk = (name: string, dest: AudioNode, filterType?: BiquadFilterType, freq = 1000): Loop | undefined => {
      const b = this.buffers.get(name); if (!b) return
      const src = ac.createBufferSource(); src.buffer = b; src.loop = true
      const g = this.gain(0, dest)
      let filter: BiquadFilterNode | undefined
      if (filterType) { filter = ac.createBiquadFilter(); filter.type = filterType; filter.frequency.value = freq; src.connect(filter); filter.connect(g) } else src.connect(g)
      src.start(ac.currentTime + Math.random() * 0.05, Math.random() * b.duration)
      return { src, gain: g, filter }
    }
    for (const [n, dest] of [['skid', this.world], ['skid2', this.world], ['wind', this.world], ['engine-low', this.engineBus], ['engine-mid', this.engineBus]] as [string, AudioNode][]) { const l = mk(n, dest, 'lowpass', 12000); if (l) this.loops[n] = l }
    for (const n of ['rain', 'birds', 'waterfall', 'river', 'forest', 'mountain']) { const l = mk(n, this.ambience, 'lowpass', 16000); if (l) this.loops[n] = l }
    // other cars (2 voices)
    for (let i = 0; i < 2; i++) {
      const b = this.buffers.get('engine-mid'); if (!b) break
      const src = ac.createBufferSource(); src.buffer = b; src.loop = true
      const pan = ac.createStereoPanner(); const g = this.gain(0, this.world); const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 2500
      src.connect(f); f.connect(pan); pan.connect(g); src.start(0, Math.random() * b.duration)
      this.otherCars.push({ src, gain: g, panner: pan, filter: f })
    }
    // procedural road noise / gravel / scrape
    const noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const d = noise.getChannelData(0)
    let last = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5 } // brown
    const white = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate); const wd = white.getChannelData(0); for (let i = 0; i < wd.length; i++) wd[i] = Math.random() * 2 - 1
    const rn = ac.createBufferSource(); rn.buffer = noise; rn.loop = true
    const rf = ac.createBiquadFilter(); rf.type = 'lowpass'; rf.frequency.value = 400
    const rg = this.gain(0, this.world); rn.connect(rf); rf.connect(rg); rn.start()
    this.roadNoise = { src: rn, gain: rg, filter: rf }
    const gsrc = ac.createBufferSource(); gsrc.buffer = white; gsrc.loop = true
    const gf = ac.createBiquadFilter(); gf.type = 'bandpass'; gf.frequency.value = 1800; gf.Q.value = 0.7
    const gg = this.gain(0, this.world); gsrc.connect(gf); gf.connect(gg); gsrc.start()
    this.gravel = { gain: gg, filter: gf }
    const ssrc = ac.createBufferSource(); ssrc.buffer = white; ssrc.loop = true; ssrc.playbackRate.value = 0.8
    const sf = ac.createBiquadFilter(); sf.type = 'bandpass'; sf.frequency.value = 2600; sf.Q.value = 2.5
    const sg = this.gain(0, this.world); ssrc.connect(sf); sf.connect(sg); ssrc.start()
    this.scrapeN = { gain: sg, filter: sf }
    // engine worklet
    try {
      const url = URL.createObjectURL(new Blob([ENGINE_WORKLET], { type: 'text/javascript' }))
      await ac.audioWorklet.addModule(url)
      URL.revokeObjectURL(url)
      this.engine = new AudioWorkletNode(ac, 'gv-engine', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] })
      this.engine.connect(this.engineBus)
    } catch (e) { console.warn('engine worklet unavailable, using samples', e) }
    // music decks
    for (let i = 0; i < 2; i++) {
      const el = new Audio(); el.crossOrigin = 'anonymous'; el.preload = 'auto'; el.loop = false
      const srcNode = ac.createMediaElementSource(el); srcNode.connect(this.music)
      el.addEventListener('ended', () => { if (this.musicEls[this.track % 2] === el) this.nextTrack() })
      this.musicEls.push(el)
    }
    this.ready = true
    if (Object.keys(this.character).length) this.engine?.port.postMessage(this.character)
    if (this.pendingPack !== undefined) this.attachPack(this.pendingPack)
    this.applyPrefs()
    this.playMusic()
    this.play('start', 0.5)
  }

  // ------------------------------------------------------------------ engine packs
  /** fetch + decode a pack (cached). Resolves null when the car has no recorded pack. */
  loadPack(id: string): Promise<LoadedPack | null> {
    let p = this.packs.get(id)
    if (!p) {
      const dir = this.base + 'engines/' + id + '/'
      p = (async () => {
        try {
          // a dev server answers a missing file with the app's HTML page: that is "no pack", not an error
          const r = await fetch(dir + 'pack.json'); if (!r.ok || !/json/i.test(r.headers.get('content-type') || '')) return null
          const pack = await r.json() as EnginePack
          if (!pack || !Array.isArray(pack.loops) || !pack.loops.length) return null
          pack.id = id
          const voices = await Promise.all(pack.loops.filter(l => l && l.file && l.rpm > 0).map(async (loop) => {
            const ab = await (await fetch(dir + loop.file)).arrayBuffer()
            return { loop, buf: await this.decoder().decodeAudioData(ab) } as PackVoice
          }))
          return voices.some(v => v.loop.kind === 'on' || v.loop.kind === 'idle') ? { pack, voices } : null
        } catch (e) { console.warn('engine pack', id, e); return null }
      })()
      this.packs.set(id, p)
    }
    return p
  }

  /** switch the engine voice to a car: synth character now, its recorded pack once loaded */
  async setEngine(c: CarSpec) {
    this.car = { idle: c.idle, redline: c.redline }
    this.character = { ...c.sound, turbo: c.turbo, redline: c.redline, cyl: c.cyl, blower: c.blower || 0, mix: 1 }
    this.engine?.port.postMessage(this.character)
    this.wantPack = c.engine
    let lp = await this.loadPack(c.engine)
    const borrow = PACK_FALLBACK[c.engine]
    if (!lp && borrow) lp = await this.loadPack(borrow)
    if (this.wantPack !== c.engine) return
    if (this.ac && this.ready) this.attachPack(lp); else this.pendingPack = lp
  }

  private attachPack(lp: LoadedPack | null) {
    this.pendingPack = undefined
    const ac = this.ac!
    const mix = !lp ? 1 : lp.pack.id === this.wantPack ? SYNTH_UNDER_PACK : SYNTH_UNDER_BORROWED
    const old = this.activePack
    if (old) {
      // same recording as the previous car: keep it playing, but setEngine has just reset the synth to full level
      if (lp && old.id === lp.pack.id) { this.engine?.port.postMessage({ mix }); return }
      this.set(old.bus.gain, 0, 0.08)
      setTimeout(() => { for (const v of old.voices) { try { v.src?.stop() } catch { /* already stopped */ } } old.bus.disconnect(); old.filter.disconnect() }, 500)
      this.activePack = null
    }
    if (!lp) { this.engine?.port.postMessage({ mix: 1 }); return }
    const filter = ac.createBiquadFilter(); filter.type = 'lowpass'; filter.frequency.value = 18000; filter.Q.value = 0.5
    filter.connect(this.engineBus)
    const bus = ac.createGain(); bus.gain.value = 0; bus.connect(filter)
    const voices = lp.voices.map(v => {
      const src = ac.createBufferSource(); src.buffer = v.buf; src.loop = true
      const gain = ac.createGain(); gain.gain.value = 0
      src.connect(gain); gain.connect(bus)
      src.start(ac.currentTime + 0.01, Math.random() * v.buf.duration)
      return { ...v, src, gain }
    })
    const gain = (lp.pack.gain ?? 1) * 0.9
    this.activePack = { id: lp.pack.id, voices, bus, filter, gain }
    this.set(bus.gain, gain, 0.12)
    this.engine?.port.postMessage({ mix })
  }

  /** a short blip of the throttle, used when a car is picked in the garage */
  rev() { this.revT = 1.5 }

  private mixPack(f: AudioFrame, rpm: number, load: number, paused: boolean) {
    const A = this.activePack; if (!A || !this.ac) return
    const t = this.ac.currentTime
    const idle = this.car.idle
    let idleV: PackVoice | undefined; const ons: PackVoice[] = [], offs: PackVoice[] = []
    for (const v of A.voices) { if (v.loop.kind === 'idle') idleV = v; else if (v.loop.kind === 'off') offs.push(v); else ons.push(v) }
    ons.sort((a, b) => a.loop.rpm - b.loop.rpm); offs.sort((a, b) => a.loop.rpm - b.loop.rpm)
    // equal-power crossfade between the two loops whose rpm brackets the engine speed (in log rpm)
    const bracket = (list: PackVoice[]) => {
      const w = new Map<PackVoice, number>()
      if (!list.length) return w
      const lr = Math.log(rpm)
      if (lr <= Math.log(list[0].loop.rpm)) w.set(list[0], 1)
      else if (lr >= Math.log(list[list.length - 1].loop.rpm)) w.set(list[list.length - 1], 1)
      else for (let i = 0; i < list.length - 1; i++) {
        const a = Math.log(list[i].loop.rpm), b = Math.log(list[i + 1].loop.rpm)
        if (lr >= a && lr <= b) { const x = (lr - a) / (b - a); w.set(list[i], Math.cos(x * Math.PI / 2)); w.set(list[i + 1], Math.sin(x * Math.PI / 2)); break }
      }
      return w
    }
    const wOn = bracket(ons), wOff = bracket(offs)
    const wIdle = idleV ? 1 - smooth(idle * 1.12, idle * 2.1, rpm) : 0
    const drive = idleV ? 1 - wIdle : 1
    const onLevel = offs.length ? Math.pow(load, 0.6) : lerp(0.45, 1, load)
    const offLevel = offs.length ? 1 - Math.pow(load, 0.6) : 0
    const rn = rpm / Math.max(1000, f.redline)
    const vol = (0.68 + 0.45 * rn) * (1 - 0.55 * f.cut) * (f.limiter ? 0.75 : 1) * (paused ? 0.35 : 1)
    for (const v of A.voices) {
      let w = 0
      if (v === idleV) w = wIdle * (0.8 + 0.35 * load)
      else if (v.loop.kind === 'off') w = (wOff.get(v) || 0) * drive * offLevel * 0.85
      else w = (wOn.get(v) || 0) * drive * onLevel
      v.gain!.gain.setTargetAtTime(w * vol, t, 0.035)
      v.src!.playbackRate.setTargetAtTime(clamp(rpm / v.loop.rpm, 0.3, 3), t, 0.022)
    }
    this.set(A.filter.frequency, f.interior ? 2400 : paused ? 1500 : lerp(5200, 18000, Math.min(1, load * 1.4 + rn * 0.3)), 0.06)
  }

  private gain(v: number, dest: AudioNode) { const g = this.ac!.createGain(); g.gain.value = v; g.connect(dest); return g }
  private impulse(dur: number, decay: number) {
    const ac = this.ac!, len = Math.floor(ac.sampleRate * dur), b = ac.createBuffer(2, len, ac.sampleRate)
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < len; i++) { const t = i / len; d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, decay) * (i < 400 ? i / 400 : 1) * (1 + 0.6 * Math.exp(-((i - 1700 - c * 300) ** 2) / 2e4)) } }
    return b
  }
  private set(p: AudioParam, v: number, tc = 0.05) { if (!this.ac) return; p.setTargetAtTime(v, this.ac.currentTime, tc) }

  setPrefs(p: Partial<AudioManager['prefs']>) { Object.assign(this.prefs, p); this.applyPrefs() }
  applyPrefs() {
    if (!this.ac) return
    const m = this.prefs.muted
    this.set(this.master.gain, m ? 0 : 1, 0.05)
    this.set(this.sfx.gain, this.prefs.sfx, 0.05)
    this.set(this.music.gain, this.prefs.musicOn ? this.prefs.music * 0.7 : 0, 0.2)
  }
  playMusic() {
    if (!this.ready || !this.prefs.musicOn || this.prefs.music <= 0) return
    const el = this.musicEls[this.track % 2]
    const t = TRACKS[this.track % TRACKS.length]
    if (!el.src.endsWith(t.file)) el.src = this.base + t.file
    el.play().catch(() => {})
    this.onTrack?.(t.name)
  }
  nextTrack() {
    if (!this.ready) return
    const old = this.musicEls[this.track % 2]; old.pause()
    this.track = (this.track + 1) % TRACKS.length
    const el = this.musicEls[this.track % 2]; el.currentTime = 0
    el.src = this.base + TRACKS[this.track].file
    if (this.prefs.musicOn) el.play().catch(() => {})
    this.onTrack?.(TRACKS[this.track].name)
  }

  play(name: string, vol = 1, rate = 1, dest?: AudioNode, pan = 0) {
    if (!this.ac || !this.ready) return
    const b = this.buffers.get(name); if (!b) return
    const s = this.ac.createBufferSource(); s.buffer = b; s.playbackRate.value = rate
    const g = this.ac.createGain(); g.gain.value = vol
    if (pan) { const p = this.ac.createStereoPanner(); p.pan.value = pan; s.connect(p); p.connect(g) } else s.connect(g)
    g.connect(dest || this.world); s.start()
  }
  uiSound(kind: 'move' | 'select' | 'back' | 'toggle') { this.play('ui-' + kind, kind === 'move' ? 0.35 : 0.55, 1, this.ui) }
  impact(speed: number, kind: 'barrier' | 'car' | 'rock') {
    const v = clamp(speed / 20, 0.15, 1.2)
    this.play(kind === 'car' ? 'impact-metal' : kind === 'rock' ? 'impact-stone' : Math.random() < 0.5 ? 'impact-metal' : 'impact-wood', v, 0.8 + Math.random() * 0.3)
    if (speed > 10) this.play('impact-soft', v * 0.8, 0.6)
  }
  shift(up: boolean) { this.play('shift' + (1 + Math.floor(Math.random() * 3)), 0.22, up ? 1.1 : 0.95, this.engineBus) }
  blowOff() { this.engine?.port.postMessage({ bov: 1 }) }

  setCarCharacter(c: { pitch: number; growl: number; scream: number; crackle: number; turbo: number; redline: number }) { Object.assign(this.character, c); this.engine?.port.postMessage(c) }

  update(f: AudioFrame, dt: number) {
    if (!this.ac || !this.ready) return
    const sp = Math.abs(f.speed)
    // garage rev: a short throttle blip that overrides the (stationary) car's engine
    let rpm = f.rpm, load = f.load, enginePaused = f.paused
    if (this.revT > 0) {
      this.revT = Math.max(0, this.revT - dt)
      const x = 1 - this.revT / 1.5, e = Math.sin(Math.PI * Math.min(1, x * 1.25)) ** 0.8
      rpm = this.car.idle + (this.car.redline * 0.72 - this.car.idle) * e
      load = x < 0.38 ? 1 : 0; enginePaused = false
    }
    const paused = f.paused
    this.set(this.pauseFilter.frequency, paused && !this.revT ? 900 : 20000, 0.15)
    // engine
    const rn = rpm / f.redline
    this.engine?.port.postMessage({ rpm, load: enginePaused ? 0 : load, cut: f.cut, boost: f.boost, on: 1, vol: enginePaused ? 0.35 : 1, limiter: f.limiter ? 1 : 0, interior: f.interior ? 1 : 0 })
    this.mixPack(f, rpm, enginePaused ? 0 : clamp(load, 0, 1), enginePaused)
    const pack = !!this.activePack
    const low = this.loops['engine-low'], mid = this.loops['engine-mid']
    if (low) { this.set(low.gain.gain, pack ? 0 : (this.engine ? 0.12 : 0.5) * (1 - smooth(0.25, 0.55, rn)) * (0.6 + 0.4 * load)); low.src.playbackRate.setTargetAtTime(clamp(rpm / 1400, 0.5, 3), this.ac.currentTime, 0.03) }
    if (mid) { this.set(mid.gain.gain, this.engine || pack ? 0.0 : 0.45 * smooth(0.2, 0.5, rn)); mid.src.playbackRate.setTargetAtTime(clamp(rpm / 3000, 0.4, 3), this.ac.currentTime, 0.03) }
    // tyres
    const skid = this.loops['skid'], skid2 = this.loops['skid2']
    const slipV = paused ? 0 : Math.pow(clamp(Math.max(f.slip, f.drift * 0.85), 0, 1), 1.4) * smooth(1, 6, sp) * (f.surface === 'asphalt' ? 1 : 0.2)
    if (skid) { this.set(skid.gain.gain, slipV * 0.75, 0.04); skid.src.playbackRate.setTargetAtTime(0.85 + f.slip * 0.25 + sp * 0.002, this.ac.currentTime, 0.05) }
    if (skid2) this.set(skid2.gain.gain, slipV * 0.25, 0.04)
    // road and wind
    const roadV = paused ? 0 : smooth(0, 40, sp) * (f.surface === 'asphalt' ? 0.5 : 0.75) * (1 + f.rain * 0.5)
    this.set(this.roadNoise.gain.gain, roadV * 0.5); this.set(this.roadNoise.filter.frequency, 220 + sp * 9 + f.rain * 600)
    this.set(this.gravel.gain.gain, paused ? 0 : (f.surface !== 'asphalt' ? smooth(0, 15, sp) * 0.25 : f.rain * smooth(5, 40, sp) * 0.08))
    this.set(this.scrapeN.gain.gain, paused ? 0 : f.scrape * 0.5); this.set(this.scrapeN.filter.frequency, 1600 + sp * 30)
    const wind = this.loops['wind']
    if (wind) { this.set(wind.gain.gain, paused ? 0 : Math.pow(smooth(8, 85, f.camSpeed), 1.6) * (f.interior ? 0.35 : 0.9)); wind.src.playbackRate.setTargetAtTime(0.75 + f.camSpeed * 0.006, this.ac.currentTime, 0.2); if (wind.filter) this.set(wind.filter.frequency, f.interior ? 1400 : 9000) }
    // tunnel reverb + ambience muffling
    this.set(this.reverbSend.gain, f.tunnel * 0.45 + f.village * 0.06, 0.2)
    const outside = 1 - f.tunnel
    const day = 1
    const amb = (n: string, v: number, lp = 16000) => { const l = this.loops[n]; if (!l) return; this.set(l.gain.gain, v, 0.4); if (l.filter) this.set(l.filter.frequency, lp, 0.3) }
    amb('rain', f.rain * (0.55 * outside + 0.15) * (f.interior ? 0.6 : 1), f.tunnel > 0.5 ? 600 : f.interior ? 3000 : 12000)
    amb('birds', (f.forest * 0.7 + f.lake * 0.4) * (1 - f.rain) * outside * day * (f.interior ? 0.4 : 0.85))
    amb('forest', f.forest * 0.35 * outside * (f.interior ? 0.5 : 1))
    amb('mountain', f.alpine * 0.5 * outside * (f.interior ? 0.5 : 1))
    amb('waterfall', clamp(1 - f.waterfallDist / 260, 0, 1) * 0.9 * outside)
    amb('river', (clamp(1 - f.waterfallDist / 500, 0, 1) * 0.4 + f.lake * 0.12) * outside)
    // coast waves (random one-shots)
    this.waveTimer -= dt
    if (this.waveTimer < 0 && f.coast > 0.1 && !paused) { this.waveTimer = 2.5 + Math.random() * 4; this.play('wave' + (1 + Math.floor(Math.random() * 4)), f.coast * 0.45 * outside * (f.interior ? 0.5 : 1), 0.9 + Math.random() * 0.2, this.ambience, -0.4 - Math.random() * 0.4) }
    // other cars
    for (let i = 0; i < this.otherCars.length; i++) {
      const v = this.otherCars[i], o = f.others[i]
      if (!o || paused) { this.set(v.gain.gain, 0, 0.1); continue }
      this.set(v.gain.gain, clamp(1 - o.dist / 90, 0, 1) ** 2 * 0.6, 0.05)
      v.panner!.pan.setTargetAtTime(clamp(o.pan, -1, 1), this.ac.currentTime, 0.05)
      v.src.playbackRate.setTargetAtTime(clamp(o.rpm / 3200, 0.5, 2.5), this.ac.currentTime, 0.05)
    }
  }
  suspend(on: boolean) { if (!this.ac) return; if (on) this.ac.suspend().catch(() => {}); else this.ac.resume().catch(() => {}) }
}
