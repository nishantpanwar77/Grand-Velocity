import test from 'node:test'
import assert from 'node:assert/strict'

// The route is built once per process from the chosen map. Choose Mesa Seca
// before route.js is first imported; node --test runs each file on its own.
globalThis.location={search:'?map=desert',hash:''}
const {desert,mapId}=await import('../src/map.js')
const route=await import('../src/route.js')
const {homes,hamlets,padAt,desertLookouts}=await import('../src/desert-sites.js')
const {railKind}=await import('../src/rails.js')
const {scatter}=await import('../src/scatter.js')
const {offsets}=await import('../src/crinale.js')
const {LENGTH,heading,curve,grade,terrainHeight,tunnels,bridges,towns,creeks,forests,sections,finishName,drift}=route

test('Mesa Seca is selected from the address',()=>{
  assert.equal(mapId,'desert')
  assert.equal(desert,true)
  assert.equal(sections.length,6)
  assert.equal(sections[0].name,'Puerta del Sol')
  assert.equal(finishName,'Pozo Viejo')
})

test('The desert road has no tunnels, bridges, towns, creeks or forest',()=>{
  for(const list of [tunnels,bridges,towns,creeks,forests])assert.equal(list.length,0)
  for(let d=0;d<=LENGTH;d+=97){
    assert.equal(railKind(d,-1),0)
    assert.equal(railKind(d,1),0)
    assert.equal(drift(d,6),0)
  }
  assert.equal(scatter(10).length,0)
})

test('The road keeps running north with drivable bends and grades',()=>{
  let tightest=0,steepest=0
  for(let d=-1500;d<=LENGTH+1500;d+=2){
    assert.ok(Math.abs(heading(d))<.62,'heading at '+d)
    if(d>=0&&d<=LENGTH){
      tightest=Math.max(tightest,Math.abs(curve(d)))
      steepest=Math.max(steepest,Math.abs(grade(d)))
    }
  }
  assert.ok(1/tightest>85,'tightest radius '+(1/tightest).toFixed(0)+' m')
  assert.ok(steepest<.08,'steepest grade '+(steepest*100).toFixed(1)+'%')
})

test('Desert terrain meets the road edge and stays above the water cut-off',()=>{
  for(let d=0;d<=LENGTH;d+=61){
    // The road is banked on bends: compare with its surface at the edge.
    for(const l of [-4.3,4.3])assert.ok(Math.abs(terrainHeight(d,l)-route.roadPoint(d,l).y)<.1,'edge at '+d)
    for(const l of offsets){
      const h=terrainHeight(d,l)
      assert.ok(Number.isFinite(h)&&h>1&&h*32<32767,'terrain at '+d+', '+l)
    }
  }
})

test('Sand houses stand clear of the road and level their own pads',()=>{
  assert.ok(homes.length>=60,'houses '+homes.length)
  assert.equal(hamlets.length,7)
  for(const h of homes){
    assert.ok(Math.abs(h.l)-h.r>7,'house at '+h.d.toFixed(0)+' is too close to the road')
    assert.equal(padAt(h.d,h.l),1)
  }
  for(let i=1;i<homes.length;i++){
    for(let j=Math.max(0,i-12);j<i;j++){
      const a=homes[i],b=homes[j]
      assert.ok(Math.hypot(a.d-b.d,a.l-b.l)>a.r+b.r,'houses overlap near '+a.d.toFixed(0))
    }
  }
  for(const [d] of desertLookouts)assert.ok(d>0&&d<LENGTH)
})
