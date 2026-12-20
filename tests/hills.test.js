import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three'

// The route is built once per process from the chosen map. Choose Colline
// Verdi before route.js is first imported; node --test runs each file on
// its own.
globalThis.location={search:'?map=hills',hash:''}
const {hills,winter,desert,alpine,mapId,bestKey}=await import('../src/map.js')
const route=await import('../src/route.js')
const {railKind}=await import('../src/rails.js')
const {scatter}=await import('../src/scatter.js')
const {offsets,total}=await import('../src/crinale.js')
const {lookouts}=await import('../src/lookouts.js')
const {modelTreesIn,treeClearance,treeKinds,treeIds}=await import('../src/hills-trees.js')
const {LENGTH,CHUNK,heading,curve,grade,terrainHeight,roadPoint,sidePoint,lateral,tunnels,bridges,towns,creeks,forests,sections,finishName,drift,lakes,lakeAt,lakeRadius}=route

// Section and finish names are set on the direction signs in capitals, and
// the sign lettering (sign-type.js) has only these glyphs.
const signable=/^[ABCDEIJLMNOPQRSTUVZ’ 0-9km]*$/

test('Colline Verdi is selected from the address',()=>{
  assert.equal(mapId,'hills')
  assert.equal(hills,true)
  assert.equal(winter||desert||alpine,false)
  assert.equal(bestKey,'bestHills')
  assert.equal(sections.length,6)
  assert.equal(sections[0].name,'Prati Alti')
  assert.equal(finishName,'Riva Verde')
  for(const name of [...sections.map(s=>s.name),finishName])
    assert.match(name.toUpperCase(),signable,'sign lettering for '+name)
})

test('The hill road is open: no tunnels, bridges, towns or rails',()=>{
  for(const list of [tunnels,bridges,towns,creeks,forests])assert.equal(list.length,0)
  for(let d=0;d<=LENGTH;d+=97){
    assert.equal(railKind(d,-1),0)
    assert.equal(railKind(d,1),0)
    assert.equal(drift(d,6),0)
  }
})

test('The road winds over the hills, keeps running north and stays drivable',()=>{
  let tightest=0,steepest=0,low=Infinity,high=-Infinity
  for(let d=-1500;d<=LENGTH+1500;d+=2){
    assert.ok(Math.abs(heading(d))<.62,'heading at '+d)
    if(d>=0&&d<=LENGTH){
      tightest=Math.max(tightest,Math.abs(curve(d)))
      steepest=Math.max(steepest,Math.abs(grade(d)))
      const y=roadPoint(d).y
      low=Math.min(low,y);high=Math.max(high,y)
    }
  }
  assert.ok(1/tightest>85,'tightest radius '+(1/tightest).toFixed(0)+' m')
  assert.ok(steepest<.08,'steepest grade '+(steepest*100).toFixed(1)+'%')
  assert.ok(high-low>120,'climb '+(high-low).toFixed(0)+' m')
})

test('The fields meet the road edge and the hills fit the far-terrain survey',()=>{
  // The far terrain mesh uses 16-bit indices.
  assert.ok(total<=65535,'far terrain vertices '+total)
  let low=Infinity,high=-Infinity
  for(let d=0;d<=LENGTH;d+=61){
    for(const l of [-4.3,4.3])assert.ok(Math.abs(terrainHeight(d,l)-roadPoint(d,l).y)<.1,'edge at '+d)
    for(const l of offsets){
      const h=terrainHeight(d,l)
      assert.ok(Number.isFinite(h)&&h>1&&h*32<32767,'terrain at '+d+', '+l)
      low=Math.min(low,h);high=Math.max(high,h)
    }
  }
  // Rolling hills, not a plain: the hilltops rise well above the valleys.
  assert.ok(high-low>150,'relief '+(high-low).toFixed(0)+' m')
})

test('Lakes lie between the fields beside the road, below their banks',()=>{
  assert.ok(lakes.length>=15,'lakes '+lakes.length)
  assert.ok(lakes.filter(k=>k.near).length>=12,'near lakes')
  // Lakes all along the road, not just in one valley.
  for(const s of sections)assert.ok(lakes.some(k=>k.near&&k.d>=s.start&&k.d<s.start+4000),'a lake in '+s.name)
  for(const k of lakes){
    assert.ok(terrainHeight(k.d,k.l)<k.level-.3,'lake bed at '+k.d.toFixed(0))
    for(let j=0;j<24;j++){
      const th=j/24*Math.PI*2
      const R=1+.14*Math.sin(2*th+k.ph[0])+.08*Math.sin(3*th+k.ph[1])+.04*Math.sin(5*th+k.ph[2])
      for(const rho of [1.14,1.2]){
        const d=k.d+Math.cos(th)*rho*R*k.rd,l=k.l+Math.sin(th)*rho*R*k.rl
        assert.ok(Math.abs(lakeRadius(k,d,l)-rho)<1e-9)
        assert.ok(terrainHeight(d,l)>k.level,'bank below the water at lake '+k.d.toFixed(0))
      }
    }
  }
  for(let d=0;d<=LENGTH;d+=4)for(const l of [-8,-5,5,8])assert.ok(lakeAt(d,l)>1.12,'water at the road, '+d)
})

test('Lookouts point at the lakes and the hill station',()=>{
  assert.ok(lookouts.length>=6,'lookouts '+lookouts.length)
  for(const {d} of lookouts)assert.ok(d>0&&d<LENGTH)
  assert.ok(lookouts.filter(l=>/ lake$/.test(l.name)).length>=4,'lake lookouts')
})

test('The forest kit keeps the fields open and the woods on the hilltops',()=>{
  const counts={}
  for(let k=0;k<300;k+=7){
    const r=scatter(k)
    assert.equal(r.length%20,0)
    for(let i=0;i<r.length;i+=20){
      const id=r[i+19]
      counts[id]=(counts[id]??0)+1
      assert.ok(Number.isFinite(r[i+12])&&Number.isFinite(r[i+13])&&Number.isFinite(r[i+14]))
    }
  }
  // Firs crown the hilltops; broadleaves on the flanks; tree-line crowns
  // for the distant woods; tall grass and flowers along the verge.
  for(const id of [0,2,3,17,23])assert.ok(counts[id]>0,'species '+id)
  assert.ok(counts[23]>counts[3],'verge grass')
})

test('Model trees stand clear of the road, the lakes and each other',()=>{
  const counts=Object.fromEntries(treeIds.map(id=>[id,0]))
  const chunks=Math.ceil(LENGTH/CHUNK)
  for(let i=0;i<chunks;i++){
    const list=modelTreesIn(i)
    for(const t of list){
      counts[t.id]++
      assert.ok(t.id in treeKinds)
      assert.equal(Math.floor(t.d/CHUNK),i)
      assert.ok(lateral(Math.abs(t.l))-t.radius*.85>=8.6,'crown over the road at '+t.d.toFixed(0))
      assert.ok(lakeAt(t.d,t.l)>=1.3,'tree in a lake at '+t.d.toFixed(0))
      assert.ok(Number.isFinite(t.y)&&t.y<terrainHeight(t.d,t.l))
      assert.ok(t.scale>.75&&t.scale<1.2)
      // Its own crown is the nearest.
      assert.ok(treeClearance(t.d,t.l)<0)
    }
    for(let a=0;a<list.length;a++)for(let b=0;b<a;b++){
      const p=list[a],q=list[b]
      assert.ok(Math.hypot(p.d-q.d,p.l-q.l)>=(p.radius+q.radius)*.62,'crowns merge at '+p.d.toFixed(0))
    }
  }
  // All four models are used, the lindens most.
  for(const id of treeIds)assert.ok(counts[id]>0,'model '+id)
  assert.ok(counts.linden>counts['old-tree']&&counts.linden>counts.banyan,'lindens lead')
  assert.ok(Object.values(counts).reduce((s,n)=>s+n,0)>600)
})

test('Model trees do not depend on which chunks were asked for first',async()=>{
  // A second copy of the module with an empty cache, filled backwards. The
  // forest worker and the page must plant the same trees.
  const fresh=await import('../src/hills-trees.js?order')
  for(let i=Math.ceil(LENGTH/CHUNK)-1;i>=0;i-=3){
    const a=fresh.modelTreesIn(i),b=modelTreesIn(i)
    assert.deepEqual(a,b,'chunk '+i)
  }
})

test('The Strada forest keeps out of the model trees’ crowns',()=>{
  const at=new Vector3()
  for(let k=0;k<300;k+=5){
    const near=[]
    for(let j=k-1;j<=k+1;j++)for(const t of modelTreesIn(j)){
      if(Math.abs(t.l)>60)continue
      const p=sidePoint(t.d,t.l,0,at)
      near.push({x:p.x,z:p.z,r:t.radius})
    }
    const r=scatter(k)
    for(let i=0;i<r.length;i+=20){
      const id=r[i+19]
      if(id>4)continue
      const x=r[i+12],z=r[i+14]
      // The layout clearance is .7 of the crown; bends squeeze the world
      // distance on their inside, so allow half of that.
      for(const t of near)assert.ok(Math.hypot(t.x-x,t.z-z)>t.r*.35,'tree inside a model crown in chunk '+k)
    }
  }
})
