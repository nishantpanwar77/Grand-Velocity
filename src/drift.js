// Drift scoring, shown while the Drift handling mode is on (G).
// Points accrue for slip angle × speed while sliding and link into chains
// with a growing multiplier. A chain is banked once the car has run straight
// for a moment; an impact or a rail scrape loses it.
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x))

export const DRIFT_RULES={
  minAngle:10,   // degrees of body slip before a slide counts
  minKmh:30,
  link:1.6,      // seconds to link the next slide into the chain
  multEvery:3,   // seconds of sliding per multiplier step
  maxMult:5,
  transition:250,// bonus for flicking straight from one side to the other
  minBank:60,
}

export class DriftScore{
  constructor(){this.reset()}
  reset(){
    this.sliding=false;this.chain=0;this.mult=1;this.chainTime=0;this.grace=0
    this.total=0;this.best=0;this.angle=0;this.side=0;this.events=[]
  }
  get pending(){return Math.round(this.chain*this.mult)}
  get live(){return this.chain>0}
  update(dt,s){
    if(dt<=0)return
    const kmh=Math.abs(s.vel)*3.6
    const beta=Math.atan2(s.sideVel||0,Math.max(1,Math.abs(s.vel)))
    const deg=Math.abs(beta)*57.2958
    this.angle=deg
    if(this.live&&(s.wrecked||s.hitTimer>0||s.scrape>.2)){this.fail(s.wrecked?'Wrecked':'Contact');return}
    const sliding=deg>=DRIFT_RULES.minAngle&&kmh>=DRIFT_RULES.minKmh&&!s.wrecked&&s.gear>0&&s.vel>0
    if(sliding){
      const side=Math.sign(beta)
      if(this.live&&this.side&&side!==this.side){
        this.chain+=DRIFT_RULES.transition
        this.events.push({type:'transition',value:DRIFT_RULES.transition})
      }
      this.side=side
      this.sliding=true
      this.grace=DRIFT_RULES.link
      this.chainTime+=dt
      this.chain+=(Math.min(deg,70)-DRIFT_RULES.minAngle+4)*kmh*.11*dt
      const m=clamp(1+Math.floor(this.chainTime/DRIFT_RULES.multEvery),1,DRIFT_RULES.maxMult)
      if(m>this.mult){this.mult=m;this.events.push({type:'mult',value:m})}
    }else{
      this.sliding=false
      if(this.live){this.grace-=dt;if(this.grace<=0)this.bank()}
    }
  }
  fail(reason){
    if(!this.live)return
    this.events.push({type:'lost',value:this.pending,reason})
    this.clear()
  }
  bank(){
    const pts=this.pending
    if(pts>=DRIFT_RULES.minBank){
      this.total+=pts;this.best=Math.max(this.best,pts)
      this.events.push({type:'bank',value:pts})
    }
    this.clear()
  }
  clear(){this.chain=0;this.mult=1;this.chainTime=0;this.grace=0;this.side=0;this.sliding=false}
}

export const points=n=>Math.round(n).toLocaleString('en-US')

/** the live meter under the toast line */
export class DriftMeter{
  constructor(parent){
    const el=this.el=document.createElement('div')
    el.id='driftMeter'
    el.hidden=true
    el.innerHTML='<span class="kicker">Drift</span><b></b><i></i><small></small>'
    parent.appendChild(el)
    this.score=el.querySelector('b');this.mult=el.querySelector('i');this.total=el.querySelector('small')
    this.shown=''
  }
  show(on,d){
    if(this.el.hidden===on)this.el.hidden=!on
    if(!on)return
    const key=d.pending+'|'+d.mult+'|'+d.total+'|'+d.sliding
    if(key===this.shown)return
    this.shown=key
    this.score.textContent=d.live?points(d.pending):'—'
    this.mult.textContent=d.live&&d.mult>1?'×'+d.mult:''
    this.total.textContent='Total '+points(d.total)+(d.best?'   ·   Best '+points(d.best):'')
    this.el.classList.toggle('sliding',d.sliding)
  }
}
