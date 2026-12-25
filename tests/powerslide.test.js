import test from 'node:test'
import assert from 'node:assert/strict'
import {Scene} from 'three'
import {Drive,TICK} from '../src/drive.js'
import {ContactTrails} from '../src/contact-trails.js'
import {DriftScore} from '../src/drift.js'
import {garage,tuneFor,hostOf} from '../src/garage.js'
import {curve,LENGTH} from '../src/route.js'

// Drifting a car at speed (powerslide.js): steer and tap the handbrake, or just steer in Drift mode.
const {abs,atan2,hypot,max,min,sign}=Math,DEG=180/Math.PI
const cars=garage.filter(g=>!g.bike),bikes=garage.filter(g=>g.bike)
const pick=model=>garage.find(g=>g.model===model)
const chiron=pick('chiron-ss-yellow')
// the straightest 340 m of the road, and its bend that is tightest for 60 m
let straight=0,bend=0,least=Infinity,most=0
for(let d=200;d<LENGTH-1200;d+=40){
  let k=0,tight=Infinity
  for(let q=0;q<340;q+=10)k=max(k,abs(curve(d+q)))
  for(let q=0;q<=60;q+=10)tight=min(tight,abs(curve(d+q)))
  if(k<least){least=k;straight=d}
  if(tight>most){most=tight;bend=d}
}
function rig(entry,vel,{l=0,wet=0,assist='tour',d=straight}={}){
  const events=[]
  const s=new Drive((name,data)=>events.push([name,data]))
  s.trafficEnabled=false;s.wetness=wet;s.assist=assist
  s.select(hostOf(entry.slot),tuneFor(entry.slot));s.reset(d)
  s.l=l;s.vel=vel;s.setRatio(true);s.started=true
  return Object.assign(s,{hits:()=>events.filter(([name])=>name==='impact').length,burst:()=>events.some(([name])=>name==='blowout')})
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
// how far the car points to the right of the way it goes, in degrees; its speed over the road in m/s
const angle=s=>-atan2(s.sideVel,max(1,s.vel))*DEG
const pace=s=>hypot(s.vel,s.sideVel)
// the two ways to start a drift
const ways=[['tour',t=>t<.2?1:0],['drift',()=>0]]

test('Every car drifts at any speed: steer with a tap of the handbrake, or just steer in Drift mode',()=>{
  assert(cars.length>=44)
  for(const c of cars)for(const v of [28,55,80])for(const [assist,hand] of ways){
    if(v*3.6>c.spec.speed*.95)continue
    const side=c.slot%2?1:-1
    const s=rig(c,v,{l:-side*3,assist}),name=`${c.short} ${assist} at ${v} m/s`
    let begun=0,low=90,high=0
    ride(s,2.5,t=>({throttle:1,turn:side,hand:hand(t)}),t=>{
      const a=side*angle(s)
      if(!begun&&a>20)begun=t
      if(t>.8){low=min(low,a);high=max(high,a)}
    })
    assert(begun&&begun<.55,`${name}: 20° after ${begun.toFixed(2)} s`)
    assert(low>15&&high<50,`${name}: held at ${low.toFixed(0)}° to ${high.toFixed(0)}°`)
    assert(pace(s)>v*.85,`${name}: ${(pace(s)*3.6).toFixed(0)} km/h left`)
    assert.equal(s.hits(),0,name+' stays off the rails')
    assert(!s.burst(),name+' keeps its tyres')
  }
})

test('The tail follows the steering to the other side, and the car straightens when he lets go',()=>{
  for(const c of cars.filter((_,i)=>i%3===0))for(const [assist,hand] of ways){
    const v=min(60,c.spec.speed/3.6*.9)
    const s=rig(c,v,{l:-2,assist}),name=c.short+' '+assist
    let over=0,straightened=0,again=0
    ride(s,5,t=>({throttle:.8,turn:t<1.2?1:t<2.4?-1:0,hand:hand(t)}),t=>{
      const a=angle(s)
      if(t>1.2&&!over&&a<-20)over=t-1.2
      if(t>2.4&&!straightened&&abs(a)<3)straightened=t-2.4
      if(straightened)again=max(again,abs(a))
    })
    assert(over&&over<.75,`${name}: over to the left in ${over.toFixed(2)} s`)
    assert(straightened&&straightened<.8,`${name}: straight in ${straightened.toFixed(2)} s`)
    assert(again<4,`${name}: swings back ${again.toFixed(1)}°`)
    assert.equal(s.drift,0,'The tyres have the car again')
    // Drift mode leaves the rest of the way to the driver, the others follow the road here.
    if(assist==='tour')assert(abs(s.yaw)*DEG<3&&abs(s.lat)<1,name+' runs along the road')
    assert.equal(s.hits(),0,name)
  }
})

test('Half the steering gives a smaller angle, and the handbrake a wider one',()=>{
  const held=(turn,hand)=>{
    const s=rig(chiron,55,{l:-3,assist:'drift'})
    ride(s,1.5,{throttle:1,turn,hand})
    return angle(s)
  }
  const half=held(.5,0),full=held(1,0),wide=held(1,1)
  assert(half>12&&half<full-8,`${half.toFixed(0)}° with half, ${full.toFixed(0)}° with all of it`)
  assert(wide>full+3,`${wide.toFixed(0)}° with the handbrake`)
})

test('A drift goes round the bends of the road between its rails, wet and dry, on either side',()=>{
  for(const model of ['chiron-ss-yellow','shelby-super-snake'])for(const wet of [0,1])for(const turn of [1,-1])for(const v of [22,30]){
    const s=rig(pick(model),v,{assist:'drift',wet,d:bend-120}),name=[model,wet?'wet':'dry',turn>0?'right':'left',v+' m/s'].join(' ')
    let sideways=0,seconds=0
    ride(s,9,()=>({throttle:pace(s)<v?1:0,turn}),t=>{
      if(t>.8){seconds+=TICK;if(turn*angle(s)>10)sideways+=TICK}
    })
    assert(sideways>seconds*.8,`${name}: sideways ${sideways.toFixed(1)} of ${seconds.toFixed(1)} s`)
    assert.equal(s.hits(),0,name)
    assert(s.d>bend+60,name+' is through the bend')
  }
})

test('The handbrake alone slows a fast car in a straight line and bursts no tyre',()=>{
  for(const c of cars)for(const assist of ['tour','sport','drift']){
    const v=min(70,c.spec.speed/3.6*.9)
    const s=rig(c,v,{assist}),name=c.short+' '+assist
    let worst=0
    ride(s,2,{hand:1},()=>{worst=max(worst,abs(angle(s)))})
    assert(worst<5,`${name} turns ${worst.toFixed(1)}°`)
    assert(s.vel<v-9,`${name}: ${(v*3.6).toFixed(0)} to ${(s.vel*3.6).toFixed(0)} km/h`)
    assert(!s.burst()&&!s.hits(),name)
  }
})

test('In Drift mode a car pulls away sideways and goes up through the gears',()=>{
  for(const model of [undefined,'chiron-ss-yellow','shelby-super-snake']){
    const c=model?pick(model):garage[0]
    const s=rig(c,0,{l:-2,assist:'drift'})
    ride(s,6,{throttle:1,turn:1})
    assert(angle(s)>20,`${c.short}: ${angle(s).toFixed(0)}°`)
    assert(s.kmh>100&&s.gear>2,`${c.short}: ${s.kmh.toFixed(0)} km/h in gear ${s.gear}`)
    assert.equal(s.hits(),0,c.short)
  }
})

test('Ordinary driving, slow handbrake turns, Cruise and the bikes are left to their tyres',()=>{
  const never=(s,seconds,input,what)=>ride(s,seconds,input,()=>{assert.equal(s.drift,0,what)})
  for(const assist of ['tour','sport'])for(const v of [12,45,75])
    never(rig(chiron,v,{assist}),2,t=>({throttle:t<1?1:0,brake:t>1.5?1:0,turn:t<.7?.6:-.6}),assist+' without the handbrake')
  never(rig(chiron,7),1.2,{hand:1,turn:1},'A handbrake turn at 25 km/h')
  never(rig(chiron,40,{assist:'drift'}),1.5,{throttle:1},'Drift mode in a straight line')
  const cruise=rig(chiron,30,{assist:'drift'})
  cruise.toggleCruise()
  never(cruise,3,{},'Cruise')
  for(const b of bikes)for(const assist of ['tour','drift'])never(rig(b,45,{assist}),1.2,{throttle:.5,turn:1,hand:1},b.short)
})

test('A long drift scores, and a glance at the speedometer shows the speed over the road',()=>{
  const s=rig(chiron,60,{l:-3,assist:'drift'}),score=new DriftScore()
  ride(s,3,{throttle:1,turn:1},()=>{score.update(TICK,s)})
  assert(score.live&&score.sliding&&score.pending>1000,score.pending+' points')
  assert(abs(s.kmh-pace(s)*3.6)<1e-6)
  assert(s.kmh>s.vel*3.6*1.05,'It is more than the speed along the car')
})

test('The rear tyres of a drifting car leave a thick cloud that it draws along, the front ones none',()=>{
  function smoke(drift,wet=0){
    const trails=new ContactTrails(new Scene(),{damp:{value:wet},rain:{value:0}})
    const s={time:0,d:14245,l:0,carId:0,vel:50,sideVel:-25,yaw:.46,hand:0,frontSlip:.2,rearSlip:.46,steer:-.4,wetness:wet,scrape:0,assist:'tour',drift}
    const puffs={front:0,rear:0,speed:0,size:0,thick:0},{puff}=trails
    let rear=false
    const {wheel}=trails
    trails.wheel=function(...a){rear=a[6];return wheel.apply(this,a)}
    trails.puff=function(time,p,vx,vy,vz,size,life,alpha,type){
      if(type===1){puffs[rear?'rear':'front']++;if(rear){puffs.speed+=hypot(vx,vz);puffs.size+=size;puffs.thick+=alpha}}
      return puff.apply(this,arguments)
    }
    for(let i=0;i<=60;i++){
      s.time=i/60;s.d=14245+i/60*50
      trails.update(s,{data:{offset:.813,front:-1.323,rear:1.393}},[])
    }
    for(const key of ['speed','size','thick'])puffs[key]/=puffs.rear
    // every puff that is still in the air has its own place in the buffer
    assert(puffs.rear*1.47<trails.spray.limit,puffs.rear+' puffs a second')
    return puffs
  }
  const held=smoke(1),tyres=smoke(0),rain=smoke(1,1),damp=smoke(0,1)
  assert.equal(held.front,0)
  assert(tyres.front>0)
  assert(held.rear>tyres.rear*1.8,`${held.rear} puffs against ${tyres.rear}`)
  assert(held.size>tyres.size*2)
  assert(held.speed>25&&tyres.speed<8,`${held.speed.toFixed(0)} m/s against ${tyres.speed.toFixed(0)}`)
  assert(rain.thick<held.thick*.75&&rain.thick>damp.thick*2,'A fainter mist on a wet road')
})
