import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {BufferAttribute,BufferGeometry} from 'three'
import {LEAN_MAX,LEAN_RATE,leanTarget,stepLean} from '../src/lean.js'
import {BIKE,leanPull} from '../src/bike.js'
import {BONES,REST,poseGeometry,riderPose,saddleView} from '../src/rider.js'
import {Drive,TICK} from '../src/drive.js'
import {suspension} from '../src/chassis.js'
import {curve} from '../src/route.js'
import {garage,tuneFor,hostOf} from '../src/garage.js'
import {garageCars} from '../src/garage-cars.js'
import {EXHAUSTS} from '../src/nitro-flame.js'

const {abs,acos,atan,exp,PI}=Math
const G=9.81,DEG=PI/180
const manifest=JSON.parse(readFileSync(new URL('../public/models/cars/cars.json',import.meta.url),'utf8'))
const bikes=garageCars.filter(c=>c.bike)
const ridden=manifest.filter(e=>e.bike?.rider)

function near(a,b,tolerance=1e-9){
  assert.ok(abs(a-b)<=tolerance,a+' differs from '+b+' by more than '+tolerance)
}
// angle at b in the triangle a-b-c, degrees
function bend(a,b,c){
  const u=a.clone().sub(b).normalize(),v=c.clone().sub(b).normalize()
  return acos(Math.max(-1,Math.min(1,u.dot(v))))/DEG
}
function rig(model,vel=25){
  const slot=garage.findIndex(c=>c.model===model)
  assert.ok(slot>0,model+' is in the garage')
  const s=new Drive()
  s.trafficEnabled=false
  s.select(hostOf(slot),tuneFor(slot))
  s.reset(98)
  s.vel=vel
  return s
}

test('A bike leans into the turn until gravity balances the cornering force, up to LEAN_MAX',()=>{
  assert.ok(LEAN_MAX>=40*DEG&&LEAN_MAX<=45*DEG,'cap '+LEAN_MAX/DEG+'°')
  near(leanTarget(0,30),0)
  for(const ay of [1,2.5,4,7]){
    near(leanTarget(ay,30),atan(ay/G))
    near(leanTarget(-ay,30),-atan(ay/G))
  }
  // positive lateral acceleration is a right-hand turn: the bike leans right (positive)
  assert.ok(leanTarget(3,30)>0&&leanTarget(-3,30)<0)
  near(leanTarget(25,30),LEAN_MAX)
  near(leanTarget(-25,30),-LEAN_MAX)
})

test('A bike stands upright at walking pace and reaches full lean by 6.5 m/s, either way along the road',()=>{
  const full=atan(5/G)
  for(const v of [0,.5,1.5,-1])near(leanTarget(5,v),0)
  const part=leanTarget(5,4)
  assert.ok(part>0&&part<full)
  near(leanTarget(5,6.5),full)
  near(leanTarget(5,40),full)
  near(leanTarget(5,-10),leanTarget(5,10))
})

test('The lean eases toward its target without overshoot at any step size',()=>{
  const target=leanTarget(5,30)
  // two thirds of the way after 1/LEAN_RATE seconds of small steps (exact for a held target)
  const steps=Math.round(1/LEAN_RATE/TICK)
  let lean=0
  for(let i=0;i<steps;i++)lean=stepLean(lean,5,30,TICK)
  near(lean,target*(1-exp(-LEAN_RATE*steps*TICK)),1e-12)
  for(const dt of [TICK,.05,.5,10]){
    const next=stepLean(.1,5,30,dt)
    assert.ok(next>.1&&next<=target+1e-12,'dt '+dt+' gives '+next)
  }
  near(stepLean(.1,5,30,10),target,1e-12)
  // standing the bike back up out of a full lean
  let prev=LEAN_MAX
  for(let i=0;i<60;i++){const next=stepLean(prev,0,30,TICK);assert.ok(next<prev&&next>0);prev=next}
})

test('The chassis banks a motorcycle into the bend and wherever its rider steers, and never a car',()=>{
  const settle=(s,steer)=>{s.ride.steer=steer;for(let i=0;i<240;i++)suspension(s,TICK);return s.ride.lean}
  const s=rig('s1000rr')
  // A right-hand and a left-hand bend, the steering let go: gravity balances the cornering force.
  const bend=way=>{let d=300;while(way*curve(d)<.006)d+=5;return d}
  for(const way of [1,-1]){
    s.d=bend(way)
    const lean=settle(s,0)
    near(lean,atan(curve(s.d)*s.vel**2/G),1e-4)
    assert.ok(way*lean>10*DEG,'into the bend')
    // His steering throws it further over, or stands it up out of the bend and over the other way.
    near(leanPull(s),curve(s.d)*s.vel**2)
    near(settle(s,way*.5),leanTarget(curve(s.d)*s.vel**2+way*.5*BIKE.tip,25),1e-4)
    assert.ok(way*s.ride.lean>way*lean+10*DEG)
    assert.ok(way*settle(s,-way)<0)
    // His head and the camera behind him follow later, and arrive in the same place.
    s.ride.steer=way
    for(let i=0;i<6;i++)suspension(s,TICK)
    assert.ok(way*s.ride.gaze<way*s.ride.lean,'his head tilts after the bike')
    near(settle(s,way),s.ride.gaze,1e-4)
  }
  // a crashed bike falls back upright in the drawing
  s.wrecked=true
  near(settle(s,1),0,1e-4)
  const car=rig('chiron-ss-yellow')
  car.ay=8
  assert.ok(!settle(car,1))
})

test('Every motorcycle is a bike in the garage, the physics, the manifest and the nitro exhausts',()=>{
  assert.deepEqual(bikes.map(c=>c.model).sort(),['brutale-1000','cbr650r','ninja-zx6r','s1000rr','streetfighter-v4s'])
  for(const c of bikes){
    const g=garage.find(e=>e.model===c.model)
    assert.ok(g.bike&&g.cfg.bike,c.model)
    assert.ok(c.weight>250&&c.weight<300,c.model+' weighs bike plus rider')
    const e=manifest.find(m=>m.id===c.model)
    assert.ok(e.bike.steer&&e.bike.crown>0&&e.bike.rider,c.model+' manifest')
    assert.ok(EXHAUSTS[c.model]?.tips.length>0,c.model+' nitro tips')
  }
  for(const g of garage)if(!bikes.some(c=>c.model===g.model))assert.ok(!g.bike&&!g.cfg?.bike,g.short)
})

test('Deadpool sits on every bike: hips on the seat, palms at the grips, elbows bent and out, feet on the pegs',()=>{
  assert.equal(ridden.length,5)
  for(const e of ridden){
    const fit=e.bike.rider,pose=riderPose(fit),P=pose.joints,id=e.id
    const seat=P.hip.clone().set(...fit.seat)
    near(P.hip.distanceTo(seat),0,1e-9)
    near(pose.lean,fit.lean*DEG,1e-12)
    for(const [side,out] of [['L',1],['R',-1]]){
      const grip=seat.clone().set(out*fit.grip[0],fit.grip[1],fit.grip[2])
      const peg=seat.clone().set(out*fit.peg[0],fit.peg[1],fit.peg[2])
      // the wrist sits a palm's length behind the grip (the palm on it), the ankle just above and behind the peg
      const wrist=P['wrist'+side].distanceTo(grip),ankle=P['ankle'+side].distanceTo(peg)
      assert.ok(wrist>.05&&wrist<.12,id+' '+side+' wrist '+wrist.toFixed(3)+' m from the grip')
      assert.ok(ankle<.11,id+' '+side+' ankle '+ankle.toFixed(3)+' m from the peg')
      const elbow=bend(P['shoulder'+side],P['elbow'+side],P['wrist'+side])
      assert.ok(elbow>70&&elbow<165,id+' '+side+' elbow '+elbow.toFixed(0)+'°')
      const mid=(P['shoulder'+side].x+P['wrist'+side].x)/2
      assert.ok(out*(P['elbow'+side].x-mid)>.01,id+' '+side+' elbow out')
      const knee=bend(P['hip'+side],P['knee'+side],P['ankle'+side])
      assert.ok(knee>45&&knee<140,id+' '+side+' knee '+knee.toFixed(0)+'°')
    }
  }
})

test('He looks up the road, the driver camera sits just behind his head, and the sport bikes put him lower than the naked ones',()=>{
  for(const e of ridden){
    const fit=e.bike.rider,pose=riderPose(fit),P=pose.joints
    // forward pitch from the standing pose (pitching about the left-right axis adds to the rest tilt)
    const tilt=(a,b)=>atan((P[b].z-P[a].z)/(P[b].y-P[a].y))/DEG-atan((REST[b][2]-REST[a][2])/(REST[b][1]-REST[a][1]))/DEG
    near(tilt('hip','neckBase'),fit.lean,1e-6)
    // the head takes back most of the torso's pitch: it keeps a quarter of it, 14° at most
    const head=tilt('neck','top')
    assert.ok(head<=14+1e-6&&head<fit.lean/2,e.id+' head pitch '+head.toFixed(1)+'°')
    // From his own eyes, right above the bars, he would see none of the bike without looking down.
    assert.deepEqual(e.eye,saddleView(fit))
    assert.ok(abs(e.eye[1]-pose.eye[1])<.2&&pose.eye[2]-e.eye[2]>.4&&pose.eye[2]-e.eye[2]<.75,e.id+' camera by his head')
    const dip=atan((e.eye[1]-fit.grip[1])/(fit.grip[2]-e.eye[2]))/DEG
    assert.ok(dip>28&&dip<36,e.id+' grips '+dip.toFixed(0)+'° below the horizon, along the bottom of the view')
    // The bonnet view has the bike behind it: past the bars, or past the clocks of a faired bike.
    const naked=garageCars.find(c=>c.model===e.id).category==='Naked'
    assert.ok(e.hood[2]>(naked?fit.grip[2]:0)&&e.hood[1]>fit.grip[1]+.2,e.id+' bonnet camera')
  }
  const lean=c=>ridden.find(e=>e.id===c.model).bike.rider.lean
  const naked=bikes.filter(c=>c.category==='Naked').map(lean),sport=bikes.filter(c=>c.category!=='Naked').map(lean)
  assert.equal(naked.length,2)
  assert.ok(Math.max(...naked)<Math.min(...sport),naked+' / '+sport)
})

test('His hands turn with the bars, his forearms part of the way, and the rest of him stays with the bike',()=>{
  const bone=name=>BONES.findIndex(b=>b[0]===name),{elbowL:a,wristL:b,handL:h,chest:c}=REST
  const along=t=>a.map((v,i)=>v+(b[i]-v)*t)
  const rest=[[h,'handL'],[along(0),'forearmL'],[along(.5),'forearmL'],[along(1),'forearmL'],[c,'chest'],[a,'upperL']]
  const geometry=new BufferGeometry()
  geometry.setAttribute('position',new BufferAttribute(new Float32Array(rest.flatMap(r=>r[0])),3))
  geometry.setAttribute('skinIndex',new BufferAttribute(new Uint16Array(rest.flatMap(r=>[bone(r[1]),0,0,0])),4))
  geometry.setAttribute('skinWeight',new BufferAttribute(new Float32Array(rest.flatMap(()=>[1,0,0,0])),4))
  const {limb}=poseGeometry(geometry,riderPose(ridden[0].bike.rider).mats).attributes
  // what he sees of himself from the saddle, and how far it goes with the bars
  const want=[[1,1],[1,0],[1,.5],[1,1],[0,0],[0,0]]
  want.forEach(([seen,turns],i)=>{near(limb.getX(i),seen,1e-6);near(limb.getY(i),turns,1e-5)})
})
