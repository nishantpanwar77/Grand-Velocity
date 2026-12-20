import test from 'node:test'
import assert from 'node:assert/strict'
import {TouchDeck} from '../src/touch.js'
import {Drive,TICK} from '../src/drive.js'

// One thumb holds NOS on a phone, so the button must open the throttle too.
test('Touch NOS fires the nitrous on its own, like the up arrow',()=>{
  const deck=new TouchDeck({reach:1})
  const node={dataset:{hold:'nitro'},classList:{toggle(){}}}
  deck.active.set(1,{type:'nitro',node,level:1})
  const v={turn:0,throttle:0,brake:0,hand:0,look:0,back:0,nitro:0}
  deck.read(v)
  assert.equal(v.nitro,1)
  assert.equal(v.throttle,1)
  const s=new Drive()
  s.reset(300,'drive')
  for(let i=0;i<240;i++)s.tick({turn:0,throttle:1,brake:0,hand:0,look:0,back:0,nitro:0})
  const full=s.nitro
  for(let i=0;i<30;i++)s.tick({...v})
  assert.equal(s.nosOn,true)
  assert(s.nitro<full)
  assert(TICK>0)
})
