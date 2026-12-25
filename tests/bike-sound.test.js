import test from 'node:test'
import assert from 'node:assert/strict'
import {engineBank,MotorSynth,motorWorklet} from '../src/engine.js'
import {AudioDirector} from '../src/audio.js'
import {SonicState} from '../src/sonic-state.js'
import {Drive} from '../src/drive.js'
import {garage,tuneFor} from '../src/garage.js'

// The motorcycles' engine voice, rendered silently in Node.
const RATE=48000,bank=engineBank(RATE)
const bikes=garage.filter(g=>g.bike)
const car=garage.find(g=>g.glb&&!g.bike&&g.host===bikes[0].host)

// The packet the game itself would send for a vehicle at these revs.
function packetFor(entry,rpm,gas=1,{gear=3,camera=0,sonic=new SonicState()}={}){
  const s=new Drive(()=>{})
  s.select(entry.host,tuneFor(entry.slot))
  Object.assign(s,{rpm,throttle:gas,driveLoad:gas,vel:40,gear,nearby:[]})
  const packet=sonic.sample(s,camera)
  const director=Object.assign(Object.create(AudioDirector.prototype),{packs:{select:async()=>null},packShare:0})
  director.enginePack(s,packet,camera)
  return packet
}
// The engine alone: no road, traffic, rain or birds.
function engine(packet,seconds=.7,change=()=>{}){
  const synth=new MotorSynth(RATE,bank)
  for(const layer of ['surface','traffic','weather','field'])synth[layer].add=()=>{}
  change(synth)
  synth.set(packet)
  const n=Math.ceil((seconds+.5)*RATE/128)*128,L=new Float32Array(n),R=new Float32Array(n)
  for(let i=0;i<n;i+=128)synth.process(L.subarray(i,i+128),R.subarray(i,i+128))
  return {synth,L:L.subarray(.5*RATE),R:R.subarray(.5*RATE)}
}
const db=x=>20*Math.log10(Math.max(1e-9,x))
const peak=x=>x.reduce((m,v)=>Math.max(m,Math.abs(v)),0)
// Level between 50 and 250 Hz, through a pair of two-pole Butterworth filters.
function bass(x){
  const section=(hz,high)=>{
    const k=Math.tan(Math.PI*hz/RATE),q=1/(1+k*Math.SQRT2+k*k),b=high?q:k*k*q
    return [b,high?-2*b:2*b,2*(k*k-1)*q,(1-k*Math.SQRT2+k*k)*q]
  }
  const filters=[section(50,true),section(250,false)].map(c=>({c,x1:0,x2:0,y1:0,y2:0}))
  let sum=0,count=0
  for(let i=0;i<x.length;i++){
    let v=x[i]
    for(const f of filters){
      const [b0,b1,a1,a2]=f.c,y=b0*v+b1*f.x1+b0*f.x2-a1*f.y1-a2*f.y2
      f.x2=f.x1;f.x1=v;f.y2=f.y1;f.y1=y;v=y
    }
    if(i>4800){sum+=v*v;count++}
  }
  return db(Math.sqrt(sum/count))
}

test('Every motorcycle has a four-cylinder voice, and a car on the same host gets its own engine back',()=>{
  assert(bikes.length>0)
  const synth=new MotorSynth(RATE,bank),sonic=new SonicState()
  for(const b of bikes){
    const packet=packetFor(b,6000,1,{sonic})
    synth.set(packet)
    assert.equal(synth.power.car.name,b.engine==='v4'?'V4':'I4',b.spec.name)
    assert.equal(synth.power.car.spacing.length,4)
    assert(Math.abs(synth.power.car.spacing.reduce((a,x)=>a+x,0)-4)<1e-9,'One engine cycle')
    assert(Math.abs(synth.power.top-b.cfg.redline)<1,'Its own rev limit')
    assert.equal(synth.id,b.host,'The host still sets the cabin')
    synth.set(packetFor(car,6000,1,{sonic}))
    assert.equal(synth.power.car,bank.cars[car.host])
    assert.equal(synth.power.top,bank.cars[car.host].rpm)
  }
})

test('The bass stays under a motorcycle from idle to the redline',()=>{
  for(const b of [bikes.find(b=>b.engine==='i4'),bikes.find(b=>b.engine==='v4')].filter(Boolean)){
    const red=b.cfg.redline,levels=[]
    for(const share of [.25,.4,.55,.7,.85,.97]){
      const packet=packetFor(b,share*red)
      const {L,R}=engine(packet),level=bass(L)
      levels.push(level)
      const plain=engine(packet,.7,synth=>{synth.power.cars=bank.cars.map(m=>({...m,bass:0}));synth.power.select(0);synth.voice=0})
      assert(level-bass(plain.L)>5,`${b.spec.name} at ${Math.round(share*red)} rpm: ${level.toFixed(1)} dB, ${bass(plain.L).toFixed(1)} without the low end`)
      assert(peak(L)<.8&&peak(R)<.8,'Room below full scale')
    }
    assert(Math.max(...levels)-Math.min(...levels)<6,`${b.spec.name}: even bass, ${levels.map(x=>x.toFixed(1))}`)
    const idle=bass(engine(packetFor(b,917,0,{gear:1})).L)
    assert(idle>-28&&idle<Math.max(...levels),`${b.spec.name}: idle ${idle.toFixed(1)} dB`)
  }
})

test('A motorcycle runs clean to its redline, bounces off the limiter in the lower gears and not at top speed',()=>{
  for(const b of bikes){
    const cut=(rpm,gear)=>{
      let all=0,lost=0
      engine(packetFor(b,rpm,1,{gear}),.4,synth=>{
        const fire=synth.power.fire
        synth.power.fire=function(...a){all++;lost+=a[5]===1;return fire.apply(this,a)}
      })
      return lost/all
    }
    const red=b.cfg.redline,top=b.cfg.gears.length
    assert.equal(cut(red*.95,2),0,b.spec.name)
    assert(cut(red,2)>.5,b.spec.name)
    assert.equal(cut(red,top),0,b.spec.name)
  }
})

test('A rider sits in the open air: no cabin, no wipers, and silence after a wreck',()=>{
  const b=bikes[0],packet=packetFor(b,5000,1,{camera:4})
  assert.equal(packet[14],0);assert.equal(packet[38],0);assert.equal(packet[39],0);assert.equal(packet[40],0)
  assert(packetFor(car,5000,1,{camera:4})[14]===1,'A car keeps its cabin')
  packet[10]=0
  assert(peak(engine(packet).L)<1e-3)
})

test('The browser worklet renders the same motorcycle, sample for sample',()=>{
  let Processor
  class Base{constructor(){this.port={}}}
  new Function('registerProcessor','AudioWorkletProcessor','sampleRate',motorWorklet)((name,c)=>{Processor=c},Base,RATE)
  for(const b of [bikes.find(b=>b.engine==='i4'),bikes.find(b=>b.engine==='v4')].filter(Boolean)){
    const node=new Processor({processorOptions:{bank}}),synth=new MotorSynth(RATE,bank),packet=packetFor(b,9000,.8)
    node.port.onmessage({data:packet});synth.set(packet)
    const [a,c,d,e]=Array.from({length:4},()=>new Float32Array(128))
    for(let i=0;i<60;i++){node.process([],[[a,c]]);synth.process(d,e);assert.deepEqual(a,d);assert.deepEqual(c,e)}
    assert(peak(a)>0)
  }
})
