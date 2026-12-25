import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene} from 'three'
import {Drive,TICK} from '../src/drive.js'
import {barrierContact,vehicleContact} from '../src/contact.js'
import {ContactTrails} from '../src/contact-trails.js'
import {tyreMessage} from '../src/casing.js'
import {garage,tuneFor,hostOf} from '../src/garage.js'
import {WIDEN,curve,LENGTH,roadWidth} from '../src/route.js'

// How the motorcycles ride (bike.js): quick from side to side, and their tyres never slide.
const {abs,max}=Math,DEG=180/Math.PI,LANE=3.55
const bikes=garage.filter(g=>g.bike),super1000=garage.find(g=>g.model==='s1000rr')
const car=garage.find(g=>g.model==='chiron-ss-yellow')
// the straightest 600 m of the road
let straight=0,best=Infinity
for(let d=200;d<LENGTH-900;d+=40){
  let k=0
  for(let q=0;q<600;q+=20)k=max(k,abs(curve(d+q)))
  if(k<best){best=k;straight=d}
}
function rig(entry,vel,{l=0,wet=0,assist='tour',d=straight}={}){
  const hits=[]
  const s=new Drive((name,data)=>{if(name==='impact')hits.push(data)})
  s.trafficEnabled=false;s.wetness=wet;s.assist=assist
  s.select(hostOf(entry.slot),tuneFor(entry.slot));s.reset(d)
  s.l=l;s.vel=vel;s.setRatio(true);s.started=true
  return Object.assign(s,{hits})
}
// input: {throttle,brake,hand,turn} or a function of the time giving it
function ride(s,seconds,input,each=()=>{}){
  for(let i=0;i<Math.round(seconds/TICK);i++){
    const t=i*TICK
    s.tick({throttle:0,brake:0,hand:0,turn:0,...typeof input==='function'?input(t):input},TICK)
    if(each(t+TICK)===false)return s
  }
  return s
}
const cruise=(s,v)=>s.vel<v?Math.min(1,(v-s.vel)*.8+.3):0
const slip=s=>max(abs(s.frontSlip),abs(s.rearSlip))*DEG

test('A bike is across a lane in under 0.75 s and its tyres never slip, wet or dry, in every handling mode',()=>{
  assert.equal(bikes.length,5)
  for(const b of bikes)for(const assist of ['tour','sport','drift'])for(const wet of [0,1])for(const v of [15,40,65])for(const side of [1,-1]){
    const s=rig(b,v,{l:-side*5.2,wet,assist}),name=[b.short,assist,wet?'wet':'dry',v+' m/s'].join(' ')
    let crossed=0,leaning=0,worst=0,abs1=0
    ride(s,1.1,()=>({throttle:cruise(s,v),turn:side}),t=>{
      if(!crossed&&side*s.l>-5.2+LANE)crossed=t
      if(!leaning&&side*s.ride.lean*DEG>25)leaning=t
      worst=max(worst,slip(s));abs1=max(abs1,s.abs,s.tcs,s.slipRatio)
    })
    assert(crossed&&crossed<.75,`${name}: a lane in ${crossed.toFixed(2)} s`)
    // the road still bends a little here, which the bike leans for as well at high speed
    assert(leaning&&leaning<(v<50?.13:.25),`${name}: 25° of lean in ${leaning.toFixed(2)} s`)
    assert(worst<.1&&abs1<1e-3,`${name}: slip ${worst.toFixed(2)}°, assists ${abs1.toFixed(3)}`)
    assert.equal(s.hits.length,0,name)
  }
})

test('A bike stops moving across the road where its rider lets go of the key',()=>{
  for(const b of bikes)for(const v of [15,40,65]){
    const s=rig(b,v,{l:-4})
    let released=0,settled=0
    ride(s,1.2,t=>({throttle:cruise(s,v),turn:t<.25?1:0}),t=>{
      if(t<=.25)released=s.l
      else if(!settled&&abs(s.lat)<.25)settled=t-.25
    })
    assert(released>-3.6,b.short+' has set off by then')
    assert(s.l-released>.1&&s.l-released<1.15,`${b.short} at ${v} m/s: ${(s.l-released).toFixed(2)} m further`)
    assert(settled&&settled<.55,`${b.short} at ${v} m/s: settled after ${settled.toFixed(2)} s`)
    assert(abs(s.yaw)*DEG<1.5,'Lined up with the road again')
  }
})

test('Full throttle, full brakes and the handbrake keep both wheels turning, the same in the rain',()=>{
  const stop=(b,wet,input)=>{
    const s=rig(b,40,{wet})
    let time=0,worst=0,assists=0,yaw=0
    ride(s,6,t=>({...input,turn:t<.4?1:0}),t=>{
      worst=max(worst,slip(s));assists=max(assists,s.abs,s.tcs,s.hand);yaw=max(yaw,abs(s.yaw)*DEG)
      if(s.vel<.05){time=t;return false}
    })
    assert(worst<.1&&assists<1e-3&&yaw<20,`${b.short}: slip ${worst.toFixed(2)}°, assists ${assists.toFixed(3)}, turned ${yaw.toFixed(0)}°`)
    assert(time>0,b.short+' stops')
    return {s,length:s.d-straight}
  }
  for(const b of bikes){
    const brake=stop(b,0,{brake:1}).length,wet=stop(b,1,{brake:1}).length
    assert(abs(brake-wet)<.5,`${b.short}: ${brake.toFixed(1)} m dry, ${wet.toFixed(1)} m wet`)
    // The handbrake is the rear brake: gentler, and it only ever holds the bike.
    const {s,length}=stop(b,1,{hand:1}),at=s.d
    assert(length>brake*1.4&&length<brake*3,`${b.short}: ${length.toFixed(1)} m on the rear brake, ${brake.toFixed(1)} on both`)
    ride(s,2,{hand:1})
    assert(abs(s.d-at)<.02&&s.gear>0,b.short+' stays parked and out of reverse')
    const launch=rig(b,0,{wet:1})
    ride(launch,3,{throttle:1},()=>{assert(launch.tcs<1e-3&&slip(launch)<.1,b.short+' pulls away without wheelspin')})
    assert(launch.vel>18,b.short+' '+launch.vel.toFixed(1)+' m/s after 3 s')
  }
})

test('Drift mode changes nothing on a bike, and a car still slides in it',()=>{
  const weave=t=>({throttle:1,turn:Math.floor(t/.4)%2?-1:1,hand:t>1&&t<1.5?1:0})
  const [sport,drift]=['sport','drift'].map(assist=>ride(rig(super1000,35,{assist}),3,weave))
  for(const key of ['d','l','yaw','rot','vel','sideVel'])assert.equal(drift[key],sport[key],key)
  let worst=0
  const slider=rig(garage[0],30,{assist:'drift'})
  ride(slider,1.6,t=>({throttle:1,turn:1,hand:t<.6?1:0}),()=>{worst=max(worst,slip(slider))})
  assert(worst>20,`A car reaches ${worst.toFixed(0)}°`)
})

test('Steering into the rail, or left beside it, a bike rides along without touching it',()=>{
  for(const b of bikes)for(const v of [20,40,55])for(const side of [1,-1]){
    const s=rig(b,v),name=`${b.short} at ${v} m/s`
    let slowest=v
    ride(s,2.5,()=>({throttle:cruise(s,v),turn:side}),()=>{slowest=Math.min(slowest,s.vel)})
    assert.equal(s.hits.length,0,name)
    assert(slowest>v-1.5,name+' keeps its speed')
    assert(side*s.l>6.9,name+' gets right up to it')
    ride(s,2.5,()=>({throttle:cruise(s,v)}))
    assert.equal(s.hits.length,0,name+' with the steering let go')
  }
})

test('A bike left with its nose in the rail turns round by itself and rides off',()=>{
  for(const b of bikes)for(const side of [1,-1])for(const yaw of [1.2,1.55]){
    const s=rig(b,0,{l:side*7.2})
    s.yaw=side*yaw
    ride(s,5,{throttle:1})
    assert(abs(s.yaw)<.05&&s.vel>20,`${b.short}: ${(s.yaw*DEG).toFixed(0)}° off the road, ${s.vel.toFixed(1)} m/s`)
    assert(s.hits.length<5&&!s.wrecked,s.hits.length+' touches')
  }
})

test('A bike is as slim as it looks: it rides where a car would hit the kerb or the next car',()=>{
  for(const b of bikes){
    assert(b.cfg.hull.every(([,y])=>abs(y)<=.5)&&b.spec.edge===.5,b.short)
    const long=b.cfg.hull.map(([x])=>x)
    assert(Math.max(...long)-Math.min(...long)<b.cfg.wb+.7)
  }
  const beside=entry=>{const s=rig(entry,30,{l:4.6+WIDEN});barrierContact(s);return s.hits.length}
  assert.equal(beside(super1000),0)
  assert.equal(beside(car),1)
  // drifting over toward a slower car, its middle this many metres away
  const passing=(entry,gap)=>{
    const s=rig(entry,30)
    s.sideVel=1.5
    const t={active:true,id:0,sign:1,d:s.d,l:gap,yaw:0,rot:0,speed:22,sideVel:0,tyreDamage:[0,0,0,0],bodyWear:0}
    vehicleContact(s,t)
    return s.hits.length
  }
  assert.equal(passing(super1000,1.6),0)
  assert.equal(passing(car,1.6),1)
  assert.equal(passing(super1000,1.2),1)
})

test('Only an impact pushes a bike sideways, and its tyres bite again at once. A wreck lets go of the road',()=>{
  for(const b of bikes){
    const s=rig(b,30),rolling=()=>b.cfg.wb*b.cfg.front*s.rot
    s.sideVel=4
    s.tick({throttle:0,brake:0,hand:0,turn:0},TICK)
    assert(s.sideVel>3.5,'The knock is felt')
    ride(s,.35,{})
    assert(abs(s.sideVel-rolling())<.02,b.short+' rolls along its own line again')
    ride(s,1,{})
    assert(abs(s.l)<1&&abs(s.yaw)<.05,b.short+' stays in its lane')
    const wreck=rig(b,25)
    wreck.wrecked=true;wreck.sideVel=7
    let worst=0
    ride(wreck,.2,{},()=>{worst=max(worst,slip(wreck))})
    assert(worst>8,`${b.short} slides ${worst.toFixed(0)}° as a wreck`)
  }
})

test('A bike leaves no rubber on a dry road, and one line of two wheel tracks in the rain',()=>{
  const run=wet=>{
    const s=rig(super1000,45,{wet}),trails=new ContactTrails(new Scene(),{damp:{value:wet},rain:{value:wet}})
    const half=s.tune.cfg.wb/2,body={data:{offset:.8,front:-1.3,rear:1.4},skin:{wheelbase:{single:true,front:-half,rear:half}}}
    let next=0
    ride(s,3,t=>({throttle:1,turn:Math.floor(t/.5)%2?-1:1}),t=>{if(t>=next){trails.update(s,body,[]);next+=1/60}})
    return trails
  }
  const dry=run(0)
  assert.equal(dry.tracks.cursor,0);assert.equal(dry.spray.cursor,0)
  const {tracks,spray}=run(1)
  assert(tracks.cursor>200&&spray.cursor>100)
  // A tyre's print is no wider than 16 cm.
  const across=tracks.attributes[2]
  for(let i=0;i<tracks.cursor;i++)assert(Math.hypot(across.getX(i),across.getY(i))<=.0801)
})

test('The two patches of a bike axle are one tyre in the warnings',()=>{
  const wheels=()=>Array.from({length:4},()=>({burst:false,pressure:1}))
  const say=(bike,change)=>{const w=wheels();change(w);return tyreMessage({bike,ride:{wheels:w}})}
  const flat=(...list)=>w=>list.forEach(i=>w[i].burst=true)
  assert.equal(say(true,()=>{}),'')
  assert.equal(say(true,flat(1)),'Front tyre burst')
  assert.equal(say(true,flat(0,1)),'Front tyre burst')
  assert.equal(say(true,flat(1,2)),'2 tyres burst')
  assert.equal(say(true,w=>{w[3].pressure=.5}),'Rear tyre losing pressure')
  assert.equal(say(false,flat(1)),'Front right tyre burst')
  assert.equal(say(false,flat(0,1)),'2 tyres burst')
  assert(rig(super1000,0).bike&&!rig(car,0).bike)
})

test('A bike along the edge of the road moves over in time where a tunnel or a wall narrows it',()=>{
  let tried=0
  for(const side of [-1,1])for(let d=200;d<LENGTH-400;d+=5){
    if(roadWidth(d,side)-roadWidth(d+25,side)<.12)continue
    let k=0
    for(let q=-100;q<60;q+=10)k=max(k,abs(curve(d+q)))
    for(const v of [22,40]){
      if(k*v*v>20)continue
      const s=rig(super1000,v,{l:side*5,d:d-90}),name=`${(v*3.6).toFixed(0)} km/h at ${d} m`
      ride(s,190/v,()=>({throttle:cruise(s,v),turn:side}))
      assert.equal(s.hits.length,0,name)
      assert(s.d>d+60&&side*s.l>5.5,name+': still along the edge')
      tried++
    }
    d+=80
  }
  assert(tried>20,tried+' tried')
})
