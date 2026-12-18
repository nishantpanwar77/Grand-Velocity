// Recorded engine loops: public/audio/engines/<id>/pack.json lists a few seamless loops, each recorded at a
// steady rpm, as idle / on (under throttle) / off (overrun). Every frame the two loops whose rpm brackets the
// engine speed are crossfaded (equal power, in log rpm) and each plays at rpm / recorded rpm.
// Engines without a folder of their own borrow the closest recording (PACK_FALLBACK) or stay silent here,
// leaving the synthesized voice on its own.

import {transport} from './asset.js'

const clamp=(x,a,b)=>Math.min(b,Math.max(a,x))
const lerp=(a,b,t)=>a+(b-a)*t
const smooth=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)}

/** a pack folder named after the engine always wins; these borrow one with the same cylinder count */
export const PACK_FALLBACK={v8race:'v8sc',v8classic:'v8sc',i6tt:'flat6',v6tt:'flat6'}

export class EnginePacks{
  /** base: URL prefix of the engines folder, e.g. './audio/engines/' */
  constructor(base='./audio/engines/'){
    this.base=base
    this.cache=new Map()
    this.ac=null;this.out=null
    this.active=null
    this.want=''
    this.idleRpm=900
  }
  /** the audio graph this voice feeds; called once the AudioContext exists */
  connect(ac,out){this.ac=ac;this.out=out;if(this.pending!==undefined)this.attach(this.pending)}

  load(id){
    let p=this.cache.get(id)
    if(!p){
      const dir=this.base+id+'/'
      p=(async()=>{
        try{
          const r=await fetch(dir+'pack.json')
          // a dev server answers a missing file with the app's HTML page: that is "no pack", not an error
          if(!r.ok||!/json/i.test(r.headers.get('content-type')||''))return null
          const pack=await r.json()
          if(!pack||!Array.isArray(pack.loops)||!pack.loops.length)return null
          pack.id=id
          const ctx=this.ac||new OfflineAudioContext(2,1,44100)
          const voices=await Promise.all(pack.loops.filter(l=>l&&l.file&&l.rpm>0).map(async loop=>{
            const res=await fetch(transport(dir+loop.file))
            if(!res.ok)throw Error(loop.file+' '+res.status)
            const ab=await res.arrayBuffer()
            return {loop,buf:await ctx.decodeAudioData(ab)}
          }))
          return voices.some(v=>v.loop.kind==='on'||v.loop.kind==='idle')?{pack,voices}:null
        }catch(e){console.warn('engine pack',id,e);return null}
      })()
      this.cache.set(id,p)
    }
    return p
  }

  /**
   * Switch to a car's engine. Resolves to 'own', 'borrowed' or null (no recording: synth only),
   * so the caller can set how much synthesized voice stays underneath.
   */
  async select(engine,idleRpm=900){
    this.want=engine;this.idleRpm=idleRpm
    if(!engine){this.attach(null);return null}
    let lp=await this.load(engine)
    const borrow=PACK_FALLBACK[engine]
    if(!lp&&borrow)lp=await this.load(borrow)
    if(this.want!==engine)return undefined
    this.attach(lp)
    return !lp?null:lp.pack.id===engine?'own':'borrowed'
  }

  attach(lp){
    if(!this.ac||!this.out){this.pending=lp;return}
    this.pending=undefined
    const ac=this.ac,old=this.active
    if(old){
      if(lp&&old.id===lp.pack.id)return
      old.bus.gain.setTargetAtTime(0,ac.currentTime,.08)
      setTimeout(()=>{for(const v of old.voices){try{v.src.stop()}catch{/* already stopped */}}old.bus.disconnect();old.filter.disconnect()},600)
      this.active=null
    }
    if(!lp)return
    const filter=ac.createBiquadFilter();filter.type='lowpass';filter.frequency.value=18000;filter.Q.value=.5
    filter.connect(this.out)
    const bus=ac.createGain();bus.gain.value=0;bus.connect(filter)
    const voices=lp.voices.map(v=>{
      const src=ac.createBufferSource();src.buffer=v.buf;src.loop=true
      const gain=ac.createGain();gain.gain.value=0
      src.connect(gain);gain.connect(bus)
      src.start(ac.currentTime+.01,Math.random()*v.buf.duration)
      return {...v,src,gain}
    })
    const level=(lp.pack.gain??1)*.9
    this.active={id:lp.pack.id,voices,bus,filter,level}
    bus.gain.setTargetAtTime(level,ac.currentTime,.12)
  }

  get id(){return this.active?.id||''}

  /** f: {rpm, load 0..1, redline, cut 0..1, limiter, interior, paused} */
  update(f){
    const A=this.active;if(!A||!this.ac)return
    const t=this.ac.currentTime
    const rpm=Math.max(300,f.rpm),idle=this.idleRpm,load=clamp(f.load,0,1)
    let idleV=null;const ons=[],offs=[]
    for(const v of A.voices){if(v.loop.kind==='idle')idleV=v;else if(v.loop.kind==='off')offs.push(v);else ons.push(v)}
    ons.sort((a,b)=>a.loop.rpm-b.loop.rpm);offs.sort((a,b)=>a.loop.rpm-b.loop.rpm)
    const lr=Math.log(rpm)
    const bracket=list=>{
      const w=new Map()
      if(!list.length)return w
      if(lr<=Math.log(list[0].loop.rpm))w.set(list[0],1)
      else if(lr>=Math.log(list[list.length-1].loop.rpm))w.set(list[list.length-1],1)
      else for(let i=0;i<list.length-1;i++){
        const a=Math.log(list[i].loop.rpm),b=Math.log(list[i+1].loop.rpm)
        if(lr>=a&&lr<=b){const x=(lr-a)/(b-a);w.set(list[i],Math.cos(x*Math.PI/2));w.set(list[i+1],Math.sin(x*Math.PI/2));break}
      }
      return w
    }
    const wOn=bracket(ons),wOff=bracket(offs)
    const wIdle=idleV?1-smooth(idle*1.12,idle*2.1,rpm):0
    const drive=idleV?1-wIdle:1
    const onLevel=offs.length?Math.pow(load,.6):lerp(.45,1,load)
    const offLevel=offs.length?1-Math.pow(load,.6):0
    const rn=rpm/Math.max(1000,f.redline||8000)
    const vol=(.68+.45*rn)*(1-.55*(f.cut||0))*(f.limiter?.75:1)*(f.paused?.35:1)
    for(const v of A.voices){
      let w=0
      if(v===idleV)w=wIdle*(.8+.35*load)
      else if(v.loop.kind==='off')w=(wOff.get(v)||0)*drive*offLevel*.85
      else w=(wOn.get(v)||0)*drive*onLevel
      v.gain.gain.setTargetAtTime(w*vol,t,.035)
      v.src.playbackRate.setTargetAtTime(clamp(rpm/v.loop.rpm,.3,3),t,.022)
    }
    A.filter.frequency.setTargetAtTime(f.interior?2400:f.paused?1500:lerp(5200,18000,Math.min(1,load*1.4+rn*.3)),t,.06)
  }

  /** fade the recording out (pause menu, page hidden) or back in */
  mute(on){
    const A=this.active;if(!A||!this.ac)return
    A.bus.gain.setTargetAtTime(on?0:A.level,this.ac.currentTime,.1)
  }
}
